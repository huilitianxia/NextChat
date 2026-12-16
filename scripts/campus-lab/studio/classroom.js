import { svg, line, rect, txt, dot, polygon, tint, clay } from "./charts.js";

// Dimensions in metres. One plan feeds both the cutaway and the millimetre model.
export const layers = [
  ["01_Floor", "#b7b7a8"],
  ["02_Walls", "#cfc7b4"],
  ["03_Ceiling", "#d5dacf"],
  ["04_Treatment", "#438675"],
  ["05_Furniture", "#c39862"],
  ["06_Seats", "#5f776f"],
  ["07_Source", "#c4693b"],
  ["08_Listener", "#2e6696"],
];
export function planRoom(p) {
  const { len: L, wid: W, high: H, cover, seat } = p;
  const boxes = [];
  const box = (layer, name, x, y, z, l, w, h) =>
    boxes.push({ layer, name, lo: [x, y, z], hi: [x + l, y + w, z + h] });
  box(0, "Floor", 0, 0, -0.14, L, W, 0.14);
  box(1, "Teaching end", -0.12, 0, 0, 0.12, W, H);
  box(1, "Rear", L, 0, 0, 0.12, W, H);
  box(1, "Left", -0.12, -0.12, 0, L + 0.24, 0.12, H);
  box(1, "Right", -0.12, W, 0, L + 0.24, 0.12, H);
  box(2, "Ceiling", 0, 0, H, L, W, 0.1);
  const m = 6,
    n = 4,
    u = L / m,
    v = W / n,
    d = Math.sqrt(cover / 100);
  if (d > 0)
    for (let i = 0; i < m; i++)
      for (let j = 0; j < n; j++) {
        box(
          3,
          "Pad " + (i + 1) + "-" + (j + 1),
          u * (i + (1 - d) / 2),
          v * (j + (1 - d) / 2),
          H - 0.04,
          d * u,
          d * v,
          0.04,
        );
      }
  const rows = Math.min(7, Math.max(2, Math.floor((0.66 * L) / 1.45))),
    cols = Math.min(6, Math.max(2, 2 * Math.floor(W / 3)));
  const dx = (0.68 * L) / rows,
    dy = (W - 1) / cols;
  for (let i = 0; i < rows; i++)
    for (let j = 0; j < cols; j++) {
      const x = 0.245 * L + dx * (i + 0.35),
        y = (j + 0.5) * dy + 0.5 + (j >= cols / 2 ? 0.14 : -0.14);
      const a = i + 1 + "-" + (j + 1),
        width = Math.min(dy * 0.55, 0.85);
      box(4, "Desk " + a, x - 0.21, y - width / 2, 0.69, 0.42, width, 0.055);
      box(4, "Support " + a, x - 0.05, y - 0.14, 0, 0.1, 0.28, 0.69);
      box(5, "Seat " + a, x + 0.33, y - 0.2, 0.37, 0.4, 0.4, 0.07);
      box(5, "Chair " + a, x + 0.68, y - 0.2, 0.44, 0.05, 0.4, 0.4);
      box(5, "Leg " + a, x + 0.48, y - 0.11, 0, 0.1, 0.22, 0.37);
    }
  box(5, "Board", 0, 0.2 * W, 0.91, 0.04, 0.6 * W, 1.25);
  box(4, "Podium", 0.13 * L - 0.25, W * 0.5 - 0.48, 0, 0.5, 0.96, 0.88);
  const source = [0.13 * L, W * 0.5, 1.56],
    listener = [(L * seat) / 100, W * 0.5, 1.14];
  for (const [i, key, c] of [
    [6, "Source", source],
    [7, "Listener", listener],
  ])
    box(i, key, c[0] - 0.066, c[1] - 0.066, c[2] - 0.066, 0.132, 0.132, 0.132);
  return { boxes, layers, L, W, H, source, listener, chairs: rows * cols };
}
export function roomView(plan, option = {}) {
  const { L, W, H, source, listener, boxes } = plan;
  const hw = 0.84,
    ha = 0.34;
  const extra = Math.min(1.5, H * 0.38);
  const scale = Math.min(480 / (hw * (L + W) + 0.4), 316 / ((L + W) * ha + H + extra + 0.65));
  const px = 242 + hw * (W - L) * scale * 0.5,
    py = 193 + (H + extra - (L + W) * ha) * scale * 0.5;
  const project = ([x, y, z]) => [px + hw * (x - y) * scale, py + (ha * (x + y) - z) * scale];
  const plane = (list, c, b = "#faf8f0", size = 0.7) => polygon(list.map(project), c, b, size);
  const stroke = (a, b, c, w = 1, ext = "") => line(...project(a), ...project(b), c, w, ext);
  const cube = (item, c) => {
    const [x, y, z] = item.lo,
      [X, Y, Z] = item.hi;
    const A = [x, y, Z],
      B = [X, y, Z],
      C = [X, Y, Z],
      D = [x, Y, Z],
      b = [X, y, z],
      d = [x, Y, z],
      a = [X, Y, z];
    return (
      plane([C, D, d, a], c[0], "#5e574828", 0.55) +
      plane([B, C, a, b], c[1], "#5e574828", 0.55) +
      plane([A, B, C, D], c[2], "#62472b38", 0.45)
    );
  };
  const colors = [
    ["#b3b5a9", "#909a90", "#f5f1e6"],
    ["#ded8c8", "#cec9ba", "#fffbf2"],
    [],
    ["#477a6f", "#335449", "#81b2a2"],
    ["#b38d59", "#906d46", "#e5c18c"],
    ["#506c62", "#3b554b", "#779185"],
  ];
  const ink = "#425b56",
    blue = "#316fa0",
    paper = "#faf8f2";
  let body = rect(0, 0, 680, 386, paper, 14);
  for (let i = -380; i < 690; i += 22) body += line(i, 0, i + 386, 386, "#e7e5dc", 0.45);
  body += plane(
    [
      [-0.2, -0.08, -0.23],
      [L + 0.5, -0.08, -0.23],
      [L + 0.5, W + 0.48, -0.23],
      [-0.2, W + 0.48, -0.23],
    ],
    "#88887521",
    "none",
  );
  const byLayer = (id) => boxes.filter((k) => k.layer === id);
  body += cube(boxes[0], colors[0]);
  for (let x = 1; x < L; x++) body += stroke([x, 0, 0.005], [x, W, 0.005], "#a79d853d", 0.7);
  for (let y = 1; y < W; y++) body += stroke([0, y, 0.005], [L, y, 0.005], "#a79d853d", 0.7);
  for (const i of [1, 3]) body += cube(boxes[i], colors[1]);
  for (let i = 1; i <= 4; i++) {
    const x = L * (0.05 + 0.23 * (i - 1)),
      X = x + 0.17 * L;
    body += plane(
      [
        [x, 0, H * 0.35],
        [X, 0, H * 0.35],
        [X, 0, H * 0.86],
        [x, 0, H * 0.86],
      ],
      "#c4dbdd",
      "#fffdf4",
      2.6,
    );
    body += stroke([(x + X) / 2, 0, H * 0.35], [(x + X) / 2, 0, H * 0.86], "#fffdf6", 1.6);
  }
  const furniture = boxes
    .filter((b) => [4, 5].includes(b.layer))
    .sort((a, b) => a.lo[0] + a.lo[1] + a.lo[2] * 0.28 - (b.lo[0] + b.lo[1] + b.lo[2] * 0.28));
  for (const item of furniture) body += cube(item, colors[item.layer]);
  const optionDashed = 'stroke-dasharray="4 4"';
  for (const [x, y] of [
    [0, 0],
    [L, 0],
    [0, W],
    [L, W],
  ])
    body += stroke([x, y, 0], [x, y, H + extra], "#9b9a8b", 0.92, optionDashed);
  const top = H + extra;
  const caps = [
    [0, 0, top],
    [L, 0, top],
    [L, W, top],
    [0, W, top],
  ];
  body += plane(caps, "#eaf2ea38", "#739886", 0.9);
  body += '<g opacity=".52">';
  for (const item of byLayer(3)) {
    const [x, y] = item.lo,
      [X, Y] = item.hi;
    body += plane(
      [
        [x, y, top],
        [X, y, top],
        [X, Y, top],
        [x, Y, top],
      ],
      "#75a795",
      "#f9fcfa",
      0.95,
    );
  }
  body += "</g>";
  const alpha = (H - source[2]) / (2 * H - source[2] - listener[2]);
  const hit = [source[0] + alpha * (listener[0] - source[0]), source[1], H];
  body +=
    stroke(source, listener, clay, 2.3) +
    stroke(source, hit, tint, 1.9, optionDashed) +
    stroke(hit, listener, tint, 1.9, optionDashed) +
    dot(...project(hit), 3, tint);
  for (const [a, t, c] of [
    [source, "讲台", clay],
    [listener, "听音点", blue],
  ]) {
    const [x, y] = project(a);
    body +=
      dot(x, y, 10, c + "24") +
      dot(x, y, 5, c, 'stroke="white" stroke-width="1.7"') +
      rect(x - 27, y + 11, 54, 21, "#fffffcf5", 5) +
      txt(x, y + 26, t, 12, c, "middle", 670);
  }
  body += rect(501, 19, 163, 348, "#fffefaf7", 12, 'stroke="#e1ded1"');
  body +=
    txt(518, 47, "声学剖透视", 16, ink, "start", 675) +
    txt(518, 69, "A — 01   /   教室", 12, "#65796d");
  body += line(518, 83, 648, 83, "#d8dfd7");
  for (const [i, [title, a]] of [
    ["开间 × 进深", W + " × " + L + " m"],
    ["净高", H + " m"],
    ["课桌（示意）", plan.chairs + " 席"],
  ].entries()) {
    body +=
      txt(518, 103 + 48 * i, title, 12, "#667d75") + txt(518, 123 + 48 * i, a, 15, ink, "start", 600);
  }
  body +=
    line(518, 235, 648, 235, "#d8dfd7") +
    line(518, 258, 544, 258, clay, 2.4) +
    txt(553, 262, "直达声", 13, ink) +
    line(518, 283, 544, 283, tint, 2, optionDashed) +
    txt(553, 287, "顶面反射", 13, ink);
  body +=
    rect(518, 302, 15, 12, "#80b3a2", 2) +
    txt(544, 313, "新增吸声材料", 12, ink) +
    txt(518, 342, "顶棚上移展示", 12, "#6a7970");
  return svg(680, 386, body, "教室轴测图和声音传播路径");
}
