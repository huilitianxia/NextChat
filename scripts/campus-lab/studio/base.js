export { esc, el as $, save, sendToClipboard, safeBase } from "../engine/box.js";
import { esc } from "../engine/box.js";
const paths = {
  lab: "M9 3h6M10 3v6L3 19q-1 2 2 2h14q3 0 2-2L14 9V3M7 14h10m-6 3h.1m3 1h.1",
  pill: "M5 11 12 4a5.7 5.7 0 0 1 8 8l-7 7a5.7 5.7 0 1 1-8-8Zm4-4 8 8M6 15l2-2",
  room: "M3 21V7l7-4v18M3 21h18V10l-11-6m4 7h1m-1 4h1m2 0h.5M6 9v1m0 4v1m8 3h4v3",
  bolt: "M14 2 4 14h7l-1 8 10-12h-7z",
  clinic: "M2.5 12h4l3.2-6L14 18l3-6h4.5M4 8a9 9 0 0 1 16 0M4 16a9 9 0 0 0 16 0",
  book: "M3 5q4-2 9 1 5-3 9-1v14q-4-2-9 1-5-3-9-1ZM12 6v14",
  check: "M4.5 12.5 10 18 20 6",
  down: "M4 15v5h16v-5M12 3v12m-5-5 5 5 5-5",
  up: "M4 15v5h16v-5M12 16V3M7 8l5-5 5 5",
  right: "M9 5l7 7-7 7",
  next: "M3 12h17m-6-6 6 6-6 6",
  back: "M20 12H4m6-6-6 6 6 6",
  drop: "m6 9 6 6 6-6",
  grid: "M4 4h16v16H4zM4 9h16M4 14h16M10 4v16",
  logo: "M12 2 3 7l9 5 9-5zm-9 5v10l9 5 9-5V7M12 12v10",
  edit: "M15 5l4 4M4 20l4.5-1 12-12c1-1-2.5-4.5-3.5-3.5l-12 12z",
  chart: "M3 3v18h18M6 15l4-6 4 3 6-8",
  gear: "M3 7h4m4 0h10M3 17h9m4 0h5M11 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0M16 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0",
  lock: "M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3m-4 4v3",
  close: "M6 6l12 12M18 6 6 18",
  plus: "M4 12h16M12 4v16",
  minus: "M4 12h16",
  trash: "M4 6h16M6 6l1 15h10l1-15M10 6V3h4v3m-4 4v7m4-7v7",
  undo: "M4 4v6h6M4 10a8.5 8.5 0 1 1 .6 6",
  copy: "M9 9h11v12H9zM5 16H3V3h11v2",
  play: "M7 4v16l13-8z",
  stop: "M6 6h12v12H6z",
  sound: "M4 9h4l5-5v16l-5-5H4zM16 8a6 6 0 0 1 0 8M19 5a10 10 0 0 1 0 14",
  search: "M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0M15 15l6 6",
  light: "M9 17c0-3-4-3-4-8a7 7 0 0 1 14 0c0 5-4 5-4 8zM10 21h4",
  help: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M9 9a3 3 0 0 1 6 0c0 2-3 2.2-3 4m0 3.2v.4",
  file: "M5 3h9l5 5v13H5zM14 3v6h5M9 13h6m-6 4h4",
  sample: "M5 3h14v18H5zM9 7h6m-6 4h6m-6 4h3",
  time: "M12 3a9 9 0 1 1-.01 0M12 7v5l4 2",
  ask: "M3 4h18v13H10l-5 4v-4H3zM7 9h10m-10 4h6",
  compass: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M16 8l-3 5-5 3 3-5Z",
  photo: "M3 5h18v14H3zM3 17l6-6 4 4 3-3 5 5M16 9h.1",
  swap: "M3 8h17l-4-4m5 12H4l4 4",
  feature: "m4 12 5 2 3 6 3-6 5-2-5-2-3-6-3 6z",
};
export function icon(k) {
  return k
    ? `<svg viewBox="0 0 24 24" class="ico" aria-hidden="true"><path d="${
        paths[k] || paths.file
      }"/></svg>`
    : "";
}
export function button(action, label, style = "outline", symbol = "", args = "") {
  return `<button type="button" data-act="${action}" class="${style}" ${args}>${icon(symbol)}${esc(
    label,
  )}</button>`;
}
export const tag = (word, cls = "") => `<span class="tag ${cls}">${esc(word)}</span>`;
export const fmt = (x, n = 4) => {
  if (typeof x !== "number") return x ?? "—";
  if (!Number.isFinite(x)) return "—";
  if (x === 0) return "0";
  const fixed = Number(x.toPrecision(n));
  return Math.abs(fixed) < 1e-4 || Math.abs(fixed) >= 1e6
    ? fixed.toExponential().replace("e+", "e")
    : String(fixed);
};
export const neat = (t, n = 200) =>
  String(t ?? "")
    .normalize("NFC")
    .replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f\u202A-\u202E\u2066-\u2069\uFFFE\uFFFF]/g, " ")
    .slice(0, n)
    .trim();
export const bound = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
export function need(ok, why) {
  if (!ok) throw new Error(why);
}
export const number = (v) => {
  const s = String(v ?? "")
    .normalize("NFKC")
    .replace(/−/g, "-")
    .trim();
  if (!/^[-+]?(?:\d+(\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(s)) return NaN;
  return Number(s);
};
export const avg = (a) => a.reduce((v, x) => v + x, 0) / a.length;
export const sq = (x) => x * x;
export const span = (a, b, n) => Array.from({ length: n }, (_, i) => a + ((b - a) * i) / (n - 1));
export const series = (a, b, n, fn) => span(a, b, n).map((t) => [t, fn(t)]);
export function fit(xs, ys) {
  need(xs.length === ys.length && xs.length >= 2, "至少需要两组相同长度的数据。");
  const x0 = avg(xs),
    y0 = avg(ys),
    xx = xs.reduce((v, x) => v + sq(x - x0), 0);
  need(xx > 0 && Number.isFinite(xx), "横坐标需要至少两个不同的值，请检查列选择。");
  const m = xs.reduce((v, x, i) => v + (x - x0) * (ys[i] - y0), 0) / xx,
    b = y0 - m * x0;
  const pred = xs.map((x) => m * x + b),
    res = pred.map((y, i) => ys[i] - y);
  const tot = ys.reduce((v, y) => v + sq(y - y0), 0),
    sse = res.reduce((v, x) => v + x * x, 0);
  need([m, b, tot, sse].every(Number.isFinite), "数值过大或过小，请调整量纲后重试。");
  return {
    m,
    b,
    pred,
    res,
    sse,
    r2: tot > 0 ? 1 - sse / tot : null,
    rmse: Math.sqrt(sse / xs.length),
  };
}
export function checkRows(rows, cols, min = 3, strict = true) {
  need(Array.isArray(rows) && rows.length >= min, "请至少填写 " + min + " 行完整数据。");
  for (const [i, r] of rows.entries()) {
    need(r.length === cols.length, "第 " + (i + 1) + " 行的列数不符。");
    r.forEach((v, k) =>
      need(
        Number.isFinite(v) && Math.abs(v) <= 1e12,
        "请检查第 " + (i + 1) + " 行「" + cols[k] + "」，填入不含单位的数字。",
      ),
    );
    if (i && strict)
      need(
        r[0] > rows[i - 1][0],
        "第 " + (i + 1) + " 行的「" + cols[0] + "」应比上一行大，不要重复或倒排。",
      );
  }
}
export const slider = (key, label, lo, hi, step, unit = "", hint = "") => ({
  key,
  label,
  lo,
  hi,
  step,
  unit,
  hint,
  type: "slider",
});
export const field = (key, label, lo, hi, unit = "", hint = "", step = "any") => ({
  key,
  label,
  lo,
  hi,
  unit,
  hint,
  type: "number",
  step,
});
export const choose = (key, label, options, hint = "") => ({
  key,
  label,
  options,
  hint,
  type: "choice",
});
export const tick = (key, label, hint = "") => ({ key, label, hint, type: "toggle" });
export const seriesName = (s) => [s.name, s.x, s.y].filter(Boolean).join(" ");
export const showEq = (m, b, x = "x") =>
  fmt(m, 6) + " × " + x + (b < 0 ? " − " : " + ") + fmt(Math.abs(b), 6);
export const rowLabel = (i) => String(i + 1).padStart(2, "0");
export const palette = ["#11685c", "#c65b32", "#5071b3", "#975488", "#99752a", "#524f40"];
export const tableHTML = (head, rows, limit = 80) =>
  `<div class="scrollTable" tabindex="0"><table><thead><tr>${head
    .map((h) => "<th>" + esc(h) + "</th>")
    .join("")}</tr></thead><tbody>${rows
    .slice(0, limit)
    .map((r) => "<tr>" + r.map((v) => "<td>" + esc(fmt(v, 6)) + "</td>").join("") + "</tr>")
    .join("")}</tbody></table></div>${
    rows.length > limit
      ? '<p class="hint">预览前 ' + limit + " 行，下载表格可查看全部 " + rows.length + " 行。</p>"
      : ""
  }`;
export const valueOf = (v, u) => (v == null ? "—" : fmt(v) + (u ? " " + u : ""));
export const safeFilename = (s) => neat(s, 70).replace(/[\\/:*?"<>|]/g, "_");
export function makeText(data, title) {
  const parts = [
    title,
    data.subtitle || "",
    data.insight || "",
    ...data.metrics.map(([label, x, unit]) => label + "　" + valueOf(x, unit)),
    ...(data.steps || []).map(([name, exp, why], i) =>
      [i + 1 + ". " + name, exp, why].filter(Boolean).join("\n"),
    ),
    ...(data.warnings || []),
  ];
  return parts.filter(Boolean).join("\n\n");
}
