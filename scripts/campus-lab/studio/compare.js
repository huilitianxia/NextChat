import { esc, fmt, need, button, tableHTML, valueOf } from "./base.js";
import { sweepHeader } from "./bench.js";
import { svg, txt, rect, line } from "./charts.js";
const subjects = new Set([
  "rate",
  "vapor",
  "vle",
  "pipe",
  "heat",
  "trays",
  "plot",
  "peak",
  "repeat",
  "curve",
  "standard",
  "effect",
  "release",
  "syslab",
  "filter",
  "scope",
  "spectrum",
  "sound",
]);
export const supportsComparison = (d) => subjects.has(d.id);
const hardKeys = new Set([
  "temperature",
  "pressureUnit",
  "Q",
  "form",
  "time",
  "unit",
  "units",
  "xu",
  "yu",
  "xunit",
  "yunit",
  "x",
  "y",
  "baseline",
  "base",
  "kind",
]);
function detail(d, s) {
  const controls = d.controls?.(s) || [];
  const data = controls.map((f) => {
    const val = s.p[f.key];
    const label =
      f.options?.find((v) => v[0] === val)?.[1] ??
      (typeof val === "boolean" ? (val ? "选中" : "关闭") : valueOf(val, f.unit));
    return [f.key, f.label, label];
  });
  if (d.id === "plot") {
    for (const [k, label] of [
      ["x", "横轴"],
      ["xu", "横轴单位"],
      ["y", "纵轴"],
      ["yu", "纵轴单位"],
    ])
      data.push([k, label, s.p[k] || "无"]);
  }
  return data;
}
function captureGraphic(d, r) {
  const block = document.createElement("template");
  block.innerHTML = r.viz;
  const list = block.content.querySelectorAll("svg.chart");
  const index = d.id === "filter" ? 1 : d.id === "heat" ? 1 : 0;
  const pic = list[index] || list[0];
  if (!pic) return "";
  pic.setAttribute("class", "plateArt");
  pic.removeAttribute("data-series");
  pic.querySelectorAll("g[data-act]").forEach((v) => v.removeAttribute("data-act"));
  return pic.outerHTML;
}
function plate(d, first, last) {
  const a = first.pic || (first.pic = captureGraphic(d, first.r)),
    b = captureGraphic(d, last);
  if (!a || !b) return "";
  const grid = d.id === "trays" ? "wide" : "default",
    height = grid === "wide" ? 504 : 314;
  const draw = (art, x) =>
    art.replace(
      "<svg ",
      `<svg x="${x}" y="49" width="495" height="${height}" preserveAspectRatio="xMidYMid meet" `,
    );
  return svg(
    1026,
    height + 91,
    rect(0, 0, 1026, height + 91, "#f8faf7", 14) +
      txt(19, 32, "A    之前记下的", 21, "#385974", "start", 650) +
      txt(532, 32, "B    当前结果", 21, "#135b4d", "start", 650) +
      line(513, 18, 513, height + 42, "#d6e3dc") +
      draw(a, 9) +
      draw(b, 522) +
      txt(
        513,
        height + 77,
        "图形独立缩放，请按各自刻度和下方数值比较。",
        16,
        "#547367",
        "middle",
        540,
      ),
    "前后两次的图面",
    "exportable",
  );
}
export function remember(d, s) {
  need(supportsComparison(d), "本题暂不支持数值对照。");
  const o = {
    ...d.initial(),
    p: { ...s.p },
    rows: s.rows?.map((v) => v.slice()) || [],
    origin: s.origin,
    chartDetail: s.chartDetail,
    unitNotes: s.unitNotes,
  };
  if (d.id === "trays") o.step = s.step;
  if (["syslab", "filter"].includes(d.id)) o.compare = s.compare?.map((r) => r.slice()) || null;
  return { s: o, r: d.calc(o), params: detail(d, o) };
}
function readout(value, unit) {
  return value == null
    ? "—"
    : typeof value === "number"
    ? fmt(value, 7) + (unit ? " " + unit : "")
    : String(value) + (unit ? " " + unit : "");
}
export function differences(d, s, r) {
  const first = s.baseline,
    from = first.s,
    was = first.r.metrics;
  const current = detail(d, s);
  const all = [...new Set(first.params.concat(current).map(([k]) => k))];
  const changed = [];
  for (const k of all) {
    const a = first.params.find((v) => v[0] === k),
      b = current.find((v) => v[0] === k);
    if ((a && b && from.p[k] === s.p[k]) || (!a && !b)) continue;
    changed.push([k, b?.[1] || a[1], a?.[2] ?? "—", b?.[2] ?? "—"]);
  }
  const dataChange = d.columns && JSON.stringify(from.rows) !== JSON.stringify(s.rows);
  if (dataChange)
    changed.push(["readings", "输入表", from.rows.length + " 行", s.rows.length + " 行（读数已变）"]);
  if (
    ["syslab", "filter"].includes(d.id) &&
    JSON.stringify(from.compare) !== JSON.stringify(s.compare)
  )
    changed.push([
      "readback",
      "回读表",
      (from.compare?.length || 0) + " 行",
      (s.compare?.length || 0) + " 行",
    ]);
  const guard =
    changed.some(([k]) => hardKeys.has(k) || (d.id === "vapor" && k === "pressure")) ||
    (d.id === "rate" && was[0][1] !== r.metrics[0][1]);
  const summary = r.metrics.map(([name, v, u]) => {
    const a = was.find((b) => b[0] === name),
      diff =
        a && typeof a[1] === "number" && typeof v === "number" && (a[2] || "") === (u || "") && !guard
          ? v - a[1]
          : null;
    return [
      name,
      a ? readout(a[1], a[2]) : "—",
      readout(v, u),
      diff == null ? "—" : (diff > 0 ? "+" : "") + readout(diff, u),
    ];
  });
  for (const [name, v, u] of was)
    if (!r.metrics.some((q) => q[0] === name)) summary.push([name, readout(v, u), "—", "—"]);
  const note = guard
    ? "单位、定义或选择的模型不同，只列原值。先统一口径再比较差值。"
    : !changed.length
    ? "现在 A 和 B 一样。试着只改一个条件，观察下表。"
    : changed.length === 1
    ? "这一轮只改变了「" + changed[0][1] + "」。请同时检查原题条件和数据。"
    : "有 " + changed.length + " 项输入变化，不能把差异都归因于单个条件。";
  const tables = [
    { name: "前后对照", head: ["项目", "之前 A", "当前 B", "B − A"], rows: summary },
    {
      name: "变化条件",
      head: ["改变的项", "之前 A", "当前 B"],
      rows: changed.map((v) => v.slice(1)),
    },
  ];
  return { changed, tables, note };
}
export function referenceSheets(track, d, s, paramsSheet) {
  const a = s.baseline.s,
    tab = { ...paramsSheet(track, d, a), name: "对照参数" };
  const extra = [tab];
  if (d.columns) extra.push({ name: "对照输入", head: d.columns(a.p), rows: a.rows });
  if (d.id === "filter" && a.compare)
    extra.push({ name: "对照回读", head: sweepHeader, rows: a.compare });
  if (d.id === "syslab" && a.compare)
    extra.push({ name: "对照回读", head: ["时间", "输出"], rows: a.compare });
  return extra;
}
export function compareUI(d, s, r, source) {
  if (!supportsComparison(d)) return { bar: "", block: "" };
  if (!s.baseline)
    return {
      bar: `<div class="baselineBar">${button(
        "pinReference",
        "记住这组",
        "tagButton",
        "plus",
      )}<span>改一个条件，看看前后差多少。</span></div>`,
      block: "",
    };
  const x = differences(d, s, r),
    both = plate(d, s.baseline, r);
  const bar = `<div class="baselineBar"><span>A 已记住 · ${
    x.changed.length ? "有 " + x.changed.length + " 项改变" : "试着改一个条件"
  }</span>${
    button("lookReference", "查看对照", "tight", "chart") + button("forget", "清除", "quiet")
  }</div>`;
  const block = `<section class="panel appendPlot compareBlock" id="compareBlock"><div class="panelTitle"><b>比较两次结果</b><span>A · ${esc(
    source(s.baseline.s),
  )}　 /　 B · ${esc(source(s))}</span></div>
   ${both}<div class="notice">${esc(x.note)}</div>
   ${x.tables
     .map((v) => (v.rows.length ? "<h3>" + esc(v.name) + "</h3>" + tableHTML(v.head, v.rows) : ""))
     .join("")}
   <p class="hint">Word 记录中会加入对照图和比较表。Excel 明细还会保留两次条件，可以重新打开。</p>
   <div class="actions">${
     button("backConditions", "继续调条件", "outline", "gear") +
     button("export", "保存两组结果", "primary", "down") +
     button("forget", "结束对照", "quiet", "close")
   }</div></section>`;
  return { bar, block };
}
