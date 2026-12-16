import { need, checkRows, choose, slider, tick, button, save, avg, fmt } from "./base.js";
import { chart, blue, clay } from "./charts.js";

const multipliers = { s: 1, ms: 1e-3, us: 1e-6 };
// In-place radix 2 transform. The result has no 1/N scale factor.
export function transform(real, imag) {
  const n = real.length;
  for (let i = 1, j = 0; i < n; i++) {
    let v = n >> 1;
    while (j & v) {
      j ^= v;
      v >>= 1;
    }
    j ^= v;
    if (j > i) {
      [real[i], real[j]] = [real[j], real[i]];
      [imag[i], imag[j]] = [imag[j], imag[i]];
    }
  }
  for (let len = 2; len <= n; len *= 2) {
    const half = len / 2;
    for (let k = 0; k < half; k++) {
      const a = (-2 * Math.PI * k) / len,
        c = Math.cos(a),
        s = Math.sin(a);
      for (let i = k; i < n; i += len) {
        const j = i + half,
          x = real[j] * c - imag[j] * s,
          y = real[j] * s + imag[j] * c;
        real[j] = real[i] - x;
        imag[j] = imag[i] - y;
        real[i] += x;
        imag[i] += y;
      }
    }
  }
}
export function amplitudeSpectrum(rows, p) {
  const n = rows.length,
    unit = multipliers[p.unit],
    delta = (rows.at(-1)[0] - rows[0][0]) / (n - 1),
    fs = 1 / (delta * unit);
  const noise = Math.max(...rows.slice(1).map(([t], i) => Math.abs((t - rows[i][0]) / delta - 1)));
  need(
    noise <= 0.001,
    "采样间距不一致。请检查时间列，选取连续且均匀的记录，避免直接拼接或删去中间某一行。",
  );
  const count = 2 ** Math.ceil(Math.log2(n)),
    r = new Float64Array(count),
    q = r.slice();
  const dc = avg(rows.map((v) => v[1]));
  const w = rows.map((_, i) =>
    p.window === "hann" ? 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n) : 1,
  );
  const gain = w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < n; i++) r[i] = (rows[i][1] - (p.center ? dc : 0)) * w[i];
  transform(r, q);
  const output = Array.from({ length: count / 2 + 1 }, (_, i) => [
    (i * fs) / count,
    (Math.hypot(r[i], q[i]) * (i === 0 || i === count / 2 ? 1 : 2)) / gain,
  ]);
  need(
    output.every((a) => a.every(Number.isFinite)),
    "当前数值过大或采样间隔过小，请调整单位。",
  );
  const peak = output.slice(1).reduce((a, b) => (a[1] > b[1] ? a : b));
  const flat = rows.every((row) => row[1] === rows[0][1]);
  return { output, peak: flat ? null : peak, n, count, fs, delta, gain, dc, noise };
}
export function fftJL(rows, p) {
  const data = rows.map((v) => v[1]).join(", "),
    dt = ((rows.at(-1)[0] - rows[0][0]) * multipliers[p.unit]) / (rows.length - 1);
  return `# Julia / MWORKS.Syslab, no external transform package required
# Session values copied as numbers. Voltage in V, sample interval in seconds.
x = Float64[${data}]
dt = Float64(${dt})
use_hann = ${p.window === "hann"}
remove_dc = ${p.center}

function lab_fft(a)
    n = length(a)
    if n == 1
        return a
    end
    e = lab_fft(a[1:2:end])
    o = lab_fft(a[2:2:end])
    t = [cis(-2*pi*k/n)*o[k+1] for k in 0:(n÷2 - 1)]
    return vcat(e .+ t, e .- t)
end

n = length(x)
M = nextpow(2, n)
w = use_hann ? [0.5 - 0.5*cos(2*pi*k/n) for k in 0:(n-1)] : ones(n)
shift = remove_dc ? sum(x)/n : 0.0
u = vcat((x .- shift) .* w, zeros(M-n))
y = lab_fft(ComplexF64.(u))
f = collect(0:(M÷2)) ./ (M*dt)
A = abs.(y[1:length(f)]) .* (2/sum(w))
A[1] /= 2
A[end] /= 2
j = argmax(A[2:end]) + 1
if maximum(x) == minimum(x)
    println("Constant trace, no AC peak")
else
    println("Peak bin: ", f[j], " Hz   ", A[j], " V")
end
# Optional: remove both leading comment symbols to plot in Syslab with TyPlot.
# using TyPlot
# plot(f, A)
`;
}
export const spectrum = {
  id: "spectrum",
  title: "一段波形里有哪些频率？",
  short: "频谱分析",
  section: "电路实验 · 实测对照",
  settings: "频谱与窗口",
  intro: "用一段波形找两个频率。先看峰的位置，再改窗函数，最后带一份能复算当前数据的脚本回机房。",
  initial: () => ({
    rows: Array.from({ length: 256 }, (_, i) => [
      i,
      +(
        1.2 * Math.sin((2 * Math.PI * 62.5 * i) / 1000) +
        0.42 * Math.sin((2 * Math.PI * 156.25 * i) / 1000 + 0.3) +
        0.23
      ).toFixed(8),
    ]),
    p: { unit: "ms", window: "rect", center: true, at: 12.5 },
  }),
  columns: (p) => ["时间 (" + p.unit + ")", "电压 (V)"],
  inputHelp:
    "至少 16 个均匀采样点。第一列是递增时间，第二列是一路电压。示波器表格有多列时，只选想分析的那一路。",
  controls: () => [
    choose(
      "unit",
      "原表的时间单位",
      [
        ["s", "秒 s"],
        ["ms", "毫秒 ms"],
        ["us", "微秒 μs"],
      ],
      "不确定时先看仪器导出的时间列。选错以后频率会相差一千倍。",
    ),
    choose("window", "加窗方式", [
      ["rect", "矩形窗 · 不额外加权"],
      ["hann", "Hann 窗 · 降低旁瓣"],
    ]),
    tick("center", "先减去电压平均值", "可减少直流偏置对低频部分的影响。"),
    slider("at", "读频点", 0, 100, 0.001, "%", "左右移动光标，读取对应频率处的单边幅值。"),
  ],
  guide: [
    [
      "看看主峰",
      "内置波形由两种正弦和一个偏置组成。主峰在 62.5 Hz，试着找旁边稍矮的那座峰。",
      "action:secondPeak",
      "看次峰",
    ],
    [
      "换成自己的信号",
      "先确定时间单位，再粘贴等间隔记录。遇到三列数据时手动选择想读的通道。",
      "data",
      "换数据",
    ],
    [
      "带回 MWORKS",
      "下载 Julia 脚本，用 MWORKS.Syslab 打开并运行。输出 Peak bin 对照下方的非零频率主峰。",
      "export",
      "下载脚本",
    ],
  ],
  quiz: [
    "补零让频点变密了，能否替代更长的真实记录？",
    ["能", "不能"],
    1,
    "补零使频谱取样更密，区分邻近频率的能力仍受实际观察时长和窗函数影响。",
  ],
  refs: [
    [
      "https://www.ni.com/en/shop/data-acquisition/measurement-fundamentals/analog-fundamentals/understanding-ffts-and-windowing.html",
      "NI · 窗函数和频谱泄漏",
    ],
    [
      "https://www.tongyuan.cc/docs/syslab/2026a/Help/Syslab/Doc/Syslab/Quickstart/ProgrammingAndScripting.html",
      "同元 · Syslab 脚本",
    ],
  ],
  boundary:
    "等间隔采样、单边峰值幅度谱。假设采样前已限制带宽。峰值读数不做频率插值，不能据此排除混叠。",
  tutorial: [
    "若原表是 0、1、2、3 ms，就选毫秒。若是 0、0.001、0.002 s，就选秒。两者采样率都是 1,000 Hz。",
    "横轴最右端是采样率的一半。频谱中很高的峰也可能是混叠，不一定是原信号本来的频率。",
    "网页和导出脚本都用基 2 的 FFT，先补零到不小于样本数的最小 2 的整数次幂。使用周期 Hann 窗时按权重之和修正幅值。脚本只含当前采样值和参数。",
  ],
  calc(s) {
    const { rows, p } = s;
    checkRows(rows, this.columns(p), 16);
    const q = amplitudeSpectrum(rows, p),
      { output, peak, n, count, fs } = q,
      j = Math.round((p.at * (output.length - 1)) / 100),
      at = output[j];
    const max2 = output
      .filter(
        (v, i) =>
          i > 0 &&
          v[1] > output[i - 1][1] &&
          v[1] > (output[i + 1]?.[1] ?? 0) &&
          peak &&
          Math.abs(v[0] - peak[0]) > (1.5 * fs) / n &&
          v[1] > peak[1] * 0.005,
      )
      .sort((a, b) => b[1] - a[1])[0];
    const warn = [];
    if (count !== n)
      warn.push("补入 " + (count - n) + " 个零以计算 FFT。频谱格点间距与原始记录的 1 / 时长不同。");
    if (!peak) warn.push("所有电压相同，没有可判定的交流主频。");
    if (peak?.[0] > 0.45 * fs) warn.push("主要峰靠近采样上限，请核对采样设置并留意混叠。");
    const viz = chart("单边电压幅度谱", [{ name: "峰值幅度", p: output, c: blue, fill: true }], {
      x: "频率（Hz）",
      y: "幅值（V）",
      h: 293,
      zero: true,
      marks: [{ x: at[0], y: at[1], label: fmt(at[0]) + " Hz", color: clay }],
    });
    const countUntil = Math.min(rows.length, 500);
    return {
      title: "单边幅度谱",
      hint: n + " 个读数",
      viz,
      q,
      max2,
      warnings: warn,
      actions:
        button("peakPosition", "跳到主峰", "outline", "search", peak ? "" : "disabled") +
        button("secondPeak", "看次峰", "outline", "swap", max2 ? "" : "disabled") +
        button("artifact", "下载 .jl 复算", "primary", "down", 'data-i="0"'),
      metrics: [
        ["采样率", fs, "Hz"],
        ["非零频率主峰", peak ? peak[0] : "—", peak ? "Hz" : ""],
        ["光标频率", at[0], "Hz"],
        ["光标幅值", at[1], "V"],
      ],
      insight:
        "原始电压平均值 " +
        fmt(q.dc) +
        " V。频率格点间距 " +
        fmt(fs / count) +
        " Hz。" +
        (peak ? "主峰处幅值约 " + fmt(peak[1]) + " V。" : "") +
        (max2 ? "另一个局部峰在 " + fmt(max2[0]) + " Hz。" : "没有找到明显的第二个局部峰。") +
        "局部峰也可能来自泄漏。",
      after:
        '<section class="panel appendPlot"><b>原始时域波形' +
        (n > countUntil ? " · 只展示前 500 点" : "") +
        "</b>" +
        chart("时域波形", [{ name: "电压", p: rows.slice(0, countUntil) }], {
          x: "时间（" + p.unit + "）",
          y: "电压（V）",
          h: 241,
        }) +
        "</section>",
      steps: [
        [
          "按时间间隔推采样率",
          "fₛ = 1 / Δt = " + fmt(fs) + " Hz",
          "每个间隔相对平均步长的偏差不得超过 0.1%。",
        ],
        [
          "处理直流并加窗",
          (p.center ? "减去平均值" : "保留平均值") + "，权重和为 " + fmt(q.gain) + "。",
          p.window === "hann"
            ? "周期 Hann 窗的权重为 0.5 − 0.5 cos(2πi/N)。"
            : "矩形窗中每个原始样本的权重都是 1。",
        ],
        [
          "读取单边谱",
          "Aₖ = 2|Xₖ| / Σwᵢ，频率 fₖ = k fₛ / " + count,
          "直流与最高频点不乘 2。标出的数值是频点幅值，对不落在频点上的信号有误差。",
        ],
      ],
      tables: [{ name: "单边频谱", head: ["频率 (Hz)", "幅值 (V)"], rows: output }],
    };
  },
  files: (s, r) => [
    [
      "MWORKS 频谱脚本 · .jl",
      "含当前波形的数字与独立 FFT 算法，不需要额外的变换包。",
      () => save("class_fft.jl", fftJL(s.rows, s.p), "text/plain"),
    ],
  ],
  action(k, b, ctx) {
    if (!ctx.result || !["peakPosition", "secondPeak"].includes(k)) return;
    const item = k === "peakPosition" ? ctx.result.q.peak : ctx.result.max2;
    if (!item) {
      ctx.notice("目前没有相应峰值，可用示例试一次。");
      return;
    }
    ctx.session.p.at = +((200 * item[0]) / ctx.result.q.fs).toFixed(4);
    ctx.update(true);
  },
};
