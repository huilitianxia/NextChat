// Original line art keeps the landing page readable without any images or vendor code.
const plot = (a, b, f, n = 65) =>
  Array.from({ length: n }, (_, i) => {
    const x = a + ((b - a) * i) / (n - 1);
    return x.toFixed(2) + " " + f(x).toFixed(2);
  }).join("L");
const line = (d, stroke = "currentColor", w = 2, fill = "none", extra = "") =>
  `<path d="${d}" stroke="${stroke}" stroke-width="${w}" fill="${fill}" stroke-linecap="round" stroke-linejoin="round" ${extra}/>`;
const dot = (x, y, r, c) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`;
const s = "#be6735",
  paper = "#fffefa",
  gray = "#b3c7bb";
function chem() {
  const data = [
    [57, 65, 15],
    [91, 41, 19],
    [126, 62, 13],
    [95, 91, 11],
    [132, 25, 8],
    [156, 76, 8],
  ];
  return (
    line("M17 92h35m105-70h21M24 86h12m121-58h12", gray, 1.2) +
    line("M57 65L91 41 126 62 95 91 57 65M91 41L132 25M126 62L156 76", "currentColor", 4.2) +
    data
      .map(
        ([x, y, r], i) =>
          dot(x + 3, y + 4, r + 1, "#15352913") +
          dot(x, y, r, i === 1 || i === 5 ? s : i === 3 ? paper : "currentColor") +
          dot(x - r * 0.27, y - r * 0.29, r * 0.29, "#ffffff70"),
      )
      .join("") +
    line(
      "M31 56Q39 12 83 16 M151 51 Q164 32 145 14",
      "currentColor",
      1,
      "none",
      'stroke-dasharray="3 4"',
    )
  );
}
function pharm() {
  const v = (x) => 95 - 114 * (1 - Math.exp(-0.065 * (x - 29))) * Math.exp(-0.018 * (x - 29));
  return (
    line("M29 17V95H173", "currentColor", 1.4) +
    line("M29 95L" + plot(29, 170, v) + "V95Z", "none", 0, "#7ab2bb47") +
    line("M72 95V" + v(72) + "L95 " + v(95) + "V95Z", s, 1.4, "#ce73384d") +
    line("M" + plot(29, 170, v), "currentColor", 2.5) +
    [29, 39, 51, 63, 72, 95, 118, 143, 169]
      .map((x) => dot(x, v(x), 4, paper) + dot(x, v(x), 2.75, s))
      .join("") +
    '<g transform="rotate(-38 149 30)">' +
    line("M132 21h34a10 10 0 0 1 0 20h-34a10 10 0 0 1 0-20Z", "currentColor", 1.6, paper) +
    line("M149 21h17a10 10 0 0 1 0 20h-17Z", "currentColor", 1.6, "currentColor") +
    "</g>"
  );
}
function power() {
  const y = (x, n) => 54 + 24 * Math.sin((x - 22) * 0.084 + n);
  let a = line("M24 14h151v85H24z", "currentColor", 1.6, paper);
  for (let j = 1; j <= 6; j++) a += line("M" + (23 + j * 22) + " 15v83", "#e4e9ed", 1);
  for (let j = 1; j <= 4; j++) a += line("M25 " + (15 + j * 16.5) + "h149", "#e4e9ed", 1);
  return (
    a +
    line("M" + plot(28, 171, (x) => y(x, 0)), "currentColor", 2.4) +
    line("M" + plot(28, 171, (x) => y(x, -1) * 0.7 + 17), s, 2.2) +
    line("M72 103h56", "currentColor", 2)
  );
}
function space() {
  let a = line("M22 76l73-34 83 26-73 35Z", "currentColor", 1, "#fffdf9");
  for (let i = 0; i < 5; i++) {
    const x = 34 + 17 * i,
      y = 68 - i * 7;
    a += line("M" + x + " " + y + "v-30l60 20v32", "currentColor", 3);
  }
  for (let i = 0; i < 13; i++) {
    const x = 22 + i * 6.1,
      y = 36 - i * 2.25 - 6 * Math.sin((Math.PI * i) / 12);
    a += line("M" + x + " " + y + "l80 25", i % 2 ? "currentColor" : s, 3.6);
  }
  return a + line("M110 96l60-28m-48 30 48-22", s, 1.4);
}
function clinic() {
  return (
    line(
      "M50 16h76q9 0 9 9v32q0 9-9 9h-27L79 81l1-15H50q-9 0-9-9V25q0-9 9-9Z",
      "currentColor",
      1.9,
      paper,
    ) +
    line("M57 43h16l7-14 10 26 8-12h19", s, 2.8) +
    line("M83 84h29l16 13V84h22q9 0 9-9V49q0-9-9-9h-7", "currentColor", 2.4) +
    [29, 38, 47].map((x, i) => dot(x, 91, 2.3, i ? s : "currentColor")).join("")
  );
}
const tiles = [
  [
    "chem",
    "rate",
    "化学与化工",
    "反应级数、蒸气压、流动阻力与换热。",
    chem,
    "#136754",
    "#e0efe4",
    "plot",
    "两列数据作图",
  ],
  [
    "pharm",
    "curve",
    "药学",
    "找峰值、算曲线下面积，翻卡复习药理。",
    pharm,
    "#286979",
    "#deedf0",
    "standard",
    "反算未知浓度",
  ],
  [
    "power",
    "syslab",
    "电气工程",
    "MWORKS、Quartus 和 Multisim 仿真练习。",
    power,
    "#385d8c",
    "#e4ebf6",
    "logic",
    "做一张真值表",
  ],
  [
    "space",
    "sound",
    "建筑设计",
    "听教室混响，导入 3DM 看剖面和日影。",
    space,
    "#92572f",
    "#f3e7d9",
    "board",
    "排一页展板",
  ],
  [
    "clinic",
    "consult",
    "临床医学",
    "模拟问诊，和同学对练，再做口头汇报。",
    clinic,
    "#355f7b",
    "#e1ebed",
    "slide",
    "标注与识图",
  ],
];
module.exports = () =>
  tiles
    .map(
      ([
        key,
        id,
        title,
        note,
        art,
        ink,
        bg,
        task,
        label,
      ]) => `<article class="subject" style="--hue:${ink};--wash:${bg}">
 <a class="mainTask" href="@@studio#${key}/${id}"><div class="subjectArt"><svg aria-hidden="true" viewBox="0 0 200 115">${art()}</svg></div>
 <div class="desc"><h2>${title} @@arrow</h2><p>${note}</p></div></a>
 <a class="smallTask" href="@@studio#${key}/${task}">${label} <span>↗</span></a></article>`,
    )
    .join("\n");
