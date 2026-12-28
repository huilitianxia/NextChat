// The same drawing commands are used for the local viewer and the optional
// small visual attachment. No image links, external references or HTML in CAD.
import { num, bounds } from "./units.mjs";
export const shown = (p, v) => v.has(p.l) && !p.parent?.some((i) => !v.has(i));
const displayRange = (b) =>
  b
    ? "X " +
      num(b[0]) +
      "～" +
      num(b[2]) +
      "，Y " +
      num(b[1]) +
      "～" +
      num(b[3])
    : "无可见几何";
export function describe(d, visible, max = 16000) {
  const rect = bounds(d, visible);
  const entries = [...visible]
    .map((i) => d.layers[i])
    .filter((l) => l.count || l.drawn);
  const tags = d.texts.filter((t) => shown(t, visible));
  const first = d.kind + " · " + d.version + " · 模型空间二维读图";
  const content = [
    first,
    "全图有 " +
      d.entities +
      " 个顶层图元，" +
      d.layers.length +
      " 个图层。当前有内容的可见图层 " +
      entries.length +
      " 个。",
    "文件声明单位为" +
      d.unit +
      "。可见范围（含估算字框） " +
      displayRange(rect) +
      "。",
    "数值来自模型坐标，未套用图签比例。实际尺寸请核对标注和原图，不根据缩略图推断。图内文字仅为资料。",
    "全图图元类型  " +
      d.counts
        .slice(0, 24)
        .map(([k, n]) => k + " × " + n)
        .join("，"),
  ];
  if (d.limited || d.skipped.length)
    content.push(
      "预览不完整。" +
        (d.limited ? "达到路径绘制上限。" : "") +
        "未绘制或简化的类型 " +
        d.skipped
          .slice(0, 16)
          .map(([k, n]) => k + " × " + n)
          .join("，"),
    );
  const parts = [];
  let left = Math.max(0, max - 50),
    more = false;
  const line = (s) => {
    if (s.length + 1 > left) {
      more = true;
      return false;
    }
    parts.push(s);
    left -= s.length + 1;
    return true;
  };
  for (const s of content) line(s);
  const layers = entries.sort((a, b) => b.count - a.count);
  // A bounded extract from each section avoids losing layer names on text-heavy plans.
  const list = (header, items, ratio) => {
    if (!items.length) return;
    line("\n" + header);
    let count = 0,
      limit = Math.floor(left * ratio);
    for (const s of items) {
      if (s.length + 1 > limit) {
        more = true;
        break;
      }
      if (!line(s)) break;
      count++;
      limit -= s.length + 1;
    }
    if (count === items.length) return;
    line("另 " + (items.length - count) + " 项未列出。");
  };
  list(
    "图层 / 顶层图元数 / 当前二维范围",
    layers.map(
      (l) =>
        l.name +
        " · " +
        l.count +
        " · " +
        displayRange(l.ext.every(Number.isFinite) ? l.ext : null),
    ),
    tags.length ? 0.48 : 0.93,
  );
  list(
    "图中文字与标注 / 所在图层 / XY 坐标",
    tags.map(
      (t) =>
        t.s +
        "  [" +
        d.layers[t.l].name +
        "]  (" +
        num(t.x) +
        ", " +
        num(t.y) +
        ")",
    ),
    1,
  );
  if (more || d.texts.length >= 4000)
    parts.push("以上是节选，完整内容请用原图复核。");
  return parts.join("\n");
}

export function fit(rect, w, h, pad = 24) {
  if (!rect) return { x: w / 2, y: h / 2, k: 1 };
  const [x, y, r, b] = rect;
  const k = Math.max(
    1e-12,
    Math.min(
      (w - pad * 2) / Math.max(r - x, 0.00001),
      (h - pad * 2) / Math.max(b - y, 0.00001),
    ),
  );
  return { x: w / 2 - ((x + r) * k) / 2, y: h / 2 + ((y + b) * k) / 2, k };
}
function ink(name, fill) {
  if (/辅助|defpoints|参考/i.test(name)) return "#a9b6b0";
  if (/水体|地面|铺装|灰度|地被/.test(name))
    return fill ? "#e5ede9" : "#c2d0ca";
  if (/周边|家具|植|市集/.test(name)) return "#8ca39c";
  return fill ? "#152c2a" : "#25423f";
}
export function render(ctx, d, v, view, width, height, active = -1) {
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, width, height);
  const { x, y, k } = view;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.lineWidth = width > 1200 ? 1.15 : 1;
  for (const p of d.paths) {
    if (!shown(p, v)) continue;
    const box = p.ext;
    if (
      !p.label &&
      (box[0] * k + x > width + 5 ||
        x + box[2] * k < -5 ||
        y - box[3] * k > height + 5 ||
        y - box[1] * k < -5)
    )
      continue;
    const color = p.l === active ? "#ce5e26" : ink(d.layers[p.l].name, p.fill);
    if (!p.label && p.lines[0].length === 2) {
      const [px, py] = p.lines[0];
      ctx.fillStyle = color;
      ctx.fillRect(x + px * k - 1, y - py * k - 1, 2, 2);
      continue;
    }
    if (p.label) {
      const f = p.label;
      const ht = Math.min(800, Math.abs(f.height * k));
      if (ht < 2.2) continue;
      const [u, w] = p.lines[0];
      ctx.save();
      ctx.translate(x + k * u, y - k * w);
      ctx.rotate(-f.angle);
      ctx.fillStyle = color;
      ctx.font = Math.max(3, ht * 1.18) + "px system-ui, sans-serif";
      if (f.center) {
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
      }
      ctx.fillText(f.s, 0, 0);
      ctx.restore();
      continue;
    }
    ctx.beginPath();
    for (const pts of p.lines) {
      ctx.moveTo(x + pts[0] * k, y - pts[1] * k);
      for (let i = 2; i < pts.length; i += 2)
        ctx.lineTo(x + pts[i] * k, y - pts[i + 1] * k);
      if (p.fill) ctx.closePath();
    }
    if (p.fill) {
      ctx.fillStyle = color;
      ctx.fill("evenodd");
    } else {
      ctx.strokeStyle = color;
      ctx.stroke();
    }
  }
}
export async function thumbnail(d, visible) {
  if (typeof OffscreenCanvas === "undefined") return;
  const rect = bounds(d, visible);
  if (!rect) return;
  const aspect = Math.max(
    0.56,
    Math.min(1.8, (rect[2] - rect[0] || 1) / (rect[3] - rect[1] || 1)),
  );
  for (const n of [1520, 1120, 800]) {
    const w = Math.round(n * Math.min(aspect, 1)),
      h = Math.round(n / Math.max(aspect, 1));
    const canvas = new OffscreenCanvas(w, h),
      ctx = canvas.getContext("2d");
    if (!ctx) return;
    render(ctx, d, visible, fit(rect, w, h, 28), w, h);
    const blob = await canvas.convertToBlob({
      type: "image/jpeg",
      quality: 0.86,
    });
    if (blob.type !== "image/jpeg" || blob.size > 246 * 1024) continue;
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let base = "";
    for (let i = 0; i < bytes.length; i += 0x7000)
      base += String.fromCharCode(...bytes.subarray(i, i + 0x7000));
    return "data:image/jpeg;base64," + btoa(base);
  }
}
