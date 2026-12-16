import { need } from "./base.js";
import { txt, rect, line, svg, dot, pathLine } from "./charts.js";
import { roomView } from "./classroom.js";

const ink = "#273333";
export const media = { A1: [841, 594], A2: [594, 420], A3: [420, 297] };
export const colors = {
  sage: ["#125c53", "#c27742", "#f4f5ef"],
  soil: ["#8b492f", "#526c65", "#f7f2ea"],
  ink: ["#1b3653", "#9d5c39", "#f2f4f7"],
};
function diagram(plan, section, accent) {
  const { L, W, H, boxes, listener, source } = plan;
  const k = Math.min(388 / (L + 0.5), 177 / ((section ? H : W) + 0.35)),
    u = 222 - (L * k) / 2,
    v = 112 + ((section ? H : -W) * k) / 2;
  const locate = ([x, y, z]) => [u + x * k, v + k * (section ? -z : y)];
  const frame = (x) => {
    const [a, b] = locate(x.lo),
      [c, d] = locate(x.hi),
      t = x.layer === 3 ? accent : x.layer < 3 ? "#475f59" : x.layer === 4 ? "#ce9a62" : "#6f8882";
    return rect(
      a,
      Math.min(b, d),
      c - a,
      Math.abs(d - b),
      t,
      0,
      'stroke="' + t + '" stroke-width=".55"',
    );
  };
  let data = rect(0, 0, 448, 240, "#f6f5f1");
  if (section) {
    data += boxes
      .filter(
        (x) =>
          ([0, 2, 3, 4, 5].includes(x.layer) && x.lo[1] <= W / 2 + 0.1) ||
          (x.layer === 1 && x.lo[1] === 0),
      )
      .map(frame)
      .join("");
  } else {
    data += boxes
      .filter((x) => [1, 4, 5].includes(x.layer))
      .map(frame)
      .join("");
  }
  for (const [i, v] of [source, listener].entries())
    data += dot(...locate(v), 4.8, i ? accent : "#b55a35", 'stroke="white" stroke-width="1.2"');
  data += pathLine([locate(source), locate(listener)], "#b55a35", 1.4, true);
  data +=
    txt(222, 228, L + " m", 13, ink, "middle", 640) +
    txt(434, 20, (section ? H : W) + " m", 12, ink, "end", 540);
  return svg(448, 240, data, section ? "教室纵向投影" : "教室平面示意");
}
function countWidth(c) {
  return /[^\x00-\x7f]/.test(c) ? 1.01 : /[WM]/.test(c) ? 0.9 : 0.62;
}
function caption(x, y, a, size, w, c = ink, weight = 550) {
  const n = Array.from(a).reduce((k, t) => k + countWidth(t), 0);
  return txt(x, y, a, Math.min(size, w / Math.max(1, n)), c, "start", weight);
}
export function flow(text, cap) {
  const lines = [];
  let cur = "",
    len = 0;
  function push() {
    lines.push(cur.trimEnd());
    len = 0;
    cur = "";
  }
  // Keep decimals, units and clock times intact. Long pasted identifiers may wrap.
  const tokens =
    text.match(
      /[-+]?\d+(?:[.:]\d+)*(?:e[+-]?\d+)?(?:[ \u00a0]?(?:m[m²³]?|cm²?|ft|in|°|%|Hz))?|[a-zA-Z0-9]+|./gsu,
    ) || [];
  for (const part of tokens) {
    if (part === "\n") {
      push();
      continue;
    }
    const w = Array.from(part).reduce((a, ch) => a + countWidth(ch), 0);
    if (cur && w <= cap && len + w > cap) push();
    for (const t of part) {
      if (cur && len + countWidth(t) > cap + 1e-8) push();
      if (!cur && t === " ") continue;
      len += countWidth(t);
      cur += t;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}
function embed(source, x, y, w, h) {
  return source
    .replace(
      "<svg ",
      `<svg x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="xMidYMid meet" `,
    )
    .replace('class="chart"', 'class="insetArt"');
}
export function boardArt(s, room) {
  const { paper, orient, palette, fit } = s.p,
    scheme = colors[palette],
    accent = scheme[0],
    rust = scheme[1];
  const portrait = orient === "portrait";
  const [wmm, hmm] = portrait ? [...media[paper]].reverse() : media[paper];
  const W = portrait ? Math.round((1440 * wmm) / hmm) : 1440,
    H = portrait ? 1440 : Math.round((1440 * hmm) / wmm);
  const pad = 46,
    wide = W - pad * 2,
    L = H - 48;
  const own = s.p.content !== "room",
    text = own ? s.text : room.text;
  let out = rect(0, 0, W, H, scheme[2]) + rect(0, 0, 14, H, accent);
  out += txt(
    pad,
    53,
    (own ? "DESIGN  /  PORTFOLIO" : "ROOM  /  ACOUSTICS") + "       01",
    16,
    accent,
    "start",
    700,
  );
  out += caption(pad, 116, text.title, 50, wide * 0.77, ink, 750);
  out += txt(W - pad, 54, paper + "   /   " + wmm + " × " + hmm + " mm", 16, accent, "end", 620);
  out += txt(W - pad, 112, own ? "设计汇报" : "建筑物理", 22, rust, "end", 680);
  out += line(pad, 143, W - pad, 143, accent, 3);
  const gap = 24,
    Y = 168,
    bot = H - 233,
    w = portrait ? wide : Math.round(wide * 0.624),
    h = portrait ? Math.round((bot - Y) * 0.596) : bot - Y;
  const R = portrait ? pad : pad + w + gap,
    rw = portrait ? (wide - gap) / 2 : wide - w - gap,
    rh = portrait ? bot - Y - h - gap : (h - gap) / 2;
  const grid = [
    [pad, Y, w, h],
    [R, portrait ? Y + h + gap : Y, rw, rh],
    [portrait ? R + rw + gap : R, portrait ? Y + h + gap : Y + rh + gap, rw, rh],
  ];
  const illustrations = own
    ? []
    : [roomView(room.plan), diagram(room.plan, false, accent), diagram(room.plan, true, accent)];
  for (const [i, [x, y, a, b]] of grid.entries()) {
    const v = own && s.images[i],
      edge = b - 42;
    out += rect(x, y, a, edge, "#fff", 2);
    if (v) {
      out += `<svg x="${x}" y="${y}" width="${a}" height="${edge}" viewBox="0 0 ${a} ${edge}" overflow="hidden"><image x="0" y="0" width="${a}" height="${edge}" preserveAspectRatio="xMidYMid ${fit}" href="${v.src}"/></svg>`;
    } else if (own) {
      out +=
        line(x + a * 0.2, y + edge * 0.5, x + a * 0.8, y + edge * 0.5, "#d4ded7", 1) +
        rect(x + a * 0.5 - 76, y + edge * 0.5 - 21, 152, 42, "#f2f5f3", 5) +
        txt(x + a * 0.5, y + edge * 0.5 + 6, "放入图 " + (i + 1), 18, accent, "middle", 530);
    } else out += embed(illustrations[i], x + 4, y + 4, a - 8, edge - 8);
    out +=
      rect(x, y + edge + 8, 46, 30, accent, 2) +
      txt(x + 23, y + edge + 30, "0" + (i + 1), 18, "#fff", "middle", 670);
    out += caption(x + 60, y + edge + 31, text.labels[i], 20, a - 65, ink, 640);
  }
  out += line(pad, bot + 18, W - pad, bot + 18, "#bdc9bd", 1.5);
  const side = portrait ? 245 : 330;
  out += txt(pad, bot + 62, own ? "方案说明" : "声学策略", 26, accent, "start", 730);
  out += caption(pad, bot + 108, text.author || "课堂练习", 18, side - 16, ink, 510);
  const copy = flow(text.note, (wide - side - 10) / 19.2);
  const density = Math.min(19, 110 / Math.max(1, copy.length) / 1.33);
  copy.forEach((r, i) => {
    out += txt(pad + side, bot + 55 + i * density * 1.37, r, density, ink, "start", 470);
  });
  out +=
    line(pad, L - 27, W - pad, L - 27, accent, 1.8) +
    txt(
      pad,
      L + 2,
      own ? "图面示意  /  以图中标注为准" : "500 Hz  /  课堂估算  /  非施工图",
      15,
      accent,
      "start",
      600,
    );
  out += txt(W - pad, L + 2, "01   /   01", 15, accent, "end", 600);
  const graphic = svg(W, H, out, text.title, "exportable poster").replace(
    "<svg ",
    `<svg width="${wmm}mm" height="${hmm}mm" `,
  );
  return { graphic, W, H, wmm, hmm, text, grid, own };
}
// Render the board into a single JPEG at a bounded memory cost. PDF dimensions stay exact.
export async function boardPdf(art) {
  const { W, H, wmm, hmm, graphic } = art,
    t = 72 / 25.4;
  const x = (t * wmm).toFixed(4),
    y = (t * hmm).toFixed(4);
  const source = URL.createObjectURL(new Blob([graphic], { type: "image/svg+xml;charset=utf-8" }));
  let jpeg, w, h;
  try {
    const img = new Image();
    img.src = source;
    await img.decode();
    const k = Math.min(4000 / Math.max(W, H), 3);
    const c = document.createElement("canvas");
    c.width = w = Math.round(W * k);
    c.height = h = Math.round(H * k);
    const ctx = c.getContext("2d");
    need(ctx, "可用内存不足，请改为保存 SVG 展板。");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    jpeg = await new Promise((ok, no) =>
      c.toBlob((b) => (b ? ok(b) : no(Error("图片较大，请改用 SVG。"))), "image/jpeg", 0.94),
    );
    c.width = c.height = 0;
  } finally {
    URL.revokeObjectURL(source);
  }
  const bits = [],
    offsets = [0];
  let n = 0;
  const add = (v) => {
    bits.push(v);
    n += typeof v === "string" ? v.length : v.size;
  };
  const obj = (i, v) => {
    offsets[i] = n;
    add(i + " 0 obj\n" + v + "\nendobj\n");
  };
  add("%PDF-1.4\n");
  obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
  obj(2, "<< /Type /Pages /Count 1 /Kids [3 0 R] >>");
  obj(
    3,
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${x} ${y}] /Resources << /XObject << /Board 4 0 R >> >> /Contents 5 0 R >>`,
  );
  offsets[4] = n;
  add(
    `4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.size} >>\nstream\n`,
  );
  add(jpeg);
  add("\nendstream\nendobj\n");
  const code = `q\n${x} 0 0 ${y} 0 0 cm\n/Board Do\nQ\n`;
  obj(5, `<< /Length ${code.length} >>\nstream\n${code}endstream`);
  const start = n;
  add("xref\n0 6\n0000000000 65535 f \n");
  for (let i = 1; i <= 5; i++) add(String(offsets[i]).padStart(10, "0") + " 00000 n \n");
  add(`trailer\n<< /Root 1 0 R /Size 6 >>\nstartxref\n${start}\n%%EOF\n`);
  return new Blob(bits, { type: "application/pdf" });
}
