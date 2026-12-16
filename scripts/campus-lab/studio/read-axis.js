import { need, number } from "./base.js";

const diff = (a, b) => [a[0] - b[0], a[1] - b[1]];
const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
const length = (a) => Math.hypot(...a);

// Only affine charts. The X and Y ticks can have different starting positions.
// Project onto each tick line parallel to the other axis (also valid for rotated scans).
export function calibrate(ticks, entries, logs = [false, false]) {
  const valid = (p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite);
  need(
    ticks.length === 4 && [0, 1, 2, 3].every((i) => valid(ticks[i])),
    "两条轴各点两个刻度，四个标记齐了才能取点。",
  );
  const v = entries.map(number);
  need(
    v.length === 4 && [0, 1, 2, 3].every((i) => Number.isFinite(v[i]) && Math.abs(v[i]) <= 1e12),
    "把四个刻度旁边的数字填完整。只填数字，不写单位。",
  );
  for (const i of [0, 2]) {
    const line = i === 0 ? "横轴" : "纵轴";
    need(v[i] !== v[i + 1], line + "的两个刻度值不能相同。");
    if (logs[i / 2]) need(v[i] > 0 && v[i + 1] > 0, line + "选了对数刻度，两个数都要大于零。");
  }
  const [a, b, c, d] = ticks,
    u = diff(b, a),
    w = diff(d, c),
    det = cross(u, w);
  need(length(u) >= 18 && length(w) >= 18, "同一条轴的两个标记太近。请选相距更远的刻度。");
  need(
    Math.abs(det) > length(u) * length(w) * 0.84,
    "两组刻度方向太接近。X1、X2 要在横轴上，Y1、Y2 要在纵轴上。",
  );
  const value = (t, i) => {
    if (Math.abs(t) < 1e-10) return v[i];
    if (Math.abs(t - 1) < 1e-10) return v[i + 1];
    const from = v[i],
      to = v[i + 1];
    const raw = logs[i / 2]
      ? Math.exp(Math.log(from) * (1 - t) + Math.log(to) * t)
      : from + (to - from) * t;
    need(
      Number.isFinite(raw) && Math.abs(raw) <= 1e12 && (!logs[i / 2] || raw > 0),
      "读数超出了范围，请核对坐标轴和刻度。",
    );
    return raw;
  };
  return (p) => {
    need(valid(p), "请在图上选择一个有效位置。");
    const tx = cross(diff(p, a), w) / det,
      ty = cross(u, diff(p, c)) / det;
    const outside = [tx, ty].some((t) => t < -1e-6 || t > 1.000001);
    return { values: [value(tx, 0), value(ty, 2)], outside };
  };
}

export const canTrace = (d) =>
  ["plot", "rate", "vapor", "pipe", "peak", "standard", "curve", "release"].includes(d.id);
export const estimated = (origin) => origin === "estimated" || origin === "estimatedDemo";
export const estimateNote =
  "图上估读仅供课堂练习，点位和刻度会带来误差。请标注图源，正式计算优先使用原表。";
