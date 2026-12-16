// Intersect visible triangles with the half space above the study plane, then project
// them along the sun vector. Count the union of row intervals (overlaps count once).
// Worker code: independent of GPU, canvas, camera and model display units.
function sliceMesh(groups, z, center, eps) {
  const count = groups.reduce((a, m) => a + m.length / 9, 0);
  if (!count || count > 240000)
    throw Error("请只保留需要分析的实体图层，把网格面数控制在 24 万以内。");
  const out = new Float64Array(count * 12);
  const sizes = new Uint8Array(count);
  let index = 0,
    n = 0;
  for (const points of groups) {
    for (let i = 0; i < points.length; i += 9) {
      const height = Math.max(points[i + 2], points[i + 5], points[i + 8]) - z;
      if (height <= eps) continue;
      let prev = i + 6;
      const from = index;
      for (let q = i; q < i + 9; q += 3) {
        const x = points[q] - center[0],
          y = points[q + 1] - center[1],
          h = points[q + 2] - z;
        const a = points[prev + 2] - z;
        if (h > 0 !== a > 0) {
          const r = h / (h - a);
          out[index++] = x + (points[prev] - points[q]) * r;
          out[index++] = y + (points[prev + 1] - points[q + 1]) * r;
          out[index++] = 0;
        }
        if (h > 0) {
          out[index++] = x;
          out[index++] = y;
          out[index++] = h;
        }
        prev = q;
      }
      sizes[n++] = (index - from) / 3;
    }
  }
  if (!n) throw Error("基准面上方没有可用网格。请降低基准面，或打开可用图层。");
  return { out, sizes, n };
}
function projected(mesh, view, dx, dy) {
  const { w, h, scale, x0, y0 } = view;
  const end = w + 1,
    delta = new Int32Array(h * end);
  const x = new Float64Array(4),
    y = new Float64Array(4);
  let cur = 0;
  for (let i = 0; i < mesh.n; i++) {
    const points = mesh.out,
      count = mesh.sizes[i];
    let lo = h,
      hi = 0;
    for (let j = 0; j < count; j++, cur += 3) {
      const height = points[cur + 2];
      x[j] = (points[cur] + height * dx - x0) * scale;
      const v = (y0 - points[cur + 1] - height * dy) * scale;
      y[j] = v;
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
    const top = Math.max(0, Math.ceil(lo - 0.5)),
      bottom = Math.min(h, Math.ceil(hi - 0.5));
    for (let row = top; row < bottom; row++) {
      let left = w,
        right = 0;
      const v = row + 0.5;
      for (let j = 0, k = count - 1; j < count; k = j++) {
        if (y[j] > v === y[k] > v) continue;
        const u = x[j] + ((x[k] - x[j]) * (v - y[j])) / (y[k] - y[j]);
        if (u < left) left = u;
        if (u > right) right = u;
      }
      const start = Math.max(0, Math.ceil(left - 0.5)),
        stop = Math.min(w, Math.ceil(right - 0.5));
      if (start < stop) {
        delta[row * end + start]++;
        delta[row * end + stop]--;
      }
    }
  }
  let hits = 0;
  const mask = new Uint8Array(w * h);
  for (let row = 0; row < h; row++) {
    let value = 0;
    for (let j = 0; j < w; j++) {
      value += delta[row * end + j];
      if (value > 0) {
        mask[row * w + j] = 1;
        hits++;
      }
    }
  }
  return { mask, area: hits / (scale * scale), hits };
}
function colorPlan(base, projected, w, h) {
  const bytes = new Uint8ClampedArray(w * h * 4);
  const palette = [
    [0, 0, 0, 0],
    [48, 103, 94, 55],
    [58, 78, 94, 149],
    [26, 83, 79, 182],
    [0, 0, 0, 0],
    [29, 90, 75, 232],
    [34, 67, 88, 224],
    [22, 87, 72, 255],
  ];
  for (let i = 0; i < w * h; i++) {
    const b = base[i],
      s = projected?.[i] || 0;
    if (!b && !s) continue;
    const edge =
      (b && (base[i - w] !== b || base[i + w] !== b || base[i - 1] !== b || base[i + 1] !== b)) ||
      (s &&
        (projected[i - w] !== s ||
          projected[i + w] !== s ||
          projected[i - 1] !== s ||
          projected[i + 1] !== s));
    const c = palette[b + 2 * s + (edge ? 4 : 0)];
    bytes.set(c, i * 4);
  }
  return bytes;
}
function covered(mesh, cx, cy, frame, eps) {
  if (!frame.active) return -1;
  const { out, sizes } = mesh;
  let idx = 0;
  for (let i = 0; i < mesh.n; i++) {
    const n = sizes[i];
    let positive = false,
      negative = false;
    const last = idx + (n - 1) * 3;
    let u = out[last] + frame.dx * out[last + 2] - cx;
    let v = out[last + 1] + frame.dy * out[last + 2] - cy;
    for (let j = idx; j <= last; j += 3) {
      const x = out[j] + frame.dx * out[j + 2] - cx,
        y = out[j + 1] + frame.dy * out[j + 2] - cy;
      const cross = u * y - x * v;
      if (cross > eps) positive = true;
      if (cross < -eps) negative = true;
      if (positive && negative) break;
      u = x;
      v = y;
    }
    // Every projected piece is convex. Ignore an edge-on polygon with no area.
    if (positive !== negative) return 1;
    idx = last + 3;
  }
  return 0;
}
export function drawShadows(
  { meshes, range, z, frames, spots = [], times = [], fixedFrames = frames.length },
  w = 1400,
  h = 840,
) {
  const mesh = sliceMesh(meshes, z, range.center, range.span * 1e-10);
  const tall = range.hi[2] - z;
  const x0 = -range.size[0] / 2,
    y0 = -range.size[1] / 2;
  const local = spots.map(([x, y]) => [x - range.center[0], y - range.center[1]]);
  const xs = local.map((q) => q[0]),
    ys = local.map((q) => q[1]);
  const series = local.map(([cx, cy]) =>
    times.map((f) => covered(mesh, cx, cy, f, range.span ** 2 * 1e-14)),
  );
  // Use the same grid for the three exported frames, independent of slider changes.
  // A custom hour can have much longer shadows that would coarsen the base raster.
  function fit(group) {
    const byX = group.map((f) => f.dx * tall),
      byY = group.map((f) => f.dy * tall);
    const xmin = Math.min(x0 + Math.min(0, ...byX), ...xs),
      xmax = Math.max(-x0 + Math.max(0, ...byX), ...xs);
    const ymin = Math.min(y0 + Math.min(0, ...byY), ...ys),
      ymax = Math.max(-y0 + Math.max(0, ...byY), ...ys);
    const scale = Math.min(w / Math.max(1e-12, xmax - xmin), h / Math.max(1e-12, ymax - ymin)) * 0.91;
    const view = {
      w,
      h,
      scale,
      x0: (xmin + xmax - w / scale) * 0.5,
      y0: (ymin + ymax + h / scale) * 0.5,
    };
    return { view, base: projected(mesh, view, 0, 0) };
  }
  const common = fit(frames.slice(0, fixedFrames));
  return frames.map((frame, i) => {
    const { view, base } = i < fixedFrames ? common : fit(frames);
    const scale = view.scale;
    const shadow = frame.active ? projected(mesh, view, frame.dx, frame.dy) : null;
    const pixels = colorPlan(base.mask, shadow?.mask, w, h);
    return {
      ...frame,
      w,
      h,
      scale,
      minX: view.x0 + range.center[0],
      maxY: view.y0 + range.center[1],
      series,
      spots,
      area: shadow ? shadow.area : null,
      base: base.area,
      offset: frame.active ? Math.hypot(frame.dx, frame.dy) * tall : null,
      pixels,
    };
  });
}
