// The small diagrams in the file shelf use the lessons' own values and colours.
const fmt = (n) => Number(n.toFixed(2));
const line = (x, y, u, v, colour = "currentColor", w = 2) =>
  `<path d="M${x} ${y}L${u} ${v}" fill="none" stroke="${colour}" stroke-width="${w}"/>`;
const path = (d, ink = "currentColor", width = 2, fill = "none") =>
  `<path d="${d}" stroke="${ink}" stroke-width="${width}" fill="${fill}"/>`;
const dot = (x, y, r, c) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`;
const txt = (x, y, t, size = 14, c = "currentColor") =>
  `<text x="${x}" y="${y}" text-anchor="middle" font-size="${size}" font-weight="600" font-family="Segoe UI, Arial, sans-serif" fill="${c}">${t}</text>`;
const rect = (x, y, w, h, rad, c) =>
  `<rect x="${x}" y="${y}" rx="${rad}" width="${w}" height="${h}" fill="${c}"/>`;
const repeat = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join("");
const points = (n, f) => "M" + Array.from({ length: n }, (_, i) => f(i).map(fmt).join(" ")).join("L");
const tan = "#BF6337",
  white = "#FFFFFB",
  teal = "#196657",
  blue = "#396890";
function chart(type, data, step) {
  const graph =
    line(77, 35, 77, 168) +
    line(77, 168, 389, 168) +
    repeat(3, (i) => path("M77 " + (136 - i * 32) + "h308", "#70898450", 1)) +
    repeat(5, (i) => line(77 + 61 * i, 168, 77 + 61 * i, 173));
  if (type === "curve") {
    const pt = (i) => [77 + data.rows[i][0] * 24.5, 167 - data.rows[i][1] * 15.4];
    return (
      graph +
      path(points(3, (i) => pt(i + 2)) + "V167H101Z", "none", 0, "#E6AD6CA6") +
      path(points(data.rows.length, pt), teal, 3.4) +
      line(126, 44, 126, 167, tan, 1.35) +
      repeat(
        data.rows.length,
        (i) =>
          dot(...pt(i), i === 3 ? 8 : 5, white) +
          dot(...pt(i), i === 3 ? 6 : 3.4, i === 3 ? tan : teal),
      ) +
      rect(137, 28, 57, 25, 8, white) +
      txt(165, 45, "2 h", 15, tan)
    );
  }
  if (type === "step") {
    const curve = (z) => points(181, (n) => [77 + 1.68 * n, 168 - 90 * step(n / 53, z, 4, 1)]);
    return (
      graph +
      path("M77 168V78H380", tan, 2) +
      path(curve(0.2), blue, 3.1) +
      path(curve(0.75), teal, 3.2) +
      dot(148, 30, 5, blue)
    );
  }
  return (
    graph +
    path("M90 142L370 42", teal, 2.8) +
    [0, -5, 4, -4, -9, 7, 3, -6, 5]
      .map((err, i) => {
        const x = 90 + i * 35,
          y = 142 - i * 12.5;
        return (
          line(x, y, x, y + err * 1.9, tan, 2) +
          dot(x, y + err * 1.9, 6, white) +
          dot(x, y + err * 1.9, 4.2, tan)
        );
      })
      .join("") +
    txt(323, 136, "y = ax + b", 18, teal)
  );
}
function inner(key, data) {
  if (key === "circuit")
    return (
      path(
        "M92 79V54H151L158 44L169 64L180 44L191 64L202 44L213 64L219 54H357M279 54V91M256 91H302M256 105H302M279 105V146H92V120M178 146V158M164 158h28m-23 7h18m-12 7h6",
        blue,
        3.8,
      ) +
      path("M72 99a20 20 0 1 0 40 0a20 20 0 1 0 -40 0", blue, 3.4, white) +
      path("M79 99q6-16 13 0t13 0", tan, 2.7) +
      dot(279, 54, 5, blue) +
      dot(357, 54, 6, tan) +
      txt(185, 33, "1 kΩ", 16, blue) +
      txt(337, 103, "100 nF", 15, blue) +
      txt(357, 39, "OUT", 13, tan) +
      path("M320 150q10-29 20 0t20 0t20 0t20 0", tan, 2.4)
    );
  if (key === "molecule") {
    const half = (104.5 * Math.PI) / 360;
    const left = fmt(230 - 100 * Math.sin(half));
    const right = fmt(230 + 100 * Math.sin(half));
    const top = fmt(120 - 100 * Math.cos(half));
    const ball = (x, y, r, hue, name) =>
      dot(x + 4, y + 6, r, "#18483620") +
      dot(x, y, r, hue) +
      dot(x - r * 0.26, y - r * 0.33, r * 0.23, "#ffffff47") +
      txt(x, y + 6, name, 19, hue === white ? teal : white);
    return (
      line(230, 120, left, top, "#74A194", 12) +
      line(230, 120, right, top, "#74A194", 12) +
      path("M181 82.04A62 62 0 0 1 279 82.04", "#347769", 2) +
      txt(230, 41, "104.5°", 18) +
      ball(230, 120, 39, tan, "O") +
      ball(left, top, 24, white, "H") +
      ball(right, top, 24, white, "H") +
      path("M120 96q-70 63 90 67m-13-6 13 6-16 5", "#72A999", 2)
    );
  }
  if (key === "logic") {
    return (
      rect(54, 36, 351, 137, 11, "#183B45") +
      repeat(9, (i) => line(101 + 36 * i, 48, 101 + 36 * i, 160, "#ffffff31", 1)) +
      rect(208, 46, 36, 115, 3, "#f3b56624") +
      ["00001111", "00110011", "01010101", "00010111"]
        .map((row, r) => {
          const y = 68 + r * 27;
          return (
            txt(77, y - 4, "ABCY"[r], 14, "#E4F1EC") +
            path(
              "M101 " + y + [...row].map((x) => "V" + (y - 14 * Number(x)) + "h36").join(""),
              r === 3 ? "#FFC281" : "#94DAC4",
              2.55,
            )
          );
        })
        .join("") +
      line(226, 42, 226, 166, "#F4BE80", 1.6)
    );
  }
  if (key === "slide") {
    return (
      rect(109, 38, 256, 132, 7, "#B9CDBF") +
      rect(101, 30, 256, 132, 7, white) +
      rect(101, 30, 256, 16, 5, teal) +
      path("M121 87h53v41h53V83h43", blue, 3) +
      path("M228 87V63H277v34h55", tan, 3) +
      [
        [140, 86],
        [194, 128],
        [252, 64],
        [308, 97],
      ]
        .map(
          ([x, y], i) =>
            dot(x, y, 17, i < 2 ? "#DBEAF6" : "#FAE4CE") +
            txt(x, y + 6, i + 1, 17, i < 2 ? blue : tan),
        )
        .join("") +
      rect(167, 151, 122, 4, 2, "#DEEBE3")
    );
  }
  return chart(key, data.curve, data.step);
}
module.exports = (key, data) =>
  `<svg aria-hidden="true" viewBox="0 0 460 200" fill="none" stroke-linejoin="round" stroke-linecap="round">${inner(
    key,
    data,
  )}</svg>`;
