import { clozeCards, keywords, wordHints } from "./cloze.js";
import { downloadPocket, makePocket } from "../studio/pocket.js";
import { protect, plain, quiz } from "../engine/notes.js";
import { el as $, esc, save } from "../engine/box.js";
import {
  imageTasks,
  majors,
  eligible,
  linkAvailable,
  passToStudio,
  safeInput,
} from "../engine/practice.js";
import { hosted } from "../engine/host.js";
import { installCrop } from "./practice-image.js";
import { csv } from "../studio/office.js";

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
 ${canPass() ? action("sendLesson", hosted ? "带到工作室" : "带到工作室 ↗", "primary") : ""}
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
      info(
        hosted
          ? "正在打开工作室…"
          : "已请求打开工作室，原课件会留在这里。如果浏览器拦住了新页面，也可先保存到本机。",
      );
      try {
        cancel = passToStudio(data.path, data.payload, (result) => {
          send.disabled = false;
          if (result === "ok")
            info(
              hosted
                ? "已带到工作室。可以随时切回来接着读。"
                : "工作室已经收到，请切到新页面核对。原课件仍然在这里。",
            );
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
      link.dataset.standalone = "true";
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
export function lessonCards(job, modal, asCloze = false) {
  // Freeze only the read pages for this dialog. OCR can still advance in the
  // background, and a file download should always correspond to the preview.
  const entries = job.book.entries.filter((e) => e.usable).map((e) => ({ ...e, p: { ...e.p } }));
  const available = courseCards(entries),
    total = job.pdf.count;
  // Page recall and cloze sometimes produce identical prompts. Keep the two
  // checklists independent, including when the student changes page ranges.
  const block = 300;
  const pageExclusions = new Set(),
    wordExclusions = new Set();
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
    `<div class="courseMode" role="group" aria-label="题目怎么出">
  ${action("byPage", "每页一题") + action("byWord", "关键词填空")}</div>
  <div id="wordPanel" hidden>
    <label>想背哪些词？<input type="text" id="blankTerms" placeholder="例如　混响时间、吸声系数" maxlength="540" autocomplete="off"></label>
    <div class="hintWords" id="hintWords"></div>
    <p class="fine">用逗号隔开，最多 16 个词。按原文找含这个词的句子，同一页每词最多一题。英文请核对大小写。</p>
  </div>
  <p id="perPage">保留课件页码和你的自测标记。展开预览，可以去掉不想练的题。</p>
  <div class="majorPair"><label>放在哪个专业<select id="cardSubject">${choices(
    preference(job),
  )}</select></label>
   <label>复习范围<select id="cardSource"><option value="all">已读的页</option><option value="focus">已标重点</option><option value="again">还要练的页</option></select></label></div>
   ${pageFields}
   <label class="practiceConsent"><input id="coursePending" type="checkbox">带上待核对页，题目前保留提示</label>
   <div class="notice" id="courseSummary" role="status"></div>
   <details class="coursePeek"><summary>预览、选题与参考原文</summary>
   <label class="practiceConsent"><input type="checkbox" id="selectDeck">选择当前筛出的全部题目</label>
   <div id="courseCards"></div></details>
   <div class="courseExport">${action("takePocket", "下载离线自测页", "primary")}
    <p class="fine">一个网页，只含所选题目和参考答案，不含课件原文件和自评。可翻卡、抽题、打印。若手机预览不能翻卡，请把文件交给专业工作室读取。</p></div>
   <p class="fine">只使用打开时已读到的内容，每组最多 300 张。请核对扫描页，并避开真实病历、个人信息等不适合放入题卡的内容。</p>${destination()}`,
  );
  const send = dispatch(),
    a = $("courseFirst"),
    b = $("courseLast"),
    deck = $("courseCards"),
    main = $("courseSummary");
  const markAll = $("selectDeck"),
    savePage = $("takePocket"),
    terms = $("blankTerms"),
    hints = $("hintWords");
  let cloze = asCloze,
    timer = 0,
    allowed = [];
  const active = () => $("courseCards") === deck;
  function disable(msg) {
    allowed = [];
    deck.replaceChildren();
    main.textContent = msg;
    main.classList.add("alert");
    savePage.disabled = true;
    markAll.checked = markAll.indeterminate = false;
    markAll.disabled = true;
    send(null);
  }
  function update() {
    clearTimeout(timer);
    if (!active()) return;
    const from = Number(a.value),
      to = Number(b.value);
    if (!Number.isInteger(from) || !Number.isInteger(to) || from < 1 || from > to || to > total)
      return disable("请填写 1 至 " + total + " 之间的页码，结束页不能早于起始页。");
    const mode = $("cardSource").value,
      any = $("coursePending").checked;
    const match = (x) =>
      from <= x.n &&
      x.n <= to &&
      (mode === "all" || (mode === "focus" && x.star) || (mode === "again" && x.grade === -1));
    let selected,
      excluded,
      other = "";
    if (cloze) {
      try {
        const which = keywords(terms.value);
        const got = clozeCards(
          entries.filter((e) => match(e.p)),
          which,
          any,
        );
        selected = got.data;
        excluded = got.hidden;
        if (got.absent.length) other = " 这些词没有成题　" + got.absent.join("、") + "。";
      } catch (e) {
        return disable(e.message);
      }
    } else {
      const possible = available.filter(match);
      selected = possible.filter((e) => !e.check || any);
      excluded = possible.length - selected.length;
    }
    if (!selected.length)
      return disable(
        excluded
          ? "这部分有 " + excluded + " 张需要核对。可先回到原页校订，或勾选「带上待核对页」。"
          : cloze
          ? "没找到合适的原句。试试课件中出现过的短词，或换个页码范围。单独的标题不出题。"
          : "当前范围没有合适的卡片，请换个范围或等课件读完后重新打开。",
      );
    if (selected.length > block) return disable("本组超过 300 张，请缩小页码范围或少选几个词。");
    const removed = cloze ? wordExclusions : pageExclusions;
    const rows = selected.map((e) => e.row);
    deck.innerHTML = rows
      .map(
        ([q, answer], i) =>
          `<div><label><input type="checkbox" data-deck="${i}" ${
            removed.has(q) ? "" : "checked"
          }><span><b>${esc(q)}</b><p>${esc(answer)}</p></span></label></div>`,
      )
      .join("");
    const inputs = Array.from(deck.querySelectorAll("input[data-deck]"));
    const subject = $("cardSubject").value;
    const sync = () => {
      allowed = rows.filter((row) => !removed.has(row[0]));
      markAll.disabled = false;
      markAll.checked = allowed.length === rows.length;
      markAll.indeterminate = allowed.length > 0 && !markAll.checked;
      main.classList.toggle("alert", !allowed.length);
      main.textContent = `第 ${from} 至 ${to} 页，共 ${rows.length} 张卡。${
        markAll.checked ? "" : "已选 " + allowed.length + " 张。"
      }${excluded ? "另有 " + excluded + " 张待核对，暂未加入。" : ""}${other}${
        allowed.length ? "" : "请在预览中勾选题目。"
      }`;
      savePage.disabled = !allowed.length;
      if (!allowed.length) {
        send(null);
        return;
      }
      const title = "第" + from + "-" + to + "页-" + (cloze ? "关键词填空" : "课件自测卡");
      const take = allowed;
      savePage.onclick = () => downloadPocket(makePocket(title, take));
      send(
        {
          path: subject + "/cards",
          payload: { kind: "cards", cards: take },
          download: () =>
            save(title + ".tsv", cardFile(take), "text/tab-separated-values;charset=utf-8"),
        },
        "下载的 TSV 在「我的笔记做卡 → 打开表格、文本或自测页」中选择。",
      );
    };
    inputs.forEach(
      (input, i) =>
        (input.onchange = () => {
          if (input.checked) removed.delete(rows[i][0]);
          else removed.add(rows[i][0]);
          sync();
        }),
    );
    markAll.onchange = () => {
      inputs.forEach((t, i) => {
        t.checked = markAll.checked;
        if (t.checked) removed.delete(rows[i][0]);
        else removed.add(rows[i][0]);
      });
      sync();
    };
    sync();
  }
  $("keepLesson").textContent = "保存为 TSV 表格";
  const hintTerms = wordHints(entries);
  hints.innerHTML = hintTerms
    .map((v, i) => `<button class="minor" type="button" data-word="${i}">${esc(v)}</button>`)
    .join("");
  function markWords() {
    const words = terms.value.split(/[，,、;；\n]/).map((x) => x.trim());
    hints
      .querySelectorAll("button")
      .forEach((q, i) => q.setAttribute("aria-pressed", String(words.includes(hintTerms[i]))));
    return words.filter(Boolean);
  }
  function mode(use) {
    cloze = use;
    $("wordPanel").hidden = !use;
    $("perPage").hidden = use;
    $("byPage").setAttribute("aria-pressed", String(!use));
    $("byWord").setAttribute("aria-pressed", String(use));
    if (use) markWords();
    update();
  }
  $("byPage").onclick = () => mode(false);
  $("byWord").onclick = () => mode(true);
  terms.oninput = () => {
    markWords();
    clearTimeout(timer);
    disable("正在查找原句…");
    timer = setTimeout(update, 220);
  };
  terms.onkeydown = (e) => {
    if (e.key === "Enter" && !e.isComposing) {
      e.preventDefault();
      update();
    }
  };
  hints.onclick = (e) => {
    const k = e.target.closest("[data-word]");
    if (!k) return;
    const word = hintTerms[+k.dataset.word],
      arr = markWords();
    terms.value = (arr.includes(word) ? arr.filter((t) => t !== word) : [...arr, word]).join("、");
    markWords();
    update();
  };
  for (const id of ["cardSubject", "cardSource", "courseFirst", "courseLast", "coursePending"])
    $(id).oninput = update;
  if ($("courseNext"))
    $("courseNext").onclick = () => {
      const last = Number(b.value);
      const first = Number.isSafeInteger(last) && last >= 1 && last < total ? last + 1 : 1;
      a.value = first;
      b.value = Math.min(first + block - 1, total);
      update();
    };
  mode(asCloze);
}

// A native PowerPoint table can travel as plain cells. Students preview
// the actual values, choose one table and explicitly initiate the handoff.
export async function lessonTable(job, modal) {
  const page = job.at;
  if (job.pdf.kind !== "pptx") return;
  const tables = await job.pdf.tables(page);
  if (job.closed || job.at !== page || !tables.length) return;
  const choose =
    tables.length > 1
      ? '<label class="slideTableLabel">选择表格<select id="whichSlideTable">' +
        tables
          .map(
            ({ rows, isSeries }, i) =>
              '<option value="' +
              i +
              '">' +
              (isSeries ? "散点图数据 " : "表格 ") +
              (i + 1) +
              " · " +
              rows.length +
              " 行</option>",
          )
          .join("") +
        "</select></label>"
      : "";
  modal(
    "tableLesson",
    "第 " + page + " 页 · 用表格练习",
    "<p>先核对表头、单位和合并单元格，再选练习。只会带走当前选中的表。</p>" +
      choose +
      '<div id="slideTablePreview"></div>' +
      destination() +
      '<div class="btns"><button class="minor" data-do="close">返回课件</button></div>',
    true,
  );
  const send = dispatch();
  const path = "chem/plot";
  function refresh(index) {
    const { rows, isSeries } = tables[index] || {};
    if (!rows) return;
    const payload = { kind: "cells", page, rows };
    const width = rows.reduce((max, r) => Math.max(max, r.length), 0);
    const sample = rows
      .slice(0, 7)
      .map(
        (row) =>
          "<tr>" +
          Array.from(
            { length: Math.min(width, 8) },
            (_, col) => "<td>" + esc((row[col] || "").slice(0, 96)) + "</td>",
          ).join("") +
          "</tr>",
      )
      .join("");
    $("slideTablePreview").innerHTML =
      (isSeries
        ? '<p class="notice">来自散点图保存在 PPTX 内的坐标。图表可能未同步更新，请先与原表核对。</p>'
        : "") +
      "<strong>" +
      rows.length +
      " 行 · " +
      width +
      ' 列</strong><div class="slideGrid"><table><tbody>' +
      sample +
      '</tbody></table></div><p class="fine">预览最多 7 行、8 列。交接和导出保留整张表，空格不会自动补零。</p>';
    if (!safeInput(path, payload)) {
      send(null, "这张表需要至少两列，最多 4,000 行、90 列。请先在原软件中选取要分析的区域。");
      return;
    }
    send(
      {
        path,
        payload,
        download: () =>
          save(
            "课件第" + page + "页-表" + (index + 1) + ".csv",
            "\uFEFF" + csv(rows),
            "text/csv;charset=utf-8",
          ),
      },
      "保存得到 CSV。在工作室中核对列顺序和单位后再计算。",
    );
  }
  const selector = $("whichSlideTable");
  if (selector) selector.onchange = () => refresh(+selector.value);
  refresh(0);
}
