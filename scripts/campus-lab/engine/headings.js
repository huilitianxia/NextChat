// A bounded check for a single disputed character in an otherwise matching Chinese title.
// Rasterize common characters in local fonts. Never fetch font files or index a student's pages.
const width = 16,
  n2 = width * width,
  dim = 44;
function buildCode(pix, stride, l, t, r, b) {
  let min = 255,
    max = 0;
  const color = (i) => pix[i * 4 + 1];
  for (let y = t; y < b; y++)
    for (let x = l; x < r; x++) {
      const v = color(y * stride + x);
      if (v < min) min = v;
      if (v > max) max = v;
    }
  if (max - min < 50) return null;
  const th = (min + max) * 0.5;
  let lo = r,
    hi = l,
    top = b,
    bt = t;
  for (let y = t; y < b; y++)
    for (let x = l; x < r; x++) {
      if (color(y * stride + x) < th) {
        if (x < lo) lo = x;
        if (x > hi) hi = x;
        if (y < top) top = y;
        if (y > bt) bt = y;
      }
    }
  if (hi - lo < 3 || bt - top < 3) return null;
  const g = new Float32Array(n2);
  const sx = (width - 1) / (hi - lo),
    sy = (width - 1) / (bt - top);
  for (let y = top; y <= bt; y++)
    for (let x = lo; x <= hi; x++) {
      const darkness = (max - color(y * stride + x)) / (max - min);
      if (darkness < 0.12) continue;
      const u = (x - lo) * sx,
        v = (y - top) * sy,
        i = Math.floor(u),
        j = Math.floor(v);
      const du = u - i,
        dv = v - j;
      g[j * width + i] += darkness * (1 - du) * (1 - dv);
      if (i + 1 < width) g[j * width + i + 1] += darkness * du * (1 - dv);
      if (j + 1 < width) g[(j + 1) * width + i] += darkness * (1 - du) * dv;
      if (i + 1 < width && j + 1 < width) g[(j + 1) * width + i + 1] += darkness * du * dv;
    }
  let m = 0,
    s = 0;
  for (let i = 0; i < n2; i++) m += g[i];
  m /= n2;
  for (let i = 0; i < n2; i++) {
    g[i] -= m;
    s += g[i] * g[i];
  }
  if (s === 0) return null;
  s = 1 / Math.sqrt(s);
  for (let i = 0; i < n2; i++) g[i] *= s;
  return g;
}
async function glyphTable(font, chars, cb, cancel) {
  const c = document.createElement("canvas");
  const nx = 24,
    ny = 8;
  c.width = dim * nx;
  c.height = dim * ny;
  const pen = c.getContext("2d", { willReadFrequently: true });
  pen.font = font;
  pen.textAlign = "center";
  pen.textBaseline = "middle";
  for (let base = 0; base < chars.length; base += nx * ny) {
    if (cancel()) break;
    pen.fillStyle = "#fff";
    pen.fillRect(0, 0, c.width, c.height);
    pen.fillStyle = "#000";
    const count = Math.min(nx * ny, chars.length - base);
    for (let k = 0; k < count; k++)
      pen.fillText(chars[base + k], ((k % nx) + 0.5) * dim, (Math.floor(k / nx) + 0.48) * dim);
    const pix = pen.getImageData(0, 0, c.width, Math.min(ny, Math.ceil(count / nx)) * dim).data;
    for (let k = 0; k < count; k++) {
      const x = (k % nx) * dim,
        y = Math.floor(k / nx) * dim;
      const glyph = buildCode(pix, c.width, x, y, x + dim, y + dim);
      if (glyph) cb(chars[base + k], glyph);
    }
    if (chars.length > nx * ny) await new Promise((resolve) => setTimeout(resolve, 0));
  }
  c.width = c.height = 0;
}
function all() {
  const buf = [];
  for (let a = 0xb0; a <= 0xf7; a++) for (let b = 0xa1; b <= 0xfe; b++) buf.push(a, b);
  return new TextDecoder("gb18030").decode(new Uint8Array(buf)).replace(/[^\u3400-\u9fff]/g, "");
}
function cosine(u, v) {
  let score = 0;
  for (let j = 0; j < n2; j++) score += u[j] * v[j];
  return score;
}

function pieces(canvas, box, count) {
  const { x0, x1, y0, y1 } = box;
  const w = Math.min(canvas.width, x1 + 3) - Math.max(0, x0 - 3);
  const h = Math.min(canvas.height, y1 + 3) - Math.max(0, y0 - 3);
  const step = w / count;
  if (h > 180 || h < 30 || step / h < 0.79 || step / h > 1.33 || w > 2400) return null;
  const row = canvas.getContext("2d").getImageData(Math.max(0, x0 - 3), Math.max(0, y0 - 3), w, h);
  return Array.from({ length: count }, (_, i) =>
    buildCode(row.data, w, Math.round(i * step), 0, Math.round((i + 1) * step), h),
  );
}
const fontChoices = [
  '36px "Noto Sans SC","Microsoft YaHei","PingFang SC",sans-serif',
  '36px "Microsoft YaHei","PingFang SC",sans-serif',
  'bold 36px "Microsoft YaHei","PingFang SC",sans-serif',
  '36px "SimHei",sans-serif',
  '36px "SimSun",serif',
];
export function proofreader(cancel) {
  let stored = null;
  async function check(canvas, bounds, a, b, confidence) {
    if (
      confidence >= 82 ||
      a.length !== b.length ||
      a === b ||
      !/^[\u4e00-\u9fff]{4,18}$/.test(a) ||
      !/^[\u4e00-\u9fff]+$/.test(b)
    )
      return null;
    const index = [...a].filter((ch, i) => ch !== b[i]);
    if (index.length !== 1) return null;
    const at = [...a].findIndex((ch, i) => ch !== b[i]);
    const features = pieces(canvas, bounds, a.length);
    if (!features || features.some((v) => !v)) return null;
    // Select the closest available typeface from the letters BOTH OCR passes agree on.
    let best = 0.6,
      font = "";
    for (const type of fontChoices) {
      const known = new Map();
      await glyphTable(type, a, (ch, g) => known.set(ch, g), cancel);
      const score =
        [...a].reduce(
          (sum, ch, i) =>
            i === at || !known.has(ch) ? sum : sum + cosine(known.get(ch), features[i]),
          0,
        ) /
        (a.length - 1);
      if (score > best) {
        font = type;
        best = score;
      }
    }
    if (!font || cancel()) return null;
    if (stored?.font !== font) {
      const table = [];
      await glyphTable(font, all(), (ch, g) => table.push([ch, g]), cancel);
      if (cancel()) return null;
      stored = { font, table };
    }
    let pick = "",
      score = 0,
      runner = 0;
    for (const [ch, g] of stored.table) {
      const value = cosine(g, features[at]);
      if (value > score) {
        runner = score;
        score = value;
        pick = ch;
      } else if (value > runner) runner = value;
    }
    if (!pick || score < 0.82 || score - runner < 0.16) return null;
    return a.slice(0, at) + pick + a.slice(at + 1);
  }
  return (canvas, bounds, a, b, confidence) =>
    check(canvas, bounds, a, b, confidence).catch(() => null);
}
