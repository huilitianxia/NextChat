export const MAX_FILE = 32 * 1024 * 1024;
export class DrawingError extends Error {}
export const clean = (s, n = 128) =>
  String(s ?? "")
    .slice(0, n)
    .replace(
      /[\u0000-\u001f\u007f\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g,
      " ",
    )
    .replace(/\s+/g, " ")
    .trim();
export const num = (x) => Number(x.toFixed(3)).toString();
export const range = () => [Infinity, Infinity, -Infinity, -Infinity];
export function add(b, x, y) {
  b[0] = Math.min(b[0], x);
  b[1] = Math.min(b[1], y);
  b[2] = Math.max(b[2], x);
  b[3] = Math.max(b[3], y);
}
export function bounds(d, visible) {
  const b = range();
  for (const p of d.paths) {
    if (!visible.has(p.l) || p.parent?.some((i) => !visible.has(i))) continue;
    const q = p.ext;
    add(b, q[0], q[1]);
    add(b, q[2], q[3]);
  }
  return b.every(Number.isFinite) ? b : null;
}
export const defaults = (d) =>
  new Set(d.layers.flatMap((l, i) => (l.hidden ? [] : [i])));
