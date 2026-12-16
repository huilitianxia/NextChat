import { build, corners, faces, options } from "../model/design.js";
import { need, neat } from "./base.js";
const units = {
  Millimeters: "mm",
  Centimeters: "cm",
  Meters: "m",
  Kilometers: "km",
  Feet: "ft",
  Inches: "in",
  Yards: "yd",
};
export function sampleGeometry(record = options[0]) {
  const plan = build(record);
  const data = plan.layers.map((v) => ({ id: v.id, mesh: [], lines: [], points: [] }));
  for (const item of plan.items) {
    const points = corners(item),
      dst = data[item.id].mesh;
    for (const [a, b, c, d] of faces)
      dst.push(...points[a], ...points[b], ...points[c], ...points[a], ...points[c], ...points[d]);
  }
  return {
    kind: "external",
    unit: "Millimeters",
    layers: plan.layers,
    count: plan.items.length,
    bbox: plan.bbox,
    buffers: data.map((g) => ({ ...g, mesh: new Float64Array(g.mesh) })),
    approx: 0,
    lost: 0,
    wire: 0,
  };
}
export function geometricData(info) {
  const a = info.kind === "design" ? sampleGeometry(info.d) : info;
  const byId = new Map(a.layers.map((t) => [t.id, t]));
  const groups = a.buffers
    .filter((g) => g.points.length || g.lines.length || g.mesh.length)
    .map((g) => {
      const l = byId.get(g.id) || {},
        name = neat(l.name, 75) || "图层 " + g.id;
      const color = /^#[a-f0-9]{6}$/i.test(l.color) ? l.color : "#568079";
      let zMin = Infinity,
        zMax = -Infinity;
      for (const points of [g.mesh, g.lines, g.points])
        for (let i = 2; i < points.length; i += 3) {
          zMin = Math.min(zMin, points[i]);
          zMax = Math.max(zMax, points[i]);
        }
      return {
        ...g,
        height: (zMin + zMax) / 2,
        color,
        name,
        shown: l.shown !== false,
        count: l.count || 0,
      };
    });
  need(groups.length, "没有可投影的对象。请先展开块实例，另存为带渲染网格的 3DM。");
  return {
    groups,
    unit: units[a.unit] || "模型单位",
    count: a.count,
    approx: a.approx,
    lost: a.lost,
    wire: a.wire,
  };
}
export function drawingRange(groups) {
  const lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity];
  let count = 0;
  for (const g of groups)
    for (const arr of [g.mesh, g.lines, g.points]) {
      for (let j = 0; j < arr.length; j += 3) {
        for (let a = 0; a < 3; a++) {
          const v = arr[j + a];
          lo[a] = Math.min(lo[a], v);
          hi[a] = Math.max(hi[a], v);
        }
        count++;
      }
    }
  const size = hi.map((v, i) => v - lo[i]),
    span = Math.max(...size);
  need(count > 0 && Number.isFinite(span), "请显示至少一个有内容的图层。");
  need(span > 1e-8, "当前可见对象只有一个位置。请再显示一些几何对象。");
  return { lo, hi, size, span, center: lo.map((v, i) => (v + hi[i]) * 0.5) };
}
export const viewNames = (p) => [
  p.spread > 0 ? "分层轴测" : "轴测图",
  "顶视图",
  p.cut === "front" ? "正立面" : p.cut === "end" ? "侧立面" : "纵剖投影",
];
export function sliceLevel(range, p) {
  return range.lo[1] + (range.size[1] * p.position) / 100;
}
export function elevations(groups, range, p) {
  // A local Y-constant plane displayed in X/Z. Do not turn a bounding box into a section.
  const d = sliceLevel(range, p),
    eps = range.span * 1e-9,
    segments = [],
    used = new Set();
  for (const [layer, g] of groups.entries()) {
    const a = g.mesh;
    for (let i = 0; i < a.length; i += 9) {
      const pts = [];
      for (let j = 0; j < 3; j++) {
        const x = i + j * 3,
          y = i + ((j + 1) % 3) * 3,
          q = a[x + 1] - d,
          r = a[y + 1] - d;
        if (Math.abs(q) <= eps) pts.push([a[x], a[x + 2]]);
        else if (q * r < 0 && Math.abs(r) > eps) {
          const u = q / (q - r);
          pts.push([a[x] + (a[y] - a[x]) * u, a[x + 2] + (a[y + 2] - a[x + 2]) * u]);
        }
      }
      if (pts.length !== 2 || Math.hypot(pts[0][0] - pts[1][0], pts[0][1] - pts[1][1]) < eps)
        continue;
      const key =
        layer +
        "|" +
        pts
          .map((v) => v.map((x, k) => Math.round((x - range.lo[k * 2]) / eps)).join(":"))
          .sort()
          .join("/");
      if (used.has(key)) continue;
      used.add(key);
      segments.push([layer, ...pts[0], ...pts[1]]);
      need(segments.length <= 48000, "剖面太复杂，请先减少可见层。");
    }
  }
  return segments;
}
export function sectionDxf(model, segments) {
  // R12 LINE-only drawing: keep the source coordinate values. In R12 units are chosen on import.
  need(segments.length, "剖面没有穿过可用网格。移动剖切位置或选择带网格的模型。");
  const lines = [
    "0",
    "SECTION",
    "2",
    "HEADER",
    "9",
    "$ACADVER",
    "1",
    "AC1009",
    "0",
    "ENDSEC",
    "0",
    "SECTION",
    "2",
    "TABLES",
    "0",
    "TABLE",
    "2",
    "LAYER",
    "70",
    model.groups.length + 1,
  ];
  const makeLayer = (name, c) => lines.push(0, "LAYER", 2, name, 70, 0, 62, c, 6, "CONTINUOUS");
  makeLayer("0", 7);
  const label = (i) => "SECTION_" + String(i + 1).padStart(3, "0");
  model.groups.forEach((g, i) => makeLayer(label(i), [7, 4, 6, 2, 5, 1, 3][i % 7]));
  lines.push(0, "ENDTAB", 0, "ENDSEC", 0, "SECTION", 2, "ENTITIES");
  const f = (v) => Number(v.toPrecision(13));
  for (const [i, x, y, X, Y] of segments)
    lines.push(0, "LINE", 8, label(i), 10, f(x), 20, f(y), 30, 0, 11, f(X), 21, f(Y), 31, 0);
  lines.push(0, "ENDSEC", 0, "EOF", "");
  return lines.join("\r\n");
}
