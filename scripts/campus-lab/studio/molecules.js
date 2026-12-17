import { button, fmt, need, slider, choose, tick, save, bound, number } from "./base.js";
import { angleEditor } from "./geometry.js";
import { molfile, readMol, knownBonds } from "./mol-format.js";
import { svg, rect, txt, line, dot } from "./charts.js";
const colors = {
  C: "#424d56",
  O: "#db553c",
  H: "#c7d6de",
  N: "#3165cb",
  F: "#4a8658",
  Cl: "#6c9937",
  Br: "#95462d",
  S: "#d1991f",
  P: "#cf7935",
  Si: "#8c789f",
  I: "#7b659e",
};
const radii = {
  C: 0.76,
  O: 0.66,
  H: 0.31,
  N: 0.71,
  F: 0.57,
  Cl: 1.02,
  Br: 1.2,
  S: 1.05,
  P: 1.07,
  Si: 1.11,
  I: 1.39,
};
const vsub = (a, b) => a.map((x, i) => x - b[i]),
  norm = (v) => Math.hypot(...v);
const atom = (t, x, y, z = 0) => [t, x, y, z];
const presets = {
  water: [
    "水 · H₂O",
    () => [
      atom("O", 0, 0),
      ...[-1, 1].map((k) =>
        atom(
          "H",
          k * 0.9572 * Math.sin((52.25 * Math.PI) / 180),
          -0.9572 * Math.cos((52.25 * Math.PI) / 180),
        ),
      ),
    ],
  ],
  methane: [
    "甲烷 · CH₄",
    () => [
      atom("C", 0, 0),
      ...[
        [-1, 1, 1],
        [1, -1, 1],
        [1, 1, -1],
        [-1, -1, -1],
      ].map((v) => atom("H", ...v.map((n) => (n * 1.09) / Math.sqrt(3)))),
    ],
  ],
  carbon: ["二氧化碳 · CO₂", () => [atom("C", 0, 0), atom("O", -1.16, 0), atom("O", 1.16, 0)]],
  benzene: [
    "苯 · C₆H₆",
    () =>
      [1.397, 2.48].flatMap((r, k) =>
        Array.from({ length: 6 }, (_, i) =>
          atom(k ? "H" : "C", r * Math.cos((i * Math.PI) / 3), r * Math.sin((i * Math.PI) / 3)),
        ),
      ),
  ],
  ethene: [
    "乙烯 · C₂H₄",
    () =>
      [-1, 1].flatMap((k) => [
        atom("C", k * 0.667, 0),
        atom("H", k * 1.24, 0.922),
        atom("H", k * 1.24, -0.922),
      ]),
  ],
};
const distance = (a, b) => norm(vsub(a, b));
const project = (v, az, el) => {
  const [x, y, z] = v,
    xx = x * Math.cos(az) - z * Math.sin(az),
    zz = z * Math.cos(az) + x * Math.sin(az);
  return [xx, y * Math.cos(el) - zz * Math.sin(el), zz * Math.cos(el) + y * Math.sin(el)];
};
export function readXYZ(raw) {
  const [count, , ...lines] = raw.trim().split(/\r?\n/);
  const n = Number(count);
  need(
    Number.isInteger(n) && n >= 2 && n <= 140 && lines.length === n,
    "只支持单帧 XYZ。第一行写 2 至 140 的原子数，第二行是标题，往后每行一个元素和三个坐标。",
  );
  return lines.map((v, i) => {
    const [t, ...a] = v.trim().split(/\s+/),
      xyz = a.map(number);
    need(
      Object.hasOwn(colors, t) &&
        xyz.length === 3 &&
        xyz.every((q) => Number.isFinite(q) && Math.abs(q) < 100000),
      "第 " +
        (i + 3) +
        " 行请填元素符号和三个数值坐标。当前支持 " +
        Object.keys(colors).join("、") +
        "。",
    );
    return [t, ...xyz];
  });
}
const isFlat = (s) => s.p.compound === "file" && !!s.structure?.flat;
function art(s, atoms, pairs) {
  const { p, picked } = s,
    coords = atoms.map((v) => v.slice(1));
  const c = [0, 1, 2].map((j) => coords.reduce((a, v) => a + v[j], 0) / coords.length);
  const len = Math.max(...coords.map((a) => distance(a, c)));
  need(len > 1e-8, "原子重合，无法显示。请检查输入坐标。");
  const zoom = 124 / len,
    r = Math.max(5, Math.min(26, zoom * 0.27));
  const points = coords.map((v) =>
    project(
      vsub(v, c),
      isFlat(s) ? 0 : p.turn * 0.01745329252,
      isFlat(s) ? 0 : p.pitch * 0.01745329252,
    ),
  );
  const xy = points.map(([x, y, z]) => [340 + zoom * x, 177 - zoom * y, z]);
  let body = rect(0, 0, 680, 350, "#f5f8f5", 14) + "<defs>";
  for (const t of new Set(atoms.map((v) => v[0]))) {
    body += `<radialGradient id="el${t}" cx="31%" cy="25%" r="73%"><stop stop-color="#fff"/><stop offset=".43" stop-color="${colors[t]}"/><stop offset="1" stop-color="${colors[t]}"/><stop offset="1" stop-color="#102029"/></radialGradient>`;
  }
  body +=
    '<radialGradient id="shine" cx="30%" cy="26%" r="80%"><stop stop-color="#fff" stop-opacity=".3"/><stop offset=".7" stop-color="#1b3033" stop-opacity="0"/><stop offset="1" stop-color="#162d2c" stop-opacity=".36"/></radialGradient></defs>';
  body += txt(18, 26, "按顺序选 2 个点量距离，选第 3 个点量夹角", 14, "#486b60");
  const stack = [];
  for (const [a, b, order = 1] of pairs) {
    const [x, y, z] = xy[a],
      [X, Y, Z] = xy[b],
      w = r * (order === 1 ? 0.46 : 0.19);
    const count = order === 4 ? 2 : order,
      dist = Math.hypot(x - X, y - Y) || 1;
    let bonds = "";
    for (let q = 0; q < count; q++) {
      const offset = (q - (count - 1) * 0.5) * r * 0.32,
        dx = ((y - Y) * offset) / dist,
        dy = ((X - x) * offset) / dist;
      bonds += line(
        x + dx,
        y + dy,
        X + dx,
        Y + dy,
        "#768e8a",
        w,
        'stroke-linecap="round" ' + (order === 4 && q === 1 ? 'stroke-dasharray="6 6"' : ""),
      );
      if (order === 1)
        bonds += line(x, y - 1, X, Y - 1, "#bdcbc7", w * 0.42, 'stroke-linecap="round"');
    }
    stack.push([(z + Z) * 0.5, bonds]);
  }
  for (let i = 1; i < picked.length; i++) {
    const [x, y] = xy[picked[i - 1]],
      [a, b] = xy[picked[i]];
    stack.push([Infinity, line(x, y, a, b, "#d37532", 1.8, 'stroke-dasharray="5 5"')]);
  }
  for (const [i, [x, y, z]] of xy.entries()) {
    const t = atoms[i][0],
      rr = r * (t === "H" ? 0.74 : 1) * (1 + (0.1 * z) / len),
      on = picked.indexOf(i);
    stack.push([
      z + 0.0001,
      `<g class="atom" data-act="atom" data-i="${i}" tabindex="0" role="button" aria-label="选取 ${t}${
        i + 1
      }" aria-pressed="${on >= 0}">
   ${dot(x, y, Math.max(rr + 4, 18), "transparent")}
   ${on >= 0 ? dot(x, y, rr + 4, "none", 'stroke="#c96b35" stroke-width="3"') : ""}
   ${dot(x, y, rr, "url(#el" + t + ")") + dot(x, y, rr, "url(#shine)")}
   ${
     p.names || on >= 0
       ? txt(
           x,
           y + 5,
           t + (i + 1),
           bound(rr * 0.62, 10, 16),
           t === "H" ? "#193635" : "#fff",
           "middle",
           680,
         )
       : ""
   }</g>`,
    ]);
  }
  body += stack
    .sort((a, b) => a[0] - b[0])
    .map((v) => v[1])
    .join("");
  body +=
    txt(
      20,
      332,
      "选中  " + (picked.map((i) => atoms[i][0] + (i + 1)).join(" → ") || "无"),
      15,
      "#11685c",
    ) + txt(658, 332, isFlat(s) ? "二维图纸坐标" : "拖动可旋转", 14, "#698177", "end");
  return svg(680, 350, body, "可旋转分子坐标模型", "chart mol");
}
export async function loadStructure(ctx, file) {
  const s = ctx.session;
  need(file.size > 0 && file.size <= 256000, "请选择不超过 250 KB 的单个 XYZ、MOL 或 SDF 结构。");
  const text = await file.text(),
    structure = /\.(?:mol|sdf)$/i.test(file.name) ? readMol(text, colors) : null;
  const atoms = structure ? structure.atoms : readXYZ(text);
  if (!ctx.current(s)) return;
  const next = { ...s, structure, custom: atoms, picked: [], p: { ...s.p, compound: "file" } };
  next.edits = { ...s.edits };
  delete next.edits.file;
  molecules.calc(next);
  Object.assign(s, next);
  s.origin = "imported";
  ctx.update(true);
}
export const molecules = {
  id: "mol",
  section: "数据与作图",
  title: "转一转分子，量键角",
  short: "三维分子",
  intro: "直接拖动分子。按顺序点三个原子，中间的原子就是角的顶点。",
  initial: () => ({
    p: { compound: "water", turn: -8, pitch: 12, names: true },
    picked: [1, 0, 2],
    custom: null,
  }),
  controls: (s) => [
    choose(
      "compound",
      "选择模型",
      Object.entries(presets)
        .map(([k, [v]]) => [k, v])
        .concat(s.custom ? [["file", s.structure ? "导入的 MOL / SDF" : "导入的 XYZ"]] : []),
    ),
    ...(isFlat(s)
      ? []
      : [
          slider("turn", "左右旋转", -180, 180, 1, "°"),
          slider("pitch", "上下旋转", -90, 90, 1, "°"),
        ]),
    tick("names", "标出元素和序号"),
  ],
  changed(k, { session: s }) {
    if (k === "compound") {
      s.picked = [];
      s.origin =
        s.p.compound === "file" ? "imported" : s.edits?.[s.p.compound] ? "adjusted" : "sample";
    }
  },
  guide: [
    [
      "看水分子的夹角",
      "示例已选 H2、O1 和 H3。旋转只改变视角，点「调整夹角」才能改变第三个原子的位置。",
      "figure",
      "看模型",
    ],
    ["自己选一次", "清除选择后，按 H、C、H 顺序点选甲烷三个原子。", "set-compound", "切换模型"],
    ["带走坐标", "内置模型可保存为 XYZ 或 MOL。用「打开结构」可再读回文件。", "export", "保存"],
  ],
  tutorial: [
    "XYZ 必须是纯文本、单帧、坐标单位 Å。输入首行为原子数，第二行备注，之后每行用空格分开元素、x、y、z。",
    "若化学绘图软件支持 MDL Molfile，请另存为 V2000 格式，点「打开结构」选择 .mol 或单分子 .sdf。只有坐标时可选 .xyz。",
    "二维文件读到的长度和角度只表示图纸上的位置。XYZ 不含键级，只按距离示意邻近。MOL / SDF 只读取原子、坐标及普通或芳香键，忽略附加属性，不覆盖源文件。",
    "点击「按编号选原子」可以选取互相遮挡的原子。要量角时第二个原子是顶点。",
  ],
  refs: [
    ["https://openbabel.org/docs/FileFormats/MDL_MOL_format.html", "MDL MOL 格式说明"],
    [
      "https://openstax.org/books/chemistry-2e/pages/7-6-molecular-structure-and-polarity",
      "OpenStax · 分子构型",
    ],
  ],
  boundary: "内置为理想化教学坐标，连线仅示意空间邻近。两点间距不一定是化学键长。",
  quiz: [
    "选中 H2 → O1 → H3，角的顶点是哪一个？",
    ["H2", "O1", "H3"],
    1,
    "连续选择三个点时，以第二个点为顶点。",
  ],
  calc(s) {
    const edited = s.edits?.[s.p.compound];
    const a = edited?.atoms || (s.p.compound === "file" ? s.custom : presets[s.p.compound][1]()),
      picked = s.picked;
    const pairs = [],
      file = s.p.compound === "file",
      fromFile = file && s.structure,
      flat = isFlat(s);
    for (let i = 0; i < a.length; i++)
      for (let j = i + 1; j < a.length; j++) {
        const d = distance(a[i].slice(1), a[j].slice(1));
        need(d > 1e-5, "有重合原子，请检查坐标。");
        if (d < (radii[a[i][0]] + radii[a[j][0]]) * 1.2 && d > 0.35) pairs.push([i, j]);
      }
    const bonds =
      edited?.bonds || (fromFile ? fromFile.pairs : file ? pairs : knownBonds(s.p.compound, pairs));
    const [f, g, h] = picked.map((i) => a[i].slice(1));
    let ang = null;
    if (h) {
      const u = vsub(f, g),
        v = vsub(h, g);
      ang =
        (180 / Math.PI) *
        Math.acos(bound(u.reduce((n, x, i) => n + x * v[i], 0) / norm(u) / norm(v), -1, 1));
    }
    const labels = picked.map((i) => a[i][0] + (i + 1));
    return {
      title: file ? (fromFile ? "MOL / SDF 课堂结构" : "本地 XYZ") : presets[s.p.compound][0],
      hint: flat ? "二维坐标" : "坐标单位 Å",
      bonds,
      flat,
      viz: art(s, a, bonds),
      warnings: [
        ...(edited ? ["三维坐标已手动调整，仅作几何演示。连线沿用原数据，不代表稳定结构。"] : []),
        ...(flat ? ["这是一张二维结构图，角度和长度仅指图面，不能当作真实键角或键长。"] : []),
        ...(fromFile?.advanced
          ? ["读取时忽略了电荷、立体标记或其他属性。请在原软件中检查完整结构。"]
          : []),
      ],
      actions:
        (!flat && !fromFile?.advanced && picked.length === 3
          ? button("editAngle", "调整夹角", "primary", "edit")
          : "") +
        (edited ? button("resetAngle", "还原坐标", "outline", "undo") : "") +
        button("clearPick", "清除选择", "outline", "undo") +
        button("xyzIn", "打开结构", "outline", "up") +
        button("indexPick", "按编号选原子", "quiet", "grid") +
        (flat ? "" : button("artifact", "导出 XYZ", "quiet", "down", 'data-i="0"')),
      metrics: [
        ["原子数", a.length],
        [
          labels[1] ? labels.slice(0, 2).join(" — ") : "两点间距",
          g ? distance(f, g) : null,
          flat ? "图面单位" : "Å",
        ],
        [flat ? "图面夹角" : "三点夹角", ang, "°"],
      ],
      insight:
        ang === null
          ? "选出三个不同的原子试试。再次点击已选原子可以撤销该点。"
          : "以 " +
            labels[1] +
            " 为顶点，夹角约 " +
            fmt(ang, 6) +
            "°。再次选取新原子，会从第一个点重新开始。",
      steps: [
        [
          flat ? "取两个点的图面坐标" : "取两个点的真实坐标",
          "距离 = √(Δx² + Δy² + Δz²)",
          flat ? "读的是二维图纸坐标。" : "使用原始空间坐标，不量屏幕像素。",
        ],
        [
          "把第二个点当作起点",
          "夹角 θ = arccos[(u · v) / (|u| |v|)]",
          "向量 u 和 v 分别从中间点指向两侧。",
        ],
      ],
      tables: [
        {
          name: "原子坐标",
          head: flat ? ["元素", "图面 x", "图面 y", "图面 z"] : ["元素", "x / Å", "y / Å", "z / Å"],
          rows: a,
        },
        {
          name: "连线",
          head: ["原子一", "原子二", "类型"],
          rows: bonds.map(([i, j, k]) => [
            i + 1,
            j + 1,
            ["仅示意", "单键", "双键", "三键", "芳香键"][k || 0],
          ]),
        },
      ],
    };
  },
  files(s, r) {
    const out = r.flat
      ? []
      : [
          [
            "分子坐标 · XYZ",
            "可在支持 XYZ 的分子工具中查看。",
            () => {
              const a = r.tables[0].rows;
              save(
                "classroom.xyz",
                a.length +
                  "\nTeaching coordinates in Angstrom\n" +
                  a.map((r) => r.join(" ")).join("\n") +
                  "\n",
                "text/plain",
              );
            },
          ],
        ];
    if (s.p.compound !== "file" || (s.structure && !s.structure.advanced))
      out.push([
        "分子结构 · MOL",
        "只带坐标和键级，不含 SDF 的附加属性。请保留原件。",
        () =>
          save("classroom.mol", molfile(r.tables[0].rows, r.bonds, r.flat), "chemical/x-mdl-molfile"),
      ]);
    return out;
  },
  action(k, b, ctx) {
    const s = ctx.session;
    if (k === "editAngle") return angleEditor(ctx);
    if (k === "resetAngle" && s.edits?.[s.p.compound]) {
      delete s.edits[s.p.compound];
      s.origin = s.p.compound === "file" ? "imported" : "sample";
      return ctx.update(true);
    }
    if (k === "indexPick") {
      const a = ctx.result.tables[0].rows;
      ctx.modal(
        "indexPick",
        "按顺序选原子",
        '<p>例如 H2 → O1 → H3。先点的会排在前面，最多三个。再点同一项可以取消。</p><p class="notice" id="currentSelection"></p><div class="chooseAtom">' +
          a
            .map(([v], i) => button("pickId", v + (i + 1), "outline", "", 'data-i="' + i + '"'))
            .join("") +
          '</div><div class="dlgFoot">' +
          button("resetIds", "清空", "quiet", "undo") +
          button("showChoice", "在图上查看", "primary", "check") +
          "</div>",
      );
      const picked = s.picked.slice(),
        refresh = () => {
          document.getElementById("currentSelection").textContent =
            picked.map((i) => a[i][0] + (i + 1)).join(" → ") || "请选择两点或三点";
          document
            .querySelectorAll(".chooseAtom button")
            .forEach((e, i) => e.setAttribute("aria-pressed", String(picked.includes(i))));
        };
      refresh();
      ctx.setHandler((k, b) => {
        if (k === "showChoice") {
          s.picked = picked;
          ctx.close();
          ctx.update();
          return;
        }
        if (k === "pickId") {
          const i = +b.dataset.i;
          if (picked.includes(i)) picked.splice(picked.indexOf(i), 1);
          else if (picked.length >= 3) {
            ctx.notice("先取消一个已选原子，或点清空。");
            return;
          } else picked.push(i);
        } else if (k === "resetIds") picked.length = 0;
        refresh();
      });
      return;
    }
    if (k === "clearPick") {
      s.picked = [];
      ctx.update();
    }
    if (k === "atom") {
      if (s.dragged && performance.now() - s.dragged < 190) return;
      const i = +b.dataset.i;
      if (s.picked.includes(i)) s.picked = s.picked.filter((v) => v !== i);
      else if (s.picked.length === 3) s.picked = [i];
      else s.picked.push(i);
      ctx.update();
    }
    if (k === "xyzIn") ctx.chooseFile(".xyz,.txt,.mol,.sdf", (file) => loadStructure(ctx, file));
  },
  mounted(ctx) {
    const svgEl = document.querySelector(".mol");
    const s = ctx.session;
    if (!svgEl) return;
    svgEl.onkeydown = (e) => {
      if ([" ", "Enter"].includes(e.key) && e.target.matches(".atom")) {
        e.preventDefault();
        this.action("atom", e.target, ctx);
      }
    };
    if (isFlat(s)) {
      svgEl.style.cursor = "default";
      return;
    }
    svgEl.onpointerdown = (e) => {
      if (e.button !== 0) return;
      const a = e.clientX,
        b = e.clientY,
        x = s.p.turn,
        y = s.p.pitch;
      const move = (t) => {
        if (
          t.pointerId !== e.pointerId ||
          !ctx.current(s) ||
          Math.hypot(t.clientX - a, t.clientY - b) < 4
        )
          return;
        s.p.turn = Math.round(bound(x + (t.clientX - a) * 0.7, -180, 180));
        s.p.pitch = Math.round(bound(y - (t.clientY - b) * 0.7, -90, 90));
        s.dragged = performance.now();
        for (const k of ["turn", "pitch"]) {
          document.getElementById("set-" + k).value = s.p[k];
          document.querySelector('[data-range="' + k + '"]').value = s.p[k];
        }
        ctx.update();
      };
      const done = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", done);
        window.removeEventListener("pointercancel", done);
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", done);
      window.addEventListener("pointercancel", done);
    };
  },
};
