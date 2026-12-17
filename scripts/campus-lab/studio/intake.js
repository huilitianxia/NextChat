import { $, button, esc, icon, neat, need } from "./base.js";
import { colIndex, csv, loadTable, textRows } from "./office.js";
import { adviseTable, firstData, tableHeaders, tableIdeas, feasibleSignal } from "./sheet-guess.js";

export const tableMajors = ["chem", "pharm", "power"];
const examples = {
  chem: "序号\t绝对蒸气压 (Pa)\t温度 (℃)\n1\t3150\t25\n2\t5570\t35\n3\t9550\t45\n4\t15700\t55",
  pharm:
    "时间 (min)\t浓度 (mg/L)\n0\t0\n30\t5.4\n60\t8.2\n120\t6.5\n180\t4.8\n240\t3.6\n360\t2.1\n480\t1.15",
  power:
    "时间 (ms)\t通道 1 (V)\t通道 2 (V)\n" +
    Array.from({ length: 121 }, (_, i) =>
      [
        i / 20,
        Math.sin((i * Math.PI) / 10).toFixed(6),
        Math.sin((i * Math.PI) / 10 - Math.PI / 4).toFixed(6),
      ].join("\t"),
    ).join("\n"),
};
const actions = () =>
  '<div class="actions">' +
  button("inspectRows", "看这张表能做什么", "primary", "search") +
  button("pickWorkbook", "打开表格", "outline", "up") +
  button("intakeSample", "先用示例", "quiet", "sample") +
  "</div>";

export function tableStart(ctx, tracks, onSelect, prior) {
  let major = prior?.major || (tableMajors.includes(ctx.track.id) ? ctx.track.id : "chem"),
    data = prior?.data || null,
    workbook = prior?.workbook || null,
    index = prior?.index || 0,
    paste = prior?.paste || "",
    demo = !!prior?.demo,
    ticket = 0,
    inputFile = prior?.incomingFile || null,
    advice = null,
    automatic = !!inputFile || !!prior?.fromPage;
  const profile = window.frameElement?.dataset.modelPriority?.split(" ") || [];
  const likely = tableMajors.find((id) => profile.includes(id)) || major;
  const here = () => ctx.current(ctx.session) && ctx.dialogIs("intake");
  const subject = () => tracks.find((t) => t.id === major);
  function read(rows) {
    need(rows?.length, "这张表是空的，请换到有数据的工作表。");
    const count = rows.reduce((n, r) => Math.max(n, r.length), 0);
    need(count >= 2 && count <= 90, "需要 2 到 90 列。请复制至少两列，或改选有数据的工作表。");
    data = rows;
    advice = automatic ? adviseTable(tracks, rows, likely) : null;
    if (advice) major = advice.major;
  }
  function view() {
    const route = subject();
    const headline = `<label class="stack sheetMajor">所学专业<select id="intakeMajor">${tableMajors
      .map(
        (key) =>
          `<option value="${key}" ${major === key ? "selected" : ""}>${esc(
            tracks.find((t) => t.id === key).title,
          )}</option>`,
      )
      .join("")}</select></label>`;
    const file = workbook
      ? `<label class="stack">选择工作表<select id="intakeTab">${workbook
          .map(
            (t, n) => `<option value="${n}" ${n === index ? "selected" : ""}>${esc(t.name)}</option>`,
          )
          .join("")}</select></label>`
      : "";
    let preview = "";
    if (data) {
      const k = firstData(data),
        headers = tableHeaders(data, k),
        width = data.reduce((m, r) => Math.max(m, r.length), 0);
      const tips = tableIdeas(route, data).filter((item) => !automatic || feasibleSignal(item, data));
      if (automatic && route.id === "power" && !tips.some((t) => t.id === "plot")) {
        tips.push({
          id: "plot",
          name: "挑两列画图",
          detail: "先看读数变化，核对列和单位。适合测量点较少或时间间隔不均匀的表格。",
        });
      }
      const explain =
        tips.some((q) => q.id === "curve") && tips.some((q) => q.id === "release")
          ? "时间和浓度都能用在这两类作业。要算 AUC 就选药时曲线，题目写了定时取样、补液就选溶出。"
          : tips.length && tips[0].id !== "plot"
          ? "根据表头给出了可能用得上的练习。先看作业要算什么，再点对应的项目。"
          : major === "power"
          ? "请按作业选择。时间加一路电压选频谱，时间加两路电压可选示波器。"
          : "仅凭表头还没法确定要算什么。可以先画图，或在下面手动选老师布置的任务。";
      const item = (q) =>
        `<button type="button" class="ideaItem" data-act="takeSheet" data-tool="${
          q.id
        }"><div><b>${esc(q.name)}</b><small>${esc(q.detail)}</small></div>${icon("next")}</button>`;
      const special = advice?.major === major && advice.special;
      const candidates = advice?.alternatives || [];
      const others = candidates.filter((candidate) => candidate.major !== major);
      const resume =
        inputFile &&
        workbook?.some((t) => t.name === "复算参数") &&
        workbook.some((t) => t.name === "输入数据");
      const quick = (action, name, info) =>
        `<button type="button" class="ideaItem autoChoice" data-act="${action}"><div><b>${esc(
          name,
        )}</b><small>${esc(info)}</small></div>${icon("next")}</button>`;
      const lead =
        (resume
          ? quick(
              "resumeInputs",
              "恢复本站 Excel",
              "找到了输入数据和复算参数。先预览原练习，确认后按当前公式重算。",
            )
          : "") +
        (special ? quick("useSignal", special.name, special.detail) : "") +
        (others.length
          ? `<div class="otherTracks"><span>这张表也可能用于</span>${others
              .map((opt) =>
                button(
                  "otherMajor",
                  opt.label + " · " + opt.choice,
                  "quiet",
                  "next",
                  'data-major="' + opt.major + '"',
                ),
              )
              .join("")}</div>`
          : "");
      const n = Math.min(width, 6);
      preview = `<div class="intakePreview">
      <div class="spread"><b>${demo ? "课堂示例 · " : ""}${width} 列 · ${data.length} 行</b>${button(
        "intakeBack",
        "换一张表",
        "quiet",
        "back",
      )}</div>
      <div class="scrollTable"><table><thead><tr>${Array.from(
        { length: n },
        (_, j) => "<th>" + colIndex(j) + "　" + esc(neat(headers[j], 24) || "未写表头") + "</th>",
      ).join("")}</tr></thead><tbody>
      ${data
        .slice(k, k + 3)
        .map(
          (row) =>
            "<tr>" +
            Array.from({ length: n }, (_, i) => "<td>" + esc(neat(row[i], 26)) + "</td>").join("") +
            "</tr>",
        )
        .join("")}
      </tbody></table></div>
      <small class="hint">预览前 ${Math.min(data.length - k, 3)} 行${
        width > 6 ? "、前六列" : ""
      }。下一步还可以改列、改行号和核对单位。</small></div>
      ${lead}
      <p id="ideaNote">${
        special ? "请按作业内容选择。只有表头相似时，仍需检查列顺序和单位。" : explain
      }</p>
      <div class="ideaList">${tips.map(item).join("")}</div>
      <div class="manualSheet"><label class="stack">按作业名称手动选<select id="manualTool">${route.list
        .filter((t) => t.columns)
        .map((d) => `<option value="${d.id}">${esc(d.short)}　·　${esc(d.title)}</option>`)
        .join("")}</select></label>${button("chooseSheet", "去核对", "outline", "next")}</div>
      <p class="hint">不会自动替换题里的数据。检查无误并点「用这组数据计算」才生效。</p>`;
    }
    const start = workbook
      ? data
        ? ""
        : `<p class="hint">选一张有数字的工作表，也可以换一个文件。</p>${button(
            "intakeBack",
            "重新选择",
            "outline",
            "back",
          )}`
      : data
      ? ""
      : `<p>从 Excel 或 WPS 复制表格，尽量带上列名和单位。也可以直接打开文件。</p>
        <label class="stack">在这里粘贴<textarea id="intakePaste" rows="5" maxlength="1500000" placeholder="${esc(
          examples[major].split("\n").slice(0, 4).join("\n"),
        )}">${esc(paste)}</textarea></label>
        ${actions()}<p class="hint">支持 8 MB 以内的 XLSX、CSV、TSV 和 TXT。本机按表头匹配，不运行表格宏。请使用课堂数据，不放真实病历或个人信息。</p>`;
    ctx.modal(
      "intake",
      data ? "你想用这张表做什么？" : "从一张表开始",
      `<div class="intakeWrap">
      ${headline}${file}${start}${preview}</div>`,
      "roomy",
    );
    $("intakeMajor").onchange = (e) => {
      ticket++;
      major = e.target.value;
      if (demo) {
        paste = examples[major];
        data = textRows(paste);
      }
      view();
    };
    if ($("intakePaste"))
      $("intakePaste").oninput = (e) => {
        paste = e.target.value;
        demo = false;
      };
    if ($("intakeTab"))
      $("intakeTab").onchange = (e) => {
        index = +e.target.value;
        showTab();
      };
    ctx.setHandler(async (k, b) => {
      if (k === "resumeInputs" && inputFile)
        return onSelect(null, null, { kind: "material", topic: "topics", file: inputFile });
      if (k === "useSignal" && advice?.special && data) {
        // Only the table the student previewed, never an unrelated first sheet.
        const selected = new File([csv(data)], "selected.csv", { type: "text/csv" });
        return onSelect(null, null, {
          kind: "material",
          topic: advice.special.topic,
          file: selected,
        });
      }
      if (k === "otherMajor" && data && tableMajors.includes(b.dataset.major)) {
        major = b.dataset.major;
        return view();
      }
      if (k === "pickWorkbook") {
        ctx.chooseFile(".xlsx,.csv,.tsv,.txt", async (f) => {
          const seq = ++ticket;
          const book = await loadTable(f);
          if (seq !== ticket || !here()) return;
          workbook = book;
          if (automatic) inputFile = f;
          paste = "";
          demo = false;
          data = null;
          index = Math.max(
            0,
            book.findIndex((t) => t.name === "输入数据"),
          );
          await showTab();
        });
      }
      if (k === "inspectRows" || k === "intakeSample") {
        ticket++;
        inputFile = null;
        demo = k === "intakeSample";
        if (demo) paste = examples[major];
        read(textRows(paste));
        view();
      }
      if (k === "intakeBack") {
        ticket++;
        inputFile = advice = null;
        workbook = null;
        index = 0;
        data = null;
        if (demo) paste = "";
        demo = false;
        view();
      }
      if (k === "takeSheet" || k === "chooseSheet") {
        const key = k === "takeSheet" ? b.dataset.tool : $("manualTool").value;
        const owner =
          key === "plot" && major === "power" ? tracks.find((t) => t.id === "chem") : route;
        const lesson = owner.list.find((d) => d.id === key && d.columns);
        need(lesson && data, "请先选要练的项目和有数据的表格。");
        const expected = lesson.columns(lesson.initial().p).length;
        need(
          data.some((r) => r.length >= expected),
          "这项练习需要至少 " + expected + " 列数据，请改选表格。",
        );
        onSelect(owner.id, lesson.id, {
          kind: "worksheet",
          major: owner.id,
          data,
          paste,
          workbook,
          index,
          demo,
        });
      }
    });
  }
  async function showTab() {
    const seq = ++ticket;
    data = null;
    view();
    try {
      const block = await workbook[index].rows();
      if (!here() || seq !== ticket) return;
      read(block);
      view();
    } catch (e) {
      if (here() && seq === ticket) ctx.notice(e.message, true);
    }
  }
  if (prior?.fromPage && data) read(data);
  view();
  if (inputFile) {
    ctx.notice("正在本机读取表头…");
    const seq = ++ticket;
    loadTable(inputFile)
      .then(async (book) => {
        if (!here() || seq !== ticket) return;
        workbook = book;
        index = Math.max(
          0,
          book.findIndex((t) => t.name === "输入数据"),
        );
        await showTab();
      })
      .catch((e) => {
        if (here() && seq === ticket) ctx.notice(e.message, true);
      });
  }
}
