import { need, bound, number } from "./base.js";
import { deadline } from "../engine/box.js";
import { checkGlyphs } from "./digits.js";
import { readResource } from "./dependencies.js";

export function canvas(w, h) {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}
export function crop(c, box, scale = 1) {
  const [left, top, w, h] = box;
  const b = canvas(w * scale, h * scale),
    ctx = b.getContext("2d");
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, b.width, b.height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(c, left, top, w, h, 0, 0, b.width, b.height);
  return b;
}
export function turn(source) {
  const b = canvas(source.height, source.width),
    c = b.getContext("2d");
  c.translate(b.width, 0);
  c.rotate(Math.PI * 0.5);
  c.drawImage(source, 0, 0);
  return b;
}
export async function loadImage(file) {
  need(
    file &&
      file.size > 0 &&
      file.size <= 14 * 1024 * 1024 &&
      /image\/(jpeg|png|webp|jpg)/.test(file.type),
    "请用 14 MB 以内的 JPG、PNG 或 WebP。微信里收到的表格可以先截一张图。",
  );
  const u = URL.createObjectURL(file),
    im = new Image();
  try {
    im.src = u;
    try {
      await im.decode();
    } catch {
      throw Error("图片无法读取，请截屏后重试。");
    }
    const w = im.naturalWidth,
      h = im.naturalHeight;
    need(w * h <= 40000000 && w >= 54 && h >= 30, "图片尺寸不合适。请截取清楚的数字表格后重新选择。");
    return crop(im, [0, 0, w, h], Math.min(1, 2600 / Math.max(w, h)));
  } finally {
    URL.revokeObjectURL(u);
  }
}
const resource = (v) => URL.createObjectURL(new Blob([v], { type: "text/javascript" }));
async function recognize(canvas, signal, progress) {
  let url = null,
    module = null,
    worker = null,
    dropped = false,
    abort;
  try {
    progress("正在准备本机识别工具…");
    const fetched = new Map();
    const [js, core, w, en] = await Promise.all(
      ["ocr", "scalar", "ocrworker", "en"].map((key) =>
        readResource(key, (n) => {
          if (signal.aborted) return;
          fetched.set(key, n);
          const size = [...fetched.values()].reduce((a, b) => a + b, 0);
          progress("正在加载识别组件　" + (size / 1e6).toFixed(1) + " MB");
        }),
      ),
    );
    if (signal.aborted) throw Error("已取消");
    module = resource(js);
    const library = (await import(module)).default;
    // The trained data is loaded by value. The worker init phase needs only the code.
    const link = `self.TesseractCore=TesseractCore;
    self.addEventListener('message',({data:m})=>{
      if(m?.action==='initialize'&&Array.isArray(m.payload?.langs)){
        m.payload.langs=m.payload.langs.map(v=>typeof v==='string'?v:v.code);
      }
    });`;
    url = resource(new Blob([core, "\n;", link, "\n", w]));
    let fail;
    const failure = new Promise((_, reject) => {
      fail = () => reject(Error("识别遇到问题，可以对照原图手动填写。"));
    });
    abort = () => fail();
    signal.addEventListener("abort", abort, { once: true });
    const go = library.createWorker([{ code: "eng", data: en }], 1, {
      workerBlobURL: false,
      cacheMethod: "none",
      workerPath: url,
      corePath: url + "#local.js",
      logger: (m) => {
        if (!dropped && m.status === "recognizing text")
          progress("本机正在读数　" + Math.round(100 * m.progress) + "%");
      },
      errorHandler: fail,
    });
    go.then((w) => {
      if (dropped) w.terminate();
    }).catch(() => {});
    worker = await deadline(
      Promise.race([go, failure]),
      40000,
      "首次加载有点慢。请再试一次，或选择看图手填。",
    );
    if (signal.aborted) throw Error("已取消");
    await deadline(
      Promise.race([
        worker.setParameters({
          user_defined_dpi: "250",
          tessedit_pageseg_mode: "6",
          preserve_interword_spaces: "1",
          tessedit_char_whitelist: "0123456789.Ee-+,",
          classify_enable_learning: "0",
        }),
        failure,
      ]),
      12000,
      "数字读取超时。",
    );
    const { data } = await deadline(
      Promise.race([worker.recognize(canvas, {}, { blocks: true, text: true }), failure]),
      45000,
      "识别时间有点长。请先截取几行数字试试。",
    );
    return data;
  } finally {
    dropped = true;
    if (abort) signal.removeEventListener("abort", abort);
    if (worker)
      try {
        await worker.terminate();
      } catch {}
    if (url) URL.revokeObjectURL(url);
    if (module) URL.revokeObjectURL(module);
  }
}
function collectRuns(counts, limit, merge) {
  const runs = [];
  let last = -1;
  for (let i = 0; i < counts.length; i++) {
    if (counts[i] <= limit) continue;
    if (!runs.length || i > last + merge + 1) runs.push([i, i + 1]);
    else runs.at(-1)[1] = i + 1;
    last = i;
  }
  return runs;
}
const mid = (v) => v.slice().sort((a, b) => a - b)[Math.floor(v.length / 2)] || 1;
function threshold(a) {
  const hist = new Float64Array(256);
  let sum = 0;
  for (const v of a) {
    hist[v]++;
    sum += v;
  }
  let best = -1,
    x = 0,
    t = 0,
    p = 0;
  for (let i = 0; i < 256; i++) {
    x += hist[i];
    t += i * hist[i];
    if (!x || x === a.length) continue;
    const sep = (sum * x - t * a.length) ** 2 / (x * (a.length - x));
    if (sep > best) {
      best = sep;
      p = i;
    }
  }
  const mu = sum / a.length;
  return { dark: mu < 120, level: bound(p, 48, 217) };
}
// Isolate print rows by their ink projections. Long grid lines are never read as minus signs.
function bands(input) {
  const w = input.width,
    h = input.height;
  const rgba = input.getContext("2d").getImageData(0, 0, w, h).data;
  const vals = new Uint8Array(w * h),
    mask = new Uint8Array(w * h);
  for (let i = 0; i < vals.length; i++)
    vals[i] = (rgba[i * 4] * 0.27 + rgba[i * 4 + 1] * 0.6 + rgba[i * 4 + 2] * 0.13) | 0;
  const { dark, level } = threshold(vals);
  const horizontal = new Uint32Array(h),
    vertical = new Uint32Array(w);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const k = j * w + i;
      mask[k] = Number(dark ? vals[k] > level : vals[k] <= level);
      if (mask[k]) {
        horizontal[j]++;
        vertical[i]++;
      }
    }
  const ink = new Uint32Array(h);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      if (vertical[i] >= h * 0.64 || horizontal[j] >= w * 0.55) mask[j * w + i] = 0;
      ink[j] += mask[j * w + i];
    }
  const raw = collectRuns(ink, Math.max(1, w * 0.0013), Math.max(1, Math.floor(h * 0.0015))).filter(
    ([a, b]) => b - a > 3,
  );
  const typical = mid(raw.map(([a, b]) => b - a));
  const lines = raw.filter(([a, b]) => b - a >= Math.max(5, typical * 0.32));
  return { mask, lines, w, h };
}
// A second check uses connected ink shapes, independent of OCR confidence.
// Small isolated blobs near the baseline are possible decimal separators.
function detectSigns(mask, w, left, right, top, bottom) {
  const W = right - left,
    H = bottom - top;
  const used = new Uint8Array(W * H),
    queue = new Int32Array(W * H),
    shapes = [];
  for (let i = 0; i < W * H; i++) {
    if (used[i]) continue;
    const X = i % W,
      Y = Math.floor(i / W);
    if (!mask[(top + Y) * w + X + left]) continue;
    let q = 0,
      tail = 1,
      x0 = X,
      y0 = Y,
      x1 = X,
      y1 = Y;
    queue[0] = i;
    used[i] = 1;
    while (q < tail) {
      const k = queue[q++],
        x = k % W,
        y = Math.floor(k / W);
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
      for (let v = Math.max(0, y - 1); v <= Math.min(H - 1, y + 1); v++) {
        for (let u = Math.max(0, x - 1); u <= Math.min(W - 1, x + 1); u++) {
          const pos = u + v * W;
          if (used[pos] || !mask[(v + top) * w + u + left]) continue;
          used[pos] = 1;
          queue[tail++] = pos;
        }
      }
    }
    if (tail >= Math.max(2, H * H * 0.0018))
      shapes.push({
        x0,
        y0,
        x1,
        y1,
        width: x1 - x0 + 1,
        height: y1 - y0 + 1,
        fill: tail / ((x1 - x0 + 1) * (y1 - y0 + 1)),
      });
  }
  const digits = shapes.filter((s) => s.height > 0.58 * H && s.width >= 0.045 * H);
  const dots = shapes.filter(
    (s) =>
      s.height <= 0.29 * H &&
      s.width <= 0.33 * H &&
      s.width >= 0.023 * H &&
      s.y0 >= 0.66 * H &&
      s.y1 >= 0.82 * H &&
      s.fill > 0.32,
  );
  const minus = shapes.some(
    (s) =>
      s.width >= 0.17 * H &&
      s.width >= 1.55 * s.height &&
      s.height < 0.24 * H &&
      s.y0 >= 0.25 * H &&
      s.y0 <= 0.78 * H &&
      s.x0 < Math.min(...digits.map((d) => d.x0)),
  );
  const pos = dots.length === 1 ? digits.filter((d) => (d.x0 + d.x1) / 2 < dots[0].x0).length : -1;
  return {
    neg: minus,
    dots: dots.length,
    digits: digits.length,
    pos,
    match: checkGlyphs(mask, w, left, top, digits, minus, dots.length, pos),
  };
}
const pitch = 72,
  columnWidth = 324;
export function segmentTable(source, n) {
  const ratio = bound(1750 / Math.max(source.width, source.height), 0.42, 3.5);
  const input = crop(source, [0, 0, source.width, source.height], ratio);
  const { mask, lines, w, h } = bands(input);
  need(lines.length > 0, "没有找到清晰的数字行。请换成正面、清晰的印刷表格。");
  need(lines.length <= 36, "这一块超过 36 行或背景太杂。请先框选一小组数字。");
  const sheet = canvas(n * columnWidth, pitch * lines.length),
    ctx = sheet.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, sheet.width, sheet.height);
  const clean = canvas(w, h),
    cc = clean.getContext("2d"),
    img = cc.createImageData(w, h);
  for (let k = 0; k < mask.length; k++) {
    const v = mask[k] ? 0 : 255;
    img.data[k * 4] = img.data[k * 4 + 1] = img.data[k * 4 + 2] = v;
    img.data[k * 4 + 3] = 255;
  }
  cc.putImageData(img, 0, 0);
  const issues = [],
    sections = [],
    marks = [];
  lines.forEach(([y, Y], i) => {
    marks[i] = [];
    const bins = new Uint32Array(w);
    for (let j = y; j < Y; j++) for (let x = 0; x < w; x++) bins[x] += mask[j * w + x];
    const xs = collectRuns(bins, 0, Math.max(1, Math.round((Y - y) * 0.16)));
    const spans = xs.slice(1).map(([x], k) => [x - xs[k][1], k]);
    spans.sort((a, b) => b[0] - a[0]);
    const splits = spans
      .slice(0, n - 1)
      .sort((a, b) => a[1] - b[1])
      .map(([d, k]) => k + 1);
    if (
      splits.length !== n - 1 ||
      spans[n - 2]?.[0] < (Y - y) * 0.38 ||
      spans[n - 1]?.[0] > (Y - y) * 0.8
    )
      issues.push(i);
    sections.push([0, Math.max(0, y / ratio - 2), source.width, (Y - y) / ratio + 4]);
    for (let j = 0; j < n; j++) {
      const left = xs[j === 0 ? 0 : splits[j - 1]]?.[0],
        right = xs[(splits[j] ?? xs.length) - 1]?.[1];
      if (left == null || right == null) continue;
      marks[i][j] = detectSigns(mask, w, left, right, y, Y);
      const scale = Math.min(37 / (Y - y), 270 / (right - left));
      const tx = j * columnWidth + 32,
        ty = i * pitch + pitch * 0.5 - ((Y - y) * scale) / 2;
      ctx.drawImage(
        clean,
        left,
        y,
        right - left,
        Y - y,
        tx,
        ty,
        (right - left) * scale,
        (Y - y) * scale,
      );
    }
  });
  input.width = clean.width = 1;
  return { sheet, issues, sections, marks };
}
export async function scanNumbers(source, n, signal, progress) {
  const { sheet, issues, sections, marks } = segmentTable(source, n);
  const data = await recognize(sheet, signal, progress);
  const cells = sections.map(() => Array.from({ length: n }, () => []));
  const words = (data.blocks || [])
    .flatMap((b) => b.paragraphs || [])
    .flatMap((p) => p.lines || [])
    .flatMap((l) => l.words || []);
  for (const word of words) {
    for (const item of word.symbols?.length ? word.symbols : [word]) {
      const { x0, x1, y0, y1 } = item.bbox,
        j = Math.floor((x0 + x1) / 2 / columnWidth),
        i = Math.floor((y0 + y1) / 2 / pitch);
      cells[i]?.[j]?.push(item);
    }
  }
  const marked = new Set(issues);
  const concerns = new Map();
  const rows = cells.map((r, i) =>
    r.map((a, j) => {
      let text = a
        .sort((u, v) => u.bbox.x0 - v.bbox.x0)
        .map((v) => v.text)
        .join("")
        .trim();
      const seen = marks[i][j];
      const note = (s) => {
        marked.add(i);
        concerns.set(i + ":" + j, s);
      };
      if (a.some((v) => v.confidence < 82)) marked.add(i);
      if (seen && /^-?\d+$/.test(text) && seen.dots) {
        const integer = text.replace(/^-/, "");
        if (seen.digits === integer.length && seen.pos > 0 && seen.pos < seen.digits) {
          text =
            (text.startsWith("-") ? "-" : "") +
            integer.slice(0, seen.pos) +
            "." +
            integer.slice(seen.pos);
          note("疑似漏点，已按图补点，请核对");
        } else note("核对小数点");
      }
      if (seen && /^-?[\d.]+$/.test(text)) {
        if (seen.neg !== text.startsWith("-")) note("核对正负号");
        if (seen.digits !== text.replace(/\D/g, "").length) note("核对位数");
      }
      const second = seen?.match;
      if (second?.likely && (!text || !/[eE]/.test(text)) && number(second.text) !== number(text)) {
        if (second.clear && (!text || (second.text === "0" && /^\d$/.test(text)))) {
          const old = text;
          text = second.text;
          note(old ? "两次读数不同，另读作 " + old : "按字形补读，请核对");
        } else note("另读作 " + second.text + "，请核对");
      }
      if (!Number.isFinite(number(text))) note("请补全数字");
      return text;
    }),
  );
  sheet.width = 1;
  return { rows, marked, sections, concerns };
}
