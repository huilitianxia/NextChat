import {
  $,
  sendToClipboard,
  button,
  save,
  need,
  neat,
  esc,
  checkRows,
  fit,
  fmt,
  choose,
  showEq,
  avg,
} from "./base.js";
import { chart, tint, blue, clay, line, twoPoint } from "./charts.js";
import { csv } from "./office.js";
const theme = { sea: tint, sunset: clay, ink: blue };
const axes = (p) => [p.x + (p.xu ? " (" + p.xu + ")" : ""), p.y + (p.yu ? " (" + p.yu + ")" : "")];
export const plot = {
  id: "plot",
  short: "两列数据作图",
  title: "两列数据画一张图",
  section: "数据与作图",
  settings: "轴名、颜色和数据",
  dataLabel: "横轴和纵轴",
  symbol: "chart",
  intro:
    "粘贴两列数就能作图。只有曲线截图时，点「换成我的数据 → 图上取数」。可以把图放进 Word，或把数值带到 Origin。",
  initial: () => ({
    p: { x: "横轴 X", xu: "", y: "纵轴 Y", yu: "", mode: "line", tone: "sea" },
    rows: [
      [1, 1.56],
      [2, 3.17],
      [3, 4.31],
      [4, 5.71],
      [5, 7.02],
      [6, 8.48],
      [7, 10.12],
    ],
  }),
  columns: axes,
  inputHelp:
    "左列填横坐标，右列填同一行的读数。先在「写轴名和单位」里标好单位。可以有重复的横坐标，至少要有两个点。",
  controls: () => [
    choose(
      "mode",
      "想怎么画",
      [
        ["line", "散点和拟合直线"],
        ["dots", "只看散点"],
        ["join", "按表格顺序连线"],
        ["res", "看点和直线差多少"],
      ],
      "折线按你填的行顺序连接，不会重新排序。",
    ),
    choose("tone", "图表颜色", [
      ["sea", "松石绿"],
      ["ink", "海蓝"],
      ["sunset", "陶橙"],
    ]),
  ],
  panel(s) {
    return (
      '<div class="actions">' + button("axes", "写轴名和单位", "outline full", "edit") + "</div>"
    );
  },
  guide: [
    [
      "横轴放什么",
      "比如每隔两分钟测一次温度，横轴写时间，单位 min。纵轴写温度，单位 ℃。",
      "action:axes",
      "写轴名",
    ],
    [
      "没有表格软件也能填",
      "点「清空填我的」，一行填一对数。用手机时，空白整行可以留空。",
      "data",
      "填数字",
    ],
    ["选一个画法", "想看趋势就选折线。老师要求求斜率时再选拟合直线。", "set-mode", "选画法"],
    [
      "放进作业",
      "点「保存结果」选 PNG 放入报告，或点「复制给表格」在 Origin、WPS 中粘贴。",
      "export",
      "保存",
    ],
  ],
  tutorial: [
    "可以按自己的实验顺序连线，或只展示各个点。直线拟合保留截距，对每一条记录给相同权重。",
    "复制给表格时只复制两列数字。切换到 WPS 或 Origin 的空工作表，点第一个数据格再粘贴，按页面显示的顺序填写两个列名和单位。",
    "把插图放进 Word 时，在「插入」中选图片，找到下载的 PNG 即可。保留原始数据，确认表头、轴名和样本数。",
  ],
  boundary: "自定义坐标只用于标记。请自行核对单位和数值是否一致，拟合优度不能证明因果关系。",
  quiz: [
    "一组测量里某个点离拟合直线很远，可以直接删掉吗？",
    ["可以，只要拟合变好", "先核查抄录、单位与实验记录"],
    1,
    "不要为了提高 R² 删除真实观测。检查数据并保留处理依据。",
  ],
  calc(s) {
    const { p, rows: v } = s,
      [x, y] = axes(p);
    checkRows(v, [x, y], 2, false);
    const [xs, ys] = [v.map((r) => r[0]), v.map((r) => r[1])],
      lineMode = ["line", "res"].includes(p.mode),
      r = lineMode && new Set(xs).size > 1 ? fit(xs, ys) : null;
    const res = p.mode === "res" && r;
    const points = res ? xs.map((x, i) => [x, r.res[i]]) : v;
    const warnings = [];
    if (lineMode && !r) warnings.push("横坐标都相同，暂时只能显示散点。检查第一列或换成折线。");
    if (r && r.r2 === null) warnings.push("纵坐标全部相等，R² 无法定义。");
    if (v.length === 2 && r) warnings.push("两点就能确定直线，只有两个点时不能用 R² 判断线性好坏。");
    if (v.length > 1700) warnings.push("图中按区间保留代表点。表格和计算仍使用全部记录。");
    const sets = [
      {
        name: res ? "残差" : "数据",
        p: points,
        c: theme[p.tone],
        ...(p.mode === "join"
          ? { dots: true }
          : { mode: "points", radius: v.length > 100 ? 2.4 : 4.8 }),
      },
    ];
    if (r && !res)
      sets.push({ name: "拟合直线", c: p.tone === "sunset" ? tint : clay, p: twoPoint(r, xs) });
    const lo = Math.min(...xs),
      hi = Math.max(...xs);
    const mode = res ? "残差分布" : p.mode === "join" ? "按行连线" : r ? "散点和拟合直线" : "散点图";
    const viz = chart(mode, sets, {
      x,
      y: (res ? "残差 · " : "") + y,
      zero: !!res,
      under: ({ left, right, y }) =>
        res ? line(left, y(0), right, y(0), "#9d8145", 1.5, 'stroke-dasharray="6 5"') : "",
    });
    const tables = [
      {
        name: "绘图数据",
        head: r ? [x, y, "拟合值", "残差"] : [x, y],
        rows: r ? v.map(([t, u], i) => [t, u, r.pred[i], r.res[i]]) : v,
      },
    ];
    const metrics = r
      ? [
          ["数据组数", v.length],
          ["斜率", r.m],
          ["截距", r.b],
          ["拟合优度 R²", r.r2 ?? "未定义"],
        ]
      : [
          ["数据组数", v.length],
          ["纵轴最小值", Math.min(...ys), p.yu],
          ["纵轴最大值", Math.max(...ys), p.yu],
          ["纵轴均值", avg(ys), p.yu],
        ];
    return {
      title: mode,
      hint: "共 " + v.length + " 个点",
      viz,
      metrics,
      tables,
      warnings,
      actions:
        button("axes", "写轴名和单位", "outline", "edit") +
        button("copyPairs", "复制给表格", "quiet", "copy") +
        button("chartPng", "下载图片", "primary", "down"),
      insight: r
        ? "拟合得到 y = " +
          showEq(r.m, r.b) +
          "。" +
          (res
            ? "残差大于 0，表示读数在直线上方。"
            : "在「想怎么画」切到残差图，检查偏差是否有规律。")
        : "横轴范围是 " + fmt(lo) + " 到 " + fmt(hi) + "。点之间的连接只反映输入顺序。",
      steps: [
        ["核对两列", x + " 在横轴，" + y + " 在纵轴。", "图上显示的单位来自你的填写，不做自动换算。"],
        ...(r
          ? [
              [
                "用普通最小二乘拟合",
                "斜率 = Σ(xᵢ − x̄)(yᵢ − ȳ) / Σ(xᵢ − x̄)²",
                "截距 = ȳ − 斜率 × x̄。每条记录独立计入。",
              ],
              [
                "看直线和点相差多少",
                "残差 = 输入纵坐标 − 拟合纵坐标",
                "均方根误差为 " + fmt(r.rmse) + "。R² = 1 − 残差平方和 / 总离差平方和。",
              ],
            ]
          : []),
      ],
    };
  },
  files: (s, r) => [
    [
      "带表头的画图数据 · CSV",
      "用表格软件打开。拟合模式下还带拟合值、残差。",
      () =>
        save(
          s.origin === "estimated"
            ? "绘图数据-图上估读.csv"
            : s.origin === "estimatedDemo"
            ? "绘图数据-示例图估读.csv"
            : "绘图数据.csv",
          "\uFEFF" + csv([r.tables[0].head, ...r.tables[0].rows]),
          "text/csv;charset=utf-8",
        ),
    ],
  ],
  async action(k, b, ctx) {
    const s = ctx.session;
    if (k === "axes") {
      const input = (key, label, tip, n) =>
        `<label class="stack">${label}<input type="text" maxlength="${n}" id="axis-${key}" value="${esc(
          s.p[key],
        )}" placeholder="${tip}"></label>`;
      ctx.modal(
        "axes",
        "给两列数字起名字",
        `<p class="hint">左列放在横轴，右列放在纵轴。单位可以留空。填好后检查原表单位，数值不会自动变。</p>
       <div class="axisInputs">${input("x", "左列名称", "时间", 12)}${input(
         "xu",
         "单位",
         "min",
         10,
       )}${input("y", "右列名称", "温度", 12)}${input("yu", "单位", "℃", 10)}</div>
       <div class="dlgFoot">${
         button("close", "取消") + button("saveAxes", "在图上显示", "primary", "check")
       }</div>`,
      );
      ctx.setHandler((a) => {
        if (a !== "saveAxes") return;
        const next = Object.fromEntries(
          ["x", "xu", "y", "yu"].map((j) => [
            j,
            neat($("axis-" + j).value, j.length === 2 ? 10 : 12),
          ]),
        );
        need(next.x && next.y, "请分别写一个横轴和纵轴名称。");
        Object.assign(s.p, next);
        ctx.change();
        ctx.close();
        ctx.update(true);
      });
    }
    if (k === "copyPairs") {
      const str = s.rows.map((v) => v.join("\t")).join("\n");
      if (await sendToClipboard(str))
        ctx.notice("两列数字已经复制。打开空表，点第一个数据格，选择粘贴。");
      else {
        ctx.modal(
          "pairs",
          "复制下面两列数字",
          '<label class="stack">电脑按 Ctrl + C，手机长按选择复制。<textarea rows="8" id="pairText" readonly></textarea></label>',
        );
        $("pairText").value = str;
        $("pairText").select();
      }
    }
  },
};
