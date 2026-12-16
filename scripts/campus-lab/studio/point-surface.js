import { bound, fmt } from "./base.js";
import { canvas } from "./scan.js";

export const tickNames = ["X1", "X2", "Y1", "Y2"];
const green = "#096050",
  orange = "#a94822";

function range(values) {
  const low = Math.min(...values),
    high = Math.max(...values);
  const space = high - low || Math.abs(high) || 1;
  const unit = 10 ** Math.floor(Math.log10(space / 4));
  const first = Math.floor((low - space * 0.08) / unit) * unit;
  const start = low >= 0 ? Math.max(first, 0) : first;
  const stop = start + 4 * Math.ceil((high + space * 0.08 - start) / (4 * unit)) * unit;
  return [start, stop];
}

// Draw the lesson's own coordinates to practice on. Snapping is limited to this demonstration.
export function chartPractice(columns, rows) {
  const graph = canvas(960, 510),
    ctx = graph.getContext("2d");
  const ticks = [
    [116, 428],
    [878, 428],
    [116, 428],
    [116, 60],
  ];
  const subset = rows.filter((r, i) => i === rows.length - 1 || i % Math.ceil(rows.length / 9) === 0);
  const bounds = [...range(subset.map((r) => r[0])), ...range(subset.map((r) => r[1]))];
  const [a, b, c, d] = bounds;
  const xy = ([x, y]) => [116 + (762 * (x - a)) / (b - a), 428 - (368 * (y - c)) / (d - c)];
  const marks = subset.map(xy);
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, 960, 510);
  ctx.strokeStyle = "#dbe5e1";
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  for (let i = 0; i <= 4; i++) {
    const x = 116 + (762 * i) / 4,
      y = 428 - (368 * i) / 4;
    ctx.moveTo(x, 60);
    ctx.lineTo(x, 428);
    ctx.moveTo(116, y);
    ctx.lineTo(878, y);
    ctx.fillStyle = "#355448";
    ctx.font = "24px Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(fmt(a + ((b - a) * i) / 4, 6), x, 461, 154);
    ctx.textAlign = "right";
    ctx.fillText(fmt(c + ((d - c) * i) / 4, 6), 92, y + 7, 84);
  }
  ctx.stroke();
  ctx.strokeStyle = "#455955";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(116, 59);
  ctx.lineTo(116, 428);
  ctx.lineTo(879, 428);
  ctx.stroke();
  ctx.textAlign = "left";
  ctx.font = 'bold 23px "Microsoft YaHei",sans-serif';
  ctx.fillText(columns[1], 113, 34, 600);
  ctx.textAlign = "center";
  ctx.fillText(columns[0], 500, 494, 620);
  ctx.strokeStyle = "#5080a5";
  ctx.lineWidth = 3;
  ctx.beginPath();
  marks.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.stroke();
  for (const [x, y] of marks) {
    ctx.beginPath();
    ctx.arc(x, y, 8, 0, Math.PI * 2);
    ctx.fillStyle = "#2b6089";
    ctx.fill();
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  return { image: graph, bounds: bounds.map((v) => fmt(v, 9)), ticks, marks };
}

export function pointSurface(host, image, get, record, report) {
  const overlay = canvas(1, 1),
    g = overlay.getContext("2d");
  const frame = document.createElement("div");
  frame.className = "pointCanvas";
  image.className = "pointImage";
  overlay.id = "pointMarker";
  overlay.tabIndex = 0;
  overlay.setAttribute(
    "aria-label",
    "在图上按住移动以放大，松开确定。或用方向键移动十字，按回车确认。按住 Shift 可快速移动。",
  );
  frame.append(image, overlay);
  host.replaceChildren(frame);
  let pointer = null,
    active = null,
    keyTarget = [image.width * 0.5, image.height * 0.5];
  let w, h, xScale, yScale;
  const convert = (p) => [p[0] * xScale, p[1] * yScale];
  const line = (p, q, color, size = 1) => {
    g.strokeStyle = color;
    g.lineWidth = size;
    g.beginPath();
    g.moveTo(...p);
    g.lineTo(...q);
    g.stroke();
  };
  function cross(x, y, color) {
    line([x - 14, y], [x + 14, y], "#fff", 3);
    line([x, y - 14], [x, y + 14], "#fff", 3);
    line([x - 14, y], [x + 14, y], color, 1.5);
    line([x, y - 14], [x, y + 14], color, 1.5);
  }
  function ring(x, y, r, color) {
    g.beginPath();
    g.arc(x, y, r, 0, 2 * Math.PI);
    g.lineWidth = 4.5;
    g.strokeStyle = "white";
    g.stroke();
    g.lineWidth = 2.5;
    g.strokeStyle = color;
    g.stroke();
  }
  function badge(x, y, text, color) {
    const a = bound(x, 13, w - 13),
      b = bound(y, 10, h - 10);
    g.fillStyle = color;
    g.fillRect(a - 12, b - 8.5, 24, 17);
    g.fillStyle = "white";
    g.font = "bold 11px Arial, sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(text, a, b + 0.5, 22);
  }
  function paint() {
    const box = overlay.getBoundingClientRect();
    w = box.width;
    h = box.height;
    if (!w || !h) return;
    const density = 2;
    if (overlay.width !== Math.round(w * density) || overlay.height !== Math.round(h * density)) {
      overlay.width = Math.round(w * density);
      overlay.height = Math.round(h * density);
    }
    xScale = w / image.width;
    yScale = h / image.height;
    g.setTransform(density, 0, 0, density, 0, 0);
    g.clearRect(0, 0, w + 1, h + 1);
    const state = get();
    if (state.calibrating) {
      g.setLineDash([5, 4]);
      for (const i of [0, 2])
        if (state.ticks[i] && state.ticks[i + 1])
          line(convert(state.ticks[i]), convert(state.ticks[i + 1]), green, 2);
      g.setLineDash([]);
      state.ticks.forEach((v, i) => {
        if (!v) return;
        const [x, y] = convert(v);
        const color = i === state.index ? orange : green;
        ring(x, y, 5, color);
        badge(x + (i < 2 ? 0 : -19), y + (i < 2 ? 16 : 0), tickNames[i], color);
      });
      if (state.goal) {
        const [x, y] = convert(state.goal);
        ring(x, y, 13, orange);
        cross(x, y, orange);
      }
    }
    state.points.forEach(({ p }, i) => {
      const [x, y] = convert(p);
      ring(x, y, 4, green);
      if (state.points.length <= 12 || i === state.points.length - 1)
        badge(x, y < 35 ? y + 18 : y - 18, String(i + 1), green);
    });
    if (pointer) {
      const [x, y] = convert(pointer);
      g.setLineDash([3, 4]);
      line([0, y], [w, y], "#ae4929", 1.2);
      line([x, 0], [x, h], "#ae4929", 1.2);
      g.setLineDash([]);
      cross(x, y, orange);
      // Show the image under the finger on the opposite side of the chart.
      const size = Math.min(102, h - 10, Math.floor(w * 0.36));
      if (size > 32) {
        const xx = x > w / 2 ? 5 : w - size - 5,
          yy = 5;
        const zoom = Math.max(1, Math.min(4.8, (1 / xScale) * 1.7));
        g.save();
        g.fillStyle = "#f8f8f3";
        g.fillRect(xx, yy, size, size);
        g.beginPath();
        g.rect(xx, yy, size, size);
        g.clip();
        g.drawImage(
          image,
          xx + size / 2 - pointer[0] * zoom,
          yy + size / 2 - pointer[1] * zoom,
          image.width * zoom,
          image.height * zoom,
        );
        cross(xx + size / 2, yy + size / 2, orange);
        g.restore();
        g.lineWidth = 2;
        g.strokeStyle = orange;
        g.strokeRect(xx, yy, size, size);
      }
      report(pointer);
    } else report(null);
  }
  function at(e) {
    const r = overlay.getBoundingClientRect();
    return [
      bound(((e.clientX - r.left) * image.width) / r.width, 0, image.width),
      bound(((e.clientY - r.top) * image.height) / r.height, 0, image.height),
    ];
  }
  function commit(point) {
    keyTarget = point;
    pointer = null;
    record(point, ([x, y]) => Math.hypot((point[0] - x) * xScale, (point[1] - y) * yScale));
    paint();
  }
  overlay.onpointerdown = (e) => {
    if (!e.isPrimary || e.button !== 0 || active !== null) return;
    e.preventDefault();
    overlay.focus({ preventScroll: true });
    overlay.setPointerCapture(e.pointerId);
    active = e.pointerId;
    pointer = at(e);
    paint();
  };
  overlay.onpointermove = (e) => {
    if (!e.isPrimary || (e.pointerType !== "mouse" && active === null)) return;
    pointer = at(e);
    paint();
  };
  overlay.onpointerup = (e) => {
    if (e.pointerId !== active) return;
    active = null;
    const r = overlay.getBoundingClientRect();
    if (
      e.clientX < r.left - 2 ||
      e.clientX > r.right + 2 ||
      e.clientY < r.top - 2 ||
      e.clientY > r.bottom + 2
    ) {
      pointer = null;
      paint();
      return;
    }
    commit(at(e));
  };
  overlay.onpointerleave = () => {
    if (active === null) {
      pointer = null;
      paint();
    }
  };
  overlay.onpointercancel = () => {
    active = null;
    pointer = null;
    paint();
  };
  overlay.onkeydown = (e) => {
    const dx = Number(e.key === "ArrowRight") - Number(e.key === "ArrowLeft");
    const dy = Number(e.key === "ArrowDown") - Number(e.key === "ArrowUp");
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      commit(pointer || keyTarget);
      return;
    }
    if (!dx && !dy) return;
    e.preventDefault();
    const step = e.shiftKey ? 12 : 1;
    const [x, y] = pointer || keyTarget;
    keyTarget = pointer = [
      bound(x + step * dx, 0, image.width),
      bound(y + step * dy, 0, image.height),
    ];
    paint();
  };
  const observer = new ResizeObserver(paint);
  observer.observe(image);
  paint();
  return { paint, dispose: () => observer.disconnect() };
}
