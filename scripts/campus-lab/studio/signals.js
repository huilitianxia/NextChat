import { esc, fmt, button, save, span, checkRows, slider, field, choose, avg } from "./base.js";
import { chart, svg, rect, line, txt, dot, pathLine, blue, clay, tint } from "./charts.js";
import { csv } from "./office.js";
import { previewCircuit } from "./netlist.js";
import { benchGuide, compareSweep, saveCircuit, sweepDiff } from "./bench.js";
const tau = 2 * Math.PI;
const circuits = {
  low: "RC 低通 · 电容两端",
  high: "RC 高通 · 电阻两端",
  band: "串联 RLC 带通 · 电阻两端",
};
export function filterAt(p, hz) {
  const w = tau * hz,
    r = p.r,
    c = p.c * 1e-9,
    l = p.l * 1e-3;
  const den = p.kind === "band" ? (w * l - 1 / (w * c)) / r : w * r * c;
  const a = (p.kind === "high" ? den : 1) / Math.hypot(1, den);
  return {
    a,
    deg: (((p.kind === "high" ? Math.PI / 2 : 0) - Math.atan(den)) * 360) / tau,
    db: 20 * Math.log10(a),
  };
}
export function corner(p) {
  const c = p.c * 1e-9,
    l = p.l * 1e-3;
  return p.kind === "band" ? 1 / (tau * Math.sqrt(l * c)) : 1 / (tau * p.r * c);
}
export function netlist(p, f0) {
  const c = p.c * 1e-9,
    l = p.l * 1e-3,
    r = p.r,
    h = p.f;
  const parts = {
    low: `R1 in out ${r}
C1 out 0 ${c}`,
    high: `C1 in out ${c}
R1 out 0 ${r}`,
    band: `L1 in mid ${l}
C1 mid out ${c}
R1 out 0 ${r}`,
  };
  return `* Classroom ${p.kind}-pass filter | node out to ground
* AC magnitude 1 for gain. Transient sine amplitude is peak volts.
V1 in 0 AC 1 SIN(0 ${p.v} ${h})
${parts[p.kind]}
.ac dec 80 ${Math.min(h, f0) / 100} ${Math.max(h, f0) * 100}
.tran ${1 / (h * 120)} ${6 / h}
.end
`;
}
function schema(p) {
  const wire = (x, y, z, t) => line(x, y, z, t, "#446078", 2.4);
  const tag = (x, y, t) => txt(x, y, t, 15, "#285069", "middle", 620);
  const bit = (x, y, k, vertical = false) => {
    let a = "";
    if (k === "C")
      a = wire(-48, 0, -5, 0) + wire(5, 0, 48, 0) + wire(-5, -16, -5, 16) + wire(5, -16, 5, 16);
    if (k === "R")
      a =
        wire(-48, 0, -32, 0) +
        rect(-32, -9, 64, 18, "#fcf6ec", 1, 'stroke="#b06a31" stroke-width="2.2"') +
        wire(32, 0, 48, 0);
    if (k === "L")
      a =
        wire(-48, 0, -32, 0) +
        '<path d="M-32 0a8 11 0 1 1 16 0a8 11 0 1 1 16 0a8 11 0 1 1 16 0a8 11 0 1 1 16 0" stroke="#446078" stroke-width="2.4" fill="none"/>' +
        wire(32, 0, 48, 0);
    const cap = k === "R" ? p.r + " Ω" : k === "C" ? p.c + " nF" : p.l + " mH";
    return (
      '<g transform="translate(' +
      x +
      " " +
      y +
      ") rotate(" +
      (vertical ? 90 : 0) +
      ')">' +
      a +
      "</g>" +
      txt(
        vertical ? x + 40 : x,
        vertical ? y + 5 : y - 22,
        cap,
        14,
        "#345868",
        vertical ? "start" : "middle",
        600,
      )
    );
  };
  const band = p.kind === "band",
    low = p.kind === "low";
  let v =
    rect(0, 0, 680, 183, "#f3f6f4", 14) +
    wire(106, 71, 106, 52) +
    dot(106, 98, 27, "#fff", 'stroke="#446078" stroke-width="2.4"') +
    pathLine(
      span(0, tau, 50).map((t) => [87 + (t * 38) / tau, 98 - 9 * Math.sin(t)]),
      blue,
      2,
    ) +
    wire(106, 125, 106, 148) +
    wire(106, 148, 455, 148);
  v += band
    ? wire(106, 52, 186, 52) +
      bit(234, 52, "L") +
      wire(282, 52, 308, 52) +
      bit(356, 52, "C") +
      wire(404, 52, 455, 52)
    : wire(106, 52, 228, 52) + bit(276, 52, low ? "R" : "C") + wire(324, 52, 455, 52);
  v +=
    bit(455, 100, low ? "C" : "R", true) +
    wire(455, 52, 548, 52) +
    dot(548, 52, 6, clay) +
    dot(455, 52, 4, "#446078") +
    tag(595, 57, "OUT") +
    tag(103, 31, "IN");
  v +=
    wire(455, 148, 455, 158) +
    wire(437, 158, 473, 158) +
    wire(443, 164, 467, 164) +
    wire(449, 170, 461, 170) +
    txt(215, 137, "共地 0", 13, "#536463", "middle");
  return svg(680, 183, v, circuits[p.kind]);
}
const multisimHelp = [
  "先抄下电阻、电容和源的数值。Multisim 中可通过文件打开 SPICE 网表，选择下载的 .cir。若版本不支持某条分析指令，照着图放元件，使用节点 0 接地。",
  "做交流扫描时设交流幅值 1 V。观察输出节点 out 相对地的增益和相位。阶跃启动瞬间的过渡过程与网页的稳态正弦波形不同。",
  "波形只表示给定频率的理想正弦稳态。实测还会受信号源内阻、器件容差与负载影响。",
];
export const analog = {
  id: "filter",
  section: "模电 · Multisim",
  title: "滤波器与双通道波形",
  short: "Multisim 滤波",
  settings: "设定元件与信号",
  intro: "拿可编辑的初始工程上机，或导出当前网表。把仿真扫频表放回这里，逐点对照理论增益。",
  initial: () => ({ p: { kind: "low", r: 1000, c: 100, l: 10, v: 2, f: 1000, tab: "wave" } }),
  controls: (s) => [
    choose("kind", "电路和测量位置", Object.entries(circuits)),
    slider("r", "电阻 R", 10, 100000, 1, "Ω"),
    slider("c", "电容 C", 1, 1000, 0.1, "nF"),
    ...(s.p.kind === "band" ? [slider("l", "电感 L", 0.1, 500, 0.1, "mH")] : []),
    field("f", "信号频率", 0.001, 2e7, "Hz", "也可以在图下直接试关键频率。"),
    slider("v", "输入峰值", 0.1, 10, 0.1, "V"),
    choose("tab", "主图", [
      ["wave", "稳态双通道"],
      ["gain", "幅频曲线"],
      ["phase", "相频曲线"],
    ]),
  ],
  guide: [
    [
      "先试关键点",
      "点「跳到关键频率」。低通和高通在截止处，输出峰值大约为输入的 0.707 倍。",
      "action:corner",
      "试一试",
    ],
    [
      "换个观察角度",
      "选「幅频曲线」，看看哪些频率被压低。再改元件，观察橙点移动。",
      "set-tab",
      "去切换",
    ],
    [
      "在机房核对",
      "点「工程与接线」打开初始工程或下载网表。再点「对照扫频」，用课堂仿真结果试一次。",
      "action:circuit",
      "看方法",
    ],
  ],
  refs: [
    [
      "https://www.ni.com/docs/en-US/bundle/multisim/page/topics/importing-a-spice-or-cadence-pspice-netlist.html",
      "NI · 导入 SPICE 网表",
    ],
    [
      "https://physicslabs.colorado.edu/courses/phys-3330/lab-guides/lab3/",
      "科罗拉多大学 · 滤波器实验",
    ],
  ],
  tutorial: multisimHelp,
  boundary: "理想元件与理想信号源。导出通用 SPICE 网表，具体导入和分析选项随 Multisim 版本而异。",
  quiz: [
    "RC 低通中，固定 R，把 C 加倍，截止频率怎么变？",
    ["减半", "加倍", "不变"],
    0,
    "截止频率和 RC 的乘积成反比。",
  ],
  calc(s) {
    const p = s.p,
      f0 = corner(p),
      a = filterAt(p, p.f),
      b = p.kind === "band";
    const times = span(0, 3 / p.f, 361),
      rows = times.map((t) => [
        t,
        p.v * Math.sin(tau * p.f * t),
        a.a * p.v * Math.sin(tau * p.f * t + (a.deg * tau) / 360),
      ]);
    const validation = s.compare ? sweepDiff(s.compare, (hz) => filterAt(p, hz).db) : null;
    const lo = Math.min(Math.min(p.f, f0) / 100, s.compare?.[0]?.[0] ?? Infinity),
      hi = Math.max(Math.max(p.f, f0) * 100, s.compare?.at(-1)?.[0] ?? 0);
    const q = b ? (tau * f0 * p.l * 0.001) / p.r : 0;
    const fine = b ? span(-5, 5, 121).map((x) => f0 * (1 + x / Math.max(8, q))) : [];
    const sweep = [
      ...new Set([
        ...span(Math.log10(lo), Math.log10(hi), 401).map((x) => 10 ** x),
        ...fine,
        f0,
        p.f,
      ]),
    ]
      .sort((a, b) => a - b)
      .map((f) => {
        const z = filterAt(p, f);
        return [f, z.a, z.db, z.deg];
      });
    const k = p.tab === "gain" ? 2 : 3;
    const primary =
      p.tab === "wave"
        ? chart(
            "稳态信号",
            [
              { p: rows.map((r) => [r[0] * 1e3, r[1]]), name: "输入", c: blue },
              { p: rows.map((r) => [r[0] * 1e3, r[2]]), name: "输出", c: clay },
            ],
            { x: "时间（ms）", y: "电压（V）", h: 269 },
          )
        : chart(
            "频率响应",
            [
              { p: sweep.map((r) => [r[0], r[k]]), c: blue, name: k === 2 ? "理论增益" : "相位" },
              ...(k === 2 && validation
                ? [{ p: s.compare, c: clay, name: "回读参考", mode: "points", radius: 3.2 }]
                : []),
            ],
            {
              xlog: true,
              x: "频率（Hz，对数）",
              y: k === 2 ? "增益（dB）" : "相位（°）",
              marks: [
                {
                  x: p.f,
                  y: k === 2 ? a.db : a.deg,
                  label: fmt(p.f) + " Hz",
                  color: validation && k === 2 ? blue : clay,
                },
              ],
              h: 269,
              under: ({ x, t, b }) => line(x(f0), t, x(f0), b, tint, 1.4, 'stroke-dasharray="5 5"'),
            },
          );
    return {
      title: circuits[p.kind].split(" · ")[0],
      hint:
        p.tab === "wave"
          ? "橙色为输出"
          : p.tab === "gain" && validation
          ? "橙点为参考值，蓝线为当前理论值"
          : "绿线标出关键频率",
      viz: '<div class="circuit">' + schema(p) + primary + "</div>",
      net: netlist(p, f0),
      wave: rows,
      actions:
        button("corner", "跳到关键频率", "outline", "swap") +
        button("readNetwork", "读回 .cir / 初始工程", "outline", "up") +
        button("circuit", "工程与接线", "quiet", "book") +
        button("sweepCompare", validation ? "更新扫频对照" : "对照扫频", "outline", "chart") +
        button("artifact", "下载 .cir 网表", "primary", "down", 'data-i="0"'),
      metrics: [
        [b ? "谐振频率" : "截止频率", f0, "Hz"],
        ["输出峰值", p.v * a.a, "V"],
        ["增益", a.db, "dB"],
        ["相位差", a.deg, "°"],
      ],
      insight:
        (validation ? validation.note + " " : "") +
        (b
          ? "谐振时容抗和感抗抵消，电阻两端的电压与输入同相。当前品质因数 Q 约 " + fmt(q) + "。"
          : p.kind === "low"
          ? "电容端取输出，频率升高时输出变小，相位滞后。"
          : "电阻端取输出，频率很低时输出变小，相位超前。"),
      warnings:
        q > 12 ? ["峰形较窄。请在谐振附近加密扫频点，瞬态仿真也需要留出足够的稳定时间。"] : [],
      steps: [
        [
          "统一单位",
          "R = " +
            p.r +
            " Ω，C = " +
            fmt(p.c * 1e-9) +
            " F" +
            (b ? "，L = " + fmt(p.l * 1e-3) + " H" : ""),
          "网页用峰值，正弦信号的峰峰值是它的两倍。",
        ],
        [
          "求幅值与相位",
          b
            ? "H = R / [R + j(ωL − 1/ωC)]"
            : p.kind === "low"
            ? "H = 1 / (1 + jωRC)"
            : "H = jωRC / (1 + jωRC)",
          "ω = 2πf。增益为 20 log₁₀|H|，相位是 H 的辐角。",
        ],
        [
          "找关键点",
          (b ? "f₀ = 1 / (2π√LC)" : "f꜀ = 1 / (2πRC)") + " = " + fmt(f0) + " Hz",
          b ? "电阻端电压在该频率最大。" : "此时增益约为 −3.01 dB。",
        ],
      ],
      tables: [
        { name: "稳态波形", head: ["时间 (s)", "输入 (V)", "输出 (V)"], rows },
        { name: "频率响应", head: ["频率 (Hz)", "幅值比", "增益 (dB)", "相位 (°)"], rows: sweep },
        ...(validation ? [validation.table] : []),
      ],
    };
  },
  files: (s, r) => [
    [
      "SPICE 网表 · .cir",
      "下载文本电路，供 Multisim 打开或对照连线。",
      () => save("class_filter.cir", r.net, "text/plain"),
    ],
    [
      "示波器读数 · CSV",
      "三列分别是时间、输入和输出。可导入「示波器读数」工具。",
      () => save("scope.csv", csv([["time (s)", "IN (V)", "OUT (V)"], ...r.wave]), "text/csv"),
    ],
    [
      "Multisim 初始工程 · .ms14",
      "固定课堂参数。已在 Multisim 14.3 中打开并核对接线。",
      () => saveCircuit(s.p, r.net, false),
    ],
    [
      "整套机房包 · ZIP",
      "初始工程、当前网表、接线说明与初始参数的扫频 CSV。",
      () => saveCircuit(s.p, r.net, true),
    ],
  ],
  action(k, el, ctx) {
    if (k === "readNetwork") return ctx.chooseFile(".cir,.ms14", (file) => previewCircuit(ctx, file));
    if (k === "sweepCompare") return compareSweep(ctx);
    if (k === "corner") {
      ctx.session.p.f = +corner(ctx.session.p).toPrecision(12);
      ctx.change();
      return ctx.update(true);
    }
    if (k === "circuit")
      return ctx.modal(
        "circuit",
        "在 Multisim 核对",
        schema(ctx.session.p) +
          benchGuide(ctx.session.p) +
          '<details><summary>按当前设置建电路与核对网表</summary><ol class="shortGuide">' +
          multisimHelp.map((t) => "<li>" + t + "</li>").join("") +
          '</ol><pre class="codeBlock">' +
          esc(ctx.result.net) +
          '</pre></details><div class="dlgFoot">' +
          button("close", "关闭") +
          button("artifact", "下载网表", "primary", "down", 'data-i="0"') +
          "</div>",
      );
  },
};

const unitScale = { s: 1, ms: 1e-3, us: 1e-6 };
export function measureSignal(t, y) {
  const tail = t.length - 1,
    len = t[tail] - t[0],
    top = Math.max(...y),
    bottom = Math.min(...y);
  const mean = (g) =>
    t.slice(1).reduce((sum, x, i) => sum + ((x - t[i]) * (g(y[i]) + g(y[i + 1]))) / 2, 0) / len;
  const mid = (top + bottom) / 2,
    pp = top - bottom;
  const hits = [];
  let armed = y[0] < mid || Math.abs(y[0] - mid) < pp * 1e-8;
  for (let i = 1; i < t.length; i++) {
    if (y[i - 1] <= mid - pp * 0.1) armed = true;
    if (armed && y[i] > mid && y[i - 1] <= mid) {
      hits.push(t[i - 1] + ((t[i] - t[i - 1]) * (mid - y[i - 1])) / (y[i] - y[i - 1]));
      armed = false;
    }
  }
  const freq = hits.length >= 2 ? (hits.length - 1) / (hits.at(-1) - hits[0]) : null;
  const jitter = freq
    ? Math.max(...hits.slice(1).map((a, i) => Math.abs((a - hits[i]) * freq - 1)))
    : null;
  return { pp, rms: Math.sqrt(mean((v) => v * v)), dc: mean((v) => v), freq, jitter, hits };
}
// Remove DC and solve a two-column least-squares fit to sin/cos at f.
function sine(t, y, f) {
  let xx = 0,
    xy = 0,
    yy = 0,
    xz = 0,
    yz = 0,
    zz = 0;
  const a = t.map((v) => Math.sin(tau * f * v)),
    b = t.map((v) => Math.cos(tau * f * v)),
    x0 = avg(a),
    y0 = avg(b),
    z0 = avg(y);
  for (let i = 0; i < t.length; i++) {
    const x = a[i] - x0,
      w = b[i] - y0,
      z = y[i] - z0;
    xx += x * x;
    xy += x * w;
    yy += w * w;
    xz += x * z;
    yz += w * z;
    zz += z * z;
  }
  const d = xx * yy - xy * xy;
  if (!(d > 1e-10 && zz > 0)) return null;
  const m = (yy * xz - xy * yz) / d,
    n = (xx * yz - xy * xz) / d;
  return { phi: (Math.atan2(n, m) * 360) / tau, r2: (m * xz + n * yz) / zz };
}
export function channels(rows, step) {
  const t = rows.map((v) => (v[0] - rows[0][0]) * step),
    one = rows.map((r) => r[1]),
    two = rows.map((r) => r[2]);
  const first = measureSignal(t, one),
    second = measureSignal(t, two);
  const f = first.freq,
    maxDelta = Math.max(...t.slice(1).map((v, i) => v - t[i]));
  const warnings = [];
  let diff = null;
  if (!f || !second.freq) warnings.push("上穿中线的次数不够。多截取几个完整周期，并确认通道有变化。");
  else if (maxDelta * Math.max(f, second.freq) > 0.125)
    warnings.push("采样点偏稀，暂不计算相位。提高采样率后重新导入，并检查是否混叠。");
  else if (Math.abs(second.freq / f - 1) > 0.02 || Math.max(first.jitter, second.jitter) > 0.08)
    warnings.push("两路主频不一致或周期波动大。请选取同频正弦信号的稳定区间。");
  else {
    const a = sine(t, one, f),
      b = sine(t, two, f);
    if (a && b && Math.min(a.r2, b.r2) > 0.97) diff = ((b.phi - a.phi + 540) % 360) - 180;
    else warnings.push("波形与同频正弦相差较大，仅展示频率和幅值。");
  }
  return { first, second, diff, warnings };
}
export const scope = {
  id: "scope",
  title: "示波器双通道读数",
  short: "示波器读数",
  settings: "波形和游标",
  section: "电路实验 · 实测对照",
  intro: "从 Excel 粘贴时间和两路电压。移动 A、B 游标读时间差，检查峰峰值、有效值与相位。",
  initial: () => ({
    p: { unit: "s", lo: 25, hi: 50 },
    rows: span(0, 0.004, 321).map((t) => [
      +t.toFixed(9),
      +Math.sin(tau * t * 1000).toFixed(7),
      +(0.55 * Math.sin(tau * t * 1000 - Math.PI / 4)).toFixed(7),
    ]),
  }),
  columns: (p) => ["时间 (" + p.unit + ")", "通道 1 (V)", "通道 2 (V)"],
  inputHelp: "截取同频稳态波形，至少 16 行。时间升序，两路电压都用伏特 V。",
  controls: () => [
    choose(
      "unit",
      "原表时间单位",
      [
        ["s", "秒 s"],
        ["ms", "毫秒 ms"],
        ["us", "微秒 μs"],
      ],
      "切换只改变对时间列的解释，不转换数值。",
    ),
    slider("lo", "游标 A", 0, 100, 1, "%"),
    slider("hi", "游标 B", 0, 100, 1, "%"),
  ],
  guide: [
    ["看橙线", "它比蓝线先到波峰，还是晚到波峰？下面的正负相位告诉你答案。", "readout", "看相位"],
    ["测周期", "把两条游标移到相邻的同向过零点，观察时间差。", "set-lo", "移动 A"],
    [
      "导入自己的记录",
      "选好时间单位，再粘贴 3 列。也可以用「Multisim 滤波」里下载的示波器 CSV。",
      "data",
      "选择表格",
    ],
  ],
  quiz: [
    "波形是以零为中心的正弦，峰值 1 V，峰峰值约为多少？",
    ["0.707 V", "2 V", "1 V"],
    1,
    "峰峰值是最大值减最小值，1 减去 −1 等于 2。",
  ],
  boundary: "按当前采样区间估计。有效值含直流分量。相位仅适用于同频稳态正弦，低采样率可能混叠。",
  tutorial: [
    "建议选取至少 3 个完整周期，不要把表尾的单位、备注、仪器信息一起选进去。",
    "先看时间列中填写的是秒还是毫秒。波形差一千倍时，通常是单位填错了。",
    "相位计算会用所有采样点拟合正弦和余弦。失真、噪声和取样不均匀时，应先检查原始波形。",
  ],
  refs: [
    [
      "https://physicslabs.colorado.edu/courses/phys-3330/lab-guides/lab3/",
      "科罗拉多大学 · 交流信号与滤波",
    ],
  ],
  calc(s) {
    const v = s.rows;
    checkRows(v, this.columns(s.p), 16);
    const { unit, lo, hi } = s.p,
      A = v[Math.round((lo * (v.length - 1)) / 100)],
      B = v[Math.round((hi * (v.length - 1)) / 100)];
    const { first: a, second: b, diff, warnings } = channels(v, unitScale[unit]);
    const dots = [
      { x: A[0], y: A[1], color: blue, label: "A" },
      { x: B[0], y: B[2], color: clay, label: "B" },
    ];
    const viz = chart(
      "实测波形",
      [
        { p: v.map((r) => [r[0], r[1]]), name: "CH 1", c: blue },
        { p: v.map((r) => [r[0], r[2]]), name: "CH 2", c: clay },
      ],
      { x: "时间（" + unit + "）", y: "电压（V）", marks: dots },
    );
    return {
      title: "两路同步记录",
      hint: v.length + " 个采样点",
      viz:
        viz +
        '<div class="logicEvent">A　' +
        fmt(A[0], 5) +
        " " +
        unit +
        "　·　CH1 " +
        fmt(A[1]) +
        " V　　 B　" +
        fmt(B[0], 5) +
        " " +
        unit +
        "　·　CH2 " +
        fmt(B[2]) +
        " V</div>",
      metrics: [
        ["游标间隔", Math.abs(B[0] - A[0]), unit],
        ["CH1 频率", a.freq ?? "待确认", a.freq ? "Hz" : ""],
        ["CH2 频率", b.freq ?? "待确认", b.freq ? "Hz" : ""],
        ["CH2 相对 CH1", diff ?? "待确认", diff != null ? "°" : ""],
      ],
      warnings,
      insight:
        "CH1 的峰峰值 " +
        fmt(a.pp) +
        " V，有效值 " +
        fmt(a.rms) +
        " V。CH2 的峰峰值 " +
        fmt(b.pp) +
        " V，有效值 " +
        fmt(b.rms) +
        " V。" +
        (diff == null
          ? ""
          : Math.abs(diff) < 0.1
          ? "两路接近同相。"
          : diff < 0
          ? "负相位表示 CH2 滞后。"
          : "正相位表示 CH2 超前。"),
      steps: [
        ["先算峰峰值", "Vpp = max(V) − min(V)", "有效值按电压平方随时间的梯形积分除以总时长后开方。"],
        [
          "用多次上穿估频率",
          "f = (上穿次数 − 1) / 首末上穿时间差",
          "在峰谷中点找上升沿，用相邻采样点线性插值估计上穿时刻。游标只做手动读数。",
        ],
        [
          "对比相位",
          "Δφ = φ₂ − φ₁，归一到 [−180°, 180°)",
          "用第一路估计频率做正弦、余弦和直流项的最小二乘拟合，只给同频且拟合充分的估计。",
        ],
      ],
      tables: [
        {
          name: "波形测量",
          head: ["通道", "Vpp (V)", "有效值 (V)", "直流均值 (V)", "频率 (Hz)", "上穿次数"],
          rows: [a, b].map((m, i) => [i + 1, m.pp, m.rms, m.dc, m.freq ?? "待确认", m.hits.length]),
        },
        {
          name: "游标",
          head: ["游标", ...this.columns(s.p)],
          rows: [
            ["A", ...A],
            ["B", ...B],
          ],
        },
      ],
    };
  },
};
