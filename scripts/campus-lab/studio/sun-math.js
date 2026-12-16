// Ordinary-year approximation from NOAA General Solar Position Calculations.
// Longitude is positive east. Times are on a UTC+8 clock, not local solar time.
import { need } from "./base.js";
const rad = Math.PI / 180;
export const dates = [
  ["spring", "3 月 21 日", 80],
  ["summer", "6 月 21 日", 172],
  ["autumn", "9 月 23 日", 266],
  ["winter", "12 月 22 日", 356],
];
export const slots = [9, 12, 15];
const wrap = (n) => ((n % 360) + 360) % 360;
const two = (n) => String(n).padStart(2, "0");
export function clockLabel(h) {
  const t = Math.round(h * 60);
  return two(Math.floor(t / 60)) + ":" + two(t % 60);
}
export function solar(p, h = p.hour) {
  const day = dates.find((row) => row[0] === p.day);
  need(day && [p.north, p.lat, p.lon, h].every(Number.isFinite), "请先核对场地、日期和时刻。");
  const gamma = ((2 * Math.PI) / 365) * (day[2] - 1 + (h - 12) / 24);
  const C = Math.cos,
    S = Math.sin;
  const e =
    229.18 *
    (0.000075 +
      0.001868 * C(gamma) -
      0.032077 * S(gamma) -
      0.014615 * C(2 * gamma) -
      0.040849 * S(2 * gamma));
  const d =
    0.006918 -
    0.399912 * C(gamma) +
    0.070257 * S(gamma) -
    0.006758 * C(2 * gamma) +
    0.000907 * S(2 * gamma) -
    0.002697 * C(3 * gamma) +
    0.00148 * S(3 * gamma);
  const H = ((60 * h + e + 4 * p.lon - 480) / 4 - 180) * rad;
  const lat = p.lat * rad;
  const east = -C(d) * S(H),
    north = C(lat) * S(d) - S(lat) * C(d) * C(H);
  const up = S(lat) * S(d) + C(lat) * C(d) * C(H);
  const altitude = Math.asin(Math.max(-1, Math.min(1, up))) / rad;
  const azimuth = Math.hypot(east, north) < 1e-8 ? null : wrap(Math.atan2(east, north) / rad);
  const a = p.north * rad;
  const alongX = east * C(a) + north * S(a),
    alongY = north * C(a) - east * S(a);
  const active = altitude >= 4;
  const dx = active ? -alongX / up : 0,
    dy = active ? -alongY / up : 0;
  return {
    hour: h,
    time: clockLabel(h),
    date: day[1],
    altitude,
    azimuth,
    active,
    dx,
    dy,
    dir: azimuth === null ? null : wrap(azimuth + p.north),
    reason: active ? "" : altitude <= 0 ? "太阳在地平线以下" : "太阳高度不足 4°，暂不估算",
  };
}
export const unitLength = (u) =>
  ({ mm: 0.001, cm: 0.01, m: 1, km: 1000, ft: 0.3048, in: 0.0254, yd: 0.9144 })[u] || null;
export function frameKey(s) {
  const p = s.p;
  return JSON.stringify([
    s.hidden,
    s.spots,
    p.day,
    p.lat,
    p.lon,
    p.north,
    p.plane,
    slots.includes(p.hour) ? "compare" : p.hour,
  ]);
}
