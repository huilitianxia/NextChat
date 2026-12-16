import { $, button, esc, need, fmt, number } from "./base.js";
import { solar, clockLabel } from "./sun-math.js";

export function probeTimes(p) {
  return Array.from({ length: 17 }, (_, i) => solar(p, 8 + i / 2));
}
const count = (series) => series.filter((v) => v === 1).length;
const description = (state) => ["直射", "遮挡"][state] || "未估算";
export function probeSummary(series) {
  if (!series?.length) return "";
  const n = series[0].filter((q) => q !== -1).length;
  return n
    ? `08:00 至 16:00 每半小时取样。${n} 次有效采样中，A 点有 ${count(
        series[0],
      )} 次被遮挡，B 点有 ${count(series[1])} 次。`
    : "选定时段没有可估算的太阳位置。";
}
export function probeOutput(frame, unit, spots) {
  if (!spots?.length || !frame?.series?.length) return null;
  const { series } = frame;
  const head = ["北京时间", "A 点", "B 点"];
  const rows = series[0].map((v, i) => [
    clockLabel(8 + i / 2),
    description(v),
    description(series[1][i]),
  ]);
  const summary = probeSummary(series);
  const strips = series
    .map(
      (samples, index) =>
        `<div class="sunRow"><b>${index ? "B" : "A"}</b>${samples
          .map(
            (v, i) =>
              `<button data-act="timeSlot" data-h="${8 + i / 2}" data-value="${v}" aria-pressed="${
                frame.hour === 8 + i / 2
              }" title="${rows[i][0]} · ${description(v)}" aria-label="${index ? "B" : "A"} 点 ${
                rows[i][0]
              } ${description(v)}"></button>`,
          )
          .join("")}</div>`,
    )
    .join("");
  const view = `<div class="probeReport">
   <div class="probeScale"><b>点色块切换时刻</b><span class="pass">直射</span><span class="cast">遮挡</span><span class="na">未估算</span></div>
   ${strips}<div class="probeTimes"><span>08:00</span><span>10:00</span><span>12:00</span><span>14:00</span><span>16:00</span></div>
   <p>${esc(summary)} 采样次数不能直接当成日照时长。</p>
 </div>`;
  return {
    view,
    summary,
    tables: [
      {
        name: "测点位置",
        head: ["测点", "X (" + unit + ")", "Y (" + unit + ")", "Z (" + unit + ")"],
        rows: spots.map(([x, y], i) => [i ? "B" : "A", x, y, frame.plane]),
      },
      { name: "半小时遮挡", head, rows },
    ],
  };
}
export function pixelAt(frame, [x, y]) {
  return [((x - frame.minX) * frame.scale) / frame.w, ((frame.maxY - y) * frame.scale) / frame.h];
}
export function locationAt(frame, [x, y]) {
  return [frame.minX + (x * frame.w) / frame.scale, frame.maxY - (y * frame.h) / frame.scale];
}
export function chooseSpots(ctx) {
  const s = ctx.session,
    frame = ctx.result?.display;
  need(frame, "请稍等日影图画好。");
  let next = 0;
  const choices = (s.spots || []).map((a) => a.slice());
  ctx.modal(
    "spatialPoints",
    "比较两个位置的遮挡",
    `<p>在水平面上依次点 A、B 两个位置。建议放在室外可达的地方，避开墙体和柱子。也可以按模型单位 ${esc(
      ctx.result.unit,
    )} 填写 X、Y。</p>
 <div id="probeLayer"><img id="probeImage" alt="当前平面，可点击设置测点" draggable="false" src="${
   frame.src
 }"><div id="probePins"></div></div>
 <div class="spotInputs">${[0, 1]
   .map(
     (i) => `<div>${button(
       "placeProbe",
       i ? "B" : "A",
       "outline",
       "",
       `id="pickSpot${i}" data-i="${i}"`,
     )}
    <label>X<input inputmode="decimal" data-coordinate="${i}" data-axis="0" aria-label="${
      i ? "B" : "A"
    } 点 X"></label>
    <label>Y<input inputmode="decimal" data-coordinate="${i}" data-axis="1" aria-label="${
      i ? "B" : "A"
    } 点 Y"></label></div>`,
   )
   .join("")}</div>
 <p id="probeHint" role="status" class="hint"></p>
 <div class="dlgFoot">${
   button("close", "取消", "quiet") +
   (s.spots?.length ? button("clearSpots", "清除两点", "outline", "trash") : "") +
   button("acceptSpots", "对照 17 个时刻", "primary", "check")
 }</div>`,
    "roomy",
  );
  const inputs = Array.from($("dialog").querySelectorAll("[data-coordinate]"));
  function draw(write) {
    let html = "";
    for (let i = 0; i < 2; i++) {
      $("pickSpot" + i).setAttribute("aria-pressed", String(i === next));
      if (write && choices[i])
        for (let j = 0; j < 2; j++) inputs[i * 2 + j].value = fmt(choices[i][j], 12);
      if (choices[i]?.every(Number.isFinite)) {
        const [x, y] = pixelAt(frame, choices[i]);
        if (x >= 0 && x <= 1 && y >= 0 && y <= 1)
          html += `<span style="left:${x * 100}%;top:${y * 100}%">${i ? "B" : "A"}</span>`;
      }
    }
    $("probePins").innerHTML = html;
    $("probeHint").textContent = `下一次点图会设置 ${
      next ? "B" : "A"
    } 点。只比较本页选择的模型和基准面。`;
  }
  inputs.forEach(
    (el) =>
      (el.oninput = () => {
        const i = +el.dataset.coordinate;
        choices[i] = [number(inputs[i * 2].value), number(inputs[i * 2 + 1].value)];
        next = i;
        draw(false);
      }),
  );
  $("probeLayer").onclick = (e) => {
    const rect = $("probeImage").getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    choices[next] = locationAt(frame, [
      (e.clientX - rect.left) / rect.width,
      (e.clientY - rect.top) / rect.height,
    ]);
    next = 1 - next;
    draw(true);
  };
  function set(spots) {
    s.spots = spots;
    s.failed = null;
    ctx.close();
    ctx.change();
    ctx.update(true);
    ctx.focusTo("figure");
  }
  ctx.setHandler((k, b) => {
    if (k === "placeProbe") {
      next = +b.dataset.i;
      draw(false);
    }
    if (k === "clearSpots") return set([]);
    if (k === "acceptSpots") {
      const raw = [0, 1].map((i) => [number(inputs[i * 2].value), number(inputs[i * 2 + 1].value)]);
      need(
        raw.every((pair) => pair.every(Number.isFinite)),
        "先在图上点两个位置，或填好 A 和 B 的坐标。",
      );
      for (const pair of raw) {
        const [x, y] = pixelAt(frame, pair);
        need(
          [x, y].every((v) => v >= -1e-7 && v <= 1 + 1e-7),
          "有测点超出当前图面。请检查坐标和模型单位。",
        );
      }
      need(
        Math.hypot(raw[0][0] - raw[1][0], raw[0][1] - raw[1][1]) * frame.scale > 1,
        "两个测点太近，请分开一些。",
      );
      set(raw);
    }
  });
  draw(true);
}
