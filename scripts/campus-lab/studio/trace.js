import { goToTopic } from "../engine/host.js";
import { button, slider, need, choose, fmt } from "./base.js";
import { sampleTask, vcdText, compareVcd, expectedFromTable } from "./vcd.js";
import { line, txt, svg, rect, clay, tint, blue, polygon } from "./charts.js";
let next = null;
export function sendLogic(task, origin) {
  next = { task, origin };
  goToTopic("power/trace");
}
const panel = (s) =>
  '<div class="actions viewOptions">' +
  button("ourVcd", "打开波形 .vcd", "primary full", "up") +
  button("ourCsv", "换参考表 expected.csv", "outline full", "grid") +
  '</div><p class="hint">没有文件也能看例题。从「组合逻辑」或「计数器时序」点「对照仿真」可带入当前参考答案。</p>';
function diagram(c, i, real) {
  const n = c.rows.length,
    w = 600 / n,
    X = 116;
  const keys = c.channels
    .slice(0, -1)
    .concat([c.logic ? "参考 Y" : "参考 Q", c.logic ? "波形 Y" : "波形 Q"]);
  const H = 98 + keys.length * 49,
    W = 740;
  let a =
    rect(0, 0, W, H, "#f6f8f5", 12) +
    txt(18, 28, c.logic ? "激励序号" : "时钟沿编号", 15, "#3a5852", "start", 630);
  for (let j = 0; j < n; j++) {
    const x = X + w * j;
    if (c.rows[j].off >= 0) a += rect(x + 1, 44, w - 2, H - 72, "#fce0d4", 2);
    if (i === j)
      a += rect(x + 1.5, 42, w - 3, H - 67, "#638ac81a", 4, 'stroke="#446da2" stroke-width="1.6"');
    a +=
      line(x, 41, x, H - 24, "#dae1da", 0.8) +
      txt(x + w * 0.5, 27, j, 14, j === i ? blue : "#476459", "middle", 620);
  }
  keys.forEach((k, j) => {
    const act = j === keys.length - 1,
      ref = j === keys.length - 2,
      col = act ? clay : ref ? blue : tint,
      y = 81 + 49 * j;
    a += txt(96, y - 7, k, 15, col, "end", 640);
    if (act && !real) {
      a += txt(X + 12, y - 9, "等你打开 VCD 文件", 14, "#62736e");
      return;
    }
    const v = c.rows.map((row) => (ref ? row.ref.at(-1) : act ? row.actual.at(-1) : row.actual[j]));
    for (let x = 0; x < n; x++) {
      const left = X + w * x,
        word = v[x],
        bus = !c.logic && (ref || act),
        good = typeof word === "number" && (bus || word === 0 || word === 1);
      if (!good || bus) {
        const label = good ? word : word === "缺失" ? "—" : String(word).slice(0, 3);
        a +=
          polygon(
            [
              [left, y - 12],
              [left + 4, y - 25],
              [left + w - 4, y - 25],
              [left + w, y - 12],
              [left + w - 4, y + 1],
              [left + 4, y + 1],
            ],
            good ? "#ffffff" : "#fbddcd",
            col,
            1.3,
          ) + txt(left + w / 2, y - 7, label, 14, col, "middle", 650);
      } else {
        const phase = y - word * 24;
        a += line(left, phase, left + w, phase, col, 2.5);
        if (x && [0, 1].includes(v[x - 1])) a += line(left, y - v[x - 1] * 24, left, phase, col, 2);
      }
    }
  });
  a += txt(X, H - 7, "列为离散采样点，每列相隔 10 ns", 13, "#65766c");
  return svg(W, H, a, "采样逻辑和预期结果的逐项比较");
}
const sampleOpts = [
  ["logic", "三人表决"],
  ["counter", "模 6 计数器"],
];
export const trace = {
  id: "trace",
  section: "数电 · Quartus",
  short: "仿真回读",
  title: "对照仿真，找到第一处差异",
  settings: "参考与实测文件",
  intro: "用本站提供的测试文件做仿真，再打开 VCD。每列核对一次输入和输出，遇到差异自动定位。",
  initial: () => ({ p: { example: "logic", cursor: 0 }, task: sampleTask(), data: null }),
  panel,
  controls: (s) => [
    choose(
      "example",
      "参考来源",
      s.p.example === "carry"
        ? [["carry", "上一题的参考表"], ...sampleOpts]
        : s.p.example === "csv"
        ? [["csv", "刚打开的参考表"], ...sampleOpts]
        : sampleOpts,
      "切换示例会移除本题导入的波形。",
    ),
    slider(
      "cursor",
      "逐行查看",
      0,
      (s.task.mode === "logic" ? s.task.values.length : 16) - 1,
      1,
      "",
      "橙底表示输入或输出不一致，蓝框是当前列。",
    ),
  ],
  changed(k, { session: s }) {
    if (k === "example") {
      s.task = sampleTask(s.p.example);
      s.data = null;
      s.p.cursor = 0;
      s.origin = "sample";
    }
  },
  guide: [
    [
      "先看期望输出",
      "示例的上半部分是输入，蓝色是正确输出。最下面一行留给你的仿真。",
      "figure",
      "看示例",
    ],
    [
      "带入自己的题",
      "组合逻辑和计数器页都能下载 ZIP。在本页先打开压缩包内的 expected.csv。",
      "action:ourCsv",
      "选参考表",
    ],
    [
      "对照真实波形",
      "用压缩包中的测试文件完成仿真，再选生成的 .vcd。只读文件，不执行任何代码。",
      "action:ourVcd",
      "选 VCD",
    ],
  ],
  refs: [
    [
      "https://steveicarus.github.io/iverilog/usage/waveform_viewer.html",
      "Icarus Verilog · 导出仿真波形",
    ],
    ["https://pyvcd.readthedocs.io/en/latest/vcd.reader.html", "VCD · 波形文件结构"],
  ],
  tutorial: [
    "下载「组合逻辑」或「计数器时序」的 ZIP，并解压到单独文件夹。网页只对照参考结果，不运行 Verilog。",
    "用已经安装的课程仿真器同时编译两个 .v 文件，选带 _tb 的模块为仿真顶层，运行到结束。教学测试文件会尝试写出对应的 .vcd。若课程软件使用其他波形格式，请先按软件帮助导出标准 VCD。",
    "组合题在每行稳定后的 5 ns 比较，计数题在每个上升沿后 1 ns 比较。这是离散采样逻辑图，所以采样时 clk 都为 1。波形中间的毛刺和真实板卡延时不在检查范围。",
    "若输入也不同，先检查是否打开同一题的两个文件。支持本站测试文件所用的 0、1、x、z 及二进制向量，时间精度从 fs 到 s。",
  ],
  boundary:
    "只按本站的信号名和时刻表核对离散样本。通过仅代表所检点一致，不代表设计通过综合、时序分析或板卡验证。",
  quiz: [
    "参考 Y 和实测 Y 不同，但 A 也不一样，应该先排查什么？",
    ["核对输入和时间是否对齐", "立即把设计里的 Y 取反"],
    0,
    "只有激励一致时，才适合对照输出。",
  ],
  calc(s) {
    if (next) {
      s.task = next.task;
      s.origin = next.origin;
      s.data = null;
      s.p.example = "carry";
      s.p.cursor = 0;
      next = null;
    }
    const c = compareVcd(s.task, s.data),
      i = s.p.cursor,
      r = c.rows[i],
      real = !!s.data;
    need(r, "采样行超出范围，请重新选择。");
    const active = r.off >= 0 ? r.status : real ? "采样一致" : "参考逻辑";
    const metrics = [
      ["采样时间", r.time, "ns"],
      ["期望值", r.ref.at(-1)],
      ["波形值", real ? r.actual.at(-1) : "未导入"],
      ["差异列数", real ? c.count : "待核对", real ? "/ " + c.rows.length : ""],
    ];
    const focus = real
      ? c.first < 0
        ? "所有列的输入、输出都和参考表一致。"
        : "第一处差异在第 " + c.first + " 列。" + c.rows[c.first].status + "。"
      : "当前只展示参考值，打开波形后才会判定差异。";
    return {
      title: (c.logic ? "组合逻辑" : "计数器") + " · " + active,
      hint: real ? "来自你的波形" : "等待 VCD",
      viz: diagram(c, i, real),
      metrics,
      c,
      actions:
        button("ourVcd", "打开 VCD", "primary", "up") +
        button("goError", "第一处差异", "outline", "search", c.first < 0 ? "disabled" : "") +
        button("walkVcd", "下一列", "outline", "next"),
      insight:
        focus +
        "本列输入为 " +
        c.channels
          .slice(0, -1)
          .map((k, j) => k + " = " + r.actual[j])
          .join("、") +
        "。",
      warnings:
        real && s.data.duration < c.rows.at(-1).time
          ? ["仿真结束较早，没有覆盖所有检查时刻。后面的缺失列也会计入差异。"]
          : [],
      steps: [
        [
          "确认参考题",
          s.p.example === "csv"
            ? "来自 expected.csv"
            : s.p.example === "carry"
            ? "来自上一题"
            : "课堂示例",
          "请确认选用同一组测试向量和设计文件。",
        ],
        [
          "确定时刻",
          "本列 t = " + i + " × 10 + " + (c.logic ? 5 : 6) + " = " + r.time + " ns",
          real ? "文件最小时间单位为 " + fmt(s.data.units) + " ns。" : "等待 VCD 里的时间刻度。",
        ],
        ["按输入再输出检查", focus, "未知值、高阻态和缺失记录都不能当成零。编号从 0 开始。"],
      ],
      tables: [
        {
          name: "逐列检查",
          head: [
            "序号",
            "时刻 (ns)",
            ...c.channels.map((n) => "参考 " + n),
            ...c.channels.map((n) => "读到 " + n),
            "检查结果",
          ],
          rows: c.rows.map((r, j) => [
            j,
            r.time,
            ...r.ref,
            ...(real ? r.actual : c.channels.map(() => "")),
            r.status,
          ]),
        },
      ],
    };
  },
  action(k, b, ctx) {
    const s = ctx.session;
    if (k === "ourCsv" || k === "ourVcd") {
      const csv = k === "ourCsv";
      return ctx.chooseFile(csv ? ".csv" : ".vcd", async (f) => {
        need(
          f.size > 0 && f.size <= (csv ? 64000 : 5 * 1024 * 1024),
          "请选择小于 " + (csv ? "64 KB 的参考表。" : "5 MB 的波形。"),
        );
        const raw = await f.text();
        if (!ctx.current(s)) return;
        if (csv) {
          const task = expectedFromTable(raw);
          s.task = task;
          s.origin = "imported";
          s.p.example = "csv";
          s.p.cursor = 0;
          s.data = null;
        } else {
          const data = vcdText(raw),
            c = compareVcd(s.task, data);
          s.data = data;
          s.p.cursor = Math.max(0, c.first);
          s.origin = "imported";
        }
        ctx.update(true);
        ctx.focusTo("figure");
        ctx.notice(csv ? "参考表已载入，现在请打开同一题的波形。" : "已按测试文件的时刻逐项核对。");
      });
    }
    if (!ctx.result) return;
    if (k === "goError") s.p.cursor = Math.max(0, ctx.result.c.first);
    else if (k === "walkVcd") s.p.cursor = (s.p.cursor + 1) % ctx.result.c.rows.length;
    else return;
    ctx.update(true);
  },
};
