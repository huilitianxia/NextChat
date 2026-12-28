// Core reader for the chat attachment and the workbench. Executed in an
// isolated, cancellable worker. Files, URLs and drawing scripts are never run.
import {
  DwgReader,
  DxfReader,
  ACadVersion,
} from "../../toolkit/acad-3.11.0.mjs";
const TAU = Math.PI * 2,
  none = [1, 0, 0, 1, 0, 0];
const UNITS = [
  "未指定",
  "英寸",
  "英尺",
  "英里",
  "毫米",
  "厘米",
  "米",
  "千米",
  "微英寸",
  "密耳",
  "码",
  "埃",
  "纳米",
  "微米",
  "分米",
  "十米",
  "百米",
  "吉米",
  "天文单位",
  "光年",
  "秒差距",
  "美制测量英尺",
  "美制测量英寸",
  "美制测量码",
  "美制测量英里",
];
const MAX_ENTITIES = 180000,
  MAX_VERTICES = 650000,
  MAX_PATHS = 90000;
import {
  MAX_FILE,
  DrawingError,
  clean,
  bounds,
  defaults,
  num,
  range,
  add,
} from "./units.mjs";
export { MAX_FILE, DrawingError, bounds, defaults } from "./units.mjs";
function mapped(m, x, y) {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}
function compose(m, n) {
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    ...mapped(m, n[4], n[5]),
  ];
}
function arc(c, r, start = 0, end = TAU, ccw = true, axis) {
  if (!c || !Number.isFinite(r) || r <= 0) return [];
  let span = (end - start) % TAU;
  if (ccw && span <= 0) span += TAU;
  if (!ccw && span >= 0) span -= TAU;
  const N = Math.max(4, Math.ceil((Math.abs(span) * 64) / TAU)),
    pts = [];
  for (let i = 0; i <= N; i++) {
    const a = start + (span * i) / N,
      u = Math.cos(a),
      v = Math.sin(a);
    pts.push(
      axis
        ? [c.x + axis[0] * u + axis[2] * v, c.y + axis[1] * u + axis[3] * v]
        : [c.x + r * u, c.y + r * v],
    );
  }
  return pts;
}
const xy = (p) => [p?.x, p?.y];
function poly(vertices, closed, bulges) {
  const pts = [];
  let prev, b;
  function next(v, i) {
    const p = v.location || v.position || v;
    if (prev && Number.isFinite(b) && Math.abs(b) > 1e-8) {
      const dx = p.x - prev.x,
        dy = p.y - prev.y,
        angle = 4 * Math.atan(b),
        a = (1 - b * b) / (4 * b),
        c = { x: (p.x + prev.x) / 2 - dy * a, y: (p.y + prev.y) / 2 + dx * a },
        start = Math.atan2(prev.y - c.y, prev.x - c.x);
      pts.push(
        ...arc(
          c,
          (Math.hypot(dx, dy) * (1 + b * b)) / Math.abs(4 * b),
          start,
          start + angle,
          b > 0,
        ).slice(1, -1),
      );
    }
    pts.push(xy(p));
    prev = p;
    b = bulges?.[i] ?? v.bulge;
  }
  let i = 0,
    first;
  for (const v of vertices || []) {
    if (!first) first = v;
    next(v, i++);
    if (pts.length > MAX_VERTICES)
      throw new DrawingError("单条曲线过大，请仅导出需要查看的范围。");
  }
  if (closed && first) next(first, i);
  return pts;
}
function hatch(e) {
  const subs = [];
  let n = 0;
  for (const loop of e.paths || []) {
    const pts = [];
    for (const edge of loop.edges || []) {
      if (edge.vertices) {
        const pp = poly(edge.vertices, true, edge.bulges);
        for (const p of pp) pts.push(p);
      } else if (edge.start && edge.end) pts.push(xy(edge.start), xy(edge.end));
      else if (edge.radius)
        pts.push(
          ...arc(
            edge.center,
            edge.radius,
            edge.startAngle,
            edge.endAngle,
            edge.counterClockWise,
          ),
        );
      else if (edge.type === 3 && edge.polygonalVertexes)
        pts.push(...edge.polygonalVertexes(48).map(xy));
      else return [];
      if (pts.length + n > MAX_VERTICES)
        throw new DrawingError("图案边界过于复杂，请分区另存。");
    }
    n += pts.length;
    if (pts.length > 2) subs.push(pts);
  }
  return subs;
}
function verify(bytes, kind) {
  if (!bytes.byteLength || bytes.byteLength > MAX_FILE)
    throw new DrawingError("请选择非空且不超过 32 MB 的 CAD 文件。");
  const h = new TextDecoder("utf-8")
    .decode(bytes.subarray(0, 32768))
    .replace(/\r/g, "\n");
  if (kind === "dwg") {
    if (!/^AC10\d\d/.test(h))
      throw new DrawingError(
        "没有找到 DWG 文件头，请核对后缀，或在原软件中另存为 DXF。",
      );
  } else if (
    kind !== "dxf" ||
    (!h.startsWith("AutoCAD Binary DXF") &&
      !/(?:^|\n)[ \t]*0\s*\n\s*SECTION\s*\n\s*2\s*\n\s*(?:HEADER|ENTITIES|TABLES|CLASSES|BLOCKS|OBJECTS)\b/i.test(
        h,
      ))
  )
    throw new DrawingError(
      "没有找到 DXF 图纸段。请从 CAD 重新导出，不要直接更改后缀。",
    );
}
export function parseCad(bytes, kind) {
  verify(bytes, kind);
  // Some DXF readers decode a signed layer colour (-7 = off) as unsigned
  // 65529. Correct only that documented layer field, never entity colours.
  const off = new Set();
  let notices = 0;
  function notify(_, item) {
    const m = /^Wrong index (\d+) for layer (.+)$/.exec(String(item.message));
    if (m && +m[1] >= 65281 && +m[1] <= 65535) off.add(m[2]);
    else notices++;
  }
  const doc =
    kind === "dwg"
      ? DwgReader.readFromStream(
          bytes.byteLength === bytes.buffer.byteLength
            ? bytes.buffer
            : bytes.slice().buffer,
          notify,
        )
      : DxfReader.readFromStream(bytes, notify);
  if (!doc?.modelSpace)
    throw new DrawingError(
      "图纸缺少可读取的模型空间。请绑定外部参照，或从原软件导出二维 DXF。",
    );
  const layers = [],
    index = new Map(),
    paths = [],
    texts = [],
    counts = new Map(),
    skipped = new Map(),
    blocks = new Map();
  const tally = (m, k) => m.set(k, (m.get(k) || 0) + 1);
  function layer(src) {
    const name = src?.name || "0";
    if (index.has(name)) return index.get(name);
    if (layers.length >= 4096)
      throw new DrawingError("图层过多，请另存需要的图层。");
    const id = layers.length;
    index.set(name, id);
    layers.push({
      name: clean(name) || "未命名图层",
      hidden:
        off.has(name) ||
        src?.isOn === false ||
        !!(src?.flags & 1) ||
        src?.plotFlag === false,
      count: 0,
      drawn: 0,
      ext: range(),
    });
    return id;
  }
  for (const l of doc.layers) layer(l);
  let entities = 0,
    visited = 0,
    points = 0,
    limited = false;
  const ancestry = new Set();
  function visit(e, m, parents) {
    if (
      ++visited > MAX_ENTITIES ||
      paths.length >= MAX_PATHS ||
      points >= MAX_VERTICES
    ) {
      limited = true;
      return;
    }
    if (e.isInvisible) return;
    const type = String(e.objectName || "UNKNOWN").toUpperCase();
    const l =
      parents.length && (!e.layer || e.layer.name === "0")
        ? parents.at(-1)
        : layer(e.layer);
    const group = layers[l];
    const parent = parents.length ? parents.filter((i) => i !== l) : undefined;
    function shape(seqs, fill = false, label) {
      const ext = range(),
        lines = [];
      for (const pts of seqs) {
        const v = [];
        for (const [x, y] of pts) {
          if (++points > MAX_VERTICES) {
            limited = true;
            return;
          }
          const [u, w] = mapped(m, x, y);
          if (
            !Number.isFinite(u) ||
            !Number.isFinite(w) ||
            Math.max(Math.abs(u), Math.abs(w)) > 1e14
          ) {
            tally(skipped, type);
            return;
          }
          add(ext, u, w);
          v.push(u, w);
        }
        if (v.length >= 4 || ((label || type === "POINT") && v.length === 2))
          lines.push(v);
      }
      if (!lines.length) {
        tally(skipped, type);
        return;
      }
      if (label) {
        const h = label.height * Math.hypot(m[2], m[3]);
        label.height = Number.isFinite(h) && h > 0 ? h : 1;
        label.angle = (label.angle || 0) + Math.atan2(m[1], m[0]);
        const [x, y] = lines[0],
          w = label.height * Math.min(90, label.s.length) * 0.74;
        add(ext, x + w, y + label.height);
        if (texts.length < 4000) texts.push({ l, parent, x, y, s: label.s });
      }
      group.drawn++;
      add(group.ext, ext[0], ext[1]);
      add(group.ext, ext[2], ext[3]);
      paths.push({ l, parent, ext, lines, fill, label });
    }
    try {
      switch (type) {
        case "POINT":
          return shape([[xy(e.location)]]);
        case "LINE":
          return shape([[xy(e.startPoint), xy(e.endPoint)]]);
        case "CIRCLE":
        case "ARC":
          return shape([arc(e.center, e.radius, e.startAngle, e.endAngle)]);
        case "LWPOLYLINE":
        case "POLYLINE":
        case "POLYLINE2D":
        case "POLYLINE3D":
          return shape([poly(e.vertices, e.isClosed || !!(e.flags & 1))]);
        case "ELLIPSE": {
          const a = e.majorAxisEndPoint,
            b = e.minorAxisEndpoint;
          return shape([
            arc(e.center, 1, e.startParameter, e.endParameter, true, [
              a.x,
              a.y,
              b.x,
              b.y,
            ]),
          ]);
        }
        case "SPLINE": {
          if (e.controlPoints?.length > 2000) {
            tally(skipped, type);
            return;
          }
          return shape([e.polygonalVertexes(80).map(xy)]);
        }
        case "HATCH":
          return shape(hatch(e), e.isSolid);
        case "SOLID":
        case "TRACE":
        case "3DFACE": {
          const p = [
            e.firstCorner,
            e.secondCorner,
            e.fourthCorner,
            e.thirdCorner,
          ]
            .filter(Boolean)
            .map(xy);
          if (!p.length) return tally(skipped, type);
          return shape([[...p, p[0]]], type !== "3DFACE");
        }
        case "TEXT":
        case "MTEXT":
        case "ATTRIB":
        case "ATTDEF":
        case "DIMENSION": {
          const dimension = type === "DIMENSION";
          let label = dimension ? e.text || "<>" : e.plainText || e.value;
          if (dimension && label.includes("<>")) {
            const size = e.measurement;
            label = label.replace(
              "<>",
              Number.isFinite(size) ? num(size) : "未标明",
            );
          }
          const s = clean(label, 420);
          const align =
            !dimension &&
            type !== "MTEXT" &&
            (e.horizontalAlignment || e.verticalAlignment);
          const pos = dimension
            ? e.textMiddlePoint
            : align && e.alignmentPoint
            ? e.alignmentPoint
            : e.insertPoint;
          if (s && pos)
            shape([[xy(pos)]], false, {
              s,
              height: e.height || e.style?.textHeight || 1,
              angle: dimension ? e.textRotation : e.rotation,
              center: !!align,
            });
          if (dimension && e.block?.entities)
            for (const item of e.block.entities) {
              if (parents.length >= 12) {
                tally(skipped, type);
                break;
              }
              if (!["TEXT", "MTEXT"].includes(item.objectName))
                visit(item, m, [...parents, l]);
              if (limited) break;
            }
          return;
        }
        case "INSERT": {
          const b = e.block;
          if (!b?.entities || ancestry.has(b) || parents.length >= 12) {
            tally(skipped, type);
            return;
          }
          tally(blocks, clean(b.name) || "匿名块");
          ancestry.add(b);
          try {
            const ang = e.rotation || 0,
              c = Math.cos(ang),
              s = Math.sin(ang);
            const base = b.blockEntity?.basePoint ?? { x: 0, y: 0 };
            const rows = e.rowCount || 1,
              cols = e.columnCount || 1;
            if (rows * cols > 5000) {
              tally(skipped, "阵列过大");
              return;
            }
            for (let i = 0; i < rows; i++)
              for (let j = 0; j < cols; j++) {
                const x = j * (e.columnSpacing || 0) - base.x * e.xScale;
                const y = i * (e.rowSpacing || 0) - base.y * e.yScale;
                const t = compose(m, [
                  c * e.xScale,
                  s * e.xScale,
                  -s * e.yScale,
                  c * e.yScale,
                  e.insertPoint.x + c * x - s * y,
                  e.insertPoint.y + s * x + c * y,
                ]);
                for (const child of b.entities) {
                  visit(child, t, [...parents, l]);
                  if (limited) return;
                }
              }
            for (const a of e.attributes || []) visit(a, m, [...parents, l]);
          } finally {
            ancestry.delete(b);
          }
          return;
        }
        default:
          tally(skipped, clean(type, 45));
      }
    } catch (err) {
      if (err instanceof DrawingError) throw err;
      tally(skipped, clean(type, 45));
    }
  }
  for (const e of doc.modelSpace.entities) {
    if (++entities > MAX_ENTITIES)
      throw new DrawingError(
        "模型空间超过 18 万个图元，请按楼层分开后再打开。",
      );
    const i = layer(e.layer);
    layers[i].count++;
    tally(counts, clean(e.objectName || "UNKNOWN", 48));
    if (!limited) visit(e, none, []);
  }
  if (!entities)
    throw new DrawingError(
      "没有读到模型空间图元。若图纸只在布局或外部参照中，请先在 CAD 导出模型空间或打印为 PDF。",
    );
  const unit = UNITS[doc.header?.insUnits] || "未指定";
  const version = ACadVersion[doc.header?.version] || "未知版本";
  const top = (m) => [...m].sort((a, b) => b[1] - a[1]);
  const d = {
    kind: kind.toUpperCase(),
    version,
    unit,
    layers,
    entities,
    paths,
    texts,
    notices,
    counts: top(counts),
    blocks: top(blocks),
    skipped: top(skipped),
    limited,
  };
  d.ext = bounds(d, defaults(d));
  if (!d.ext && !paths.length)
    throw new DrawingError(
      "图纸没有支持的二维图元。三维实体、代理对象和外部参照需先从 CAD 导出二维视图。",
    );
  return d;
}
