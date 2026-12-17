import { $, esc, button, neat, number, need, save } from "./base.js";
import { xlsx, dataType, loadTable, textRows, colIndex } from "./office.js";
import { extraFields } from "./lab-settings.js";
import { readPhoto } from "./photo.js";
import { readChart } from "./chart-input.js";
import { canTrace, estimated } from "./read-axis.js";
import { transpose, stack } from "./reshape.js";
import { moveCell } from "./rowkeys.js";
import { planUnits, unitOf, unitPreview } from "./units.js";
import {
  overlayLabels,
  pairUnitIssue,
  firstData,
  tableHeaders,
  repeatHeaders,
  recommendedAxes,
  suggestMapping,
} from "./sheet-guess.js";
const maxManual = 90;
const fullHint =
  "从 Excel 选中两列或多列，按 Ctrl + C，点这里再按 Ctrl + V。也可以直接输入，用空格分开数字，每组占一行。横排数据粘贴后可点「横竖互换」。";
const cleanInput = (s) => String(s ?? "").trim();
function exampleSheet(def, session) {
  const cols = def.columns(session.p);
  return [
    { name: "在这里填数", head: cols, rows: Array.from({ length: 10 }, () => cols.map(() => "")) },
    { name: "对照示例", head: cols, rows: session.originalRows.map((r) => [...r]) },
    {
      name: "怎么填",
      head: ["步骤", "说明"],
      widths: [18, 76],
      rows: [
        ["1　读表头", "第一张表是空表，保留首行表头，从下一行开始填自己的记录。第二张表只供参考。"],
        ["2　核对单位", cols.join("　·　")],
        ["3　逐行填写", def.inputHelp],
        ["4　存好文件", "直接保存成 .xlsx 文件。回到工具点「换成我的数据」，打开保存的文件。"],
        [
          "5　先核对",
          "查看导入后的列顺序、单位、第一行和最后一行。只读单元格中的数值，不重算 Excel 公式。",
        ],
      ],
    },
  ];
}
export async function saveTemplate(d, s) {
  save(d.title + "-填写模板.xlsx", await xlsx(exampleSheet(d, s)), dataType);
}
export function editGrid(ctx, incoming = null) {
  const { def: d, session: s, modal, close, update, chooseFile, notice } = ctx;
  // A suspended form still belongs to its original lesson. Avoid letting a
  // late spreadsheet read redraw a different, newly opened table.
  let content;
  const active = () => ctx.current(s) && content?.isConnected && ctx.dialogIs("sheet");
  const originalFields = d.columns(s.p);
  const extras = extraFields(d, s);
  let fields = originalFields,
    axisDraft = null,
    useDraft = false,
    bookReceipt = 0;
  let hinted = false;
  const viaTable = incoming?.kind === "worksheet";
  let demo = !!(viaTable && incoming.demo);
  const sampleAxes =
    (d.id === "plot" && s.p.x === "横轴 X" && s.p.y === "纵轴 Y" && !s.p.xu && !s.p.yu) ||
    (d.id === "overlay" && s.p.lhs === "A 组" && s.p.rhs === "B 组" && !s.p.yu);
  const projected = () => ({
    ...s.p,
    ...(batch && useDraft && axisDraft ? axisDraft : {}),
    ...extras?.values(),
  });
  function setHeaders(prefer) {
    axisDraft =
      d.id === "overlay"
        ? overlayLabels(headers, mapping)
        : d.id === "plot"
        ? recommendedAxes(headers, mapping)
        : null;
    useDraft = !!(axisDraft && prefer);
    fields = useDraft ? d.columns({ ...s.p, ...axisDraft }) : originalFields;
    resetMapping();
  }
  let headers = [],
    assumed = {},
    converted = false;
  const changes = () => {
    const plan = planUnits(headers, mapping, fields, assumed, d.id);
    if (d.id === "overlay") {
      const issue = pairUnitIssue(headers, mapping);
      if (issue) plan.reasons.unshift(issue);
      else {
        const ua = unitOf(headers[mapping[1]]),
          ub = unitOf(headers[mapping[2]]);
        if (ua && ub && ua.name !== ub.name && !unitOf(fields[1]))
          plan.reasons.unshift(
            "两组单位不一致。请勾选按表头给图命名，或先在「改组名和单位」里选好共同单位。",
          );
      }
    }
    return plan;
  };
  function resetMapping() {
    assumed = {};
    converted = false;
  }
  function problem() {
    const { pending, reasons } = changes();
    if (new Set(mapping).size !== fields.length) return "不能选两次同一列，请分别对应横纵数据。";
    return (
      reasons[0] ||
      (!converted && pending.length ? "请先点「按本题单位换算」，或选择与本题同单位的列。" : "")
    );
  }
  let endRow = 0,
    original = null,
    shape = "original";
  let rows = s.rows.map((r) => r.map(String)),
    origin = s.origin,
    mark = s.origin,
    stage = "grid",
    paste = "",
    warning = "",
    batch = null,
    names = [],
    mapping = [],
    skip = 0,
    wbook = null,
    index = 0,
    modified = false;
  const cap = d.cap || 10000;
  const example = s.originalRows;
  const sampleRow = fields
    .map((name, i) => `<span><b>${esc(name)}</b><strong>${esc(example[0][i])}</strong></span>`)
    .join("");
  const note = (s, important = false) => `<div class="notice ${important ? "amber" : ""}">${s}</div>`;
  const rawButton = (v, title) => button(v, title, stage === v ? "tab on" : "tab");
  const info = () =>
    `<div class="plainHelp"><b>先看一行应该怎么填</b><div class="rowSample">${sampleRow}</div><p>${esc(
      d.inputHelp,
    )}</p></div>`;
  function message(s) {
    const e = $("sheetWarning");
    if (e) {
      e.textContent = s;
      e.hidden = !s;
      if (s) e.scrollIntoView({ block: "nearest" });
    }
  }
  function useRows() {
    if (batch) {
      const selected = batch.slice(skip, endRow).map((r) => mapping.map((j) => cleanInput(r[j])));
      if (converted)
        for (const change of changes().pending) {
          for (const r of selected) r[change.i] = change.convert(r[change.i]);
        }
      return selected;
    }
    return rows;
  }
  function validate() {
    const raw = useRows();
    const data = [],
      omitted = [];
    need(raw.length <= cap, "最多可用 " + cap + " 行，请先截取一个实验。");
    for (const [i, row] of raw.entries()) {
      if (row.every((v) => !cleanInput(v))) {
        if (batch)
          throw Error("表格第 " + (skip + i + 1) + " 行所选列都为空，请检查列选择或移除该行。");
        omitted.push(i);
        continue;
      }
      const nums = row.map((value, j) => {
        const v = number(value);
        need(
          Number.isFinite(v) && Math.abs(v) <= 1e12,
          (batch ? "表格第 " + (skip + i + 1) : "第 " + (i + 1)) +
            " 行「" +
            fields[j] +
            "」" +
            (!cleanInput(value)
              ? "没有填写。"
              : "请只填有效数字，如 " + example[0][j] + "。不要写单位。"),
        );
        return v;
      });
      data.push(nums);
    }
    need(data.length > 0, "还没填数据。可以先用右下角的示例练一次。");
    const check = d.calc({ ...s, p: projected(), rows: data });
    need(check?.metrics, "输入暂时不能计算，请检查表头和数字。");
    return data;
  }
  function grid() {
    const many = rows.length > maxManual;
    const sample = mark === "sample" || mark === "adjusted" || mark === "estimatedDemo";
    return `<div class="spread"><span class="hint">${
      many
        ? "共 " + rows.length + " 行，预览前 8 行和最后一行。批量修改请在原表中进行。"
        : "回车到下一格，整行留空会跳过。"
    }</span>
   ${button("wipe", "清空填我的", "quiet warn", "trash")}</div>
   ${sample ? note("当前表格含演示数字。用自己的记录时先点「清空填我的」。", true) : ""}
   <div class="manual scrollTable"><table><thead><tr><th>行</th>${fields
     .map((v) => "<th>" + esc(v) + "</th>")
     .join("")}<th></th></tr></thead><tbody>
   ${rows
     .map((r, i) =>
       many && i > 7 && i !== rows.length - 1
         ? ""
         : `<tr><td>${i + 1}</td>${fields
             .map(
               (h, j) =>
                 `<td><input aria-label="第 ${i + 1} 行 ${esc(
                   h,
                 )}" data-r="${i}" data-c="${j}" inputmode="decimal" value="${esc(
                   r[j] ?? "",
                 )}" maxlength="42" ${many ? "readonly" : ""}></td>`,
             )
             .join("")}<td>${
             many
               ? ""
               : button(
                   "removeRow",
                   "",
                   "iconText",
                   "minus",
                   'aria-label="删除第 ' + (i + 1) + ' 行" data-i="' + i + '"',
                 )
           }</td></tr>`,
     )
     .join("")}
   </tbody></table></div>
   ${many || rows.length >= maxManual ? "" : button("row", "增加一行", "quiet", "plus")}
   <div class="hint">超过 90 行时请使用粘贴或打开文件。</div>`;
  }
  function mapped() {
    if (!batch) return "";
    const plan = changes(),
      examples = useRows(),
      slice = examples.length <= 6 ? examples : [...examples.slice(0, 4), examples.at(-1)];
    const opts = names.map((h, i) => `<option value="${i}">${esc(h)}</option>`).join("");
    return `<div class="spread tableTools"><h3>核对每一列</h3><div class="actions">
   ${shape !== "original" ? button("undoShape", "回到原表", "quiet", "undo") : ""}
   ${
     shape !== "stack" && batch.length <= 90
       ? button("transpose", shape === "rotate" ? "转回原表" : "横竖互换", "outline", "swap")
       : ""
   }
   ${
     d.id === "repeat" && shape !== "stack" && names.length >= 3
       ? button("stack", "展开多列重复值", "outline", "grid")
       : ""
   }</div></div>
   ${
     shape === "stack"
       ? '<div class="notice">首列是组别，后面每个数各占一行。请再看一眼展开后的数字。</div>'
       : ""
   }
   ${shape === "rotate" ? '<p class="hint">已按横排数据转成竖表，下方行号按转换后的表计算。</p>' : ""}
   <div class="mapCols">${fields
     .map((h, i) => `<label>${esc(h)} 对应<select data-col="${i}">${opts}</select></label>`)
     .join("")}
   <label>开始行<input type="number" id="firstRow" inputmode="numeric" min="1" max="${
     batch.length
   }" value="${skip + 1}"></label>
   <label>结束行<input type="number" id="lastRow" inputmode="numeric" min="${skip + 1}" max="${
     batch.length
   }" value="${endRow}"></label></div>
   ${hinted ? '<p class="hint matchedCols">已按表头预选列，请核对顺序。选错了可以直接改。</p>' : ""}
   ${
     axisDraft
       ? `<label class="remember acceptAxes"><input type="checkbox" id="sourceAxes" ${
           useDraft ? "checked" : ""
         }>按表头给图命名　${esc(d.columns({ ...s.p, ...axisDraft }).join(" × "))}</label>`
       : ""
   }
   <p class="hint" id="sampleRows">共 ${examples.length} 行。${
     examples.length <= 6 ? "已全部显示。" : "显示前四行和末行。"
   } ${
     converted
       ? "当前显示换算结果。"
       : plan.pending.length || plan.reasons.length
       ? "当前仍是原表数值。"
       : "按本题表头读取，数字未更改。"
   }</p>
   ${unitPreview(plan, batch[skip], converted, batch.slice(skip, Math.min(skip + 6, endRow)))}
   <div class="scrollTable" id="mappedValues"><table><thead><tr><th>行</th>${fields
     .map(
       (t, i) =>
         "<th>" +
         esc(
           !converted && (plan.pending.length || plan.reasons.length)
             ? headers[mapping[i]] || names[mapping[i]]
             : t,
         ) +
         "</th>",
     )
     .join("")}</tr></thead><tbody>${slice
     .map(
       (row, i) =>
         "<tr><td>" +
         (i === 4 && examples.length > 6 ? endRow : skip + i + 1) +
         "</td>" +
         row.map((c) => "<td>" + esc(c.slice(0, 60) || "空") + "</td>").join("") +
         "</tr>",
     )
     .join("")}</tbody></table></div>
   <label class="remember"><input type="checkbox" id="unitsOK" ${
     problem() ? "disabled" : ""
   }>已核对列顺序和单位。取数区不要含合计、备注和其他组。</label>`;
  }
  function commitImage(data, kind = "photo", detail = "") {
    need(data.length > 0, "还没有填写数字。");
    const picked = { ...s.p, ...extras?.values() };
    const check = d.calc({ ...s, p: picked, rows: data });
    need(check?.metrics, "请检查数字。");
    ctx.checkpoint?.();
    s.p = picked;
    s.origin =
      JSON.stringify(data) === JSON.stringify(example)
        ? estimated(kind)
          ? "estimatedDemo"
          : "sample"
        : kind;
    s.rows = data;
    s.chartDetail = detail;
    s.unitNotes = "";
    close();
    update(true);
    ctx.focusTo("figure");
    notice(
      estimated(kind)
        ? "已按 " + data.length + " 个点计算，结果标记为图上估读。"
        : "已按核对后的 " + data.length + " 行数据更新。",
    );
  }
  function photo(start) {
    readPhoto(
      ctx,
      fields,
      layout,
      (data) =>
        commitImage(data, incoming?.example && start === incoming?.file ? "adjusted" : "photo"),
      start,
    );
  }
  function layout() {
    let body =
      (viaTable
        ? `<div class="fromSheet"><div><b>${esc(d.short)}</b>　${
            demo ? "课堂示例" : "核对后再计算"
          }</div>${button("backToIntake", "换项分析", "quiet", "back")}</div>`
        : "") +
      info() +
      `<div class="subtabs">${
        rawButton("grid", "逐行填写") +
        rawButton("paste", "从表格粘贴") +
        rawButton("file", "打开文件") +
        button("photoGrid", "截图读表", "tab scanTab", "photo") +
        (canTrace(d) ? button("tracePlot", "图上取数", "tab scanTab", "chart") : "")
      }</div>`;
    if (stage === "grid") body += grid();
    else if (stage === "paste")
      body +=
        `<label class="stack">粘贴整块数据<textarea id="rawPaste" rows="${
          batch ? 3 : 6
        }" placeholder="${fullHint}">${esc(paste)}</textarea></label><div class="actions">${button(
          "parse",
          "检查粘贴的内容",
          "outline",
          "check",
        )}</div>` + mapped();
    else
      body += `<p class="hint">选老师给的表格，或先下载模板。支持 .xlsx、CSV、TXT 和 TSV，最多 8 MB。只读取保存过的值，不运行宏或公式。</p><div class="actions">${
        button("pickData", wbook ? "重新选择" : "选择表格", "outline", "up") +
        button("blankXlsx", "下载填写模板", "quiet", "down")
      }</div>
   ${
     wbook
       ? `<label class="stack">工作表<select id="sheetName">${wbook
           .map(
             (a, i) =>
               `<option value="${i}" ${i === index ? "selected" : ""}>${esc(a.name)}</option>`,
           )
           .join("")}</select></label>`
       : ""
   }${mapped()}`;
    if (extras && (stage === "grid" || batch)) body += extras.render();
    body += `<div class="notice amber" id="sheetWarning" role="alert" ${
      warning ? "" : "hidden"
    }>${esc(warning)}</div>
   <div class="dlgFoot">${
     button("exampleGrid", "重新填入示例", "quiet", "undo") +
     button("applyData", "用这组数据计算", "primary", "check")
   }</div>`;
    modal("sheet", "换成我的数据", body, "roomy");
    content = $("dialogScroll");
    $("dialog")
      .querySelectorAll("[data-col]")
      .forEach((el, j) => (el.value = mapping[j]));
    const dlg = $("dialog");
    for (const t of dlg.querySelectorAll("input[data-r]"))
      t.onkeydown = (e) => moveCell(e, dlg, fields.length);
    dlg.oninput = (e) => {
      const t = e.target;
      extras?.set(t);
      if (t.hasAttribute("data-r")) {
        rows[+t.dataset.r][+t.dataset.c] = t.value;
        modified = true;
        message("");
      }
      if (t.id === "rawPaste") {
        paste = t.value;
        modified = true;
        demo = false;
        if (batch) {
          batch = null;
          setHeaders(false);
          const start = t.selectionStart;
          layout();
          $("rawPaste").focus();
          $("rawPaste").setSelectionRange(start, start);
        }
      }
    };
    dlg.onchange = async (e) => {
      const t = e.target;
      extras?.set(t);
      try {
        if (t.hasAttribute("data-source-unit")) {
          assumed[+t.dataset.sourceUnit] = t.value;
          converted = false;
          layout();
          ($("alignUnits") || $("sampleRows"))?.scrollIntoView({ block: "nearest" });
        }
        if (t.id === "sourceAxes") {
          setHeaders(t.checked);
          layout();
          $("sourceAxes")?.focus({ preventScroll: true });
        }
        if (t.hasAttribute("data-col")) {
          mapping[+t.dataset.col] = +t.value;
          const was = useDraft || (!axisDraft && sampleAxes);
          setHeaders(was);
          hinted = false;
          warning = "";
          layout();
        }
        if (t.id === "firstRow" || t.id === "lastRow") {
          converted = false;
          const v = Math.max(1, Math.min(batch.length, Math.floor(Number(t.value) || 1)));
          if (t.id === "firstRow") {
            skip = v - 1;
            endRow = Math.max(endRow, v);
          } else {
            endRow = Math.max(skip + 1, v);
          }
          warning = "";
          layout();
        }
        if (t.id === "sheetName") {
          index = +t.value;
          const receipt = ++bookReceipt;
          batch = null;
          setHeaders(false);
          layout();
          const data = await wbook[index].rows();
          if (receipt === bookReceipt && stage === "file") prepare(data);
        }
      } catch (e) {
        if (!active()) return;
        warning = e.message;
        layout();
      }
    };
    dlg.onpaste = (e) => {
      const image = [...(e.clipboardData?.files || [])].find((f) => f.type.startsWith("image/"));
      if (image) {
        e.preventDefault();
        photo(image);
        return;
      }
      if (!e.target.hasAttribute("data-r")) return;
      const t = e.clipboardData?.getData("text/plain") || "";
      if (/\n|\t/.test(t)) {
        e.preventDefault();
        paste = t;
        demo = false;
        stage = "paste";
        try {
          prepare(textRows(paste));
        } catch (err) {
          warning = err.message;
          layout();
        }
      }
    };
    ctx.setHandler(async (action, el) => {
      try {
        warning = "";
        if (action === "backToIntake" && viaTable) {
          if (original && (stage === "file" || stage === "paste") && batch)
            return ctx.openTableStart({
              major: ctx.track.id,
              data: original,
              paste,
              workbook: stage === "file" ? wbook : null,
              index,
              demo,
            });
          return ctx.openTableStart({ major: ctx.track.id, paste: stage === "paste" ? paste : "" });
        }
        if (action === "alignOn" || action === "alignOff") {
          need(!changes().reasons.length, problem());
          converted = action === "alignOn";
          layout();
          $("alignUnits")?.scrollIntoView({ block: "start" });
          return;
        }
        if (action === "photoGrid") return photo();
        if (action === "tracePlot" && canTrace(d)) return readChart(ctx, fields, layout, commitImage);
        if (action === "transpose")
          return shape === "rotate" ? prepare(original) : prepare(transpose(batch), "rotate");
        if (action === "undoShape") return prepare(original);
        if (action === "stack") {
          const head = repeatHeaders(headers, names.length);
          return prepare(stack(batch, skip, endRow), "stack", head);
        }
        if (["paste", "file", "grid"].includes(action)) {
          batch = null;
          bookReceipt++;
          setHeaders(false);
          stage = action;
          if (stage === "file" && wbook) prepare(await wbook[index].rows());
          else layout();
          if (stage === "paste") $("rawPaste").focus();
        } else if (action === "exampleGrid") {
          rows = example.map((r) => r.map(String));
          batch = null;
          stage = "grid";
          origin = mark = "sample";
          modified = false;
          layout();
        } else if (action === "wipe") {
          rows = Array.from({ length: Math.max(4, Math.min(10, example.length)) }, () =>
            fields.map(() => ""),
          );
          mark = origin = "entered";
          modified = true;
          layout();
          $("dialog").querySelector("[data-r]")?.focus();
        } else if (action === "row") {
          rows.push(fields.map(() => ""));
          layout();
          const t = $("dialog").querySelector('[data-r="' + (rows.length - 1) + '"]');
          t?.focus();
          t?.scrollIntoView({ block: "nearest" });
        } else if (action === "removeRow") {
          rows.splice(+el.dataset.i, 1);
          if (!rows.length) rows.push(fields.map(() => ""));
          modified = true;
          layout();
        } else if (action === "parse") {
          prepare(textRows(paste));
        } else if (action === "pickData") {
          chooseFile(".xlsx,.csv,.tsv,.txt", async (file) => {
            try {
              const receipt = ++bookReceipt;
              const next = await loadTable(file);
              if (receipt !== bookReceipt || stage !== "file" || !active()) return;
              demo = false;
              wbook = next;
              index = Math.max(
                0,
                wbook.findIndex((x) => x.name === "输入数据"),
              );
              batch = null;
              setHeaders(false);
              layout();
              const picked = await wbook[index].rows();
              if (receipt === bookReceipt && stage === "file") prepare(picked);
            } catch (err) {
              if (active()) {
                warning = err.message;
                layout();
              }
            }
          });
        } else if (action === "blankXlsx") await saveTemplate(d, s);
        else if (action === "applyData") {
          if (stage === "paste" && !batch) {
            prepare(textRows(paste));
            return;
          }
          if (stage !== "grid") need(batch, "请打开一份数据表，或选择「逐行填写」。");
          if (batch) need(!problem(), problem());
          if (batch) need($("unitsOK").checked, "确认读数顺序和单位无误后，勾选表格下的确认框。");
          const data = validate();
          ctx.checkpoint?.();
          s.p = projected();
          s.origin = batch
            ? demo
              ? "sample"
              : "imported"
            : modified
            ? estimated(mark)
              ? mark
              : ["sample", "adjusted"].includes(mark)
              ? "adjusted"
              : "entered"
            : origin;
          if (JSON.stringify(data) === JSON.stringify(example)) s.origin = "sample";
          s.rows = data;
          if (!estimated(s.origin)) s.chartDetail = "";
          if (batch)
            s.unitNotes = converted
              ? changes()
                  .pending.map((x) => x.note)
                  .join("，")
              : "";
          else if (modified || s.origin === "sample") s.unitNotes = "";
          close();
          update(true);
          ctx.focusTo("figure");
          notice("已重新计算 " + data.length + " 行数据，可查看图和过程。");
        }
      } catch (e) {
        if (active()) message(e.message);
      }
    });
  }
  function prepare(data, kind = "original", suppliedHead = null) {
    if (!active()) return;
    need(data.length > 0, "表中没有数据，请换一张工作表。");
    const n = Math.max(...data.map((a) => a.length));
    need(
      n >= fields.length && n <= 90,
      "需要 " + fields.length + " 至 90 列。请检查粘贴的数据范围。",
    );
    if (kind === "original") original = data;
    shape = kind;
    endRow = data.length;
    skip = firstData(data);
    const head = suppliedHead || tableHeaders(data, skip);
    headers = head;
    resetMapping();
    names = Array.from(
      { length: n },
      (_, j) => colIndex(j) + " 列" + (head[j] ? " · " + neat(head[j], 27) : ""),
    );
    const guess = suggestMapping(d.id, head, originalFields);
    hinted = !!guess;
    mapping = guess || originalFields.map((v, j) => j);
    batch = data;
    setHeaders(sampleAxes);
    warning = "";
    layout();
    $("sampleRows")?.scrollIntoView({ block: "center" });
  }
  if (incoming?.kind === "graph" && canTrace(d))
    return readChart(ctx, fields, layout, commitImage, incoming);
  if (incoming?.kind === "table") return photo(incoming.file);
  if (viaTable) {
    paste = incoming.paste || "";
    wbook = incoming.workbook;
    index = incoming.index;
    stage = wbook ? "file" : "paste";
    layout();
    prepare(incoming.data);
    return;
  }
  layout();
}
