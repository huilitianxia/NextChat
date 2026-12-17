import {
  fmt,
  checkRows,
  avg,
  fit,
  sq,
  need,
  span,
  slider,
  field,
  choose,
  showEq,
  valueOf,
} from "./base.js";
import {
  chart,
  twoPoint,
  txt,
  line,
  rect,
  polygon,
  svg,
  pathLine,
  clay,
  tint,
  blue,
  twin,
} from "./charts.js";
import { vle, trays } from "./vle.js";
import { repeat } from "./repeat.js";
import { plot } from "./plot.js";
import { molecules } from "./molecules.js";
const ln = Math.log,
  ff = (x) => fmt(x, 5);
const safety = "用教学数据学会计算。拟合结果需要实验原理与数据共同支持，不能单凭一个指标判断。";
const molar = [
  ["mol/L", "mol/L"],
  ["mmol/L", "mmol/L"],
];
const study = [
  [
    "https://openstax.org/books/chemistry-2e/pages/12-4-integrated-rate-laws",
    "OpenStax · 积分速率方程",
  ],
];
export function rateFits(rows) {
  const times = rows.map((r) => r[0]),
    ys = rows.map((r) => r[1]);
  need(
    ys.every((y) => y > 0) && times[0] >= 0,
    "时间不能小于零，比较三种级数需要浓度都大于零。请核对零值的记录方式。",
  );
  return ["零级", "一级", "二级"].map((name, i) => {
    const values = ys.map((y) => (i === 0 ? y : i === 1 ? ln(y) : 1 / y));
    const f = fit(times, values);
    const inv = (t) => {
      const v = f.m * t + f.b;
      return i === 0 ? v : i === 1 ? Math.exp(v) : 1 / v;
    };
    const pred = times.map(inv);
    const k = i === 2 ? f.m : -f.m;
    const valid = k > 0 && pred.every((v) => Number.isFinite(v) && v > 0);
    const rmse = valid ? Math.sqrt(avg(pred.map((c, j) => sq(c - ys[j])))) : null;
    const tHalf = valid ? [ys[0] / (2 * k), ln(2) / k, 1 / (k * ys[0])][i] : null;
    return { name, i, f, k, tHalf, inv, rmse, pred, values, valid };
  });
}
const kinetics = {
  id: "rate",
  section: "物理化学",
  title: "看数据判断反应级数",
  short: "反应级数",
  intro: "把时间和浓度填进来，看看哪一种曲线更贴近原始读数。",
  initial: () => ({
    p: { time: "min", unit: "mol/L", which: "auto", view: "raw" },
    rows: [
      [0, 0.1],
      [2, 0.0815],
      [4, 0.0674],
      [6, 0.0547],
      [8, 0.0451],
      [10, 0.0371],
      [12, 0.03],
      [14, 0.0245],
    ],
  }),
  columns: (p) => ["时间 (" + p.time + ")", "浓度 (" + p.unit + ")"],
  inputHelp:
    "左列是时间，从小到大。右列是同一反应物的浓度，不能填仪器透光率或电导率。先按题目选好单位。",
  controls: () => [
    choose(
      "time",
      "时间单位",
      [
        ["min", "分钟 min"],
        ["s", "秒 s"],
        ["h", "小时 h"],
      ],
      "按表头解释数字，切换单位不会替你换算。",
    ),
    choose("unit", "浓度单位", molar),
    choose("which", "想验证哪一种", [
      ["auto", "按原始浓度误差选读"],
      ["0", "零级"],
      ["1", "一级"],
      ["2", "二级"],
    ]),
    choose("view", "图形", [
      ["raw", "浓度随时间变化"],
      ["line", "拉直后看斜率"],
      ["res", "预测和实测差多少"],
    ]),
  ],
  guide: [
    ["先看橙色点", "它们是同一组浓度读数。曲线离这些点越近，预测误差越小。", "figure", "看图"],
    [
      "亲手比较",
      "把「想验证哪一种」从一级切到二级，看看原浓度误差有没有变小。",
      "set-which",
      "选级数",
    ],
    [
      "换自己的读数",
      "先选好单位，点「换成我的数据」，清空示例后填两列，或直接粘贴表格。",
      "data",
      "换数据",
    ],
    ["把过程带走", "打开计算过程核对斜率与单位，再保存有图的 Word 记录。", "export", "保存"],
  ],
  tutorial: [
    "一级模型取浓度数值相对同单位 1 的自然对数。二级模型按单一反应物的积分形式处理。",
    "每个模型先做线性化最小二乘，再变回同一浓度单位比较误差。这里没有做原始浓度的非线性最优拟合。",
  ],
  quiz: [
    "如果只拿三张线性化图的 R² 比大小，可能遗漏什么？",
    ["它们用了不同的纵坐标", "一级永远更好", "时间单位会自动纠正"],
    0,
    "比较时还要回到同一个浓度尺度检查误差和残差分布。",
  ],
  refs: study,
  boundary: safety,
  calc({ p, rows }) {
    checkRows(rows, this.columns(p), 4);
    const list = rateFits(rows),
      times = rows.map((r) => r[0]),
      rank = list.filter((q) => q.valid).sort((a, b) => a.rmse - b.rmse);
    const sel = p.which === "auto" ? rank[0] || list[1] : list[+p.which];
    const trans = ["c", "ln(c / cᵤ)", "1 / c"][sel.i],
      units = [
        p.unit + "/" + p.time,
        p.time + "⁻¹",
        "L/(" + p.unit.split("/")[0] + "·" + p.time + ")",
      ];
    const u = units[sel.i],
      last = times.at(-1);
    const residual = sel.valid ? rows.map(([t, v], i) => [t, v - sel.pred[i]]) : null;
    const style = p.view === "line" || !sel.valid;
    const observed = style ? times.map((t, i) => [t, sel.values[i]]) : rows;
    const series = [
      {
        name: sel.name + "拟合",
        p: style ? twoPoint(sel.f, times) : span(times[0], last, 120).map((t) => [t, sel.inv(t)]),
      },
      { name: "观测值", p: observed, mode: "points", c: clay },
    ];
    const viz =
      p.view === "res" && residual
        ? chart("残差", [{ name: "观测 − 预测", p: residual, c: clay, dots: true }], {
            x: "时间 / " + p.time,
            y: "残差 / " + p.unit,
            zero: true,
          })
        : chart("反应级数拟合", series, {
            x: "时间 / " + p.time,
            y: style ? trans : "浓度 / " + p.unit,
            zero: !style,
          });
    const warn = [];
    if (!sel.valid)
      warn.push("当前模型得不到正速率常数或正的预测浓度。只展示线性化散点，不能据此报告半衰期。");
    if (rank.length > 1 && rank[1].rmse - rank[0].rmse <= Math.max(1e-12, rank[1].rmse * 0.12))
      warn.push("前两种模型误差很接近，需要扩大时间范围或补充实验依据。");
    if (rows.some((r, i) => i > 0 && r[1] > rows[i - 1][1]))
      warn.push("浓度中有回升的点，已保留这些读数。请检查时间、取样和反应物选择。");
    return {
      title: sel.name + "模型",
      hint: rows.length + " 个观测点",
      viz,
      metrics: [
        ["当前级数", sel.name],
        ["速率常数 k", sel.valid ? sel.k : null, u],
        ["原浓度误差", sel.rmse, p.unit],
        ["半衰期", sel.tHalf, p.time],
      ],
      insight: rank.length
        ? "这组数据中，" +
          rank[0].name +
          "的原浓度均方根误差最小，约 " +
          ff(rank[0].rmse) +
          " " +
          p.unit +
          "。可以先检查这条线，再结合实验原理判断。"
        : "没有符合反应物消耗假设的拟合，请检查浓度是否随时间下降。",
      warnings: warn,
      steps: [
        [
          "把同一组数据变成三种纵坐标",
          "零级 c，一级 ln(c / cᵤ)，二级 1 / c。",
          "cᵤ 表示一个选定浓度单位。横轴均为时间。",
        ],
        [
          "从拟合直线读斜率",
          trans + " = " + showEq(sel.f.m, sel.f.b, "t") + "，R² = " + ff(sel.f.r2),
          "零级和一级取斜率的负值，二级取正斜率。",
        ],
        [
          "回到原浓度比较",
          "RMSE = √[Σ(观测浓度 − 预测浓度)² / n]",
          "具体数值和每行预测见明细表。不同变换的 R² 不直接排名。",
        ],
        [
          "估算起始读数降至一半的时间",
          ["c起 / (2k)", "ln 2 / k", "1 / (k × c起)"][sel.i] + " = " + valueOf(sel.tHalf, p.time),
          "按第一行浓度 " + ff(rows[0][1]) + " " + p.unit + " 作为起点。这里只报告所需时长。",
        ],
      ],
      tables: [
        {
          name: "三种级数比较",
          head: ["模型", "斜率", "变换后 R²", "k", "k 单位", "原尺度 RMSE"],
          rows: list.map((a, i) => [
            a.name,
            a.f.m,
            a.f.r2 ?? "无变化",
            a.valid ? a.k : "不适用",
            units[i],
            a.rmse ?? "不适用",
          ]),
        },
        {
          name: "逐点复算",
          head: [...this.columns(p), trans, "预测浓度", "观测减预测"],
          rows: rows.map(([t, y], i) => [
            t,
            y,
            sel.values[i],
            sel.valid ? sel.pred[i] : "—",
            residual?.[i]?.[1] ?? "—",
          ]),
        },
      ],
    };
  },
};
const vapor = {
  id: "vapor",
  section: "物理化学",
  short: "蒸气压与汽化焓",
  title: "用蒸气压求汽化焓",
  intro: "温度和压强不用自己换底。先画成直线，再看斜率怎样变成汽化焓。",
  initial: () => ({
    rows: [
      [45, 9.59],
      [50, 12.35],
      [55, 15.76],
      [60, 19.95],
      [65, 25.04],
      [70, 31.2],
    ],
    p: { temperature: "C", pressure: "kPa" },
  }),
  columns: (p) => [
    "温度 (" + (p.temperature === "C" ? "℃" : "K") + ")",
    "绝对蒸气压 (" + p.pressure + ")",
  ],
  inputHelp:
    "用同一种液体的温度和绝对饱和蒸气压。先按温度升序排列。仪器给出的压差或真空表读数不能直接当绝对压强。",
  controls: () => [
    choose("temperature", "输入温度", [
      ["C", "摄氏度 ℃"],
      ["K", "开尔文 K"],
    ]),
    choose(
      "pressure",
      "输入压强",
      [
        ["kPa", "千帕 kPa"],
        ["Pa", "帕 Pa"],
        ["mmHg", "毫米汞柱 mmHg"],
        ["bar", "巴 bar"],
      ],
      "请和原始记录的表头一致。",
    ),
  ],
  guide: [
    ["注意横轴", "横轴是 1000 除以绝对温度，越往右反而越冷。", "figure", "看图"],
    ["填对两列", "先选温度和压强单位。压强必须是绝对值。", "data", "编辑表格"],
    ["别漏掉 1000", "斜率转汽化焓时，横轴的倍率要和最终单位一起算。", "math", "看推导"],
  ],
  boundary: "Clausius–Clapeyron 近似。假定蒸气近似理想，液体摩尔体积可忽略，温区内汽化焓近似恒定。",
  quiz: [
    "摄氏温度可以直接拿来求倒数吗？",
    ["可以，温差一样", "不可以，要先换算成 K"],
    1,
    "这里用的是绝对温度的倒数，不能只看温差。",
  ],
  refs: [
    [
      "https://openstax.org/books/chemistry-2e/pages/10-3-phase-transitions",
      "OpenStax · 相变与蒸气压",
    ],
  ],
  calc({ p, rows }) {
    checkRows(rows, this.columns(p));
    const k = { kPa: 1, Pa: 0.001, bar: 100, mmHg: 0.133322387415 }[p.pressure];
    const vals = rows.map(([t, P], i) => {
      const temp = t + (p.temperature === "C" ? 273.15 : 0);
      need(temp > 0 && P > 0, "第 " + (i + 1) + " 行的绝对温度或绝对压强小于等于零，请检查单位。");
      return [temp, P * k, 1000 / temp, ln(P * k)];
    });
    const xs = vals.map((r) => r[2]),
      f = fit(
        xs,
        vals.map((r) => r[3]),
      ),
      H = -8.314462618 * f.m;
    return {
      title: "Clausius–Clapeyron 图",
      hint: "自然对数 ln",
      viz: chart(
        "汽化焓拟合",
        [
          { p: twoPoint(f, xs), name: "拟合直线" },
          { p: vals.map((r) => r.slice(2)), mode: "points", c: clay, name: "观测值" },
        ],
        { x: "1000 K / T", y: "ln(p / 1 kPa)" },
      ),
      metrics: [
        ["摩尔汽化焓", H > 0 ? H : null, "kJ/mol"],
        ["直线斜率", f.m],
        ["拟合 R²", f.r2],
      ],
      insight:
        H > 0
          ? "温度升高，温度的倒数变小。图中负斜率对应正的汽化焓。"
          : "当前数据没有给出正汽化焓。请检查是否误填了压差或温度单位。",
      warnings: H > 0 && f.r2 >= 0.98 ? [] : ["请认真核对散点与直线的偏差。这里只展示数据拟合。"],
      steps: [
        [
          "统一单位",
          "第一行 T = " + ff(vals[0][0]) + " K，p = " + ff(vals[0][1]) + " kPa。",
          "摄氏温度加 273.15 后再取倒数。",
        ],
        [
          "取自然对数拟合",
          "ln(p / 1 kPa) = " + showEq(f.m, f.b, "(1000 K / T)"),
          "此处用自然对数 ln。",
        ],
        [
          "代入气体常数",
          "ΔH = −斜率 × 1000 K × R，R = 8.31446 J/(mol·K)。",
          "将 J 换成 kJ 后，数值为 −8.31446 × 斜率。",
        ],
      ],
      tables: [
        {
          name: "换算和拟合",
          head: ["T / K", "p / kPa", "1000 K / T", "ln(p / 1 kPa)", "拟合值", "残差"],
          rows: vals.map((r, i) => [...r, f.pred[i], f.res[i]]),
        },
      ],
    };
  },
};
const pipe = {
  id: "pipe",
  section: "化工原理",
  short: "流动阻力",
  title: "直管流动阻力实验",
  intro: "把流量和压差转换成流速、雷诺数和摩擦因子，在图上比较每组记录。",
  initial: () => ({
    rows: [
      [0.8, 9.5],
      [1.2, 14.1],
      [1.6, 19.5],
      [2.8, 71],
      [5, 202],
      [7, 357],
      [9, 580],
      [12, 916],
      [15, 1350],
    ],
    p: { D: 18, L: 1.8, rho: 998, mu: 1, Q: "lmin", unit: "Pa", form: "darcy" },
  }),
  columns: (p) => ["流量 (" + (p.Q === "lmin" ? "L/min" : "m³/h") + ")", "沿程压降 (" + p.unit + ")"],
  inputHelp:
    "每一行填同一工况的体积流量和两测点之间的沿程压降。输入压强，不填液柱高度。无需手算流速。",
  controls: () => [
    choose("Q", "流量单位", [
      ["lmin", "升/分 L/min"],
      ["m3h", "立方米/时 m³/h"],
    ]),
    choose("unit", "压降单位", [
      ["Pa", "帕 Pa"],
      ["kPa", "千帕 kPa"],
    ]),
    field("D", "管内径", 0.1, 2500, "mm", "填内径，别填外径或公称直径。"),
    field("L", "测点间距", 0.01, 5000, "m"),
    field("rho", "流体密度", 0.01, 30000, "kg/m³"),
    field("mu", "动力黏度", 0.0001, 100000, "mPa·s", "这里用毫帕秒，1 mPa·s = 0.001 Pa·s。"),
    choose("form", "教材中用哪一种系数", [
      ["darcy", "Darcy · 达西"],
      ["fanning", "Fanning · 范宁"],
    ]),
  ],
  guide: [
    [
      "先分清管径和管长",
      "示例内径 18 毫米，测点相隔 1.8 米。看清老师表格里的单位。",
      "set-D",
      "找管径",
    ],
    ["用自己的记录", "复制流量和压降，先核对 L/min 和 Pa。", "data", "填两列"],
    ["核对教材", "在达西和范宁之间切换，观察系数相差几倍。", "set-form", "切换"],
  ],
  quiz: [
    "同一条管道、同一组压降，达西摩擦因子是范宁的几倍？",
    ["相同", "4 倍", "0.25 倍"],
    1,
    "达西公式与范宁公式的定义不同，f_D = 4 f_F。",
  ],
  boundary:
    "只作水平等径直管、稳态牛顿流体和充分发展流的课堂估算。输入需已扣除局部损失，不用作设备选型或运行依据。",
  refs: [
    [
      "https://nmwrri.nmsu.edu/footer_pages/nm-wrri-library-database-files/wrri-library7/007529.pdf",
      "NMSU · 管网稳态流动讲义",
    ],
  ],
  calc({ p, rows }) {
    checkRows(rows, this.columns(p), 1, false);
    const D = p.D / 1000,
      area = (Math.PI * D * D) / 4,
      mu = p.mu / 1000,
      scale = p.form === "darcy" ? 1 : 4;
    const f = rows.map(([q, v], i) => {
      need(q > 0 && v > 0, "第 " + (i + 1) + " 行流量和压降应为正数。");
      const u = q / (p.Q === "lmin" ? 60000 : 3600) / area,
        Re = (p.rho * D * u) / mu,
        dp = v * (p.unit === "Pa" ? 1 : 1000);
      const drag = (dp * D * 2) / (p.L * p.rho * u * u) / scale;
      return [q, dp, u, Re, drag, Re < 2300 ? "层流参考区" : Re < 4000 ? "过渡参考区" : "湍流参考区"];
    });
    const first = f[0],
      res = f.map((r) => r[3]),
      mx = Math.max(...res),
      mn = Math.min(...res);
    const current = p.form === "darcy" ? "Darcy" : "Fanning";
    const set = [{ name: "实验点", p: f.map((r) => [r[3], r[4]]), mode: "points", c: clay }];
    if (mn < 2300 && mn < mx)
      set.push({
        name: "层流参考",
        p: span(mn, Math.min(2300, mx), 70).map((x) => [x, 64 / x / scale]),
        dash: true,
        c: tint,
      });
    return {
      title: current + " 摩擦因子",
      hint: "横轴为对数刻度",
      viz: chart("摩擦因子与雷诺数", set, { x: "雷诺数 Re", y: current + " f", xlog: true }),
      metrics: [
        ["首组流速", first[2], "m/s"],
        ["首组 Re", first[3]],
        ["首组 f", first[4], current],
      ],
      insight: "第一组落在" + first[5] + "。图里的每个点代表一组读数，点开明细表可以逐行抄回原表。",
      warnings: f.some((r) => r[5] === "过渡参考区")
        ? ["分区按 Re 约 2,300 和 4,000 示意。过渡区受入口与扰动影响，不能硬套层流关系。"]
        : [],
      steps: [
        [
          "先换算流量和截面",
          "u = Q / (πD² / 4) = " + ff(first[2]) + " m/s",
          "L/min 除以 60,000 得 m³/s，m³/h 除以 3,600。",
        ],
        ["求雷诺数", "Re = ρuD / μ = " + ff(first[3]), "内径用 m，动力黏度用 Pa·s。"],
        [
          "从压降反推系数",
          "f_D = 2 Δp D / (L ρ u²)，f_F = f_D / 4。",
          "这里显示 " + current + " 定义。层流参考线取 f_D = 64 / Re。",
        ],
      ],
      tables: [
        {
          name: "沿程阻力计算",
          head: [this.columns(p)[0], "Δp / Pa", "u / (m/s)", "Re", current + " f", "课堂分区"],
          rows: f,
        },
      ],
    };
  },
};
export function meanDelta(a, b) {
  need(a > 0 && b > 0, "两端的冷热温差都要为正，请核对进出口位置和并流、逆流选项。");
  const diff = a - b;
  return Math.abs(diff) < 1e-9 * Math.max(a, b) ? (a + b) / 2 : diff / Math.log(a / b);
}
function flowDiagram(p, x1, x2) {
  const forward = p.mode === "parallel",
    lo = forward ? p.cIn : p.cOut,
    hi = forward ? p.cOut : p.cIn;
  let s =
    rect(0, 0, 680, 162, "#f7f7f2", 14) +
    rect(99, 34, 482, 93, "#e2eef2", 20) +
    rect(75, 62, 530, 35, "#f6ceb6", 8);
  for (let j = 0; j < 6; j++) {
    let x = 141 + j * 75;
    s += pathLine(
      [
        [x - 6, 72],
        [x + 6, 79],
        [x - 6, 86],
      ],
      "#b55020",
      2.5,
    );
    for (const y of [48, 112])
      s += pathLine(
        [
          [x + (forward ? -5 : 5), y - 4],
          [x + (forward ? 5 : -5), y],
          [x + (forward ? -5 : 5), y + 4],
        ],
        blue,
        2.3,
      );
  }
  s +=
    txt(27, 84, p.hIn + "°", 17, clay) +
    txt(653, 84, p.hOut + "°", 17, clay, "end") +
    txt(27, 47, lo + "°", 16, blue) +
    txt(653, 47, hi + "°", 16, blue, "end");
  s +=
    txt(340, 22, "热侧从左向右  ·  冷侧" + (forward ? "同向" : "从右向左"), 15, "#425752", "middle") +
    txt(98, 150, "温差 " + ff(x1) + " K", 15, tint) +
    txt(582, 150, "温差 " + ff(x2) + " K", 15, tint, "end");
  return svg(680, 162, s, "冷热流体进出口位置");
}
const heat = {
  id: "heat",
  section: "化工原理",
  title: "换热器的两端温差",
  short: "换热实验",
  intro: "四个温度分别填在哪里？切换并流与逆流，先对齐冷热两端，再求总传热系数。",
  initial: () => ({
    p: {
      mode: "counter",
      hIn: 80,
      hOut: 54,
      cIn: 21,
      cOut: 40,
      hot: 90,
      cold: 120,
      cpH: 4.18,
      cpC: 4.18,
      area: 0.22,
      base: "cold",
    },
  }),
  controls: () => [
    choose("mode", "流向", [
      ["counter", "逆流 · 方向相反"],
      ["parallel", "并流 · 同一个方向"],
    ]),
    field("hIn", "热侧入口", -273, 2000, "℃"),
    field("hOut", "热侧出口", -273, 2000, "℃"),
    field("cIn", "冷侧入口", -273, 2000, "℃"),
    field("cOut", "冷侧出口", -273, 2000, "℃"),
    field("hot", "热侧质量流量", 0.001, 1e7, "kg/h"),
    field("cold", "冷侧质量流量", 0.001, 1e7, "kg/h"),
    field("cpH", "热侧比热容", 0.001, 200, "kJ/(kg·K)"),
    field("cpC", "冷侧比热容", 0.001, 200, "kJ/(kg·K)"),
    field("area", "传热面积", 0.0001, 1e7, "m²"),
    choose(
      "base",
      "用哪一侧热流率",
      [
        ["cold", "冷侧吸热"],
        ["hot", "热侧放热"],
        ["mean", "两侧平均"],
      ],
      "请按课程指定口径选择。",
    ),
  ],
  guide: [
    ["跟着箭头看", "橙色是热侧。冷水反向流动时，图左边是冷水的出口。", "figure", "看图"],
    [
      "改一个条件",
      "把逆流切成并流，观察两端温差。其余数据先固定，只比较计算口径。",
      "set-mode",
      "切换",
    ],
    ["看结果能否对上", "检查两侧热流率差多少，再决定要不要回查记录。", "math", "复算"],
  ],
  quiz: [
    "两端温差恰好相同，怎样处理对数平均温差？",
    ["取相同的温差值", "一定是 0", "此时无法测量"],
    0,
    "用连续极限即可，避免直接求 0/0。",
  ],
  refs: [
    ["https://learncheme.com/simulations/heat-transfer/heat-exchanger/", "LearnChemE · 换热器"],
    ["https://web.mit.edu/10.302/www/Fall2000/F99SOL.pdf#page=2", "MIT · 对数平均温差"],
  ],
  boundary:
    "适用于稳态、定比热、无相变的单程并流或逆流教学题。流程图只示意端点，不能用于实际设备设计。",
  calc({ p }) {
    need(p.hIn > p.hOut && p.cIn < p.cOut, "热侧应降温，冷侧应升温。请核对四个温度框。");
    const rev = p.mode === "counter";
    const a = p.hIn - (rev ? p.cOut : p.cIn),
      b = p.hOut - (rev ? p.cIn : p.cOut),
      delta = meanDelta(a, b);
    const q1 = (p.hot * p.cpH * (p.hIn - p.hOut)) / 3.6,
      q2 = (p.cold * p.cpC * (p.cOut - p.cIn)) / 3.6;
    const q = p.base === "cold" ? q2 : p.base === "hot" ? q1 : (q1 + q2) / 2,
      err = (200 * Math.abs(q1 - q2)) / (q1 + q2),
      u = q / (p.area * delta);
    const hot = [
        [0, p.hIn],
        [1, p.hOut],
      ],
      cold = [
        [0, rev ? p.cOut : p.cIn],
        [1, rev ? p.cIn : p.cOut],
      ];
    return {
      title: rev ? "逆流换热" : "并流换热",
      hint: "端点连线示意",
      viz: twin(
        flowDiagram(p, a, b),
        chart(
          "两侧温度",
          [
            { name: "热侧", p: hot, dots: true, c: clay },
            { name: "冷侧", p: cold, dots: true, c: blue },
          ],
          { h: 220, x: "左端 0 → 右端 1", y: "温度 / ℃" },
        ),
      ),
      metrics: [
        ["对数平均温差", delta, "K"],
        ["传热系数 U", u, "W/(m²·K)"],
        ["热流率相对差", err, "%"],
      ],
      insight:
        "热侧放出 " +
        ff(q1) +
        " W，冷侧吸收 " +
        ff(q2) +
        " W。本题按" +
        { cold: "冷侧", hot: "热侧", mean: "两侧平均" }[p.base] +
        "计算 U。若差异明显，先检查单位和流量记录。",
      steps: [
        [
          "先按同一端配对",
          rev ? "热进 − 冷出，热出 − 冷进。" : "热进 − 冷进，热出 − 冷出。",
          "两端温差为 " + ff(a) + " K 和 " + ff(b) + " K。",
        ],
        ["求平均温差", "ΔTₗₘ = (ΔT₁ − ΔT₂) / ln(ΔT₁ / ΔT₂)", "当两端相同时直接取相同温差。"],
        [
          "核对热流率",
          "Q = ṁ cp |ΔT|。用本表单位计算时，乘积除以 3.6 得 W。",
          "相对差 = 两侧差值绝对值 ÷ 两侧平均值 × 100%。",
        ],
        [
          "代入面积",
          "U = Q / (A ΔTₗₘ) = " + ff(q) + " / (" + p.area + " × " + ff(delta) + ")",
          "更换流向时不会自动预测新的出口温度，需输入相应实测值。",
        ],
      ],
      tables: [
        {
          name: "冷热侧核对",
          head: ["侧别", "入口 ℃", "出口 ℃", "质量流量 kg/h", "热流率 W"],
          rows: [
            ["热侧", p.hIn, p.hOut, p.hot, q1],
            ["冷侧", p.cIn, p.cOut, p.cold, q2],
          ],
        },
      ],
    };
  },
};
export function peakStats(rows, from, to, baseline = "line") {
  need(
    Number.isInteger(from) && Number.isInteger(to) && from >= 0 && to < rows.length && to - from >= 2,
    "积分区间要从左向右，至少要包含三个点。请把右边界往右移。",
  );
  const points = rows.slice(from, to + 1),
    [x0, v0] = points[0],
    [x1, v1] = points.at(-1);
  need(points.length >= 3 && x1 > x0, "起点和终点间至少要有三个数据点。请拉开两个边界。");
  const ref = (x) =>
    baseline === "zero" ? 0 : baseline === "flat" ? v0 : v0 + ((x - x0) / (x1 - x0)) * (v1 - v0);
  const base = points.map(([x, v]) => [x, v, ref(x), v - ref(x)]);
  let sum = 0,
    idx = 0;
  for (let i = 0; i < base.length; i++) {
    const r = base[i],
      a = base[i - 1];
    if (i) sum += (r[0] - a[0]) * (r[3] + a[3]) * 0.5;
    r.push(sum);
    if (r[3] > base[idx][3]) idx = i;
  }
  return { sum, idx, base, top: base[idx] };
}
const peaks = {
  id: "peak",
  section: "数据与作图",
  title: "框选谱峰，计算面积",
  short: "谱图积分",
  intro: "选两点作为边界，换一条基线，比较同一座峰的面积变化。",
  initial: () => ({
    p: { from: 10, to: 48, baseline: "line", units: "time" },
    rows: span(0, 8, 161).map((x) => [
      +x.toFixed(3),
      +(
        0.05 +
        0.013 * x +
        1.17 * Math.exp(-sq((x - 2.1) / 0.45)) +
        0.7 * Math.exp(-sq((x - 5.2) / 0.68)) +
        0.005 * Math.cos(12 * x)
      ).toFixed(6),
    ]),
  }),
  columns: (p) => [
    p.units === "nm" ? "波长 (nm)" : p.units === "x" ? "横坐标 x" : "时间 (min)",
    "响应值",
  ],
  inputHelp: "按横坐标从小到大粘贴两列。积分按原始间隔计算，峰重叠时只给出选中区间的合计。",
  controls: () => [
    choose("units", "横轴含义", [
      ["time", "保留时间 min"],
      ["nm", "波长 nm"],
      ["x", "其他数值坐标"],
    ]),
    slider("from", "区间左边界", 0, 98, 0.1, "%"),
    slider("to", "区间右边界", 2, 100, 0.1, "%", "百分比按数据点序号划分，下方列出对应横坐标。"),
    choose("baseline", "基线位置", [
      ["line", "连接左右端点"],
      ["flat", "左端点水平线"],
      ["zero", "零线"],
    ]),
  ],
  guide: [
    ["看高亮区域", "两条虚线之间是当前积分范围，虚线外的数据照常保留。", "figure", "看峰"],
    ["选第二座峰", "把右端移到 85%，再把左端移到 44%，读一读峰顶位置。", "set-to", "调边界"],
    ["导出对照", "切换基线比较峰面积，逐点计算可存为 Excel。", "export", "保存"],
  ],
  quiz: [
    "基线下方的负值怎么处理？",
    ["用绝对值", "这次按带符号面积累加"],
    1,
    "这里用带符号梯形积分，负值会减小合计。",
  ],
  refs: [["https://docs.originlab.com/tutorials/integrate-peaks/", "Origin · 峰面积与基线"]],
  boundary: "按用户选区计算带符号面积。不做自动物质鉴定、重叠峰拆分或浓度结论。",
  calc({ rows, p }) {
    checkRows(rows, this.columns(p), 3);
    need(p.to > p.from, "右边界要大于左边界。先调大「区间右边界」，再移动左边界。");
    const n = rows.length - 1,
      rawA = Math.round((n * p.from) / 100),
      rawB = Math.round((n * p.to) / 100);
    const a = Math.min(n - 2, rawA),
      b = Math.max(a + 2, rawB);
    const { base, top, sum } = peakStats(rows, a, b, p.baseline),
      x0 = base[0][0],
      x1 = base.at(-1)[0];
    const units = p.units === "time" ? "min" : p.units === "nm" ? "nm" : "";
    const viz = chart(
      "积分范围",
      [
        { name: "原始信号", p: rows },
        { p: base.map((r) => [r[0], r[2]]), name: "基线", dash: true, c: clay },
      ],
      {
        x: this.columns(p)[0],
        y: "信号",
        marks: [{ x: top[0], y: top[1], label: "峰顶 " + fmt(top[0]) }],
        under: ({ x, y, t, b }) =>
          line(x(x0), t, x(x0), b, clay, 1.4, 'stroke-dasharray="4 4"') +
          line(x(x1), t, x(x1), b, clay, 1.4, 'stroke-dasharray="4 4"') +
          polygon(
            [
              ...base.map((r) => [x(r[0]), y(r[1])]),
              [x(x1), y(base.at(-1)[2])],
              [x(x0), y(base[0][2])],
            ],
            "#eab88066",
          ),
      },
    );
    return {
      title: "选区 " + fmt(x0) + " 至 " + fmt(x1) + " " + units,
      hint: base.length + " 点",
      viz,
      metrics: [
        ["净峰面积", sum, units ? "响应·" + units : "响应·x"],
        ["峰顶位置", top[0], units],
        ["基线以上高度", top[3]],
      ],
      insight:
        "最高点按扣除基线后的响应确定。含 " +
        base.filter((v) => v[3] < -1e-10).length +
        " 个基线下方的读数，负值按原符号处理。",
      warnings: [
        ...(a !== rawA || b !== rawB
          ? ["选中范围不足三个采样点，已扩到相邻的三个原始点。请核对图上的实际边界。"]
          : []),
        ...(top[3] <= 0 ? ["当前区间没有高于基线的峰。请换一段试试。"] : []),
      ],
      steps: [
        [
          "确定计算范围",
          "选第 " + (a + 1) + " 至 " + (b + 1) + " 行，保留原始横坐标。",
          "若横轴不等距，每一段要单独计算宽度。",
        ],
        ["扣基线", "净信号 h = 原信号 − 基线。", "若两侧基线有明显漂移，请比较不同选区。"],
        ["累加梯形", "面积 = Σ (hᵢ + hᵢ₊₁) × (xᵢ₊₁ − xᵢ) / 2", "右边界处的累计值就是本次合计。"],
      ],
      tables: [
        { name: "积分明细", head: [...this.columns(p), "基线", "净信号", "累计面积"], rows: base },
      ],
    };
  },
};
import { calib } from "./pharm.js";
import { overlay } from "./paired-plot.js";
export const chem = [
  kinetics,
  vapor,
  vle,
  pipe,
  heat,
  trays,
  plot,
  overlay,
  repeat,
  { ...calib, section: "数据与作图" },
  peaks,
  molecules,
];
