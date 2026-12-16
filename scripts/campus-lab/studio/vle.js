import { need, fmt, bound, button, slider, span } from "./base.js";
import { chart, svg, txt, rect, polygon, dot, line, pathLine, tint, clay, blue } from "./charts.js";
const f = (v) => fmt(v, 5);
export function phase(p) {
  const { pa: a, pb: b, z, pressure: P } = p;
  need(a > b && b > 0, "这道题把 A 作为较易挥发的组分，A 的饱和蒸气压需要大于 B。");
  const bubble = (x) => b + (a - b) * x,
    dew = (y) => 1 / (y / a + (1 - y) / b);
  const pb = bubble(z),
    pd = dew(z),
    eps = Math.max(1, a) * 1e-10;
  let v = null,
    x = null,
    y = null,
    state = "",
    which = "";
  if (z === 0 || z === 1) {
    if (Math.abs(P - pb) <= eps) {
      state = "纯组分饱和";
      which = "pure";
      x = y = z;
    } else if (P > pb) {
      state = "只有液相";
      which = "liquid";
      x = z;
      v = 0;
    } else {
      state = "只有气相";
      which = "vapor";
      y = z;
      v = 1;
    }
  } else if (P > pb + eps) {
    state = "只有液相";
    which = "liquid";
    x = z;
    v = 0;
  } else if (P < pd - eps) {
    state = "只有气相";
    which = "vapor";
    y = z;
    v = 1;
  } else {
    x = bound((P - b) / (a - b), 0, 1);
    y = bound((a * x) / P, 0, 1);
    need(y - x > 1e-12, "两条曲线太接近。请检查饱和蒸气压或组成的精度。");
    v = bound((z - x) / (y - x), 0, 1);
    if (Math.abs(P - pb) <= eps) {
      v = 0;
      state = "泡点 · 第一丝蒸气";
      which = "bubble";
    } else if (Math.abs(P - pd) <= eps) {
      v = 1;
      state = "露点 · 第一滴液体";
      which = "dew";
    } else {
      state = "气液共存";
      which = "tie";
    }
  }
  return { v, x, y, state, pd, pb, bubble, dew, which };
}
const box = (q, z) => {
  let s = rect(0, 0, 680, 108, "#f5f7f5", 12);
  const v = q.v;
  if (v != null) {
    s += rect(19, 26, 278, 22, blue, 4) + rect(19, 26, 278 * (1 - v), 22, tint, 4);
    s +=
      txt(19, 76, "液相 " + fmt(100 * (1 - v), 4) + "%", 15, tint, "start", 650) +
      txt(295, 76, "气相 " + fmt(100 * v, 4) + "%", 15, blue, "end", 650);
    s +=
      txt(346, 29, "A 的摩尔分数", 13, "#687975", "start", 620) +
      line(346, 73, 646, 73, "#c2cfc9", 2);
    if (q.x !== null) s += dot(346 + q.x * 300, 73, 6, tint);
    if (q.y !== null) s += dot(346 + q.y * 300, 73, 6, blue);
    s +=
      line(346 + 300 * z, 53, 346 + 300 * z, 85, clay, 2) +
      txt(346 + 300 * z, 48, "z", 15, clay, "middle", 620);
    s += txt(346, 96, 0, 12) + txt(646, 96, 1, 12);
  } else
    s += txt(340, 61, "纯组分在饱和压强下，单靠压强和组成不能确定气液比例。", 16, tint, "middle");
  return svg(680, 108, s, "两相物质的量比例，绿色为液相，蓝色为气相");
};
export const vle = {
  id: "vle",
  section: "物理化学",
  short: "气液相图",
  title: "一条水平线读懂气液相图",
  settings: "恒温下的状态点",
  intro: "拖动总压，观察第一滴液体或第一丝蒸气何时出现。点「两相中间」，按杠杆规则分配气液两相。",
  initial: () => ({ p: { z: 0.48, pressure: 62, pa: 108, pb: 32 } }),
  controls: () => [
    slider("z", "总体中 A 的摩尔分数 z", 0, 1, 0.01, "", "0 表示纯 B，1 表示纯 A。"),
    slider("pressure", "总压 P", 1, 225, 0.01, "kPa", "降压时先碰上边的泡点线，再碰下面的露点线。"),
    slider("pa", "纯 A 饱和蒸气压", 2, 200, 0.1, "kPa"),
    slider(
      "pb",
      "纯 B 饱和蒸气压",
      1,
      199,
      0.1,
      "kPa",
      "假设 A 更易挥发。两组数是同一温度下的虚构数据。",
    ),
  ],
  guide: [
    [
      "先看两条线中间",
      "橙点是总组成。水平线与两条边界的交点，向下读出液相 x 和气相 y。",
      "action:midVle",
      "两相中间",
    ],
    ["看第一丝蒸气", "点泡点。从更高的压力降到这里，一小点气体刚出现。", "action:bpVle", "到泡点"],
    [
      "弄清杠杆规则",
      "回到两相中间，观察总组成离哪个端点近。图下的色条给出两相比例。",
      "math",
      "看推导",
    ],
  ],
  refs: [
    [
      "https://learncheme.com/quiz-yourself/interactive-self-study-modules/raoults-law-and-vle/raoults-law-and-vle-screencast/",
      "科罗拉多大学 · 拉乌尔定律与气液平衡",
    ],
    [
      "https://learncheme.com/quiz-yourself/interactive-self-study-modules/lever-rule/lever-rule-simulations/",
      "LearnChemE · 杠杆规则",
    ],
  ],
  boundary:
    "假设恒温、理想二元液体和理想气相，仅演示相图读数。组分 A、B 均为虚构，不能用于实际工艺设计。",
  tutorial: [
    "横轴是 A 的摩尔分数。上边线的横坐标是液相组成，下边线的横坐标是气相组成。",
    "在两相区间，液相富含较难挥发的 B，气相富含较易挥发的 A。泡点和露点显示的是刚出现的另一相的极限组成。",
    "总体组成 z 是混合前后 A 的总摩尔分数。若体系只剩一个相，另一相的读数留空。",
  ],
  quiz: [
    "气液共存时，总组成更靠近液相端点，哪一相的物质的量更大？",
    ["液相", "气相", "一定一样"],
    0,
    "总组成是两相组成的加权平均，更靠近占比大的那一端。",
  ],
  calc(s) {
    const p = s.p,
      q = phase(p),
      { z, pressure: P } = p;
    const u = span(0, 1, 151),
      hi = 1.11 * Math.max(P, p.pa);
    const viz = chart(
      "恒温压强与组成",
      [
        { p: u.map((x) => [x, q.bubble(x)]), name: "泡点线", c: tint },
        { p: u.map((x) => [x, q.dew(x)]), name: "露点线", c: blue },
      ],
      {
        x: "A 的摩尔分数",
        y: "总压 P（kPa）",
        yrange: [Math.max(0, Math.min(P, p.pb) - 0.17 * hi), hi],
        h: 309,
        under: ({ x, y, left, right, t, b }) => {
          let g = polygon(
            [
              ...u.map((v) => [x(v), y(q.bubble(v))]),
              ...u
                .slice()
                .reverse()
                .map((v) => [x(v), y(q.dew(v))]),
            ],
            "#d6e9e0",
          );
          g += line(left, y(P), right, y(P), "#b38b67", 1.6, 'stroke-dasharray="5 4"');
          g += line(x(z), t, x(z), b, clay, 1.1, 'stroke-dasharray="4 4"');
          if (q.which === "tie" || q.which === "bubble" || q.which === "dew") {
            g += line(x(q.x), y(P), x(q.y), y(P), clay, 2.8);
            for (const [v, c, label] of [
              [q.x, tint, "x"],
              [q.y, blue, "y"],
            ]) {
              g +=
                line(x(v), y(P), x(v), b, c, 1.8, 'stroke-dasharray="4 3"') +
                txt(x(v), y(P) - 12, label, 15, c, "middle", 650);
            }
          }
          return g;
        },
        over: ({ x, y, left, right, t, b }) => {
          let g =
            txt(left + 16, t + 25, "液相区", 13, tint) +
            txt(right - 18, b - 12, "气相区", 13, blue, "end");
          if (q.which === "tie") g += dot(x(q.x), y(P), 5, tint) + dot(x(q.y), y(P), 5, blue);
          return g + dot(x(z), y(P), 6, clay, 'stroke="white" stroke-width="1.8"');
        },
      },
    );
    const two = q.which === "tie";
    return {
      title: q.state,
      hint: "橙点 · 总体组成",
      q,
      viz: '<div class="amount">' + viz + box(q, z) + "</div>",
      actions:
        button("bpVle", "到泡点", "outline") +
        button("midVle", "两相中间", "primary", "swap", z === 0 || z === 1 ? "disabled" : "") +
        button("dpVle", "到露点", "outline"),
      metrics: [
        ["泡点压力", q.pb, "kPa"],
        ["露点压力", q.pd, "kPa"],
        ["液相 x", q.x],
        ["气相 y", q.y],
      ],
      insight: two
        ? "此时液相中 A 的比例低于气相。气相占总物质的量约 " +
          f(q.v * 100) +
          "%，液相占 " +
          f(100 * (1 - q.v)) +
          "%。"
        : q.which === "pure"
        ? "这是纯组分的极限情况，杠杆两端重合。"
        : q.which === "bubble" || q.which === "dew"
        ? "图上另一相只给出刚出现时的极限组成，所占的量趋近于零。"
        : "这个压力下只有一个相。把总压调到泡点与露点之间，才可以用杠杆规则。",
      steps: [
        ["先求上边界", "P泡 = z P*A + (1 − z) P*B = " + f(q.pb) + " kPa", "总组成恰好等于液相组成。"],
        [
          "再求下边界",
          "P露 = 1 / [z / P*A + (1 − z) / P*B] = " + f(q.pd) + " kPa",
          "总组成恰好等于气相组成。",
        ],
        ["水平读两端", "x = (P − P*B) / (P*A − P*B)，y = P*A x / P", "仅在两相区及边界使用。"],
        [
          "由守恒求相比例",
          two ? "气相占比 = (z − x) / (y − x) = " + f(q.v) : q.state,
          "总组成 z 等于液相占比乘 x 加气相占比乘 y。",
        ],
      ],
      tables: [
        {
          name: "相图曲线",
          head: ["A 摩尔分数", "泡点 (kPa)", "露点 (kPa)"],
          rows: u.map((v) => [v, q.bubble(v), q.dew(v)]),
        },
        {
          name: "当前状态",
          head: ["总组成", "总压 (kPa)", "液相组成", "气相组成", "气相占比"],
          rows: [[z, P, q.x, q.y, q.v]],
        },
      ],
    };
  },
  action(k, b, ctx) {
    if (!ctx.result || !["bpVle", "dpVle", "midVle"].includes(k)) return;
    const q = ctx.result.q;
    ctx.session.p.pressure = +{ bpVle: q.pb, dpVle: q.pd, midVle: (q.pb + q.pd) / 2 }[k].toPrecision(
      12,
    );
    ctx.change();
    ctx.update(true);
  },
};

export function trayStudy(p) {
  const { alpha: a, z, xd, xb, reflux: R, q } = p;
  need(
    xb < z && z < xd,
    "请把三个组成从小到大排成「塔底 < 进料 < 塔顶」。数值均指较易挥发组分的摩尔分数。",
  );
  const eq = (x) => (a * x) / (1 + (a - 1) * x),
    inverse = (y) => y / (a - (a - 1) * y);
  const mf = (x) => q * x + (1 - q) * eq(x);
  let low = 0,
    high = 1;
  for (let i = 0; i < 65; i++) {
    const x = (low + high) / 2;
    if (mf(x) < z) low = x;
    else high = x;
  }
  const xp = (low + high) / 2,
    yp = eq(xp),
    rmin = Math.max(0, (xd - yp) / (yp - xp));
  const upper = (x) => (R * x + xd) / (R + 1);
  const xi = ((R + 1) * z - (1 - q) * xd) / (R + q),
    yi = upper(xi);
  const possible = xi > xb && yi < xd && yi < eq(xi) - 1e-9;
  const slope = possible ? (yi - xb) / (xi - xb) : null;
  const lower = (x) => slope * (x - xb) + xb;
  let x = xd,
    y = xd,
    feed = null,
    done = false;
  const stair = [];
  if (possible)
    for (let i = 1; i <= 140; i++) {
      const nx = inverse(y);
      if (x - nx < 1e-12) break;
      if (nx <= xi && feed === null) feed = i;
      const last = nx <= xb + 1e-12;
      const ny = last ? nx : nx > xi ? upper(nx) : lower(nx);
      stair.push({ x, y, nx, ny, side: last ? "到达塔底" : nx > xi ? "精馏段" : "提馏段" });
      if (last) {
        done = true;
        break;
      }
      x = nx;
      y = ny;
    }
  return { eq, upper, lower, xp, yp, rmin, xi, yi, slope, possible, feed, done, stair };
}
function trayPlot(p, r, shown) {
  const { z, xd, xb, q } = p;
  const points = span(0, 1, 151),
    sets = [{ name: "平衡线", p: points.map((x) => [x, r.eq(x)]), c: tint }];
  if (r.possible) {
    sets.push({
      name: "操作线",
      p: [
        [xb, xb],
        [r.xi, r.yi],
        [xd, xd],
      ],
      c: blue,
    });
  }
  const qLine = [];
  if (q > 0)
    for (const y of [0, 1]) {
      const x = (z - (1 - q) * y) / q;
      if (x >= 0 && x <= 1) qLine.push([x, y]);
    }
  if (q < 1)
    for (const x of [0, 1]) {
      const y = (z - q * x) / (1 - q);
      if (y >= 0 && y <= 1) qLine.push([x, y]);
    }
  qLine.sort(([x, y], [xx, yy]) => x - xx || y - yy);
  return chart("理论级图解", sets, {
    x: "液相组成 x",
    y: "气相组成 y",
    h: 444,
    yrange: [0, 1],
    xrange: [0, 1],
    square: true,
    under: ({ x, y, b, t }) => {
      let body = line(x(0), y(0), x(1), y(1), "#82908b", 1.5, 'stroke-dasharray="4 4"');
      if (qLine.length >= 2)
        body += line(
          x(qLine[0][0]),
          y(qLine[0][1]),
          x(qLine.at(-1)[0]),
          y(qLine.at(-1)[1]),
          "#8d648c",
          1.7,
          'stroke-dasharray="6 5"',
        );
      for (const [v, key] of [
        [xb, "B"],
        [z, "F"],
        [xd, "D"],
      ]) {
        body +=
          line(x(v), y(0), x(v), y(v), "#929889", 1, 'stroke-dasharray="3 4"') +
          txt(x(v), y(0) - 6, key, 12, "#4f604d", "middle", 600);
      }
      return body;
    },
    over: ({ x, y }) => {
      const shownSteps = r.stair.slice(0, shown);
      let body = "";
      shownSteps.forEach(({ x: ox, y: oy, nx, ny }, i) => {
        body += pathLine(
          [
            [x(ox), y(oy)],
            [x(nx), y(oy)],
            [x(nx), y(ny)],
          ],
          i === shownSteps.length - 1 ? "#ad4621" : clay,
          i === shownSteps.length - 1 ? 3.6 : 1.95,
        );
        if (i === shownSteps.length - 1)
          body += dot(x(nx), y(oy), 5, clay, 'stroke="white" stroke-width="1.2"');
      });
      if (r.possible) body += dot(x(r.xi), y(r.yi), 4, blue);
      else body += dot(x(r.xp), y(r.yp), 6, "#9c3535");
      return body;
    },
  });
}
export const trays = {
  id: "trays",
  section: "化工原理",
  title: "一步一步数理论级",
  short: "精馏图解",
  settings: "二元体系课堂条件",
  intro: "从右上角的塔顶组成出发。横着到平衡线，竖着回操作线，看看回流比怎样改变台阶。",
  initial: () => ({ p: { alpha: 2.5, z: 0.5, xd: 0.92, xb: 0.08, reflux: 2, q: 1 }, step: -1 }),
  controls: () => [
    slider("reflux", "回流比 R", 0.05, 15, 0.05, "", "回流比太小时，台阶会走不下去。"),
    slider("alpha", "相对挥发度 α", 1.1, 6, 0.05),
    slider("z", "进料组成 F", 0.03, 0.97, 0.01),
    slider("xd", "塔顶组成 D", 0.04, 0.99, 0.01),
    slider("xb", "塔底组成 B", 0.01, 0.96, 0.01),
    slider(
      "q",
      "进料液相分率 q",
      0,
      1,
      0.05,
      "",
      "假设饱和气液进料。q = 1 时是饱和液体，进料线竖直。",
    ),
  ],
  changed(k, ctx) {
    ctx.session.step = -1;
  },
  guide: [
    ["只走第一阶", "先横向到绿色的平衡线，再竖向回蓝色操作线。", "action:firstTray", "看第一级"],
    [
      "走到进料位置",
      "继续向左下走，注意台阶在交点附近改用下一段蓝线。",
      "action:nextTray",
      "再走一级",
    ],
    ["比较不同回流比", "显示全部台阶后，改变 R，看看级数和夹点限制。", "set-reflux", "去试"],
  ],
  refs: [
    [
      "https://learncheme.com/quiz-yourself/interactive-self-study-modules/mccabe-thiele-diagrams/mccabe-thiele-diagrams-summary/",
      "LearnChemE · McCabe–Thiele 图解",
    ],
    [
      "https://learncheme.com/quiz-yourself/interactive-self-study-modules/mccabe-thiele-diagrams/mccabe-thiele-diagrams-simulations/",
      "LearnChemE · 理论级模拟",
    ],
  ],
  boundary:
    "课堂图解采用虚构二元体系、常相对挥发度、恒摩尔流、全凝器与部分再沸器。仅作习题推演，不能用作设备设计或操作参数。",
  tutorial: [
    "横纵两轴都是较易挥发组分的摩尔分数。绿色为平衡线，蓝色是两段操作线，紫色虚线为进料线。B、F、D 依次为塔底、进料、塔顶组成的位置。",
    "全凝器不计入理论级，部分再沸器计一级。水平步数按达到塔底组成所需的整数级向上取整。末级竖线画到对角线，表示结束。",
    "进料切换级按水平步落点首次到达或越过操作线交点横坐标标记。与手工读图可能有取整差异。",
  ],
  quiz: [
    "采用全凝器和理想部分再沸器时，本页如何计理论级？",
    ["两者都计入", "只计部分再沸器", "只计全凝器"],
    1,
    "全凝器不提供新的气液平衡分离。",
  ],
  calc(s) {
    const p = s.p,
      r = trayStudy(p),
      total = r.stair.length,
      shown = s.step < 0 ? total : Math.min(s.step, total),
      v = r.stair[shown - 1],
      warnings = [];
    if (!r.possible)
      warnings.push("当前回流比过低或两段操作线没有可用交点。本页暂停数级。试试增大 R 或恢复示例。");
    else if (!r.done)
      warnings.push("在 140 级内未达到目标，或已接近夹点。请检查题设，当前台阶数不能作为最终答案。");
    return {
      title: total ? "已画 " + shown + " 级" : "当前条件不能完成图解",
      hint: "橙线 · 理论级",
      r,
      shown,
      viz: trayPlot(p, r, shown),
      actions:
        button("firstTray", "从第一级看", "outline", "back", !total ? "disabled" : "") +
        button("nextTray", "再走一级", "primary", "next", !total ? "disabled" : "") +
        button("allTrays", "画完台阶", "outline", "chart", !total ? "disabled" : ""),
      metrics: [
        ["最小回流比参考", r.rmin],
        ["总理论级", r.done ? total : "待核对"],
        ["塔内板数", r.done ? total - 1 : "待核对"],
        ["切换级", r.feed && r.feed < total ? r.feed : "—"],
      ],
      warnings,
      insight: v
        ? "当前横步从 x = " +
          f(v.x) +
          " 移到 " +
          f(v.nx) +
          "，纵步从 y = " +
          f(v.y) +
          " 到 " +
          f(v.ny) +
          "。" +
          v.side +
          "。"
        : "夹点附近操作线与平衡线相交或接触时，不能继续作有效的水平步。",
      steps: [
        [
          "画平衡线",
          "y* = αx / [1 + (α − 1)x]",
          "用常相对挥发度近似。进料线用 q x + (1 − q) y = z 表示。",
        ],
        [
          "求最小回流比",
          "Rₘᵢₙ = max(0, (xD − yₚ) / (yₚ − xₚ))，约 " + f(r.rmin),
          "本模型下进料线与平衡线的交点约为 (" + f(r.xp) + ", " + f(r.yp) + ")。",
        ],
        [
          "连两段操作线",
          "精馏段 y = (R x + xD) / (R + 1)",
          r.possible
            ? "提馏段连塔底对角点与进料交点 (" + f(r.xi) + ", " + f(r.yi) + ")。"
            : "当前条件不再继续推演。",
        ],
        [
          "从右上向左下数",
          "横向反求 x = y / [α − (α − 1)y]",
          "水平步首次达到或小于塔底组成时停止。总级数包括部分再沸器。",
        ],
      ],
      tables: [
        {
          name: "逐级坐标",
          head: ["级数", "起点 x", "起点 y", "平衡 x", "竖步终点 y", "位置"],
          rows: r.stair.map((v, i) => [i + 1, v.x, v.y, v.nx, v.ny, v.side]),
        },
      ],
    };
  },
  action(k, b, ctx) {
    if (!["firstTray", "nextTray", "allTrays"].includes(k) || !ctx.result?.r.stair.length) return;
    const total = ctx.result.r.stair.length;
    ctx.session.step = k === "firstTray" ? 1 : k === "allTrays" ? -1 : (ctx.result.shown % total) + 1;
    ctx.update();
  },
};
