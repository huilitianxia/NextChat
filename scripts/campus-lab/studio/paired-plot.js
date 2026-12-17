import {
  $,
  button,
  choose,
  slider,
  checkRows,
  need,
  neat,
  esc,
  fmt,
  save,
  sendToClipboard,
} from "./base.js";
import { chart, clay, line, tint, blue, dot } from "./charts.js";
import { csv } from "./office.js";

const dimension = (key, unit) => key + (unit ? " (" + unit + ")" : "");
const columns = (p) => [dimension(p.x, p.xu), dimension(p.lhs, p.yu), dimension(p.rhs, p.yu)];
const formats = [
  ["x", "横轴名称", "例如　反应时间", 12],
  ["xu", "横轴单位（可空）", "例如　min", 10],
  ["lhs", "A 组的名字", "例如　恒温组", 10],
  ["rhs", "B 组的名字", "例如　变温组", 10],
  ["y", "测量的量", "例如　吸光度", 12],
  ["yu", "共同的纵轴单位（可空）", "例如　mg/L", 10],
];
function editLabels(ctx) {
  const { p } = ctx.session;
  ctx.modal(
    "overlayNames",
    "写清楚两组的名称",
    `<p>两组要在相同的横坐标上测量同一个量。这里只改名称，不改变任何读数。需要单位换算，请重新导入带单位的表。</p>
  <div class="axisInputs">${formats
    .map(
      ([key, name, hint, limit]) =>
        `<label class="stack">${name}<input type="text" maxlength="${limit}" id="name-${key}" value="${esc(
          p[key],
        )}" placeholder="${hint}"></label>`,
    )
    .join("")}</div>
  <div class="dlgFoot">${
    button("close", "取消", "quiet") + button("writeLegend", "在图上显示", "primary", "check")
  }</div>`,
  );
  ctx.setHandler((k) => {
    if (k !== "writeLegend") return;
    const names = Object.fromEntries(
      formats.map(([key, , , n]) => [key, neat($("name-" + key).value, n)]),
    );
    need(names.x && names.y && names.lhs && names.rhs, "除了单位，其他几项都需要填写。");
    need(names.lhs !== names.rhs, "两组要用不同的名字，方便在图例里区分。");
    Object.assign(p, names);
    ctx.change();
    ctx.close();
    ctx.update(true);
  });
}

// Work in the decimal representation of the imported values until the final
// difference. Binary subtraction otherwise separates tied gaps like 0.2 - 0.1
// and 0.4 - 0.3 and makes the exported difference column misleading.
function coefficient(n) {
  const [digits, exponent = "0"] = String(n).split("e");
  const decimal = digits.indexOf(".");
  return [
    BigInt(digits.replace(".", "")),
    Number(exponent) - (decimal < 0 ? 0 : digits.length - decimal - 1),
  ];
}
function difference(a, b) {
  if (a === b) return 0;
  if (Number.isSafeInteger(a) && Number.isSafeInteger(b)) return b - a;
  const [m, p] = coefficient(a),
    [n, q] = coefficient(b);
  const base = Math.min(p, q);
  const delta = n * 10n ** BigInt(q - base) - m * 10n ** BigInt(p - base);
  return Number(String(delta) + "e" + base);
}
export function pairedDelta(rows) {
  const data = rows.map(([x, a, b]) => {
    const change = difference(a, b);
    return [x, a, b, change, Math.abs(change)];
  });
  const largest = data.reduce((best, d, i) => (d[4] > data[best][4] ? i : best), 0);
  return { largest, data };
}

export const overlay = {
  id: "overlay",
  section: "数据与作图",
  short: "两组叠图",
  symbol: "chart",
  title: "把两组读数画在一起",
  settings: "读数位置与画法",
  intro:
    "第一列放相同的时间或其他条件，后两列分别放 A、B 两组读数。拖动读数线，看看两组从哪里开始拉开。",
  initial: () => ({
    p: { x: "横轴 X", xu: "", y: "读数", yu: "", lhs: "A 组", rhs: "B 组", view: "pair", at: 16.67 },
    rows: [
      [0, 0.08, 0.08],
      [1, 0.21, 0.14],
      [2, 0.44, 0.23],
      [3, 0.58, 0.32],
      [4, 0.63, 0.46],
      [5, 0.69, 0.59],
      [6, 0.72, 0.76],
    ],
  }),
  columns,
  dataLabel: "三列读数",
  inputHelp:
    "左列只写共同的横坐标，按从小到大排。第二、三列要是同一个量。若来自两张表，先按横坐标对齐，不要直接把缺测值填成 0。",
  controls: () => [
    choose(
      "view",
      "图上显示",
      [
        ["pair", "两条曲线"],
        ["dots", "只看实测点"],
        ["delta", "差值 B − A"],
      ],
      "两条曲线共用纵轴。差值为正，说明该处 B 的读数更大。",
    ),
    slider(
      "at",
      "移动读数线",
      0,
      100,
      0.01,
      "%",
      "从左到右按行移动，只读实测值，不在相邻点之间估值。",
    ),
  ],
  guide: [
    ["先看两条线", "实线和虚线分别代表一组，沿同一条竖线比较。", "set-at", "移动读数线"],
    [
      "找到相距最远的点",
      "点「找最大差距」，再切换为「差值 B − A」。零线以上是 B 比 A 高的位置。",
      "action:showLargest",
      "找最大差距",
    ],
    [
      "试试自己的数据",
      "把共同的横坐标、A、B 三列连表头一起复制，粘贴后检查两组有没有用同一个单位。",
      "data",
      "放入三列",
    ],
  ],
  tutorial: [
    "例如按时间比较两组吸光度。横轴填时间，两个组名填各自实验条件，纵轴填吸光度。切换成实测点，可以查看被线挡住的点。",
    "输入的两组必须在相同条件下逐行配对，且量纲和单位一致。不同时间间隔、缺测、采样点错位，请先对照原始记录。",
    "平行测量适合统计同一组重复读数的离散程度。若是在比较两组条件，才用这张图。最大差距按绝对值找，若相同，先定位较早的记录。",
    "导出 Excel 可以恢复图名、两组名称、单位、读数线和全部数据。复制给 Origin 或表格软件时，只复制原始三列数字。",
  ],
  quiz: [
    "甲组 0.60，乙组 0.45。按乙减甲计算，差值和绝对差是多少？",
    ["−0.15 和 0.15", "0.15 和 −0.15", "0.15 和 0.15"],
    0,
    "差值保留方向，绝对差只表示相距多远。",
  ],
  boundary:
    "同一横坐标的配对读数。只比较实测点，连接线帮助看趋势。差距大小不能用于判断统计显著性、药物疗效或因果关系。",
  calc({ p, rows }) {
    const [x, a, b] = columns(p),
      unit = p.yu;
    checkRows(rows, [x, a, b], 2);
    need(p.lhs !== p.rhs, "请给两组数据起不同的名字。");
    const { largest, data } = pairedDelta(rows);
    const i = Math.round(((rows.length - 1) * p.at) / 100),
      r = data[i],
      max = data[largest],
      gap = p.view === "delta",
      dots = p.view === "dots";
    const y = dimension(gap ? "差值 B − A" : p.y, unit);
    const plot = gap
      ? [{ name: "B − A", c: blue, p: data.map((z) => [z[0], z[3]]), dots: data.length < 70 }]
      : [1, 2].map((n) => ({
          name: n === 1 ? p.lhs : p.rhs,
          p: data.map((row) => [row[0], row[n]]),
          mode: dots ? "points" : "line",
          dots: data.length < 70,
          dash: n === 2,
          c: n === 1 ? tint : clay,
        }));
    const viz = chart("配对读数", plot, {
      x,
      y,
      zero: gap,
      under: ({ x: tx, y: ty, t, b: bot, left, right }) =>
        line(tx(r[0]), t, tx(r[0]), bot, "#738782", 1.3, 'stroke-dasharray="4 4"') +
        (gap
          ? line(left, ty(0), right, ty(0), "#75877c", 1.7)
          : line(tx(r[0]), ty(r[1]), tx(r[0]), ty(r[2]), "#263a37", 2.6)),
      over: ({ x: tx, y: ty }) =>
        (gap ? [3] : [1, 2])
          .map((k) =>
            dot(
              tx(r[0]),
              ty(r[k]),
              k === 1 ? 7 : 5,
              gap ? blue : k === 1 ? tint : clay,
              'stroke="white" stroke-width="1.65"',
            ),
          )
          .join(""),
    });
    return {
      title: "第 " + (i + 1) + " 行 · " + p.x + " " + fmt(r[0], 6) + " " + p.xu,
      hint: "共 " + data.length + " 对",
      viz,
      largest,
      actions:
        button("showLargest", "找最大差距", "primary", "chart") +
        button("pairNames", "改组名和单位", "outline", "edit") +
        button("chartPng", "下载图片", "outline", "down"),
      metrics: [
        [p.lhs, r[1], unit],
        [p.rhs, r[2], unit],
        ["B − A", r[3], unit],
        ["最大绝对差", max[4], unit],
      ],
      tail: button("copyTriple", "复制三列数给表格", "outline full", "copy"),
      warnings:
        rows.length > 1700 ? ["长序列的图上只保留部分代表点，计算和导出数据仍包含全部行。"] : [],
      insight:
        "A 是「" +
        p.lhs +
        "」，B 是「" +
        p.rhs +
        "」。这一行，" +
        (r[3] === 0
          ? "读数相同。"
          : (r[3] > 0 ? "B 比 A 高 " : "B 比 A 低 ") + fmt(r[4], 6) + " " + unit + "。") +
        (max[4] === 0
          ? "每一行的差值都为零。"
          : "第 " + (largest + 1) + " 行的绝对差最大，为 " + fmt(max[4], 6) + " " + unit + "。"),
      tables: [
        {
          name: "逐点对照",
          head: [x, a, b, dimension("差值 B − A", unit), dimension("绝对差", unit)],
          rows: data,
        },
      ],
      steps: [
        [
          "对齐横轴",
          x + " 从小到大，共 " + rows.length + " 组。",
          "在同一横坐标上，从同一行取出两个读数。",
        ],
        [
          "看变化方向",
          "B − A = " + fmt(r[2], 7) + " − (" + fmt(r[1], 7) + ") = " + fmt(r[3], 7),
          "保留正负号。差值小于零时，B 的读数低于 A。",
        ],
        [
          "比较差距",
          "最大 |B − A| = " + fmt(max[4], 7) + " " + unit,
          "最大值在第 " +
            (largest + 1) +
            " 行，横坐标为 " +
            fmt(max[0], 7) +
            " " +
            p.xu +
            "。如有并列，只定位最前的一行。",
        ],
      ],
    };
  },
  files(s, r) {
    const t = r.tables[0];
    return [
      [
        "逐点对照 · CSV",
        "三列测量值和两列差值，方便在表格软件中核对。",
        () => save("两组读数对照.csv", "\uFEFF" + csv([t.head, ...t.rows]), "text/csv;charset=utf-8"),
      ],
    ];
  },
  async action(k, b, ctx) {
    const s = ctx.session;
    if (k === "pairNames") return editLabels(ctx);
    if (k === "showLargest") {
      s.p.at = Number(((100 * ctx.result.largest) / (s.rows.length - 1)).toFixed(2));
      ctx.update(true);
      ctx.focusTo("figure");
    }
    if (k === "copyTriple") {
      need(
        await sendToClipboard(s.rows.map((r) => r.join("\t")).join("\n")),
        "未能复制，可在「保存结果」中下载 Excel。",
      );
      ctx.notice("已复制三列数字。请按列名核对单位。");
    }
  },
};
