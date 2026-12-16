import { $, button, esc, neat, need, safeFilename, save } from "./base.js";
import { pocketPage, worksheet } from "./pocket-frame.js";
const tags = ["还要练", "未练习", "已记住"];
// Treat imported HTML as plain text. Never open it as a page, resolve a link, or
// insert the markup in the current document. The normal cardRows checks follow.
export function pocketRows(raw) {
  const bad = "这份文件未找到本工具的自测卡。请选择「离线自测页」或它另存的进度版。";
  const fragment = raw.match(
    /<script id="campus-deck-v1" type="application\/json">([^<]+)<\/script>/,
  );
  need(fragment, bad);
  let data;
  try {
    data = JSON.parse(fragment[1]);
  } catch {
    throw Error(bad);
  }
  const items = data?.items;
  need(
    Array.isArray(items) &&
      items.length > 0 &&
      items.length <= 300 &&
      items.every(
        (row) =>
          Array.isArray(row) &&
          row.length === 3 &&
          typeof row[0] === "string" &&
          typeof row[1] === "string" &&
          [-1, 0, 1].includes(row[2]),
      ),
    bad,
  );
  return {
    title: typeof data.title === "string" ? neat(data.title, 40) : "",
    rows: items.map(([q, a, v]) => [q, a, tags[v + 1]]),
  };
}

export function makePocket(title, rows, marks = false) {
  const items = rows.map(([q, a, v]) => [
    q,
    a,
    marks && v === "还要练" ? -1 : marks && v === "已记住" ? 1 : 0,
  ]);
  need(items.length, "当前范围没有题目，请换一组。");
  const pack = { title: neat(title, 40) || "课前自测", items };
  const first = marks ? items.findIndex((r) => r[2] === 0) : 0;
  if (first > 0) pack.at = first;
  return pack;
}

export function downloadPocket(pack) {
  const doc = pocketPage(pack, __POCKET_ASSETS__);
  const graded = pack.items.some((row) => row[2] !== 0);
  save(
    safeFilename(pack.title) + (graded ? "·进度" : "·自测") + ".html",
    doc,
    "text/html;charset=utf-8",
  );
}
export function printWorksheet(ctx, html) {
  const paper = document.createElement("div");
  paper.id = "studioWorksheet";
  paper.innerHTML = html;
  ctx.close();
  $("studioWorksheet")?.remove();
  document.body.appendChild(paper);
  document.body.classList.add("printingCards");
  function done() {
    window.removeEventListener("afterprint", done);
    window.removeEventListener("focus", afterFocus);
    paper.remove();
    if (!$("studioWorksheet")) document.body.classList.remove("printingCards");
  }
  function afterFocus() {
    setTimeout(done, 1000);
  }
  window.addEventListener("afterprint", done, { once: true });
  window.addEventListener("focus", afterFocus, { once: true });
  try {
    window.print();
  } catch {
    done();
    ctx.notice("这里无法唤起打印，请先保存离线自测页，用电脑浏览器打开。", true);
  }
}
export function choosePocket(ctx) {
  const s = ctx.session;
  const list = ctx.result.tables[0].rows;
  const choices = [
    ["本组全部", list],
    ["只带还要练的题", list.filter((r) => r[2] === "还要练")],
    ["没做过的题", list.filter((r) => r[2] === "未练习")],
  ];
  const name = (s.p.set === "mine" && s.cardTitle) || ctx.track.title + "复习卡";
  if (ctx.result.selection) choices.push(["本轮抽到的题", ctx.result.selection.map((i) => list[i])]);
  const active = ctx.result.selection ? 3 : s.review && choices[1][1].length ? 1 : 0;
  ctx.modal(
    "pocket",
    "带走这组复习卡",
    `<p>想给同学练，直接下载即可。想自己接着练，先勾选「附上我的自评」。</p>
   <div class="pocketSetup">
    <label class="stack">标题<input type="text" id="pocketTitle" value="${esc(
      name,
    )}" maxlength="40"></label>
    <label class="stack">带哪些题<select id="pocketRange">${choices
      .map(
        ([label, subset], i) =>
          `<option value="${i}" ${i === active ? "selected" : ""} ${
            !subset.length ? "disabled" : ""
          }>${label} · ${subset.length} 张</option>`,
      )
      .join("")}</select></label>
   </div>
   <p id="pocketExample" class="hint"></p>
   <label class="pocketConsent"><input id="pocketKeep" type="checkbox">附上我的自评（仅影响下载的网页）</label>
   <p class="hint">文件包含所选题目和完整答案。请先核对内容，不要放真实个人信息和病历。下载后无需联网。若手机预览不能翻卡，可在本工具的「我的笔记做卡」中打开该文件。</p>
   <div class="actions">${button("savePocket", "下载离线自测页", "primary full", "down")}</div>
   <div class="pocketPrint"><b>用 A4 自测</b><p class="hint">需要电子版时，在打印窗口选择「另存为 PDF」。带答案时，答案会从新的一页开始。</p>
   <div class="actions">${
     button("printPapers", "只打题目", "outline", "file") +
     button("printKeys", "题目和答案分开打", "outline", "book")
   }</div></div>`,
  );
  const group = () => choices[+$("pocketRange").value][1];
  const peek = () => {
    $("pocketExample").textContent = "第一题　" + neat(group()[0][0], 90);
  };
  $("pocketRange").onchange = peek;
  peek();
  ctx.setHandler((k) => {
    const pack = makePocket($("pocketTitle").value, group(), $("pocketKeep").checked);
    if (k === "savePocket") {
      downloadPocket(pack);
      ctx.notice("已生成 " + pack.items.length + " 张卡。请从浏览器下载列表打开新文件。");
    }
    if (k === "printPapers" || k === "printKeys")
      printWorksheet(ctx, worksheet(pack, k === "printKeys"));
  });
}
