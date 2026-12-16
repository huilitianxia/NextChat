import { button, choose, checkRows, fmt, need, sendToClipboard, slider, save } from "./base.js";
import { chart, clay, line, rect, tint } from "./charts.js";
import { csv } from "./office.js";
export function repeatStats(data) {
  const groups = new Map();
  for (const [key, observation] of data) {
    const g = groups.get(key) || { x: key, n: 0, mean: 0, m2: 0, min: Infinity, max: -Infinity };
    g.n++;
    const diff = observation - g.mean;
    g.mean += diff / g.n;
    g.m2 += diff * (observation - g.mean);
    g.min = Math.min(g.min, observation);
    g.max = Math.max(g.max, observation);
    groups.set(key, g);
  }
  return [...groups.values()]
    .sort((a, b) => a.x - b.x)
    .map((g) => {
      const sd = g.n > 1 ? Math.sqrt(Math.max(0, g.m2 / (g.n - 1))) : null;
      const se = sd == null ? null : sd / Math.sqrt(g.n);
      const rsd =
        sd != null && Math.abs(g.mean) > Math.max(1, Math.abs(g.max), Math.abs(g.min)) * 1e-12
          ? (sd / Math.abs(g.mean)) * 100
          : null;
      return { ...g, sd, se, rsd };
    });
}
export const repeat = {
  id: "repeat",
  section: "数据与作图",
  title: "平行测量与误差棒",
  short: "平行测量",
  settings: "样本与误差棒",
  dataLabel: "相同组别放在一起",
  intro: "同一个条件量了三次？填入原始读数，对照均值、标准差和误差棒，所有原始点都会保留。",
  initial: () => ({
    p: { style: "sd", focus: 0, xunit: "序号", yunit: "读数" },
    rows: [
      [1, 10.2],
      [1, 10.4],
      [1, 10.3],
      [2, 13.1],
      [2, 12.7],
      [2, 13.5],
      [3, 14.2],
      [3, 14.05],
      [3, 14.27],
      [4, 16.3],
      [4, 15.1],
      [4, 15.75],
    ],
  }),
  columns: (p) => [
    p.xunit === "序号" ? "组别" : "组别 (" + p.xunit + ")",
    p.yunit === "读数" ? "读数" : "读数 (" + p.yunit + ")",
  ],
  inputHelp:
    "第一列是组别数字，第二列是这一次的读数。同一组有几次就写几行。若有多列平行读数，粘贴整块后点「展开多列重复值」。",
  controls: () => [
    choose(
      "style",
      "误差棒表示",
      [
        ["sd", "标准差 SD · 这一组有多散"],
        ["se", "标准误 SEM · 均值有多稳"],
      ],
      "请按课程的要求选，不要把两种误差棒混用。",
    ),
    slider("focus", "看哪组的计算", 0, 100, 0.01, "%", "从左到右选择一组，下面显示这一组的代入式。"),
    choose(
      "xunit",
      "组别单位",
      ["序号", "min", "s", "h", "mg/L", "μg/mL", "mmol/L", "K", "°C"].map((x) => [x, x]),
    ),
    choose(
      "yunit",
      "读数单位",
      ["读数", "mg/L", "μg/mL", "mmol/L", "mol/L", "kPa", "Pa", "°C", "V", "mV", "g", "mg", "%"].map(
        (x) => [x, x],
      ),
      "选单位不会改动原始数字。",
    ),
  ],
  guide: [
    [
      "认出一组",
      "看左边第一个均值。三个读数都标着组别 1，绿色点是它们的平均值。",
      "figure",
      "看原始点",
    ],
    ["换一种误差棒", "点「误差棒表示」，把 SD 改成 SEM，观察线段的长度。", "set-style", "切换"],
    [
      "一次放入多次读数",
      "表格横向放着三次读数？把组别和三次读数一起粘贴，再点「展开多列重复值」。",
      "data",
      "填数字",
    ],
    ["留好处理依据", "导出表格可查看每个原始点、与组均值的差和平方。", "export", "保存"],
  ],
  quiz: [
    "同一组只有一个数据点，样本标准差应该写多少？",
    ["0", "当前不能计算"],
    1,
    "只有一次测量无法估计重复测量中的波动程度。",
  ],
  refs: [
    [
      "https://www.itl.nist.gov/div898/software/dataplot/refman2/ch2/sd_mean.pdf",
      "NIST · 均值标准误",
    ],
    [
      "https://graphpad.com/guides/prism/latest/statistics/statwhentoplotsdvssem.htm",
      "GraphPad · 怎样选 SD 与 SEM",
    ],
  ],
  boundary:
    "按第一列的数值完全相等来分组。标准误的解释需要独立观测。RSD 只适合有意义的比例尺度，请勿以此判断产品合格性。",
  tutorial: [
    "若第 1 组测得 10.2、10.4、10.3，就填三行，第一列都填 1，第二列分别填三个读数。也可以直接粘贴「1、10.2、10.4、10.3」四个单元格并展开。",
    "不同课本可能用不同的误差棒。本页支持均值上下一个样本标准差或一个均值标准误。两者都不是 95% 置信区间。",
    "不要为让误差棒变短而删点。每个读数都会进入统计。异常值请按课程要求检查原始记录。",
  ],
  calc(s) {
    const { rows, p } = s,
      cols = this.columns(p);
    checkRows(rows, cols, 2, false);
    const groups = repeatStats(rows),
      byGroup = new Map(groups.map((g) => [g.x, g]));
    need(
      groups.length <= 160,
      "组别超过 160 组。请检查首列是否填成了逐行编号，或用「两列数据作图」。",
    );
    const k = Math.round((p.focus * (groups.length - 1)) / 100),
      g = groups[k];
    const mode = p.style === "sd" ? "SD" : "SEM",
      range = groups.flatMap((q) => [
        q.min,
        q.max,
        q.mean - (q[p.style] || 0),
        q.mean + (q[p.style] || 0),
      ]);
    const lo = Math.min(...range),
      hi = Math.max(...range),
      pad = (hi - lo || Math.max(1, Math.abs(lo))) * 0.13;
    const viz = chart(
      "重复读数与均值",
      [
        { p: rows, mode: "points", c: clay, radius: 3.1, name: "原始点" },
        {
          p: groups.map((v) => [v.x, v.mean]),
          mode: "points",
          c: tint,
          name: "均值 ± " + mode,
          radius: 5.5,
        },
      ],
      {
        x: cols[0],
        y: cols[1],
        yrange: [lo - pad, hi + pad],
        under: ({ x, y, t, b }) =>
          rect(x(g.x) - 14, t, 28, b - t, "#5e95c321", 5) +
          groups
            .map((q) => {
              const d = q[p.style];
              if (d == null) return "";
              const a = y(q.mean - d),
                b = y(q.mean + d),
                pos = x(q.x);
              return (
                line(pos, a, pos, b, tint, 1.8) +
                line(pos - 7, a, pos + 7, a, tint, 1.9) +
                line(pos - 7, b, pos + 7, b, tint, 1.9)
              );
            })
            .join(""),
      },
    );
    const n = groups.filter((e) => e.n === 1).length,
      warnings = [];
    if (n) warnings.push(n + " 组只有一次读数，保留均值并留空标准差、标准误和 RSD。");
    if (g.rsd == null && g.n > 1) warnings.push("当前这组的均值接近 0，不展示相对标准差。");
    if (rows.length > 1700) warnings.push("图中只画部分原始点，计算和导出仍包含全部读数。");
    return {
      title: "当前组 " + fmt(g.x) + " · " + g.n + " 次",
      hint: groups.length + " 组",
      viz,
      groups,
      warnings,
      actions:
        button("nextGroup", "下一组", "outline", "next", groups.length > 1 ? "" : "disabled") +
        button("meansOnly", "复制组别与均值", "outline", "copy") +
        button("chartPng", "下载误差棒图", "primary", "down"),
      metrics: [
        ["平均值", g.mean],
        ["标准差 SD", g.sd],
        ["标准误 SEM", g.se],
        ["相对标准差", g.rsd ?? "不适用", g.rsd == null ? "" : "%"],
      ],
      insight:
        p.style === "sd"
          ? "橙色点是同一个条件下分别测得的数字。标准差反映它们围着均值分布得有多散。"
          : "在独立测量假设下，标准误等于标准差除以次数的平方根。缩短误差棒并没有改变原始的读数。",
      steps: [
        [
          "按组别求均值",
          "组别 " + fmt(g.x) + " 有 " + g.n + " 次，均值 = " + fmt(g.mean, 7),
          "先按照组别归类，再在每组内相加除以测量次数。",
        ],
        [
          "求样本标准差",
          g.sd != null
            ? "SD = √(" + fmt(g.m2, 7) + " / " + (g.n - 1) + ") = " + fmt(g.sd, 7)
            : "次数不足。",
          "分子是所有读数与本组均值之差的平方和，分母是 n − 1。",
        ],
        [
          "分清 SEM 与 RSD",
          "SEM = SD / √n，RSD = SD / |均值| × 100%",
          "图中一条竖线从均值减去所选误差量，画到均值加上它。",
        ],
      ],
      tables: [
        {
          name: "各组结果",
          head: [cols[0], "次数", "均值", "样本 SD", "SEM", "RSD (%)", "最小值", "最大值"],
          rows: groups.map((g) => [g.x, g.n, g.mean, g.sd, g.se, g.rsd, g.min, g.max]),
        },
        {
          name: "原始差值",
          head: [...cols, "组均值", "与均值之差", "差的平方"],
          rows: rows.map(([x, y]) => {
            const mean = byGroup.get(x).mean;
            return [x, y, mean, y - mean, (y - mean) ** 2];
          }),
        },
      ],
    };
  },
  files: (s, r) => [
    [
      "误差棒数据 · CSV",
      "分列给出均值、SD、SEM 与 RSD。导入其他作图工具时，请选与图例一致的误差列。",
      () =>
        save(
          "分组均值和误差.csv",
          "\uFEFF" + csv([r.tables[0].head, ...r.tables[0].rows]),
          "text/csv;charset=utf-8",
        ),
    ],
  ],
  async action(k, b, ctx) {
    if (!ctx.result) return;
    const g = ctx.result.groups,
      p = ctx.session.p;
    if (k === "nextGroup" && g.length > 1) {
      p.focus = +(
        (((Math.round((p.focus * (g.length - 1)) / 100) + 1) % g.length) * 100) /
        (g.length - 1)
      ).toFixed(2);
      ctx.update(true);
    }
    if (k === "meansOnly") {
      const text = g.map((v) => v.x + "\t" + v.mean).join("\n");
      if (await sendToClipboard(text))
        ctx.notice("两列均值已复制。换到作图或拟合页，确认单位后粘贴。");
      else
        ctx.modal(
          "means",
          "复制组别与均值",
          '<label class="stack">选中并复制下面两列，不含表头。<textarea rows="10" readonly>' +
            text +
            "</textarea></label>",
        );
    }
  },
};
