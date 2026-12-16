import { $, button, bound, fmt, need } from "./base.js";
import { tickNames } from "./point-surface.js";

// Arrow controls scale the original chart coordinates, not the shrunken phone preview.
export function adjustPoints({ show, picture, coordinates, read, save, back }) {
  const options = coordinates.flatMap((p, i) => (p ? [i] : []));
  need(options.length, read ? "请先点一个数据点。" : "请先标出一个刻度。");
  const local = coordinates.map((p) => p?.slice() || null);
  const arrow = (label, key, name) =>
    button("movePoint", label, "outline", "", `data-dir="${key}" aria-label="${name}一个像素"`);
  const directions = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };
  const picker = options
    .map(
      (i) =>
        `<option value="${i}">${read ? "第 " + (i + 1) + " 个点" : tickNames[i] + " 刻度"}</option>`,
    )
    .join("");
  show(
    "放大微调",
    `<div class="pointAdjust">
    <label>微调位置<select id="adjustWhich">${picker}</select></label>
    <div class="magnify">
     <canvas id="adjustZoom" width="420" height="420" aria-label="当前选点的放大图，橙色十字为本次选点"></canvas>
     <div class="adjustArrows">
      ${
        arrow("↑", "up", "向上") +
        arrow("←", "left", "向左") +
        button("zeroMove", "还原", "quiet") +
        arrow("→", "right", "向右") +
        arrow("↓", "down", "向下")
      }
     </div>
    </div>
    <b id="adjustValue" role="status"></b>
    <p class="hint">橙色十字是选点中心。按箭头移动一个像素，换个点还能继续调。确认后按新位置重新估读。</p>
   </div>
   <div class="dlgFoot">${
     button("discardMove", "保留原样", "quiet", "back") +
     button("finishMove", "应用微调", "primary", "check")
   }</div>`,
    "adjustDialog",
  );
  const select = $("adjustWhich");
  select.value = String(options.at(-1));
  const g = $("adjustZoom").getContext("2d");
  function draw() {
    const i = Number(select.value);
    const [x, y] = local[i];
    const z = 10;
    g.fillStyle = "#eaece7";
    g.fillRect(0, 0, 420, 420);
    g.imageSmoothingEnabled = false;
    g.drawImage(picture, 210 - x * z, 210 - y * z, picture.width * z, picture.height * z);
    g.beginPath();
    for (const [dx, dy] of Object.values(directions)) {
      g.moveTo(210 + dx * 8, 210 + dy * 8);
      g.lineTo(210 + dx * 155, 210 + dy * 155);
    }
    g.lineWidth = 7;
    g.strokeStyle = "white";
    g.stroke();
    g.lineWidth = 3;
    g.strokeStyle = "#c45a25";
    g.stroke();
    g.fillStyle = "#ae4626";
    g.beginPath();
    g.arc(210, 210, 1.6, 0, Math.PI * 2);
    g.fill();
    if (read) {
      try {
        const [a, b] = read([x, y]).values;
        $("adjustValue").textContent = `X ≈ ${fmt(a, 5)}　　Y ≈ ${fmt(b, 5)}`;
      } catch {
        $("adjustValue").textContent = "选点超出范围，请换个位置。";
      }
    } else {
      const dx = Math.round(x - coordinates[i][0]),
        dy = Math.round(y - coordinates[i][1]);
      $("adjustValue").textContent = `${tickNames[i]}　水平 ${dx}　竖直 ${dy} 像素`;
    }
  }
  select.onchange = draw;
  draw();
  return (k, el) => {
    const n = Number(select.value);
    if (k === "discardMove") return back();
    if (k === "finishMove") return save(local);
    if (k === "zeroMove") {
      local[n] = coordinates[n].slice();
      draw();
    }
    if (k === "movePoint") {
      const [dx, dy] = directions[el.dataset.dir];
      const [x, y] = local[n];
      local[n] = [bound(x + dx, 0, picture.width), bound(y + dy, 0, picture.height)];
      draw();
    }
  };
}
