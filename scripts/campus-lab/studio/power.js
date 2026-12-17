import { esc, button, save, need, fmt, slider, tick, span, avg } from "./base.js";
import { chart, rect, tint, clay, blue } from "./charts.js";
import { loadTable, csv } from "./office.js";
import { digital } from "./digital.js";
import { spectrum } from "./spectrum.js";
import { analog, scope } from "./signals.js";

export function stepY(t, z, w, k) {
  const u = w * t;
  if (z === 1) return k * (1 - (1 + u) * Math.exp(-u));
  if (z < 1) {
    const d = Math.sqrt(1 - z * z);
    return k * (1 - Math.exp(-z * u) * (Math.cos(d * u) + (z * Math.sin(d * u)) / d));
  }
  const d = Math.sqrt(z * z - 1),
    a = 1 / (z + d),
    b = z + d;
  return k * (1 - (b * Math.exp(-a * u) - a * Math.exp(-b * u)) / (b - a));
}
export function stepJL({ z, w, k }, stop, n) {
  return `# MWORKS.Syslab | Julia script | Second-order unit step, zero initial state
# G(s) = K*wn^2/(s^2 + 2*zeta*wn*s + wn^2)
# Edit the parameters below. Times are in seconds.
zeta = Float64(${z})
wn = Float64(${w})
K = Float64(${k})
t_end = Float64(${stop})
n = ${n}
@assert zeta >= 0 && wn > 0 && K > 0 && t_end > 0

function classroom_y(t, z, w, k)
    u = w*t
    if z == 1
        return k*(1 - (1 + u)*exp(-u))
    elseif z < 1
        d = sqrt(1 - z^2)
        return k*(1 - exp(-z*u)*(cos(d*u) + z*sin(d*u)/d))
    else
        d = sqrt(z^2 - 1)
        a, b = 1/(z + d), z + d
        return k*(1 - (b*exp(-a*u) - a*exp(-b*u))/(b - a))
    end
end

t = collect(range(0.0, stop=t_end, length=n))
y = [classroom_y(x, zeta, wn, K) for x in t]
println("time (s)    output")
for i in 1:div(n-1,10):n
    println(t[i], "    ", y[i])
end
println("Sample peak = ", maximum(y))
# Optional: uncomment both lines below for TyPlot.
# using TyPlot
# plot(t, y)
# Optional: remove the leading # from this block to write a NEW CSV to the current folder.
# path = tempname(pwd()) * ".csv"
# open(path, "w") do io
#     println(io, "time_s,output")
#     for i in eachindex(t)
#         println(io, t[i], ",", y[i])
#     end
# end
# println("CSV: ", path)
`;
}
export async function loadCompare(f, ctx) {
  const s = ctx.session;
  const table = await loadTable(f);
  const rows = await table[0].rows();
  if (!ctx.current(s)) return;
  const data = rows.slice(Number(!Number.isFinite(Number(rows[0]?.[0]))));
  need(data.length >= 2, "需要时间和输出两列，至少两行数值。");
  const a = data.map((r, i) => {
    const t = Number(r[0]),
      y = Number(r[1]);
    need(
      String(r[0] ?? "").trim() &&
        String(r[1] ?? "").trim() &&
        Number.isFinite(t) &&
        Number.isFinite(y) &&
        t >= 0 &&
        t <= 1e6 &&
        Math.abs(y) < 1e9,
      "请检查数据第 " + (i + 1) + " 行。时间用秒，第二列为输出。",
    );
    return [t, y];
  });
  need(
    a.every(([t], i) => !i || t > a[i - 1][0]),
    "时间必须由小到大，且不能重复。",
  );
  s.compare = a;
  s.origin = "imported";
  ctx.update(true);
  ctx.notice("已叠加 " + a.length + " 行。第一列按秒读取，第二列是输出。");
}
const syslab = {
  id: "syslab",
  section: "自动控制 · MWORKS.Syslab",
  title: "二阶系统阶跃响应",
  short: "MWORKS 阶跃",
  settings: "改变响应形状",
  intro: "拖动阻尼比，观察振荡怎样消失。把当前参数生成 Julia 脚本，带到 MWORKS.Syslab 运行。",
  initial: () => ({ p: { z: 0.32, w: 5, k: 1, cur: 25, ref: true }, compare: null }),
  controls: () => [
    slider("z", "阻尼比 ζ", 0, 2, 0.01, "", "试试 0.3、1 和 1.6，比较上冲和回稳。"),
    slider("w", "自然角频率 ωₙ", 0.1, 80, 0.1, "rad/s"),
    slider("k", "增益 K", 0.1, 10, 0.1),
    slider("cur", "读数位置", 0, 100, 1, "%"),
    tick("ref", "叠加临界阻尼曲线"),
  ],
  guide: [
    ["先调阻尼", "试着把 ζ 拉到 1，看蓝色曲线跟哪条线重合。", "set-z", "去调"],
    [
      "带到机房",
      "点「看脚本与用法」。下载 .jl 后用 MWORKS.Syslab 打开，再运行脚本。",
      "action:jl",
      "看用法",
    ],
    [
      "核对结果",
      "在输出中找到 Sample peak，和表格「采样峰值」核对。也能把两列 CSV 导回来比较。",
      "rawTables",
      "对照表",
    ],
  ],
  refs: [
    [
      "https://www.tongyuan.cc/docs/syslab/2026a/Help/Syslab/Doc/Syslab/Quickstart/ProgrammingAndScripting.html",
      "同元 · Syslab 编程与脚本",
    ],
    [
      "https://ctms.engin.umich.edu/CTMS/index.php?example=Introduction&section=SystemAnalysis",
      "密歇根大学 · 时域响应",
    ],
  ],
  tutorial: [
    "先核对课程指定的是 MWORKS.Syslab 的 Julia 脚本环境。如果作业要求图形化建模，请按老师的模块要求搭建。",
    "此处取零初态、单位阶跃。响应公式在本页计算，机房脚本需在本机运行。",
    "回读选第一张表，第一列时间单位为秒，第二列输出。允许一行标题。请输入同量纲、同一激励的结果。",
  ],
  boundary: "课堂标准二阶系统。脚本为 Julia 源码。页面给解析解，未连接机房或代替课程仿真。",
  quiz: [
    "固定增益和自然频率，怎样让阶跃在不超调的前提下尽快接近目标？",
    ["先试 ζ = 1", "减到 ζ = 0", "把阻尼调得尽量大"],
    0,
    "标准二阶模型中，临界阻尼在无超调的响应里接近目标最快。",
  ],
  calc(s) {
    const { z, w, k, ref, cur } = s.p;
    const stop =
      Math.max(12, z >= 1 ? 7 * (z + Math.sqrt(z * z - 1)) : Math.min(80, 6 / Math.max(z, 0.035))) /
      w;
    const times = span(0, stop, 1001),
      fn = (t) => stepY(t, z, w, k),
      pts = times.map((t) => [t, fn(t)]);
    const [spot, value] = pts[cur * 10],
      peak = Math.max(...pts.map((v) => v[1]));
    const idx = pts.reduce((j, [t, y], i) => (Math.abs(y - k) > 0.02 * k ? i : j), -1);
    const zsettle = z > 0 && idx < pts.length - 1 && stop * z * w > 4 ? pts[idx + 1][0] : null;
    const pc = z === 0 ? null : z >= 1 ? 0 : Math.exp((-z * Math.PI) / Math.sqrt(1 - z * z)) * 100;
    const a = s.compare,
      observed = a?.map(([t, y]) => [t, y, fn(t), y - fn(t)]);
    const warnings = [];
    if (!zsettle)
      warnings.push(
        "当前窗口未确认回稳。" + (z === 0 ? "无阻尼会持续振荡。" : "阻尼很小时需要观察更长时间。"),
      );
    const fields = [{ name: "响应", p: pts, c: blue }];
    if (ref)
      fields.push({
        name: "ζ = 1",
        p: times.map((t) => [t, stepY(t, 1, w, k)]),
        c: tint,
        dash: true,
      });
    if (a) fields.push({ name: "回读", p: a, c: clay, mode: "points", radius: 2.7 });
    const max = a ? Math.max(a.at(-1)[0], stop) : stop;
    fields.push({
      p: [
        [0, k],
        [max, k],
      ],
      c: "#7a8b83",
      dash: true,
      width: 1.3,
    });
    const plot = chart("单位阶跃与参考线", fields, {
      x: "时间 t（s）",
      y: "输出 y",
      zero: true,
      under: ({ left, right, y }) =>
        rect(left, y(k * 1.02), right - left, y(0.98 * k) - y(k * 1.02), "#87c5a33b"),
      marks: [{ x: spot, y: value, label: "y " + fmt(value, 4) }],
    });
    return {
      title: z === 0 ? "无阻尼" : z === 1 ? "临界阻尼" : z > 1 ? "过阻尼" : "欠阻尼",
      hint: "灰线 K　绿带 ±2%",
      viz: plot,
      jl: stepJL(s.p, stop, times.length),
      actions:
        button("artifact", "下载 .jl 脚本", "primary", "down", 'data-i="0"') +
        button("jl", "看脚本与用法", "outline", "file") +
        button("compare", a ? "清除回读" : "对比两列 CSV", "quiet", a ? "close" : "up"),
      metrics: [
        ["读数时间", spot, "s"],
        ["此时输出", value],
        ["理论超调", pc == null ? "无稳态" : pc, pc == null ? "" : "%"],
        [
          a ? "回读均方根误差" : "调节时间估计",
          a ? Math.sqrt(avg(observed.map((r) => r[3] ** 2))) : zsettle ?? "未确认",
          !a && zsettle ? "s" : "",
        ],
      ],
      insight: a
        ? "橙点和蓝线的差异取决于参数、采样和初态。误差用每个回读时刻的解析解计算。"
        : "自然频率主要影响快慢。" +
          (z === 0
            ? "当前输出会持续振荡。"
            : z < 1
            ? "阻尼偏小时会先越过目标，再来回逼近。"
            : "阻尼达到 1 以后不再上冲，继续增大会让上升变缓。"),
      warnings,
      steps: [
        [
          "写出传递函数",
          "G(s) = Kωₙ² / (s² + 2ζωₙs + ωₙ²)",
          "代入 ζ = " + z + "，ωₙ = " + w + " rad/s，K = " + k + "。",
        ],
        [
          "求零初态阶跃",
          "y(t) = L⁻¹{G(s) / s}",
          "在 0 到 " +
            fmt(stop) +
            " s 均匀取 1,001 点，逐点求" +
            (z < 1 ? "衰减振荡解。" : z === 1 ? "临界阻尼重根解。" : "两个实根的解。"),
        ],
        [
          "检查峰值与回稳",
          "采样峰值 " + fmt(peak, 7) + "，2% 带宽为 K ± " + fmt(0.02 * k),
          "理论超调按欠阻尼公式计算。调节时间取窗口中最后一次离开容差带之后的首个采样点，会有采样误差。",
        ],
      ],
      tables: [
        {
          name: "指标",
          head: ["采样峰值", "采样间隔 (s)", "观察时长 (s)"],
          rows: [[peak, stop / 1000, stop]],
        },
        {
          name: "阶跃响应",
          head: ["时间 (s)", "输出 y", "临界阻尼对照"],
          rows: pts.map(([t, y]) => [t, y, stepY(t, 1, w, k)]),
        },
        ...(a
          ? [
              {
                name: "回读对照",
                head: ["时间 (s)", "回读", "解析解", "回读减解析解"],
                rows: observed,
              },
            ]
          : []),
      ],
    };
  },
  files: (s, r) => [
    [
      "MWORKS 脚本 · .jl",
      "基础 Julia 计算，附可选 TyPlot 画图和 CSV 保存代码。",
      () => save("class_step.jl", r.jl, "text/plain;charset=utf-8"),
    ],
    [
      "两列曲线 · CSV",
      "时间按秒记录，可回读核对。",
      () =>
        save(
          "class_step.csv",
          csv([["time_s", "output"], ...r.tables[1].rows.map((v) => v.slice(0, 2))]),
          "text/csv",
        ),
    ],
  ],
  action(k, b, ctx) {
    const s = ctx.session;
    if (k === "compare") {
      if (s.compare) {
        s.compare = null;
        s.origin = "adjusted";
        ctx.update(true);
        return;
      }
      return ctx.chooseFile(".csv,.txt,.tsv,.xlsx", (f) => loadCompare(f, ctx));
    }
    if (k === "jl")
      ctx.modal(
        "jl",
        "在 MWORKS.Syslab 运行",
        `<ol class="shortGuide"><li>下载 <b>class_step.jl</b>。打开 MWORKS.Syslab，选择已下载的文件，或新建 Julia 脚本后粘贴下面的代码。</li><li>点击运行。输出区会显示 11 组读数和采样峰值。对照网页下方的「查看数据表」。</li><li>想画图时，确认机房可用 TyPlot，去掉 using TyPlot 和 plot 两行开头的 #。需要 CSV 时，去掉最后 path 到 println 的整段行首 #，运行后在输出区找到文件路径。</li></ol><pre class="codeBlock">${esc(
          ctx.result.jl,
        )}</pre><div class="dlgFoot">${
          button("close", "关闭") + button("artifact", "下载脚本", "primary", "down", 'data-i="0"')
        }</div>`,
        "roomy",
      );
  },
};
export const power = [syslab, ...digital, analog, scope, spectrum];
