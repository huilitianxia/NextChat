import { curveBook } from "./curve-book.js";
import { dataType } from "./office.js";
import {
  button,
  save,
  fmt,
  checkRows,
  need,
  fit,
  span,
  slider,
  field,
  choose,
  showEq,
} from "./base.js";
import { chart, twoPoint, line, dot, polygon, clay, tint, blue } from "./charts.js";
const school = "仅限虚构的单次课堂数据练习，不接收真实患者资料，不用于诊疗、选药或确定剂量。";
const f = (v) => fmt(v, 5);
const ncaRefs = [
  [
    "https://onlinehelp.certara.com/phoenix/8.4/Phoenix_UserDocs/NCA_Object/NCA_parameter_formulas.htm",
    "Certara · 非房室参数定义",
  ],
  ["https://onlinehelp.certara.com/phoenix/8.3/topics/ncacomprules.htm", "Certara · 计算规则"],
];
const pdRefs = [
  ["https://www.bumc.bu.edu/ppb/pharmacology-glossary/", "波士顿大学 · 药理学术语"],
  ["https://www.ncbi.nlm.nih.gov/books/NBK507791/", "NCBI Bookshelf · 药效学概念"],
];
const reference = [
  [
    "https://chem.libretexts.org/Bookshelves/Analytical_Chemistry/Analytical_Chemistry_2.1_by_David_Harvey/Analytical_Chemistry_2.1_%28Harvey%29/05%3A_Standardizing_Analytical_Methods/5.04%3A_Linear_Regression_and_Calibration_Curves",
    "定量分析 · 线性回归与校准曲线",
  ],
];
export function pkStats(rows, n) {
  const max = Math.max(...rows.map((r) => r[1]));
  const first = rows.findIndex((r) => r[1] === max),
    repeated = rows.filter((r) => r[1] === max).length;
  let auc = 0;
  const store = rows.map(([t, c], i) => {
    const [prev, value] = i ? rows[i - 1] : [t, c],
      dt = t - prev,
      slice = dt * (value + c) * 0.5;
    auc += slice;
    return [t, c, dt, slice, auc];
  });
  const last = rows.slice(-n);
  let slope = null,
    reason = "";
  if (max <= 0) reason = "整列没有正数，无法估计末端半衰期。";
  else if (last.length < n || rows.length - n <= first)
    reason = "峰后取不到 " + n + " 个末端点。请减少点数，或补充已有的后段实测记录。";
  else if (last.some(([t, c], i) => c <= 0 || (i > 0 && c >= last[i - 1][1])))
    reason = "所选末段含零值、回升或重复浓度。为免误读，本练习只拟合连续为正、严格下降的末段。";
  else {
    const q = fit(
      last.map((a) => a[0]),
      last.map((a) => Math.log(a[1])),
    );
    if (q.m < 0 && q.r2 !== null && Number.isFinite(Math.log(2) / q.m)) slope = q;
    else reason = "没有可识别的负斜率，未估算半衰期。";
  }
  return {
    max,
    first,
    repeated,
    tmax: rows[first][0],
    auc,
    store,
    last,
    slope,
    reason,
    half: slope ? Math.log(2) / -slope.m : null,
  };
}
const curve = {
  id: "curve",
  title: "读懂药时曲线",
  short: "药时曲线",
  section: "药物动力学",
  intro: "图上最高的点在哪里？把两列读数换成习题里的时间和浓度，边看边算。",
  initial: () => ({
    rows: [
      [0, 0],
      [0.5, 3.2],
      [1, 5.9],
      [2, 8],
      [3, 7.1],
      [4, 6.02],
      [6, 4.24],
      [8, 3],
      [10, 2.12],
      [12, 1.5],
    ],
    p: { time: "h", unit: "mg/L", view: "all", zone: 35, last: "4" },
  }),
  columns: (p) => ["时间 (" + p.time + ")", "浓度 (" + p.unit + ")"],
  dataLabel: "时间和浓度",
  inputHelp:
    "第一列写采样时间，第二列写同一条教学曲线的浓度。不要录入姓名、药量或真实病历。低于定量限的值请按课程要求预先处理，不要擅自写 0。",
  controls: (s) => [
    choose(
      "time",
      "时间单位",
      [
        ["h", "小时 h"],
        ["min", "分钟 min"],
      ],
      "和表格保持一致，切换只改读数含义。",
    ),
    choose("unit", "浓度单位", [
      ["mg/L", "mg/L"],
      ["μg/mL", "μg/mL"],
      ["ng/mL", "ng/mL"],
      ["μg/L", "μg/L"],
    ]),
    choose("view", "我想看什么", [
      ["all", "先找峰值和面积"],
      ["tail", "再看末端直线"],
    ]),
    ...(s.p.view === "all"
      ? [slider("zone", "选一块小梯形", 0, 100, 1, "%", "左右拖动，看图中哪一段被涂成橙色。")]
      : []),
    choose(
      "last",
      "末端取几点",
      [
        ["3", "最后 3 个点"],
        ["4", "最后 4 个点"],
        ["5", "最后 5 个点"],
        ["6", "最后 6 个点"],
      ],
      "请对照半对数图选取峰后的直线段。",
    ),
  ],
  guide: [
    [
      "先找到最高点",
      "橙色圆点是观测到的最高浓度。往下看横轴，就知道它出现的时间。",
      "figure",
      "指给我看",
    ],
    [
      "面积从哪里来",
      "拖动「选一块小梯形」。这一块的面积等于两次浓度的平均数乘时间差。",
      "set-zone",
      "试着拖",
    ],
    ["现在换你的表", "准备好两列习题数据。没有 Excel 也能逐格填写。", "data", "打开表格"],
    [
      "带走本题记录",
      "Word 里有图和推导，Excel 里可查每段的面积。记得先核对表头单位。",
      "export",
      "去保存",
    ],
  ],
  tutorial: [
    "AUC 指这里整条曲线下方的面积。本页只累加首个记录时刻到最后一个记录时刻，首行未从 0 开始时不补零。",
    "末端点选择用于练习。半衰期是所选直线段的估算值，最后几点不一定已进入对数线性末段。",
  ],
  quiz: [
    "已知相邻浓度为 8 和 6 mg/L，间隔 2 h，这段梯形面积是多少？",
    ["7 mg·h/L", "14 mg·h/L", "28 mg·h/L"],
    1,
    "先算平均浓度 (8 + 6) ÷ 2 = 7，再乘上 2 小时。",
  ],
  refs: ncaRefs,
  boundary: school,
  calc({ p, rows }) {
    checkRows(rows, this.columns(p), 2);
    need(
      rows.every(([t, c]) => t >= 0 && c >= 0),
      "采样时间和浓度应当是非负数。没有记录的点请不要补成 0。",
    );
    const a = pkStats(rows, +p.last);
    const i = 1 + Math.round(((rows.length - 2) * p.zone) / 100),
      start = rows[i - 1],
      end = rows[i],
      u = p.unit + " · " + p.time;
    const maxRow = [{ x: a.tmax, y: a.max, label: "峰值 " + fmt(a.max), color: clay }];
    const segmented = p.view === "tail" && a.slope;
    const viz = segmented
      ? chart(
          "末端半对数直线",
          [
            {
              name: "拟合线",
              p: twoPoint(
                a.slope,
                a.last.map((r) => r[0]),
              ),
            },
            {
              mode: "points",
              p: a.last.map(([t, c]) => [t, Math.log(c)]),
              name: "所选读数",
              c: clay,
            },
          ],
          { x: "时间 / " + p.time, y: "ln(C / Cᵤ)" },
        )
      : chart("课堂药时曲线", [{ name: "采样浓度", p: rows, dots: true, fill: true }], {
          x: "时间 / " + p.time,
          y: "浓度 / " + p.unit,
          zero: true,
          marks: maxRow,
          under: ({ x, y }) =>
            polygon(
              [
                [x(start[0]), y(0)],
                [x(start[0]), y(start[1])],
                [x(end[0]), y(end[1])],
                [x(end[0]), y(0)],
              ],
              "#f4cfa4",
              "#bd6c34",
              1.5,
            ),
        });
    const warnings = [];
    if (a.repeated > 1) warnings.push("最高浓度在多个时刻出现。达峰时间取最早的一次。");
    if (rows[0][0] !== 0)
      warnings.push("时间从 " + f(rows[0][0]) + " " + p.time + " 开始。之前的面积没有包含在内。");
    if (a.reason) warnings.push(a.reason);
    if (a.slope?.r2 < 0.95)
      warnings.push("所选末段的直线拟合偏离较大。请复核取点，勿只凭一个半衰期下结论。");
    const seg =
      "第 " +
      i +
      " 段　(" +
      f(start[1]) +
      " + " +
      f(end[1]) +
      ") ÷ 2 × (" +
      f(end[0]) +
      " − " +
      f(start[0]) +
      ") = " +
      f(a.store[i][3]) +
      " " +
      u;
    return {
      title: segmented ? "观察最后 " + p.last + " 个点" : "浓度随时间变化",
      actions: button("artifact", "下载公式工作簿", "primary", "down", 'data-i="0"'),
      hint: segmented ? "只看峰后末段" : "首末点间的面积",
      viz,
      metrics: [
        ["最高浓度 Cmax", a.max, p.unit],
        ["达峰时间 Tmax", a.tmax, p.time],
        ["观测区间 AUC", a.auc, u],
        ["末端半衰期", a.half, a.half ? p.time : "暂不估计"],
      ],
      insight: segmented
        ? "末段斜率为 " +
          f(a.slope.m) +
          "，R² 为 " +
          f(a.slope.r2) +
          "。改一下末端点数，观察半衰期是否稳定。"
        : seg + "。把所有小梯形加起来，就得到这段时间的总面积。",
      steps: [
        [
          "先找最高点",
          "第 " + (a.first + 1) + " 行的浓度最高，为 " + f(a.max) + " " + p.unit + "。",
          "最高点的时间是 " + f(a.tmax) + " " + p.time + "。未在采样点之间补造峰值。",
        ],
        ["再算每个小梯形", seg, "每段面积 = (前一个浓度 + 后一个浓度) / 2 × 时间差。"],
        [
          "加起来得到观测区间面积",
          "AUC = " + f(a.auc) + " " + u,
          "只对第一个点到最后一个点做线性梯形积分，没有外推到无穷。",
        ],
        [
          "最后检查半衰期",
          a.slope
            ? "ln(C / Cᵤ) = " +
              showEq(a.slope.m, a.slope.b, "t") +
              "，t½ = ln 2 / (−斜率) = " +
              f(a.half) +
              " " +
              p.time
            : a.reason,
          "Cᵤ 为一个所选浓度单位。仅在所选峰后末段可近似对数线性时解释。",
        ],
      ],
      tables: [
        {
          name: "逐段面积",
          head: [...this.columns(p), "与上行时间差", "本段面积", "累计面积"],
          rows: a.store,
        },
        ...(a.slope
          ? [
              {
                name: "末端拟合",
                head: [...this.columns(p), "自然对数", "对数预测值", "残差"],
                rows: a.last.map(([t, c], i) => [t, c, Math.log(c), a.slope.pred[i], a.slope.res[i]]),
              },
            ]
          : []),
      ],
      warnings,
    };
  },
  files(s) {
    return [
      [
        "药时曲线公式版 · Excel",
        "改「输入数据」的蓝色数值，图表、峰值和面积随之更新。保留原行数和单位，保存后可以读回。",
        async () =>
          save(
            "药时曲线-课堂复算.xlsx",
            await curveBook(curve, s, pkStats(s.rows, +s.p.last)),
            dataType,
          ),
      ],
    ];
  },
};
export const calib = {
  id: "standard",
  short: "标准曲线",
  title: "用标准曲线反算浓度",
  section: "药物分析",
  intro: "标准液放表格，未知样品单独填。看一眼交点，理解怎样从吸光度反查浓度。",
  initial: () => ({
    rows: [
      [0, 0.008],
      [2, 0.151],
      [4, 0.296],
      [6, 0.449],
      [8, 0.591],
      [10, 0.734],
    ],
    p: { unit: "μg/mL", unknown: 0.38, dilution: 5 },
  }),
  columns: (p) => ["标准浓度 (" + p.unit + ")", "吸光度 A"],
  dataLabel: "只填已知的标准液",
  inputHelp:
    "只填标准液的已知浓度和实测吸光度。未知样品的吸光度在主页面单独输入，别把它也放进拟合表。",
  controls: () => [
    choose("unit", "标准浓度单位", [
      ["μg/mL", "μg/mL"],
      ["mg/L", "mg/L"],
      ["ng/mL", "ng/mL"],
    ]),
    field("unknown", "未知样品吸光度", -1e5, 1e5, "A", "例题中未知样品读数为 0.38。"),
    field("dilution", "稀释倍数", 1, 1e6, "倍", "没有稀释就填 1。稀释到原体积的 5 倍就填 5。"),
  ],
  guide: [
    ["先用已知值画线", "绿色点只放标准液。越靠近直线，残差越小。", "figure", "看标准点"],
    [
      "给未知样品找位置",
      "改吸光度，看看橙色交点往哪里走。超出标准范围时暂停反算。",
      "set-unknown",
      "改读数",
    ],
    ["带回原样", "检查是否需要乘稀释倍数。点击过程，看完整代入式。", "math", "看代入"],
  ],
  quiz: [
    "测之前没有稀释，「稀释倍数」应该填几？",
    ["0", "1", "100"],
    1,
    "没有稀释时浓度不变，所以乘 1。",
  ],
  refs: reference,
  boundary: "供教材中的线性校准练习。保留截距，横轴视作已知。不作药品质量或临床样本结论。",
  calc({ p, rows }) {
    checkRows(rows, this.columns(p), 3, false);
    const xs = rows.map((r) => r[0]);
    need(
      xs.every((x) => x >= 0) && new Set(xs).size >= 3,
      "至少要有三个不同的非负标准浓度。可以包含重复测量。",
    );
    const f0 = fit(
      xs,
      rows.map((r) => r[1]),
    );
    need(f0.m > 0, "本题要求正斜率。请检查浓度与吸光度是否选错列，或核对异常读数。");
    const x = (p.unknown - f0.b) / f0.m,
      l = Math.min(...xs),
      h = Math.max(...xs),
      inRange = x >= l && x <= h;
    const warn = [];
    if (!inRange)
      warn.push(
        "反算值超出标准范围 " +
          l +
          " 至 " +
          h +
          " " +
          p.unit +
          "，已停止报告未知浓度。请检查单位、读数和校准范围。",
      );
    if (f0.r2 < 0.99)
      warn.push("标准点偏离直线，先查看残差和实验要求。不要为了提高 R² 随意删除数据。");
    return {
      title: "浓度与吸光度",
      hint: "保留截距",
      viz: chart(
        "校准曲线",
        [
          { name: "拟合直线", p: twoPoint(f0, xs), c: blue },
          { name: "标准点", p: rows, mode: "points", c: tint },
        ],
        {
          x: "标准浓度 / " + p.unit,
          y: "吸光度 A",
          zero: true,
          marks: inRange ? [{ x, y: p.unknown, label: "样品 " + fmt(x) }] : [],
          under: ({ x: px, y, left }) =>
            inRange
              ? line(left, y(p.unknown), px(x), y(p.unknown), clay, 1.6, 'stroke-dasharray="6 4"')
              : "",
        },
      ),
      metrics: [
        ["待测液", inRange ? x : null, p.unit],
        ["稀释前原样", inRange ? x * p.dilution : null, p.unit],
        ["拟合 R²", f0.r2],
      ],
      insight: inRange
        ? "先从纵轴找到 " +
          p.unknown +
          "，水平移到直线，再垂直往下读出浓度。把这项读数乘 " +
          p.dilution +
          "，得到稀释前的值。"
        : "这条直线只在标准浓度覆盖的区间内使用。表中仍可查各标准点的拟合残差。",
      warnings: warn,
      steps: [
        ["先看直线方程", "A = " + showEq(f0.m, f0.b, "c"), "横轴 c 是标准浓度，纵轴 A 是吸光度。"],
        [
          "从吸光度反查浓度",
          inRange
            ? "c = (" + p.unknown + " − (" + f(f0.b) + ")) / " + f(f0.m) + " = " + f(x) + " " + p.unit
            : "不在校准区间内，停止反算。",
          "保留截距，未强制过零。",
        ],
        [
          "还原稀释倍数",
          inRange
            ? f(x) + " × " + p.dilution + " = " + f(x * p.dilution) + " " + p.unit
            : "不计算原样浓度。",
          "表格计算用完整数值，只在显示时保留有效数字。",
        ],
      ],
      tables: [
        {
          name: "标准点复核",
          head: [...this.columns(p), "拟合值", "残差"],
          rows: rows.map((r, i) => [...r, f0.pred[i], f0.res[i]]),
        },
      ],
    };
  },
};
export const effectAt = (c, emax, ec) => (emax * c) / (ec + c);
const effect = {
  id: "effect",
  title: "分清效价与最大效应",
  short: "药效曲线",
  section: "药理学",
  intro: "两条虚构曲线，先比谁能达到更高，再比谁更早到达各自的一半。",
  initial: () => ({ p: { emax: 65, ec: 2, at: 5 } }),
  controls: () => [
    slider("ec", "B 达到半效应的浓度", 0.5, 50, 0.5, "相对值", "EC₅₀ 越小，曲线半高点越靠左。"),
    slider("emax", "B 的最大效应", 10, 125, 5, "相对值", "改变曲线的上限。"),
    slider("at", "观察浓度", 0.1, 100, 0.1, "相对值", "比较同一浓度下的反应。"),
  ],
  guide: [
    [
      "先找各自的一半",
      "圆点所在位置是各自最大效应的一半。两点的纵坐标可能不同。",
      "figure",
      "看圆点",
    ],
    ["只移动半高点", "改第一个滑杆，看看橙色曲线向左还是向右。", "set-ec", "动手试"],
    ["再改上限", "只改最大效应时，半高点的横坐标还能保持吗？", "set-emax", "改上限"],
  ],
  refs: pdRefs,
  boundary: "使用无量纲虚构数据的 Emax 教学模型，无基线效应，Hill 系数为 1。不能据此换算实际用量。",
  quiz: [
    "B 的 EC₅₀ 更低，能推出 B 的最大效应一定更大吗？",
    ["能", "不能"],
    1,
    "EC₅₀ 描述各自的半高位置，最大效应由纵向的上限决定。",
  ],
  calc({ p }) {
    const xs = span(-2, 3, 150).map((x) => 10 ** x),
      a = effectAt(p.at, 100, 10),
      b = effectAt(p.at, p.emax, p.ec);
    const e = (c, x) => xs.map((v) => [v, effectAt(v, c, x)]);
    return {
      title: "浓度与效应",
      hint: "横轴为对数刻度",
      viz: chart(
        "两条 Emax 曲线",
        [
          { name: "参照 A", p: e(100, 10) },
          { name: "比较 B", p: e(p.emax, p.ec), c: clay },
        ],
        {
          x: "相对浓度",
          y: "相对效应",
          xlog: true,
          yrange: [0, 135],
          marks: [
            { x: 10, y: 50, color: tint },
            { x: p.ec, y: p.emax / 2, color: clay },
          ],
          over: ({ x, y, t, b: bottom }) =>
            line(x(p.at), t, x(p.at), bottom, "#75847e", 1.5, 'stroke-dasharray="5 4"') +
            dot(x(p.at), y(a), 4, tint) +
            dot(x(p.at), y(b), 4, clay),
        },
      ),
      metrics: [
        ["此处 A 效应", a],
        ["此处 B 效应", b],
        ["B 的半高值", p.emax / 2],
      ],
      insight:
        "B 达到自身最大效应的一半需要的浓度" +
        (p.ec < 10 ? "较小" : p.ec > 10 ? "较大" : "与 A 相同") +
        "。B 的效应上限" +
        (p.emax > 100 ? "较高" : p.emax < 100 ? "较低" : "与 A 相同") +
        "。这是两个独立的问题。",
      steps: [
        [
          "固定参照",
          "A 的 Emax = 100，EC₅₀ = 10。",
          "B 的对应数值为 " + p.emax + " 和 " + p.ec + "。",
        ],
        [
          "比较各自的半高点",
          "E = Emax × C / (EC₅₀ + C)",
          "取 C = EC₅₀ 时，分子分母约简得 E = Emax / 2。",
        ],
        [
          "同一位置逐条读图",
          "C = " + p.at + " 时，A = " + f(a) + "，B = " + f(b) + "。",
          "最大效应不同时，比较效价要明确终点和效应水平。",
        ],
      ],
      tables: [
        {
          name: "效应对比",
          head: ["相对浓度", "A 效应", "B 效应"],
          rows: xs.map((c) => [c, effectAt(c, 100, 10), effectAt(c, p.emax, p.ec)]),
        },
      ],
    };
  },
};
const deck = [
  ["看一列采样结果，Cmax 指哪一个值？", "观察到的最高浓度。真正的峰可能位于两次取样之间。", "药动学"],
  [
    "Tmax 与 Cmax 的单位有什么区别？",
    "Tmax 是时间。Cmax 是浓度。做题前先圈出时间轴和浓度轴各自的单位。",
    "药动学",
  ],
  [
    "为什么 AUC 的单位里还有时间？",
    "它是浓度对时间的积分。若两轴是 mg/L 和 h，面积单位便是 mg·h/L。",
    "药动学",
  ],
  [
    "相邻两次采样间隔不同，还能直接把浓度相加吗？",
    "不能这样计算面积。线性梯形法每段都要乘各自的时间差。",
    "药动学",
  ],
  [
    "在对数线性末段，半衰期怎样从斜率算出？",
    "把浓度取自然对数后对时间回归。斜率为负时，半衰期约为 ln 2 除以斜率的绝对值。",
    "药动学",
  ],
  [
    "为什么不能把 0 直接放进 ln(C) 拟合？",
    "0 的自然对数无定义。不要擅自把缺失值或低于定量限的读数填为正数。",
    "药动学",
  ],
  ["EC₅₀ 表示什么？", "在无基线的 Emax 模型中，EC₅₀ 对应达到自身最大效应一半时的浓度。", "药效学"],
  [
    "Emax 反映哪一个维度？",
    "给定实验系统下的最大效应。它是曲线的上限，不能用来表示实际给药量。",
    "药效学",
  ],
  [
    "效能与效价强度如何区分？",
    "效能关注能达到多大效应。效价强度关注达到特定可比效应需要多少浓度或剂量。",
    "药效学",
  ],
  [
    "激动剂和拮抗剂在概念上有什么不同？",
    "激动剂与受体结合并激活它。拮抗剂可阻止激动作用，本题只讨论受体层面。",
    "药效学",
  ],
  [
    "部分激动剂的“部分”指什么？",
    "同一实验系统内，即使占据受体，也可能达不到完全激动剂的最大反应。",
    "药效学",
  ],
  [
    "看到两条曲线交叉，先问哪件事？",
    "先明确比较的效应终点、浓度和所用模型。不同浓度下两条曲线的相对高低可能改变。",
    "药效学",
  ],
];
import { revisionCards } from "./deck.js";
const recall = revisionCards(deck, { id: "pharm", refs: [...ncaRefs, ...pdRefs] });
import { dissolution } from "./dissolution.js";
import { repeat } from "./repeat.js";
import { plot } from "./plot.js";
import { overlay } from "./paired-plot.js";
export const pharm = [
  curve,
  calib,
  dissolution,
  effect,
  recall,
  { ...plot },
  { ...overlay },
  { ...repeat },
];
