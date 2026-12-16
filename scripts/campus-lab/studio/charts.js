import { esc, bound, need, palette, fmt } from "./base.js";
export const tint = "#11685c",
  clay = "#c26334",
  blue = "#5070ad";
const num = (x) => Math.round(x * 100) / 100;
const attr = (s) => String(esc(s));
export const svg = (w, h, body, title = "", cls = "chart") =>
  `<svg xmlns="http://www.w3.org/2000/svg" class="${cls}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${attr(
    title,
  )}" font-family="Segoe UI,Microsoft YaHei,PingFang SC,sans-serif"><title>${attr(
    title,
  )}</title>${body}</svg>`;
export const line = (x, y, a, b, c = "#dce4df", w = 1, extra = "") =>
  `<path d="M${num(x)} ${num(y)}L${num(a)} ${num(
    b,
  )}" fill="none" stroke="${c}" stroke-width="${w}" ${extra}/>`;
export const txt = (x, y, t, size = 13, col = "#354e49", anc = "start", weight = 500) =>
  `<text x="${num(x)}" y="${num(
    y,
  )}" font-size="${size}" fill="${col}" text-anchor="${anc}" font-weight="${weight}">${attr(
    t,
  )}</text>`;
export const dot = (x, y, r, c = tint, extra = "") =>
  `<circle cx="${num(x)}" cy="${num(y)}" r="${r}" fill="${c}" ${extra}/>`;
export const rect = (x, y, w, h, color, rx = 0, extra = "") =>
  `<rect x="${num(x)}" y="${num(y)}" width="${num(w)}" height="${num(
    h,
  )}" rx="${rx}" fill="${color}" ${extra}/>`;
export const pts = (p) => p.map(([x, y]) => num(x) + "," + num(y)).join(" ");
export const polygon = (p, c, st = "none", w = 1) =>
  `<polygon points="${pts(
    p,
  )}" fill="${c}" stroke="${st}" stroke-width="${w}" stroke-linejoin="round"/>`;
export const pathLine = (p, c = tint, w = 2.4, dash = false, extra = "") =>
  `<polyline points="${pts(
    p,
  )}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${
    dash ? 'stroke-dasharray="7 5"' : ""
  } ${extra}/>`;
const tickLabel = (t, d) => fmt(Math.abs(t) < Math.abs(d) * 1e-10 ? 0 : t, 4);
const steps = (a, b, n) => {
  let step = Math.pow(10, Math.floor(Math.log10((b - a) / n)));
  step *= [1, 2, 2.5, 5, 10].find((v) => v * step >= (b - a) / n - 1e-14) ?? 10;
  const l = Math.ceil(a / step - 1e-9),
    r = Math.floor(b / step + 1e-9);
  if (!Number.isFinite(l) || !Number.isFinite(r) || r - l > 60) return [a, b];
  const ts = Array.from({ length: Math.max(0, r - l + 1) }, (_, i) => (l + i) * step);
  return ts.length > 1 ? ts : [a, b];
};
// Bucket extrema to keep visible peaks when many samples fall into one pixel.
function thin(a, n = 850) {
  if (a.length <= n * 2) return a;
  const q = [a[0]];
  for (let i = 1; i < a.length - 1; ) {
    const j = Math.min(a.length - 1, i + Math.ceil(a.length / n));
    let lo = i,
      hi = i;
    for (let k = i + 1; k < j; k++) {
      if (a[k][1] < a[lo][1]) lo = k;
      if (a[k][1] > a[hi][1]) hi = k;
    }
    if (lo === hi) q.push(a[lo]);
    else q.push(a[Math.min(lo, hi)], a[Math.max(lo, hi)]);
    i = j;
  }
  q.push(a.at(-1));
  return q;
}
let tracker = null;
export function captureGraphs(run) {
  const saved = tracker,
    graphs = [];
  tracker = graphs;
  try {
    const result = run();
    result.graphs = graphs;
    return result;
  } finally {
    tracker = saved;
  }
}
export function chart(title, series, opt = {}) {
  const h = opt.h || 324,
    t = 50,
    b = h - 47,
    w = opt.square ? b - t + 130 : 680,
    left = opt.square ? 65 : 78,
    right = opt.square ? left + b - t : w - 28;
  const all = series.flatMap((a) => a.p);
  need(
    all.length && all.every((p) => Number.isFinite(p[0]) && Number.isFinite(p[1])),
    "数值超出图表范围。请检查输入的小数点和单位。",
  );
  const xlog = !!opt.xlog,
    fx = (x) => (xlog ? Math.log10(x) : x);
  if (xlog)
    need(
      all.every((p) => p[0] > 0),
      "对数横坐标需大于 0。",
    );
  const xx = all.map((p) => fx(p[0])),
    yy = all.map((p) => p[1]);
  let x0 = opt.xrange ? fx(opt.xrange[0]) : Math.min(...xx),
    x1 = opt.xrange ? fx(opt.xrange[1]) : Math.max(...xx);
  let y0 = opt.yrange?.[0] ?? Math.min(...yy),
    y1 = opt.yrange?.[1] ?? Math.max(...yy);
  if (!opt.yrange) {
    if (opt.zero) y0 = Math.min(0, y0);
    let diff = y1 - y0 || Math.max(1, Math.abs(y1) * 0.1);
    if (y0 !== 0 || y0 === y1) y0 -= diff * 0.09;
    y1 += diff * 0.11;
  }
  if (x1 === x0) {
    x0--;
    x1++;
  }
  need(x1 > x0 && y1 > y0 && Number.isFinite(x1 - x0 + (y1 - y0)), "坐标范围不正确，请检查数据。");
  const x = (v) => left + ((fx(v) - x0) * (right - left)) / (x1 - x0),
    y = (v) => b - ((v - y0) * (b - t)) / (y1 - y0);
  const xt =
    xlog && x1 - x0 >= 3
      ? Array.from(
          { length: Math.floor(x1) - Math.ceil(x0) + 1 },
          (_, i) => 10 ** (i + Math.ceil(x0)),
        )
      : steps(x0, x1, 6).map((v) => (xlog ? 10 ** v : v));
  const yt = steps(y0, y1, 5);
  let body = rect(0, 0, w, h, "#fcfcf9", 15) + rect(left, t, right - left, b - t, "#f6f8f5", 2);
  body += txt(17, 27, opt.y || "", 14, "#48645f", "start", 600);
  for (const q of xt)
    body +=
      line(x(q), t, x(q), b, "#e0e8e1") + txt(x(q), b + 20, tickLabel(q, q), 13, "#536860", "middle");
  for (const q of yt)
    body +=
      line(left, y(q), right, y(q), q === 0 ? "#99afa6" : "#dae5de") +
      txt(left - 10, y(q) + 4, tickLabel(q, y1 - y0), 13, "#536860", "end");
  body +=
    line(left, t, left, b, "#9bb0a7") +
    line(left, b, right, b, "#9bb0a7") +
    txt((left + right) * 0.5, h - 6, opt.x || "", 14, "#4a625a", "middle", 600);
  let tail = right + 2;
  for (const [i, s] of [...series.entries()].reverse()) {
    if (!s.name) continue;
    const c = s.c || palette[i % palette.length],
      len = [...s.name].reduce((n, a) => n + (/[^\x00-\x7F]/.test(a) ? 13.8 : 7.8), 0);
    body += txt(tail, 27, s.name, 13.5, c, "end", 610);
    tail -= len + 9;
    body +=
      s.mode === "points"
        ? dot(tail - 6, 22, 4, c)
        : line(tail - 13, 22, tail, 22, c, 2.6, s.dash ? 'stroke-dasharray="4 3"' : "");
    tail -= 26;
  }
  if (opt.under) body += opt.under({ x, y, left, right, t, b });
  for (const [i, s] of series.entries()) {
    const c = s.c || palette[i % palette.length],
      p = thin(s.p).map(([a, q]) => [x(a), y(q)]);
    if (s.fill && p.length) body += polygon([[p[0][0], b], ...p, [p.at(-1)[0], b]], c + "16");
    if (s.mode !== "points") body += pathLine(p, c, s.width || 2.5, s.dash);
    if (s.mode === "points" || s.dots) {
      const stride = Math.max(1, Math.ceil(p.length / 150));
      body += p
        .map(([a, q], j) =>
          j % stride ? "" : dot(a, q, s.radius || 4.3, c, 'stroke="white" stroke-width="1.5"'),
        )
        .join("");
    }
  }
  for (const m of opt.marks || []) {
    const px = x(m.x),
      py = y(m.y),
      c = m.color || clay;
    if (px < left - 1 || px > right + 1 || py < t - 1 || py > b + 1) continue;
    body +=
      line(px, py, px, b, c, 1.3, 'stroke-dasharray="4 4"') +
      dot(px, py, 5.6, c, 'stroke="white" stroke-width="2"');
    if (m.label) {
      const len = Math.max(50, [...m.label].length * 10.6 + 15),
        by = bound(py - 34, t + 1, b - 24),
        bx = bound(px + 11 < right - len ? px + 11 : px - len - 11, left, right - len);
      body +=
        rect(bx, by, len, 23, c, 5) + txt(bx + len / 2, by + 16, m.label, 13, "#fff", "middle", 550);
    }
  }
  if (opt.over) body += opt.over({ x, y, left, right, t, b });
  const artifact = svg(w, h, body, title);
  if (!tracker) return artifact;
  const index =
    tracker.push({ series, x, y, t, b, xlabel: opt.x || "横轴", ylabel: opt.y || "纵轴" }) - 1;
  return artifact.replace("<svg ", '<svg data-series="' + index + '" ');
}
export const twoPoint = (f, xs) => [Math.min(...xs), Math.max(...xs)].map((t) => [t, t * f.m + f.b]);
export function twin(first, last) {
  return `<div class="twin">${first}${last}</div>`;
}
export function sketch(title, note, content) {
  return `<section class="graphicBlock"><div class="spread"><strong>${esc(title)}</strong><span>${esc(
    note,
  )}</span></div>${content}</section>`;
}
