import { pixelAt } from "./sun-probes.js";
import { fmt, span } from "./base.js";
import { svg, rect, txt, line, dot, pathLine, polygon } from "./charts.js";
import { solar, unitLength } from "./sun-math.js";

const ink = "#224740",
  teal = "#1e796b",
  gold = "#c5642f",
  muted = "#61746d";
const at = (x, y, theta, r) => [
  x + Math.sin((theta * Math.PI) / 180) * r,
  y - Math.cos((theta * Math.PI) / 180) * r,
];
const seg = (a, b, color, w, dash = false) =>
  line(...a, ...b, color, w, dash ? 'stroke-dasharray="4 5"' : "");
export function units(frame, unit) {
  const m = unitLength(unit);
  return {
    linear: m ? "m" : unit,
    square: m ? "m²" : "模型单位²",
    factor: m || 1,
    length: frame?.offset == null ? null : frame.offset * (m || 1),
    area: frame?.area == null ? null : frame.area * (m || 1) ** 2,
  };
}
function sky(p, frame) {
  const x = 858,
    y = 203,
    r = 88;
  let body = dot(x, y, r, "#f2f3eb");
  for (const altitude of [0, 30, 60]) {
    const rr = r * (1 - altitude / 90);
    body += dot(x, y, rr, "none", `stroke="${altitude ? "#c6d4c7" : "#96ada3"}" stroke-width="1.4"`);
  }
  for (let i = 0; i < 12; i++) {
    body += seg(at(x, y, p.north + i * 30, 0), at(x, y, p.north + i * 30, r), "#c5d5ca", 0.95);
  }
  for (const [i, label] of ["北", "东", "南", "西"].entries()) {
    const [cx, cy] = at(x, y, p.north + i * 90, r + 17);
    body += txt(cx, cy + 6, label, 16, i === 0 ? gold : ink, "middle", 650);
  }
  const where = (s) => at(x, y, s.dir ?? 0, r * (1 - Math.max(s.altitude, 0) / 90));
  const track = span(0, 24, 193)
    .map((t) => solar(p, t))
    .filter((s) => s.altitude >= 0);
  if (track.length > 1) body += pathLine(track.map(where), "#d58c50", 2.4);
  for (const h of [9, 12, 15]) {
    const s = solar(p, h);
    if (s.altitude < 0) continue;
    body += dot(...where(s), 3.6, "#bd7a45", 'stroke="white" stroke-width="1"');
  }
  if (frame.altitude >= 0) {
    const a = where(frame);
    body +=
      seg([x, y], a, gold, 1.8, true) +
      dot(...a, 15, "#d5743c33") +
      dot(...a, 8, gold, 'stroke="white" stroke-width="2"');
  }
  body += txt(x, 339, "圆心为天顶，外圈为地平线", 14, muted, "middle");
  return body;
}
function northArrow(x, y, north) {
  return (
    polygon(
      [at(x, y, north, 23), at(x, y, north + 140, 14), at(x, y, north, 1), at(x, y, north + 220, 14)],
      ink,
    ) + txt(...at(x, y + 4, north, 35), "N", 14, ink, "middle", 730)
  );
}
export function solarSheet(frame, p, unit) {
  const l = 20,
    t = 52,
    w = 700,
    h = 420;
  const m = units(frame, unit);
  let s = rect(0, 0, 1000, 532, "#fafaf4", 15);
  s +=
    txt(22, 32, frame.date + "　" + frame.time, 22, ink, "start", 690) +
    txt(717, 31, "水平面投影　/　UTC+8", 15, muted, "end");
  s += rect(l, t, w, h, "#f5f0e4", 8);
  const cell = 28;
  for (let i = 1; i < 25; i++) s += line(l + i * cell, t, l + i * cell, t + h, "#e7e4d8", 0.94);
  for (let i = 1; i < 15; i++) s += line(l, t + i * cell, l + w, t + i * cell, "#e7e4d8", 0.94);
  s += `<image href="${frame.src}" x="${l}" y="${t}" width="${w}" height="${h}" preserveAspectRatio="none"/>`;
  s += northArrow(68, 99, p.north);
  const target = (((129 / w) * frame.w) / frame.scale) * m.factor;
  const base = 10 ** Math.floor(Math.log10(target));
  const size = ([5, 2, 1].find((n) => n * base <= target) || 1) * base;
  const barWidth = ((size / m.factor) * frame.scale * w) / frame.w;
  s += rect(32, 420, Math.max(119, barWidth + 24), 43, "#fffcf0ee", 6);
  s +=
    txt(45, 439, fmt(size, 4) + " " + m.linear, 15, ink, "start", 650) +
    line(44, 451, 44 + barWidth, 451, ink, 2);
  for (const x of [44, 44 + barWidth]) s += line(x, 446, x, 456, ink, 2);
  s +=
    rect(22, 494, 17, 14, "#35605e", 3) +
    txt(48, 507, "模型俯视轮廓", 16, ink) +
    rect(203, 494, 17, 14, "#65767b", 3) +
    txt(229, 507, "阴影叠合范围", 16, ink);
  s += txt(718, 507, "基准面　Z = " + fmt(frame.plane, 6) + " " + unit, 15, muted, "end");
  for (const [i, point] of (frame.spots || []).entries()) {
    const [a, b] = pixelAt(frame, point),
      cx = l + a * w,
      cy = t + b * h;
    s += dot(cx, cy, 14, i ? "#9b481f" : "#115b50", 'stroke="white" stroke-width="2.5"');
    s += txt(cx, cy + 5, i ? "B" : "A", 15, "#fff", "middle", 700);
  }
  s += line(738, 20, 738, 506, "#dbe3d9", 1.7);
  s += txt(858, 35, "太阳轨迹", 20, ink, "middle", 650);
  s += txt(858, 64, `${fmt(p.lat, 5)}° N　${fmt(p.lon, 6)}° E`, 16, muted, "middle");
  s += sky(p, frame);
  if (!frame.active) {
    s +=
      rect(160, 230, 420, 54, "#fffeefee", 11) + txt(370, 264, frame.reason, 20, ink, "middle", 650);
  }
  const angle = (v) => (v === null ? "—" : fmt(v, 4) + "°");
  for (const [i, [k, v]] of [
    ["太阳高度", angle(frame.altitude)],
    ["太阳方位", angle(frame.azimuth)],
    ["阴影估计", m.area === null ? "—" : fmt(m.area, 4) + " " + m.square],
  ].entries()) {
    const y = 386 + 49 * i;
    s += line(756, y - 29, 972, y - 29, "#dce1d5", 1);
    s += txt(759, y, k, 16, muted) + txt(970, y, v, 17, i === 2 ? teal : ink, "end", 660);
  }
  return svg(1000, 532, s, "日影对照，" + frame.date + " " + frame.time);
}
