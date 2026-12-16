import { protect, plain, quiz } from "../engine/notes.js";
import { el as $, esc, save } from "../engine/box.js";
import { imageTasks, majors, eligible, linkAvailable, passToStudio } from "../engine/practice.js";
import { installCrop } from "./practice-image.js";

let stop;
export function endPreparation() {
  stop?.();
  stop = null;
}

const canPass = () => linkAvailable();
const direct = (path) =>
  location.protocol === "file:" ? "./专业工作室.html#" + path : "../studio/index.html#" + path;
const action = (id, label, kind = "outline") =>
  `<button id="${id}" class="${kind}" type="button">${label}</button>`;
function destination() {
  return `<div class="btns">
 ${action("keepLesson", "保存到本机", canPass() ? "outline" : "primary")}
 ${canPass() ? action("sendLesson", "带到工作室 ↗", "primary") : ""}
 </div><div id="relayStatus" class="notice" role="status" hidden></div>
 <p class="fine" id="carryTip"></p>`;
}
function choices(preferred) {
  return Object.entries(majors)
    .map(
      ([key, label]) =>
        `<option value="${key}" ${preferred === key ? "selected" : ""}>${label}</option>`,
    )
    .join("");
}
function dispatch(dispose = () => {}) {
  const phase = $("relayStatus");
  let cancel = null,
    data = null;
  const info = (msg, bad = false) => {
    phase.textContent = msg;
    phase.hidden = !msg;
    phase.classList.toggle("alert", bad);
  };
  stop = () => {
    cancel?.();
    data = null;
    dispose();
  };
  $("keepLesson").onclick = () => data?.download();
  const send = $("sendLesson");
  if (send)
    send.onclick = () => {
      if (!data || send.disabled) return;
      cancel?.();
      send.disabled = true;
      info("已请求打开工作室，原课件会留在这里。如果浏览器拦住了新页面，也可先保存到本机。");
      try {
        cancel = passToStudio(data.path, data.payload, (result) => {
          send.disabled = false;
          if (result === "ok") info("工作室已经收到，请切到新页面核对。原课件仍然在这里。");
          else info("两个页面还没连上。请点「保存到本机」，再在工作室里打开。", true);
        });
      } catch (e) {
        info(e.message, true);
        send.disabled = false;
      }
    };
  return (entry, tip = "") => {
    cancel?.();
    cancel = null;
    data = entry;
    info("");
    $("keepLesson").disabled = !entry;
    if (send) send.disabled = !entry;
    const hint = $("carryTip");
    hint.textContent = entry
      ? (canPass() ? "仅在本机两个页面间传递。" : "离线或无法联动时，先保存文件。") + tip + " "
      : tip;
    if (entry) {
      const link = document.createElement("a");
      link.href = direct(entry.path);
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = "单独打开工作室 ↗";
      hint.append(link);
    }
  };
}
const fieldText = (value) =>
  protect(plain(String(value || "")))
    .replace(/\s+/g, " ")
    .trim();
function field(value) {
  let x = String(value)
    .replace(/[\t\r\n]+/g, " ")
    .trim();
  if (/^[=+\-@#]/.test(x)) x = "'" + x;
  return x.includes('"') ? '"' + x.replaceAll('"', '""') + '"' : x;
}
export function courseCards(entries) {
  return entries.flatMap((e) => {
    if (
      !e.usable ||
      !e.brief ||
      e.brief.includes("可用正文较少") ||
      e.title === "请核对原页" ||
      !/\p{L}/u.test(e.brief)
    )
      return [];
    const qa = quiz(e),
      subject = fieldText(qa.question),
      answer = fieldText(qa.answer);
    const question = `第 ${e.p.n} 页${e.needs ? "（待核对）" : ""}　${subject}`;
    if (!subject || !answer || question.length > 210 || answer.length > 400) return [];
    return [
      {
        n: e.p.n,
        star: e.p.star,
        grade: e.p.grade,
        check: e.needs,
        row: [question, answer, e.p.grade === 1 ? "已记住" : e.p.grade === -1 ? "还要练" : "未练习"],
      },
    ];
  });
}
export function cardFile(cards) {
  return (
    "\uFEFF" +
    [["问题", "参考要点", "自评"], ...cards].map((r) => r.map(field).join("\t")).join("\r\n") +
    "\r\n"
  );
}
export function lessonPicture(job, modal) {
  const n = job.at;
  modal(
    "pagePractice",
    "第 " + n + " 页 · 拿这页练习",
    `
   <div class="practiceLayout">
    <div class="selectArea">
     <div class="practiceLead"><b>拖动框出要用的部分</b>${action(
       "wholePage",
       "用整页",
       "minor",
     )}</div>
     <div id="cropArea"><p class="fine">正在本机准备清晰原页…</p></div>
     <p class="fine" id="cropInfo" role="status">只会带走选区。重新拖动可以替换范围。</p>
    </div>
    <div>
     <label for="pictureUse">图上是什么？</label>
     <select id="pictureUse">
       <option value="graph">坐标图 · 点曲线读出数字</option>
       <option value="table">数字表 · 识别后逐行检查</option>
       <option value="slide">教学插图 · 盖住名称自测</option>
     </select>
     <label for="pictureTarget">要用在哪个练习？</label><select id="pictureTarget"></select>
     <div class="notice" id="pickHint"></div>
     <label class="practiceConsent"><input type="checkbox" id="safeSelection">确认所选内容可用于学习，不含个人信息或真实病历</label>
     ${destination()}
    </div>
   </div>`,
    true,
  );
  $("dialog").classList.add("practicePhoto");
  const use = $("pictureUse"),
    target = $("pictureTarget"),
    consent = $("safeSelection");
  const pref = preference(job);
  if (pref === "clinic") use.value = "slide";
  if (pref === "power") use.value = "table";
  let png = null,
    cleanup;
  const dispatchFile = dispatch(() => cleanup?.());
  function update() {
    const path = target.value,
      mode = use.value;
    const [name, detail] = imageTasks[path];
    const tip =
      mode === "slide"
        ? "保留要标注的区域，不要选入人名、学号或身份信息。"
        : mode === "graph"
        ? "保留两条坐标轴和刻度数字。横纵顺序为" + detail + "。先核对单位，估读会有误差。"
        : "只框印刷数字。列顺序为" + detail + "。跳过表头、单位与合计行，识别后请核对小数点。";
    $("pickHint").textContent = tip;
    if (!png || !consent.checked) {
      dispatchFile(
        null,
        png ? "确认选区后可以保存图片或在工作室练习。" : "请先在图上框选，或点「用整页」。",
      );
      return;
    }
    const instruction =
      mode === "slide"
        ? "打开教学图"
        : mode === "graph"
        ? "换成我的数据 → 图上取数"
        : "换成我的数据 → 截图读表";
    dispatchFile(
      {
        path,
        payload: { kind: mode, page: n, file: png, example: !!job.isExample },
        download: () => save(png.name, png),
      },
      "保存的 PNG 可在「" + name + " → " + instruction + "」里选择。",
    );
  }
  function targets() {
    const candidates = Object.keys(imageTasks).filter((k) => eligible(use.value, k));
    target.innerHTML = candidates
      .map((k) => `<option value="${k}">${majors[k.split("/")[0]]} · ${imageTasks[k][0]}</option>`)
      .join("");
    const match = candidates.find((k) => k.startsWith(pref + "/"));
    if (match) target.value = match;
    update();
  }
  use.oninput = targets;
  target.oninput = update;
  consent.oninput = update;
  targets();
  cleanup = installCrop(job.pdf, n, job.pages[n - 1].rot || 0, (file) => {
    png = file;
    consent.checked = false;
    consent.disabled = !file;
    update();
  });
}

const preference = (j) =>
  /^#(chem|pharm|clinic|power|space)$/.exec(location.hash)?.[1] || (j.isExample ? "space" : "chem");
export function lessonCards(job, modal) {
  const available = courseCards(job.book.entries),
    total = job.pdf.count;
  const block = 300;
  const pageFields = `<div class="courseRange">
 <label>起始页<input id="courseFirst" type="number" min="1" max="${total}" value="1" inputmode="numeric"></label>
 <label>结束页<input id="courseLast" type="number" min="1" max="${total}" value="${Math.min(
   block,
   total,
 )}" inputmode="numeric"></label>
 ${total > block ? action("courseNext", "下一组") : ""}</div>`;
  modal(
    "practiceDeck",
    "用课件做复习卡",
    `<p>按页提取原文，带上页码和自测标记。在工作室里可以翻卡、选答案、只练错题，也能保存 Excel。想带走一组题，点工作室里的「带走或打印」。</p>
 <div class="majorPair"><label>放在哪个专业<select id="cardSubject">${choices(
   preference(job),
 )}</select></label>
 <label>复习范围<select id="cardSource"><option value="all">有摘录的页</option><option value="focus">已标重点</option><option value="again">还要练的页</option></select></label></div>
 ${pageFields}
 <label class="practiceConsent"><input id="coursePending" type="checkbox">带上待核对页，题目前保留提示</label>
 <div class="notice" id="courseSummary" role="status"></div>
 <details class="coursePeek"><summary>预览问题和参考原文</summary><div id="courseCards"></div></details>
 <p class="fine">仅使用打开面板时已经读到的部分。每组最多 300 张。空白页、没有可用摘录的页会跳过。识别文字请对照原页核实，不要使用含真实病历或个人信息的资料。</p>${destination()}`,
  );
  const send = dispatch(),
    a = $("courseFirst"),
    b = $("courseLast");
  function update() {
    const from = Number(a.value),
      to = Number(b.value);
    const main = $("courseSummary"),
      deck = $("courseCards");
    deck.textContent = "";
    const disabled = (msg) => {
      main.textContent = msg;
      main.classList.add("alert");
      send(null);
    };
    if (!Number.isInteger(from) || !Number.isInteger(to) || from < 1 || from > to || to > total)
      return disabled("请填写 1 至 " + total + " 之间的页码，结束页不能早于起始页。");
    const mode = $("cardSource").value;
    const possible = available.filter(
      (e) =>
        from <= e.n &&
        e.n <= to &&
        (mode === "all" || (mode === "focus" && e.star) || (mode === "again" && e.grade === -1)),
    );
    const selected = possible.filter((e) => !e.check || $("coursePending").checked);
    const excluded = possible.length - selected.length;
    if (!selected.length)
      return disabled(
        excluded
          ? "这部分有 " + excluded + " 张需要核对。可先回到原页校订，或勾选「带上待核对页」。"
          : "当前范围没有合适的卡片，请换个范围或等课件读完后重新打开。",
      );
    if (selected.length > block)
      return disabled(
        "共 " + selected.length + " 张，每次最多带走 " + block + " 张。请缩小页码范围。",
      );
    const rows = selected.map((e) => e.row);
    main.classList.remove("alert");
    main.textContent = `第 ${from} 至 ${to} 页，共 ${rows.length} 张卡。${
      excluded ? "另有 " + excluded + " 张待核对，暂未加入。" : ""
    }`;
    deck.innerHTML = rows
      .map(([q, answer]) => `<div><b>${esc(q)}</b><p>${esc(answer)}</p></div>`)
      .join("");
    const subject = $("cardSubject").value;
    send(
      {
        path: subject + "/cards",
        payload: { kind: "cards", cards: rows },
        download: () =>
          save(
            `第${from}-${to}页-课件自测卡.tsv`,
            cardFile(rows),
            "text/tab-separated-values;charset=utf-8",
          ),
      },
      "下载的 TSV 在「我的笔记做卡 → 打开表格、文本或自测页」中选择。",
    );
  }
  for (const id of ["cardSubject", "cardSource", "courseFirst", "courseLast", "coursePending"])
    $(id).oninput = update;
  if ($("courseNext"))
    $("courseNext").onclick = () => {
      const range = Number(b.value);
      const first = Number.isSafeInteger(range) && range >= 1 && range < total ? range + 1 : 1;
      a.value = first;
      b.value = Math.min(first + block - 1, total);
      update();
    };
  update();
}
