import PptxGenJS from "pptxgenjs";
import { fmt, neat, need } from "./base.js";
import { estimated } from "./read-axis.js";

const green = "126252",
  ember = "AC5029",
  ink = "16392F",
  dim = "48645F",
  paper = "F9FAF6";
const font = "Microsoft YaHei";
const tag = (text, n = 65) => neat(text, n).replace(/\s+/g, " ");
const numberText = (v) => (typeof v === "number" ? fmt(v, 6) : tag(v ?? "—", 34));
const cell = (value) => Number(value).toString();
function add(slide, str, x, y, w, h, size, options = {}) {
  slide.addText(str, {
    x,
    y,
    w,
    h,
    margin: 0,
    fontFace: font,
    fontSize: size,
    lang: "zh-CN",
    align: "left",
    valign: "middle",
    color: ink,
    paraSpaceBefore: 0,
    paraSpaceAfter: 0,
    fit: "shrink",
    ...options,
  });
}
export const canPresent = (d, s) =>
  ["plot", "curve", "standard"].includes(d.id) && s.rows?.length >= 2;

function page(deck, line, title, number, total, foot) {
  const slide = deck.addSlide();
  slide.background = { color: paper };
  add(slide, line, 0.67, 0.28, 11, 0.34, 12, { bold: true, color: green });
  add(slide, number + " / " + total, 11.42, 0.28, 1.2, 0.34, 12, { color: dim, align: "right" });
  add(slide, title, 0.63, 0.82, 12, 0.65, title.length > 25 ? 25 : 30, { bold: true });
  add(slide, foot, 0.69, 6.84, 11.95, 0.34, 11.5, { color: dim });
  return slide;
}

function axis(value, fallback) {
  return tag(value, 44).replace(/^[=+@-]\s*/, "") || fallback;
}
function rawPlot(slide, deck, rows, x, y, join) {
  // XY uses the numeric input positions. Using labels on a category axis
  // here would make irregularly spaced samples look equally spaced.
  slide.addChart(
    deck.ChartType.scatter,
    [
      { name: "X", values: rows.map((r) => r[0]) },
      { name: "Y", values: rows.map((r) => r[1]) },
    ],
    {
      objectName: "原始读数",
      x: 0.58,
      y: 1.86,
      w: 8.04,
      h: 4.63,
      chartColors: [green],
      showTitle: false,
      showLegend: false,
      chartArea: { fill: { color: paper } },
      plotArea: { fill: { color: "FFFFFF" } },
      showCatAxisTitle: true,
      catAxisTitle: x,
      catAxisTitleColor: ink,
      catAxisTitleFontSize: 12,
      catAxisTitleFontFace: font,
      catAxisLabelColor: dim,
      catAxisLabelFontSize: 11,
      catAxisLabelFontFace: font,
      catAxisLineColor: "ADC0B9",
      catAxisLineSize: 0.85,
      showValAxisTitle: true,
      valAxisTitle: y,
      valAxisTitleColor: ink,
      valAxisTitleFontSize: 12,
      valAxisTitleFontFace: font,
      valAxisLabelColor: dim,
      valAxisLabelFontSize: 11,
      valAxisLabelFontFace: font,
      valAxisLineColor: "ADC0B9",
      valAxisLineSize: 0.85,
      valGridLine: { color: "DAE5DF", size: 0.7 },
      catAxisLabelPos: "low",
      valAxisLabelPos: "low",
      lineSize: join ? 2.1 : 0,
      lineSmooth: false,
      lineDataSymbol: rows.length > 160 && join ? "none" : "circle",
      lineDataSymbolSize: rows.length > 100 ? 3 : 7,
      lineDataSymbolLineColor: green,
      lineDataSymbolLineSize: 1,
      showMarker: true,
      showValue: false,
      showCatName: false,
    },
  );
}
function nativeTable(slide, rows, labels) {
  const body = [labels, ...rows.map((pair) => pair.map(cell))].map((pair, i) =>
    pair.map((value) => ({
      text: value,
      options: {
        fill: { color: i === 0 ? green : i % 2 ? "EFF4EE" : "FFFFFF" },
        color: i === 0 ? "FFFFFF" : ink,
        bold: i === 0,
        align: "center",
        valign: "middle",
        fontSize: value.length > 16 ? 12 : 14,
      },
    })),
  );
  slide.addTable(body, {
    x: 0.72,
    y: 1.87,
    w: 7.25,
    colW: [3.62, 3.63],
    rowH: Math.min(0.64, 4.53 / body.length),
    objectName: "课堂输入数据",
    margin: [0.025, 0.08, 0.025, 0.08],
    fontFace: font,
    autoPage: false,
    border: { type: "solid", color: "C7DAD0", pt: 0.5 },
    paraSpaceBefore: 0,
    paraSpaceAfter: 0,
  });
}
function sourceNote(s, name) {
  if (estimated(s.origin)) return "读数由图上估读，复算前请对照原始表格。";
  if (["sample", "adjusted", "estimatedDemo"].includes(s.origin))
    return "本页含教学示例，不能作为实测记录提交。";
  return name === "curve"
    ? "仅供药学课程练习，请核对原始读数，不用于诊疗。"
    : "请对照原始记录，核对读数、单位和取数范围。";
}
export async function plotDeck(d, s, info) {
  const input = info.inputs;
  need(
    canPresent(d, s) &&
      input.head.length === 2 &&
      input.rows.every((row) => row.length === 2 && row.every(Number.isFinite)),
    "请先核对两列读数，再导出汇报。",
  );
  const rows = input.rows,
    n = rows.length;
  const x = axis(input.head[0], "横坐标"),
    y = axis(input.head[1], "纵坐标");
  const isCurve = d.id === "curve",
    isStandard = d.id === "standard";
  const join = isCurve || (!isStandard && s.p.mode === "join");
  const report = isCurve ? "药时曲线" : isStandard ? "标准曲线" : "两列数据作图";
  const title = isCurve ? "采样时间与浓度变化" : isStandard ? "标准液浓度与吸光度" : x + " 与 " + y;
  const deck = new PptxGenJS();
  deck.layout = "LAYOUT_WIDE";
  deck.author = "校园工作台";
  deck.company = "";
  deck.title = report + " · 课堂数据";
  deck.subject = "两列读数与课堂复算";
  deck.theme = { headFontFace: font, bodyFontFace: font, lang: "zh-CN" };
  const pages = n > 40 ? 1 : Math.ceil(n / 8);
  const per = n > 40 ? 8 : Math.ceil(n / pages);
  const line = report + "    /    " + tag(info.source, 40);
  const first = page(deck, line, title, 1, pages + 1, sourceNote(s, d.id));
  rawPlot(first, deck, rows, x, y, join);
  const metrics = info.result.metrics.filter((m) => m[1] != null).slice(0, 4);
  add(first, "导出时的结果", 9.13, 1.86, 3.48, 0.32, 13, { bold: true, color: ember });
  metrics.forEach(([name, v, unit], i) => {
    const top = 2.38 + i * 0.93;
    const value = numberText(v) + (unit ? " " + tag(unit, 25) : "");
    add(first, tag(name), 9.13, top, 3.52, 0.28, 12, { color: dim });
    add(
      first,
      value,
      9.11,
      top + 0.29,
      3.62,
      0.46,
      value.length > 18 ? 15 : value.length > 12 ? 18 : 21,
      { bold: true, color: green },
    );
  });
  add(first, "图表包含 " + n + " 组输入读数。", 9.13, 6.17, 3.5, 0.28, 11.5, { color: dim });
  first.addNotes([
    "图中展示输入数据。点图表后可用「编辑数据」调整横纵坐标。",
    "表格和右侧结果记录导出时的状态，复算请回到工作台。",
    tag(info.result.insight, 350),
  ]);
  for (let i = 0; i < pages; i++) {
    const from = i * per,
      to = Math.min(n, from + per),
      partial = n > 40;
    const caption =
      pages === 1 && !partial ? "逐行核对原始读数" : "核对第 " + (from + 1) + " 至 " + to + " 行读数";
    const sheet = page(
      deck,
      line,
      caption,
      i + 2,
      pages + 1,
      (partial ? "本页只列出前 8 行。完整 " + n + " 行在首页图表的「编辑数据」中。" : "") +
        "修改图表不会同步更新表格和指标，改动后请回工作台复算。",
    );
    nativeTable(sheet, rows.slice(from, to), [x, y]);
    const reading = isCurve
      ? "先找最高读数，再找对应时间。相邻两个采样点围成的小梯形，面积相加得到观测区间的 AUC。"
      : isStandard
      ? "横轴是已知浓度，纵轴是对应吸光度。未知样品的读数不参与拟合。"
      : "横轴保留实际间隔。\n先看整体趋势，再核查偏离趋势的点。";
    add(sheet, "读表方法", 8.59, 1.88, 3.9, 0.4, 16, { bold: true, color: green });
    add(sheet, reading, 8.59, 2.36, 4.06, 1.5, 13.5, { valign: "top" });
    const note =
      info.result.warnings?.[0] ||
      "用「课件研读」打开这份 PPTX。\n回到这一页，点「用表格练习」就能核对表格中的读数。";
    add(sheet, info.result.warnings?.length ? "核对提示" : "回到工作台", 8.59, 4.12, 3.9, 0.4, 16, {
      color: ember,
      bold: true,
    });
    add(sheet, neat(note, 90), 8.59, 4.62, 4.06, 1.74, 13.5, { valign: "top" });
    sheet.addNotes([
      sourceNote(s, d.id),
      "导出时的练习结果使用全部 " + n + " 行计算。原始数据和证据请自行保留。",
    ]);
  }
  return new Uint8Array(await deck.write({ outputType: "arraybuffer", compression: true }));
}
