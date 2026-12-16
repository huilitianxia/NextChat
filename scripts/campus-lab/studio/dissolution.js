import { button, fmt, need, checkRows, choose, field, slider } from "./base.js";
import { chart, rect, tint, clay, blue, line, txt, svg, dot } from "./charts.js";
const f = (x) => fmt(x, 5);
export function releaseTable(p, rows) {
  let lost = 0;
  const unit = p.units === "mg/mL" ? 1 : 0.001;
  return rows.map(([t, raw], i) => {
    need(t >= 0 && raw >= 0, "第 " + (i + 1) + " 行的时间、浓度都必须为非负数。");
    const volume = p.mode === "replace" ? p.volume : p.volume - i * p.draw;
    need(p.draw < volume, "第 " + (i + 1) + " 行的剩余体积不足，请核对取样量或是否补液。");
    const c = raw * unit,
      bath = volume * c,
      total = bath + lost;
    const item = {
      t,
      raw,
      c,
      volume,
      bath,
      lost,
      total,
      pc: (100 * total) / p.mass,
      naive: (100 * p.volume * c) / p.mass,
    };
    lost += c * p.draw;
    return item;
  });
}
function ledger(a, p) {
  const base = 126,
    k = 458 / Math.max(p.mass, a.total, 1e-9),
    b = a.bath * k,
    v = a.lost * k;
  let g = rect(0, 0, 680, 108, "#f3f6f5", 11);
  g += txt(18, 34, "时刻 " + a.t + " min", 14, "#284d49", "start", 630);
  g += rect(base, 18, p.mass * k, 24, "#dfe7e4", 4) + rect(base, 18, b, 24, tint, 2);
  if (v) g += rect(base + b, 18, v, 24, clay, 1);
  g +=
    line(base + k * p.mass, 10, base + k * p.mass, 54, "#82533e", 1.8, 'stroke-dasharray="4 2"') +
    txt(655, 36, "参照量", 13, "#684c42", "end", 600);
  g +=
    dot(25, 75, 5, tint) +
    txt(38, 80, "容器内 " + f(a.bath) + " mg", 14, tint, "start", 650) +
    txt(204, 80, "+", 18, "#777") +
    dot(248, 75, 5, clay) +
    txt(259, 80, "先前取走 " + f(a.lost) + " mg", 14, clay, "start", 650) +
    txt(449, 80, "=", 18, "#777") +
    txt(491, 81, "累计 " + f(a.total) + " mg", 16, "#263d3a", "start", 650);
  return svg(680, 108, g, "当前时刻的累计量由两部分组成");
}
export const dissolution = {
  id: "release",
  section: "药物分析",
  title: "把先前取走的量算回来",
  short: "溶出曲线",
  settings: "课堂题目条件",
  intro: "对照两条曲线，看取过的样品怎样影响累计结果。用例题练质量守恒，逐行复算。",
  initial: () => ({
    p: { mode: "replace", units: "μg/mL", volume: 500, draw: 10, mass: 50, at: 60 },
    rows: [
      [5, 9.6],
      [10, 21.7],
      [15, 39.6],
      [20, 55],
      [30, 67.4],
      [45, 80.3],
      [60, 86.2],
    ],
  }),
  columns: (p) => ["时间 (min)", "实测浓度 (" + p.units + ")"],
  inputHelp:
    "仅用体外教学例题。填容器中各时刻的浓度，先按原题把测量时的额外稀释换算回来。不要填吸光度、百分数或人体数据。",
  controls: () => [
    choose(
      "mode",
      "题目怎么说",
      [
        ["replace", "每次取走后等体积补液"],
        ["decrease", "取走后不补液"],
      ],
      "补液假设不含被测成分。两种情况的容器体积不同。",
    ),
    choose("units", "题目中的浓度单位", [
      ["μg/mL", "μg/mL"],
      ["mg/L", "mg/L"],
      ["mg/mL", "mg/mL"],
    ]),
    field("volume", "初始液体体积", 0.01, 1e5, "mL"),
    field("draw", "每次取走的体积", 0, 1e5, "mL"),
    field("mass", "参照总量", 0.0001, 1e6, "mg", "按例题给定的总量计算百分比。"),
    slider("at", "逐行看计算", 0, 100, 0.01, "%", "把它拖到最后，看看一共计入了几次取样。"),
  ],
  guide: [
    [
      "橙色是哪一部分",
      "图中绿色条是容器里还有的量，橙色条是前面几次已经拿走的量。",
      "figure",
      "去看看",
    ],
    [
      "回到第一次",
      "第一次取样前还没有东西被拿走，看看此时两种算法是否相同。",
      "action:firstSample",
      "回到第一次",
    ],
    [
      "一行一行算",
      "点「下一次取样」。注意本次还没取走，纠正项只数前面的行。",
      "action:walkSample",
      "下一次",
    ],
    [
      "核对题目条件",
      "先看题目是否补液，再改条件、换数据。两种假设的结果不要混用。",
      "set-mode",
      "查条件",
    ],
  ],
  quiz: [
    "第三次取样时，先前取走的量要加几次？",
    ["2 次", "3 次", "都不加"],
    0,
    "这条浓度读数对应第三次取走之前，之前只有第一、第二次。",
  ],
  tutorial: [
    "本题采用理想的均匀混合假设，取样体积每次相同，忽略其他损失。所有给定量均为课堂算例。",
    "浅色虚线始终按初始体积乘本次实测浓度。实线按当时的实际体积计算，再把已经取走的量加回。",
    "同一组浓度切换两种补液假设，是在比较算法。不同实验过程得到的原始浓度一般也会不同。",
  ],
  refs: [
    [
      "https://dissolutiontech.com/issues/202105/DT202105_A02.pdf",
      "Dissolution Technologies · 多次取样的校正计算",
    ],
  ],
  boundary:
    "仅用于体外教材算例，假设等量取样、均匀混合、无其他损失。不能用于药品放行、个人用药或临床推断。",
  calc(s) {
    const { rows, p } = s;
    checkRows(rows, this.columns(p), 2);
    const records = releaseTable(p, rows),
      i = Math.round((p.at * (records.length - 1)) / 100),
      a = records[i],
      last = records.at(-1),
      warnings = [];
    if (records.some((v) => v.pc > 100.0001))
      warnings.push("累计比例超过 100%。结果已原样保留，请回查浓度单位、参照量和稀释换算。");
    if (records.some((v, j) => j && v.total < records[j - 1].total - 1e-7))
      warnings.push("有一段累计量反而下降。请检查记录与题设，网页未替你改数。");
    const plot = chart(
      "包含取样校正的曲线",
      [
        { name: "直接相乘", p: records.map((o) => [o.t, o.naive]), c: blue, dash: true },
        { name: "累计结果", p: records.map((o) => [o.t, o.pc]), c: tint, dots: true },
      ],
      {
        x: "取样时间（min）",
        y: "相对参照总量（%）",
        h: 272,
        zero: true,
        marks: [{ x: a.t, y: a.pc, label: f(a.pc) + "%" }],
      },
    );
    return {
      title: "第 " + (i + 1) + " / " + records.length + " 次取样",
      hint: "按给定浓度复算",
      viz: '<div class="amount">' + plot + ledger(a, p) + "</div>",
      records,
      actions:
        button("firstSample", "回到第一次", "outline", "back") +
        button("walkSample", "下一次取样", "primary", "next"),
      metrics: [
        ["此时体积", a.volume, "mL"],
        ["先前取走", a.lost, "mg"],
        ["此时累计比例", a.pc, "%"],
        ["最后累计量", last.total, "mg"],
      ],
      warnings,
      insight: !i
        ? "这是第一次，还没有被取走的量，两条曲线在这一点重合。"
        : "这一行按本次取样之前的状态计算。已经取过 " +
          i +
          " 次，所以除了现有的 " +
          f(a.bath) +
          " mg，还要计入之前的 " +
          f(a.lost) +
          " mg。",
      steps: [
        [
          "统一为 mg 和 mL",
          "本次浓度 " + a.raw + " " + p.units + " = " + f(a.c) + " mg/mL",
          "1 μg/mL 与 1 mg/L 等值，都是 0.001 mg/mL。",
        ],
        [
          "还剩多少体积",
          p.mode === "replace"
            ? "每次等量补液，所以 V = " + p.volume + " mL。"
            : "V = " + p.volume + " − " + i + " × " + p.draw + " = " + f(a.volume) + " mL。",
          "算到本次取样前，不能再减一次。",
        ],
        [
          "把历史取走量加回",
          "M = " + f(a.volume) + " × " + f(a.c) + " + " + f(a.lost) + " = " + f(a.total) + " mg",
          "历史取走量等于每次取样体积乘前面各次浓度之和。",
        ],
        [
          "换成累计百分比",
          "100 × " + f(a.total) + " / " + p.mass + " = " + f(a.pc) + "%",
          "不加额外的起点，不截断超过 100% 的记录。",
        ],
      ],
      tables: [
        {
          name: "累计校正",
          head: [
            "时间 (min)",
            "浓度 (mg/mL)",
            "本次前体积 (mL)",
            "当前量 (mg)",
            "先前取走 (mg)",
            "累计量 (mg)",
            "累计 (%)",
            "直接相乘 (%)",
          ],
          rows: records.map((v) => [v.t, v.c, v.volume, v.bath, v.lost, v.total, v.pc, v.naive]),
        },
      ],
    };
  },
  action(k, b, ctx) {
    if ((k !== "firstSample" && k !== "walkSample") || !ctx.result) return;
    const s = ctx.session,
      n = s.rows.length,
      i = Math.round((s.p.at * (n - 1)) / 100);
    s.p.at = k === "firstSample" ? 0 : +((((i + 1) % n) * 100) / (n - 1)).toFixed(2);
    ctx.update(true);
  },
};
