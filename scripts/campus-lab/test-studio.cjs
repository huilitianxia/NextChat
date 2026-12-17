// Local numerical checks. No model requests or student data.
const assert = require("node:assert/strict");
const es = require("esbuild"),
  path = require("node:path");
const build = es.buildSync({
  absWorkingDir: __dirname,
  stdin: {
    contents: [
      "base",
      "read-axis",
      "bench",
      "sun-raster",
      "board-art",
      "sun-math",
      "units",
      "sheet-guess",
      "paired-plot",
      "../study/practice",
      "../study/cloze",
      "../engine/notes",
      "../engine/practice",
      "deck",
      "pocket-frame",
      "pocket",
      "spectrum",
      "mol-format",
      "geometry",
      "netlist",
      "vcd",
      "vle",
      "dissolution",
      "repeat",
      "reshape",
      "chem",
      "pharm",
      "power",
      "space",
      "clinic",
      "pick",
      "signals",
      "digital",
      "classroom",
      "ortho-data",
      "ortho-render",
      "molecules",
    ]
      .map((n) => 'export * from "./studio/' + n + '.js"')
      .join("\n"),
    resolveDir: __dirname,
  },
  platform: "node",
  format: "cjs",
  write: false,
  bundle: true,
  logLevel: "silent",
  define: { __DRAW_WORKER__: '""', __ROOM_WORKER__: '""', __VENDOR_PATHS__: "{}" },
});
const m = { exports: {} };
new Function("require", "module", "exports", build.outputFiles[0].text)(require, m, m.exports);
const T = m.exports;
const near = (actual, expected, tolerance = 1e-8) =>
  assert.ok(
    Number.isFinite(actual) && Math.abs(actual - expected) < tolerance,
    actual + " vs " + expected,
  );
const find = (set, key) => set.find((v) => v.id === key);
// Four independent ticks, with a tilted image, reverse scale, and a nonzero origin.
{
  const cal = T.calibrate(
    [
      [20, 30],
      [120, 40],
      [110, 210],
      [119, 120],
    ],
    [-3, 5, 12, 3],
  );
  const q = cal([65.5, 80]);
  const t = ((65.5 - 20) * -90 - (80 - 30) * 9) / -9090;
  const f = (100 * (80 - 210) - 10 * (65.5 - 110)) / -9090;
  near(q.values[0], -3 + 8 * t);
  near(q.values[1], 12 - 9 * f);
  assert(q.outside);
  const log = T.calibrate(
    [
      [100, 10],
      [300, 10],
      [3, 500],
      [3, 100],
    ],
    ["1e-2", 100, 10, 1000],
    [true, true],
  );
  near(log([200, 300]).values[0], 1);
  near(log([200, 300]).values[1], 100);
  assert(!log([200, 300]).outside);
  const box = [
    [32, 18],
    [32, 118],
    [40, 55],
    [140, 55],
  ];
  assert.deepEqual(T.calibrate(box, [10, 0, 0, 100])([100, 78]).values, [4, 60]);
  for (const [ticks, labels, flags] of [
    [box.slice(0, 3), [1, 2, 3, 4]],
    [box, [0, 0, 0, 10]],
    [box, [0, 1, "", -2]],
    [box, [0, 1, 0, 10], [true, false]],
    [
      [
        [0, 1],
        [1, 1],
        [4, 50],
        [45, 60],
      ],
      [0, 2, 3, 4],
    ],
    [
      [
        [0, 0],
        [100, 0],
        [10, 0],
        [55, 3],
      ],
      [1, 10, 11, 55],
    ],
  ])
    assert.throws(() => T.calibrate(ticks, labels, flags));
  for (let i = 0; i < 200; i++) {
    const r = i * 0.07,
      u = [120 * Math.cos(r), 120 * Math.sin(r)],
      w = [75 * Math.cos(r + 1.44), 75 * Math.sin(r + 1.44)];
    const xy = (s, t) => [50 + u[0] * s + w[0] * t, 120 + u[1] * s + w[1] * t];
    const at = T.calibrate(
      [xy(0, 0), xy(1, 0), xy(0, 0.1), xy(0, 0.9)],
      [-3, 107, 1, 1000],
      [false, true],
    );
    const [x, y] = at(xy(0.67, 0.7)).values;
    near(x, 70.7);
    near(y, 10 ** 2.25);
  }
}
{
  const pages = [
    {
      n: 1,
      text: "第 1 章 记录与单位\n0 0\n2 40\n记录读数时需要同时保留物理量的单位。",
      lead: "0 0",
      method: "text",
      grade: -1,
    },
    {
      n: 2,
      text: "第 2 章 时间序列\n时间 (h)\n浓度 (mg/L)\n时间序列需要按时间先后排列，才能看清先后的变化。",
      lead: "第 2 章 时间序列",
      method: "text",
    },
    { n: 3, text: "0 0\n1 23\n4 12", method: "ocr", score: 55 },
    { n: 4, text: "", method: "blank" },
  ];
  const book = T.outline(pages);
  assert.equal(book.entries[0].title, "记录与单位");
  assert.equal(book.entries[1].title, "时间序列");
  assert.equal(book.entries[2].title, "请核对原页");
  const cards = T.courseCards(book.entries).map((q) => q.row);
  assert.equal(cards.length, 2);
  assert.equal(cards[0][2], "还要练");
  const imported = T.pastedCards(T.cardFile(cards));
  assert.equal(imported[0][3], -1);
  assert.equal(imported[1][1], cards[1][1]);
  const old = T.pastedCards(
    "第 1 页　关于第一节？\n这是参考原文\n\n第 2 页　问题二\n本页可用正文较少，建议对照原页。",
  );
  assert.equal(old.length, 1);
  assert.equal(old[0][1], "这是参考原文");
  assert(T.eligible("table", "power/scope") && !T.eligible("graph", "power/scope"));
  for (const key of Object.keys(T.majors)) assert(T.eligible("cards", key + "/cards"));
  assert(!T.eligible("table", "__proto__"));
  const packet = {
    kind: "cells",
    page: 42,
    rows: [
      ["时间", "浓度"],
      ["0", "3"],
    ],
  };
  assert(T.safeInput("chem/plot", packet));
  assert(!T.safeInput("clinic/slide", packet));
  assert(!T.safeInput("chem/plot", { ...packet, rows: [["one"]] }));
  assert(!T.safeInput("chem/plot", { ...packet, page: 0 }));
  assert(!T.safeInput("chem/plot", { ...packet, rows: [["ok", "x".repeat(6001)]] }));
}
{
  const raw = [
    ["frequency grid=3", "V(in)", "V(mid)", "V(out)"],
    [10, 1, 0.3, 1],
    [20, 2, 0.5, 0.2],
  ];
  const ratio = T.readSweep(raw, T.guessSweep(raw));
  near(ratio[1][1], -20);
  near(ratio[0][1], 0);
  const db = [
    ["频率 kHz", "增益 dB"],
    [1, 0],
    [10, -3],
  ];
  assert.deepEqual(T.readSweep(db, T.guessSweep(db)), [
    [1000, 0],
    [10000, -3],
  ]);
  assert.deepEqual(
    T.readSweep(
      [
        [1, 1],
        [10, 0.1],
      ],
      {
        ...T.guessSweep([
          [1, 1],
          [10, 0.1],
        ]),
        mode: "ratio",
      },
    ),
    [
      [1, 0],
      [10, -20],
    ],
  );
  assert.throws(() =>
    T.checkedSweep([
      [1, 0],
      [1, 1],
    ]),
  );
  assert.throws(() =>
    T.checkedSweep([
      [10, 1],
      [5, 1],
    ]),
  );
  assert.throws(() =>
    T.checkedSweep([
      [0, 0],
      [1, 1],
    ]),
  );
  assert.throws(() => T.readSweep(raw, { ...T.guessSweep(raw), y: 0 }));
  assert.throws(() =>
    T.readSweep(
      [
        [1, 1],
        [2, 0],
      ],
      {
        ...T.guessSweep([
          [1, 1],
          [2, 0],
        ]),
        mode: "ratio",
      },
    ),
  );
  const measured = T.sweepDiff(ratio, (f) => (f === 10 ? 0 : -19));
  assert.equal(measured.table.rows[1][3], -1);
  assert(measured.note.includes("20 Hz"));
}
{
  const plan = (a, b) => T.planUnits([a], [0], [b]);
  const cases = [
    ["t/min", "时间 (h)", 90, 1.5],
    ["时间(秒)", "(ms)", 0.35, 350],
    ["t (μs)", "(s)", 1e3, 0.001],
    ["c [mg/L]", "(μg/mL)", 0.5, 0.5],
    ["含量 (mg·L⁻¹)", "(ng/mL)", 0.15, 150],
    ["c (mg/mL)", "浓度（mg/L）", 0.02, 20],
    ["mmol/L", "(mol/L)", 0.12, 0.00012],
    ["T [K]", "温度 (℃)", 293.15, 20],
    ["温度 (°C)", "(K)", 20, 293.15],
    ["V(mV)", "(V)", 12, 0.012],
    ["流量(m³/h)", "(L/min)", 6, 100],
    ["P (MPa)", "(kPa)", 0.4, 400],
    ["P (mPa)", "(Pa)", 1, 0.001],
    ["P (bar)", "(Pa)", 1, 1e5],
  ];
  for (const [from, to, n, want] of cases) {
    const result = plan(from, to);
    assert(!result.reasons.length && result.pending.length === 1, from);
    const r = result.pending[0];
    near(+r.convert(n), want);
    assert.equal(r.convert(""), "");
    assert.equal(r.convert("没填"), "没填");
    near(+plan(to, from).pending[0].convert(r.convert(n)), n);
  }
  assert(plan("mg/L", "mol/L").reasons[0].includes("摩尔质量"));
  assert(plan("温差 (°C)", "温度 (K)").reasons.length);
  assert(
    T.planUnits(["T (K)", "真空度 (kPa)"], [0, 1], ["温度 (K)", "绝对蒸气压 (kPa)"], {}, "vapor")
      .reasons.length,
  );
  assert(!T.unitOf("mg/kg"));
  assert(!T.unitOf("m/s"));
}
{
  const p = { lat: 30, lon: 120, hour: 12, day: "winter", north: 0 };
  const winter = T.solar(p),
    summer = T.solar({ ...p, day: "summer" });
  assert(winter.active && winter.altitude > 36 && winter.altitude < 37);
  assert(summer.altitude > 83 && summer.altitude < 84);
  assert(T.solar(p, 9).dx < 0 && T.solar(p, 15).dx > 0);
  const east = T.solar({ ...p, north: 90 }, 9);
  near(east.dx, T.solar(p, 9).dy);
  near(east.dy, -T.solar(p, 9).dx);
  assert(!T.solar(p, 0).active);
  const box = [
    [0, 0, 0],
    [2, 0, 0],
    [2, 2, 0],
    [0, 2, 0],
    [0, 0, 10],
    [2, 0, 10],
    [2, 2, 10],
    [0, 2, 10],
  ];
  const indices = [
    [0, 1, 2, 3],
    [4, 5, 6, 7],
    [0, 1, 5, 4],
    [1, 2, 6, 5],
    [2, 3, 7, 6],
    [3, 0, 4, 7],
  ];
  const cube = indices.flatMap(([a, b, c, d]) => [a, b, c, a, c, d].flatMap((i) => box[i]));
  const range = T.drawingRange([{ mesh: cube, lines: [], points: [] }]);
  const scene = {
    meshes: [cube],
    range,
    z: 0,
    frames: [
      { active: true, dx: 1, dy: 0 },
      { active: true, dx: 0, dy: 0 },
      { active: false, dx: 0, dy: 0 },
    ],
  };
  const [flat, high, night] = T.drawShadows(scene, 1000, 500);
  const points = T.drawShadows(
    {
      ...scene,
      spots: [
        [6, 1],
        [11, 3],
      ],
      times: scene.frames,
    },
    700,
    420,
  );
  assert.deepEqual(points[0].series, [
    [1, 0, -1],
    [0, 0, -1],
  ]);
  const custom = T.drawShadows(
    { ...scene, frames: [...scene.frames, { active: true, dx: -11, dy: 0 }], fixedFrames: 3 },
    1000,
    500,
  );
  assert.equal(custom[0].area, flat.area);
  assert.equal(custom[0].scale, custom[2].scale);
  assert(custom[3].scale < custom[0].scale);
  near(flat.area, 24, 0.15);
  near(flat.offset, 10);
  near(high.area, 4, 0.06);
  assert.equal(night.area, null);
  const pair = T.drawShadows({ ...scene, meshes: [cube, cube] }, 1000, 500);
  near(pair[0].area, flat.area);
  const raised = T.drawShadows({ ...scene, z: 4 }, 1000, 500);
  near(raised[0].area, 16, 0.14);
  const all = T.drawShadows(
    {
      ...scene,
      meshes: [cube.map((x) => x + 1e6)],
      range: { ...range, hi: range.hi.map((x) => x + 1e6), center: range.center.map((x) => x + 1e6) },
      z: 1e6,
    },
    1000,
    500,
  );
  near(all[0].area, flat.area);
}
assert(T.flow("图面 133.9 m²", 6).some((v) => v.includes("133.9 m²")));
assert(T.flow("图面 08:30", 5).some((v) => v.includes("08:30")));
assert.equal(T.flow("A".repeat(180), 20).join(""), "A".repeat(180));
{
  const head = T.tableHeaders(
    [
      ["时间", "浓度"],
      ["min", "mg/L"],
      [0, 8],
    ],
    2,
  );
  assert.deepEqual(head, ["时间 (min)", "浓度 (mg/L)"]);
  assert.deepEqual(T.recommendedAxes(head, [0, 1]), { x: "时间", xu: "min", y: "浓度", yu: "mg/L" });
  assert.equal(T.recommendedAxes(["=3+3", "沉淀"], [0, 1]), null);
  assert.deepEqual(T.suggestMapping("vapor", ["序号", "饱和蒸气压 (Pa)", "温度 (℃)"]), [2, 1]);
  assert.deepEqual(T.suggestMapping("standard", ["吸光度", "编号", "标准液浓度"]), [2, 0]);
  assert.deepEqual(T.suggestMapping("scope", ["通道 2 (V)", "时间 (ms)", "通道 1 (V)"]), [1, 2, 0]);
  assert.deepEqual(T.suggestMapping("plot", ["序号", "信号", "时间"]), [2, 1]);
  assert.equal(T.suggestMapping("vapor", ["温度", "压强", "温度"]), null);
  assert.deepEqual(T.repeatHeaders(["编号", "第1次(mg)", "第2次(mg)"], 3), ["编号", "读数 (mg)"]);
  assert.throws(() => T.repeatHeaders(["编号", "第1次(mg)", "第2次(g)"], 3), /不一致/);
  const routes = (list, h) => T.tableIdeas({ list }, [h, [1, 2]]).map((q) => q.id);
  const match = (h, p) =>
    T.adviseTable(
      ["chem", "pharm", "power"].map((id) => ({ id, list: T[id] })),
      [h, [1, 2]],
      p,
    );
  assert.equal(match(["时间 (h)", "浓度 (mg/L)"]).major, "pharm");
  assert.equal(match(["时间 (s)", "浓度 (mol/L)"], "pharm").major, "chem");
  assert.equal(match(["频率 Hz", "gain (dB)"]).special.topic, "power/filter");
  assert.equal(match(["time_s", "output"]).special.topic, "power/syslab");
  assert.equal(match(["行", "A", "B", "C", "Y"]).special.topic, "power/trace");
  assert.equal(match(["绝对蒸气压 (Pa)", "温度 (℃)"], "pharm").major, "chem");
  assert.equal(match(["时间", "浓度"]).alternatives.length, 2);
  assert.deepEqual(match([0, 1]).alternatives, []);
  assert.equal(match(["时间 (min)", "输出 (mV)"]).major, "chem");
  const series = Array.from({ length: 16 }, (_, i) => [i, Math.sin(i)]);
  const suggestion = { id: "spectrum", columns: [0, 1] };
  assert(T.feasibleSignal(suggestion, series));
  assert(!T.feasibleSignal(suggestion, series.slice(0, 15)));
  assert(!T.feasibleSignal(suggestion, [...series, [17, 5]]));
  assert.deepEqual(routes(T.pharm, head), ["curve", "release", "plot"]);
  assert.deepEqual(routes(T.chem, head), ["plot"]);
  assert.deepEqual(routes(T.chem, ["温度 (℃)", "表压 (Pa)"]), ["plot"]);
  assert.deepEqual(routes(T.chem, ["标准浓度", "吸光度"]), ["standard", "plot"]);
  assert.deepEqual(routes(T.power, ["时间 (ms)", "通道 1", "通道 2"]), ["scope"]);
}
{
  const pages = [
    {
      usable: true,
      p: { n: 1, text: "吸声系数\n吸 声 系 数用于描述材料吸收声能的能力。" },
      title: "吸声系数",
    },
    {
      usable: true,
      p: {
        n: 2,
        text: "吸声系数用于描述材料吸收声能的能力。\n同一空间的混响时间会随材料选择而改变。",
      },
    },
    { usable: true, p: { n: 3, text: "曲线下面积通常用 AUC 表示，需核对横纵坐标。" }, needs: true },
    { usable: true, p: { n: 4, text: "PERCENT 是一个英文单词，不可随意拆开。" } },
    { usable: false, p: { n: 5, text: "不可用的课件摘录不会参与出题。" } },
  ];
  assert.deepEqual(T.wordHints(pages), ["吸声系数"]);
  assert.deepEqual(T.keywords("AUC，吸声系数、AUC, 混响时间"), ["AUC", "吸声系数", "混响时间"]);
  assert.throws(() => T.keywords("A"));
  const words = ["AUC", "吸声系数", "混响时间", "CENT", "不可用"];
  const found = T.clozeCards(pages, words);
  assert.deepEqual(
    found.data.map((e) => e.n),
    [1, 2],
  );
  assert.equal(found.hidden, 1);
  assert(found.data[0].row[0].includes("＿＿＿用于") && !found.data[0].row[0].includes("吸声系数"));
  assert.deepEqual(found.absent, ["AUC", "CENT", "不可用"]);
  const allowed = T.clozeCards(pages, words, true);
  assert(allowed.data[2].row[0].includes("待核对"));
  assert.equal(allowed.data[2].row[2], "未练习");
  const many = T.clozeCards(
    Array.from({ length: 500 }, (_, i) => ({
      usable: true,
      p: { n: i + 1, text: "课内练习第" + i + "条包含一个不同的词语。" },
    })),
    ["不同"],
  );
  assert(many.overflow);
}
{
  const a = T.pairedDelta([
    [0, 0, 1],
    [2, 4, 1],
    [4, 2, 5],
  ]);
  assert.equal(a.largest, 1);
  const nearEqual = T.pairedDelta([
    [0, 0.1, 0.2],
    [1, 0.3, 0.4],
    [2, 9.02, 9.12],
    [3, 1.4e-9, 8e-10],
    [4, -0.41, -0.42],
  ]);
  assert.deepEqual(
    nearEqual.data.map((r) => r[3]),
    [0.1, 0.1, 0.1, -6e-10, -0.01],
  );
  assert.equal(nearEqual.largest, 0);
  assert.equal(T.pairedDelta([[0, 0.58, 0.32]]).data[0][3], -0.26);
  assert.deepEqual(a.data[1], [2, 4, 1, -3, 3]);
  assert.deepEqual(
    T.suggestMapping("overlay", ["ID", "A (mg/L)", "时间(h)", "B (μg/mL)"]),
    [2, 1, 3],
  );
  assert.deepEqual(T.overlayLabels(["时间 (h)", "甲组 (mg/L)", "乙组 (ng/mL)"], [0, 1, 2]), {
    x: "时间",
    xu: "h",
    lhs: "甲组",
    rhs: "乙组",
    yu: "mg/L",
  });
  assert(T.pairUnitIssue(["t", "m (mol/L)", "m (mg/L)"], [0, 1, 2]));
  assert(T.pairUnitIssue(["t", "甲", "乙 (mg/L)"], [0, 1, 2]));
  assert(!T.pairUnitIssue(["t", "甲 (mg/L)", "乙 (ng/mL)"], [0, 1, 2]));
}
const docs = new Set();
for (const list of [
  T.addReview(T.chem),
  T.pharm,
  T.addReview(T.power),
  T.addReview(T.space),
  T.addReview(T.clinic),
]) {
  assert.equal(list.length, new Set(list.map((d) => d.id)).size);
  for (const d of list) {
    assert(T.jobs[d.id], d.id);
    assert(d.guide.length >= 3 && d.boundary, d.id);
    const s = { origin: "sample", rows: [], ...d.initial() },
      r = d.calc(s);
    assert(!/NaN|undefined|Infinity/.test(r.viz), d.id);
    assert(r.metrics.length && r.title, d.id);
    docs.add(d.id);
  }
}
for (const [n, f] of [
  (t) => 1 - 0.08 * t,
  (t) => Math.exp(-0.08 * t),
  (t) => 1 / (1 + 0.08 * t),
].entries()) {
  const rows = T.span(0, 6, 20).map((t) => [t, f(t)]);
  const candidate = T.rateFits(rows)[n];
  near(candidate.k, 0.08);
  near(candidate.rmse, 0);
}
assert.throws(() =>
  T.rateFits([
    [0, 1],
    [1, 0],
    [2, 0.5],
    [3, 0.2],
  ]),
);
near(T.meanDelta(12, 12), 12);
near(T.meanDelta(10, 20), 10 / Math.log(2));
assert.throws(
  () =>
    T.peakStats(
      [
        [0, 2],
        [1, 4],
        [3, 2],
      ],
      2,
      0,
    ),
  /至少/,
);
near(
  T.peakStats(
    [
      [0, 2],
      [1, 4],
      [3, 2],
    ],
    0,
    2,
  ).sum,
  3,
);
const pk = T.pkStats(
  [
    [0, 0],
    [1, 8],
    [2, 4],
    [3, 2],
    [4, 1],
  ],
  3,
);
near(pk.auc, 14.5);
near(pk.tmax, 1);
near(pk.half, 1);
assert.equal(
  T.pkStats(
    [
      [0, 0],
      [1, 8],
      [2, 4],
      [3, 5],
      [4, 1],
    ],
    3,
  ).half,
  null,
);
near(T.effectAt(3, 70, 3), 35);
near(T.stepY(1, 1, 1, 1), 1 - 2 / Math.E);
for (const z of [0, 0.1, 0.7, 0.99999, 1, 1.00001, 2]) {
  for (const t of [0.1, 0.45, 1.3]) {
    const y = (x) => T.stepY(x, z, 5, 1),
      h = 1e-4;
    near(
      (y(t + h) + y(t - h) - 2 * y(t)) / h ** 2 +
        (10 * z * (y(t + h) - y(t - h))) / (2 * h) +
        25 * y(t),
      25,
      0.0001,
    );
  }
}
for (const kind of ["low", "high", "band"]) {
  const s = T.analog.initial();
  s.p.kind = kind;
  s.p.f = T.corner(s.p);
  const a = T.filterAt(s.p, s.p.f);
  near(a.a, kind === "band" ? 1 : Math.SQRT1_2);
  near(a.deg, { low: -45, high: 45, band: 0 }[kind]);
  const ch = T.channels(T.analog.calc(s).wave, 1);
  near(ch.first.freq, s.p.f, 1e-5);
  near(ch.diff, a.deg, 1e-4);
  near(ch.second.rms, (s.p.v * a.a) / Math.SQRT2);
}
for (const option of T.molecules.controls(T.molecules.initial())[0].options) {
  const s = T.molecules.initial();
  s.p.compound = option[0];
  s.picked = [];
  const q = T.molecules.calc(s),
    atoms = q.tables[0].rows,
    raw = T.molfile(atoms, q.bonds),
    again = T.readMol(raw, { C: 1, H: 1, O: 1 });
  assert.equal(again.atoms.length, atoms.length);
  assert.deepEqual(again.pairs, q.bonds);
  assert(!again.flat);
}
const grouped = T.repeatStats([
  [1, 3],
  [1, 5],
  [1, 4],
  [2, 0],
  [3, -1],
  [3, 1],
]);
near(grouped[0].mean, 4);
near(grouped[0].sd, 1);
near(grouped[0].se, 1 / Math.sqrt(3));
near(grouped[0].rsd, 25);
assert.equal(grouped[1].sd, null);
assert.equal(grouped[2].rsd, null);
assert.deepEqual(
  T.stack(
    [
      ["A", "B", "C"],
      [1, 10, 11],
      [2, 12, 13],
    ],
    1,
    3,
  ),
  [
    [1, 10],
    [1, 11],
    [2, 12],
    [2, 13],
  ],
);
assert.deepEqual(
  T.transpose([
    [0, 1, 2],
    [3, 4, 5],
  ]),
  [
    [0, 3],
    [1, 4],
    [2, 5],
  ],
);
const dp = { units: "mg/L", volume: 1000, mass: 200, draw: 10, mode: "replace" };
const d = [
  [1, 10],
  [2, 20],
  [3, 30],
];
near(T.releaseTable(dp, d)[2].total, 30.3);
near(T.releaseTable({ ...dp, mode: "decrease" }, d)[2].total, 29.7);
assert.throws(() => T.releaseTable({ ...dp, draw: 500, mode: "decrease" }, d));
for (let n = 1; n < 100; n++) {
  const p = { pa: 100, pb: 25, z: n / 100, pressure: 50 },
    bp = T.phase(p);
  assert(bp.pd < bp.pb);
  for (const part of [0.03, 0.2, 0.5, 0.9]) {
    const q = T.phase({ ...p, pressure: bp.pd + (bp.pb - bp.pd) * part });
    assert(q.y > q.x && q.which === "tie");
    near((1 - q.v) * q.x + q.v * q.y, p.z);
    near(q.bubble(q.x), q.dew(q.y));
  }
}
const cards = T.pastedCards("词条：解释\n这里的横轴是【时间】。\n另一个：另一个解释");
assert.equal(cards[1][1], "时间");
assert.equal(cards[0][1], "解释");
assert.throws(() => T.pastedCards("没有答案"));
assert.throws(() => T.pastedCards("重复：答案\n重复：不同答案"));
{
  const samples = [
    ["举例 </script> 与 <img>", "&quot; αβ <>", "已记住"],
    ["（　）表示什么？", "读数", "还要练"],
  ];
  const clean = T.makePocket("<&>练习", samples),
    graded = T.makePocket("讲义", samples, true);
  const markup = T.pocketPage(graded, { hash: "sample", code: "", css: "" });
  assert(!markup.includes("<img>"));
  assert.deepEqual(
    clean.items.map((row) => row[2]),
    [0, 0],
  );
  assert.deepEqual(T.pocketRows(markup).rows, samples);
  assert.throws(() => T.pocketRows("<html>无有效卡组</html>"));
  assert.throws(() => T.pocketRows(markup.replace(",-1]", ",7]")));
  assert(!T.worksheet(clean, false).includes("读数"));
  for (let i = 0; i < 20; i++) {
    const picked = T.drawFive([0, 1, 2, 3, 4, 5], (j) => [1, 0, -1, 0, -1, 0][j]);
    assert.equal(new Set(picked).size, 5);
    assert(!picked.includes(0));
    assert(picked.slice(0, 3).every((q) => [1, 3, 5].includes(q)));
  }
}
assert(!T.tsvText([["=1+1", "ok"]]).startsWith("="));
const signal = T.spectrum.initial();
for (const window of ["rect", "hann"]) {
  const q = T.amplitudeSpectrum(signal.rows, { ...signal.p, window });
  near(q.peak[0], 62.5);
  near(q.peak[1], 1.2);
  near(q.output[40][1], 0.42);
  near(q.dc, 0.23);
}
assert.throws(() =>
  T.amplitudeSpectrum(
    signal.rows.filter((v, i) => i !== 20),
    signal.p,
  ),
);
for (const len of [32, 64, 65, 150]) {
  const v = Array.from({ length: len }, (_, i) => [
    i,
    Math.sin(0.73 * i) + 0.6 * Math.cos(0.02 * i) + 0.2,
  ]);
  const q = T.amplitudeSpectrum(v, { unit: "ms", center: false, window: "rect" });
  q.output.forEach(([f, m], k) => {
    const a = v.reduce((x, [t, y]) => x + Math.cos((2 * Math.PI * f * t) / 1000) * y, 0),
      b = v.reduce((x, [t, y]) => x + Math.sin((2 * Math.PI * f * t) / 1000) * y, 0);
    near(m, (Math.hypot(a, b) * (k === 0 || k === q.count / 2 ? 1 : 2)) / len);
  });
}
const t0 = T.trays.initial().p;
for (const q of [0, 0.3, 1]) {
  const r = T.trayStudy({ ...t0, q, reflux: 5 });
  assert(r.possible && r.done);
  near(r.xi * q + (1 - q) * r.yi, t0.z);
  near(r.upper(r.xi), r.lower(r.xi));
  for (const step of r.stair) {
    near(r.eq(step.nx), step.y);
    assert(step.nx < step.x);
  }
  assert.equal(T.trayStudy({ ...t0, q, reflux: r.rmin }).possible, false);
}
const vcd = [
  "$timescale 1ps $end",
  "$scope module class_logic_tb $end",
  ...["A", "B", "C", "Y"].map((label, i) => "$var wire 1 p" + i + " " + label + " $end"),
  "$upscope $end",
  "$enddefinitions $end",
  "#0",
  "$dumpvars",
  "0p0",
  "0p1",
  "0p2",
  "0p3",
  "$end",
  "#10000",
  "1p2",
  "#20000",
  "1p1",
  "0p2",
  "#30000",
  "1p2",
  "xp3",
  "#40000",
].join("\n");
// A geometric edit preserves both lengths, including the collinear case.
{
  const water = T.molecules.initial();
  const coords = T.molecules.calc(water).tables[0].rows;
  const frame = T.angleFrame(coords, water.picked);
  near(frame.start, 104.5);
  const distance = (a, b) => Math.hypot(...a.slice(1).map((x, i) => x - b[i + 1]));
  for (const degrees of [12, 90, 103.75, 120, 150, 180]) {
    const changed = frame.move(degrees);
    const pair = T.angleFrame(changed, water.picked);
    near(pair.start, degrees, 2e-6);
    near(pair.r1, frame.r1);
    near(pair.r2, frame.r2);
    assert.deepEqual(changed.slice(0, 2), coords.slice(0, 2));
    near(distance(changed[0], changed[2]), 0.9572);
  }
  assert.throws(() => frame.move(0));
  assert.throws(() => frame.move(NaN));
  const flat = [
    ["H", 0, 0, -1],
    ["O", 0, 0, 0],
    ["H", 0, 0, 1],
  ];
  const axis = T.angleFrame(flat, [0, 1, 2]);
  assert(axis.straight);
  near(T.angleFrame(axis.move(91), [0, 1, 2]).start, 91);
}
{
  for (const kind of ["low", "high", "band"]) {
    const p = { ...T.analog.initial().p, kind, r: 1700, c: 103.4, l: 1.3, v: 4.3, f: 2600 };
    const text = T.netlist(p, T.corner(p));
    const actual = T.readFilter(text);
    assert.equal(actual.kind, kind);
    for (const key of ["r", "c", "f", "v", ...(kind === "band" ? ["l"] : [])])
      near(actual[key], p[key]);
    near(T.readFilter(text.replace("1700", "1.7k")).r, 1700);
    for (const bad of [
      text + ".include path",
      text.replace("1700", "1.7kX"),
      text.replace("R1", "Z1"),
      text.replace(".end", ""),
      text.replace("R1", "R1 in wrong"),
      text.replace(".end", ".control\\n.end"),
    ])
      assert.throws(() => T.readFilter(bad));
  }
}
const check = T.compareVcd(T.sampleTask(), T.vcdText(vcd));
assert.equal(check.first, 3);
assert.equal(check.rows[4].status, "时间不够");
assert.throws(() => T.vcdText("not a waveform"));
const house = T.geometricData(T.sampleGeometry());
const job = {
  groups: house.groups,
  range: T.drawingRange(house.groups),
  p: { cut: "cut", position: 50, turn: 34, raise: 23, palette: "layers", spread: 50 },
};
job.segments = T.elevations(job.groups, job.range, job.p);
assert.equal(job.segments.length, 512);
assert.equal(T.sectionDxf(job, job.segments).split("\r\nLINE\r\n").length - 1, 512);
for (let i = 0; i < 3; i++) {
  const plate = T.renderSurface(job, i, 320, 200);
  assert.equal(plate.pixels.length, 320 * 200 * 4);
  assert(plate.pixels.some((x) => x < 100));
}
const room = find(T.space, "sound").initial();
for (const cover of [0, 42.5, 65, 100]) {
  const a = T.acoustics({ ...room.p, cover });
  const area = a.plan.boxes
    .filter((v) => v.layer === 3)
    .reduce((x, { hi, lo }) => x + (hi[0] - lo[0]) * (hi[1] - lo[1]), 0);
  near(area, (room.p.len * room.p.wid * cover) / 100);
  near(a.after, (0.161 * a.V) / (a.beforeA + area * (room.p.pad - room.p.bare)));
  assert(a.bounces.every((v) => v.ms > 0));
}
for (const [i, make] of [T.logicFiles, T.counterFiles].entries()) {
  const def = T.digital[i],
    s = def.initial(),
    r = def.calc(s);
  const ref = T.expectedFromTable(make(s, r)["expected.csv"]);
  const c = T.compareVcd(ref, null);
  assert.equal(c.first, -1);
  assert.deepEqual(c.rows, T.compareVcd(T.sampleTask(i ? "counter" : "logic"), null).rows);
}
let tested = 0;
for (const n of [2, 3, 4]) {
  const size = 2 ** n,
    count = n === 4 && !process.argv.includes("--full") ? 256 : 2 ** size;
  for (let t = 0; t < count; t++) {
    const k = n === 4 && count === 256 ? (t * 33181) % 65536 : t;
    const v = Array.from({ length: size }, (_, i) => (k >> i) & 1);
    const q = T.minimize(v, n);
    for (let i = 0; i < size; i++) {
      const on = q.selected.some((b) =>
        [...b.pattern].every((t, j) => t === "-" || +t === ((i >> (n - 1 - j)) & 1)),
      );
      assert.equal(Number(on), v[i]);
      tested++;
    }
  }
}
console.log(docs.size, "studio lessons,", tested, "truth rows and numerical checks passed.");
