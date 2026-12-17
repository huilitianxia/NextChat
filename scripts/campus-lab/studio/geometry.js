import { $, esc, button, need, fmt, bound } from "./base.js";

const sub = (a, b) => a.map((v, i) => v - b[i]);
const dot = (a, b) => a.reduce((v, t, i) => v + t * b[i], 0);
const unit = (a) => a.map((x) => x / Math.hypot(...a));

// Coordinates in the plane of three chosen atoms. Only the last atom
// moves. This is a geometry exercise, not a force field/minimizer.
export function angleFrame(atoms, picked) {
  need(
    picked.length === 3 && new Set(picked).size === 3,
    "请按顺序选三个不同的原子，中间一个是顶点。",
  );
  const [a, b, c] = picked.map((i) => atoms[i].slice(1));
  const ab = sub(a, b),
    cb = sub(c, b);
  const r1 = Math.hypot(...ab),
    r2 = Math.hypot(...cb);
  need(Math.min(r1, r2) > 1e-5, "选中位置重合，不能确定角度。");
  const u = unit(ab);
  const cosine = bound(dot(u, cb) / r2, -1, 1);
  let normal = cb.map((v, i) => v - cosine * r2 * u[i]);
  const straight = Math.hypot(...normal) < 1e-8;
  if (straight) {
    const axis = Math.abs(u[0]) < 0.8 ? [1, 0, 0] : [0, 1, 0];
    normal = axis.map((x, i) => x - dot(axis, u) * u[i]);
  }
  const v = unit(normal);
  const start = (Math.acos(cosine) * 180) / Math.PI;
  function move(degrees) {
    need(Number.isFinite(degrees) && degrees >= 1 && degrees <= 180, "请输入 1 至 180 度的夹角。");
    const angle = (degrees * Math.PI) / 180;
    const point = b.map((x, i) => x + r2 * (Math.cos(angle) * u[i] + Math.sin(angle) * v[i]));
    need(
      point.every((x) => Number.isFinite(x) && Math.abs(x) < 1e5),
      "调整后的坐标超出本工具范围。",
    );
    need(
      atoms.every((atom, i) => i === picked[2] || Math.hypot(...sub(point, atom.slice(1))) > 1e-4),
      "这个角度会使原子重合，请换一个角度。",
    );
    return atoms.map(([t, ...xyz], i) => [t, ...(i === picked[2] ? point : xyz)]);
  }
  return { r1, r2, start, move, straight };
}

function plane(frame, angle, names) {
  const scale = 110 / Math.max(frame.r1, frame.r2);
  const left = [166 - frame.r1 * scale, 158];
  const at = (deg, r) => [
    166 - r * Math.cos((deg * Math.PI) / 180),
    158 - r * Math.sin((deg * Math.PI) / 180),
  ];
  const third = at(angle, frame.r2 * scale),
    initial = at(frame.start, frame.r2 * scale);
  const circle = (
    [x, y],
    name,
    color,
  ) => `<circle cx="${x}" cy="${y}" r="17" fill="${color}" stroke="white" stroke-width="2"/>
   <text x="${x}" y="${y + 4}" fill="white" font-weight="650" font-size="${
     name.length > 3 ? 9 : 11
   }" text-anchor="middle">${esc(name)}</text>`;
  return `<svg viewBox="0 0 332 191" role="img" aria-label="三点所在平面，橙色原子移动到 ${fmt(
    angle,
    5,
  )} 度" width="100%">
   <rect width="332" height="191" rx="12" fill="#eff5ef"/>
   <path d="M127 158A39 39 0 0 1 ${at(angle, 39)}L166 158Z" fill="#a7d5c3" stroke="#679d8a"/>
   <path d="M166 158L${initial}" stroke="#829388" stroke-dasharray="4 4" stroke-width="2"/>
   <circle cx="${initial[0]}" cy="${
     initial[1]
   }" r="16" fill="none" stroke="#749388" stroke-dasharray="3 3"/>
   <path d="M${left}L166 158L${third}" fill="none" stroke="#366e60" stroke-width="3.4"/>
   ${circle(left, names[0], "#27685b")}${circle([166, 158], names[1], "#354f69")}${circle(
     third,
     names[2],
     "#b45628",
   )}
  </svg>`;
}

export function angleEditor(ctx) {
  const s = ctx.session,
    result = ctx.result;
  need(
    result && !result.flat && (s.p.compound !== "file" || !s.structure?.advanced),
    "请选用简单的三维结构。",
  );
  const a = result.tables[0].rows,
    ids = s.picked.slice();
  const frame = angleFrame(a, ids),
    degree = Math.max(1, +frame.start.toFixed(2)),
    names = ids.map((i) => a[i][0] + (i + 1));
  const key = s.p.compound;
  ctx.modal(
    "angle",
    "调整三点夹角",
    `<div class="angleEditor"><div id="angleDrawing"></div>
      <label class="stack">以 ${names[1]} 为顶点，只移动 ${names[2]}<span class="angleRow">
      <input id="angleSlider" aria-label="拖动角度" type="range" min="1" max="180" step="0.01" value="${degree}"/>
      <input id="angleValue" aria-label="夹角度数" type="number" min="1" max="180" step="0.01" value="${degree}"/> °</span></label>
      <p>原夹角 ${fmt(frame.start, 5)}°，两段距离保持 ${fmt(frame.r1, 6)} Å 和 ${fmt(
        frame.r2,
        6,
      )} Å。${frame.straight ? "初始三点共线，演示采用一个固定平面。" : ""}</p>
      <p class="hint">虚线标出原位置。只演示坐标变化，不计算能量，也不能据此判断结构是否稳定。确认后可导出新坐标。</p>
      <div class="dlgFoot">${
        button("close", "取消", "quiet") + button("acceptAngle", "应用新角度", "primary", "check")
      }</div>
    </div>`,
  );
  const input = $("angleValue"),
    slider = $("angleSlider");
  const draw = () => {
    const ang = input.valueAsNumber;
    const enabled = ang >= 1 && ang <= 180;
    if (enabled) $("angleDrawing").innerHTML = plane(frame, ang, names);
    document.querySelector('[data-act="acceptAngle"]').disabled = !enabled;
  };
  slider.oninput = () => {
    input.value = slider.value;
    draw();
  };
  input.oninput = () => {
    slider.value = input.value;
    draw();
  };
  draw();
  ctx.setHandler((k) => {
    if (k !== "acceptAngle" || !ctx.current(s)) return;
    const change = { atoms: frame.move(input.valueAsNumber), bonds: result.bonds };
    s.edits = { ...s.edits, [key]: change };
    s.origin = key === "file" ? "imported" : "adjusted";
    ctx.close();
    ctx.update(true);
    ctx.focusTo("figure");
  });
}
