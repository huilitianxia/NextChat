// Software depth buffer for orthographic plates, including devices without WebGL.
// Vertex coordinates stay double precision until after centring on the visible model.
export function renderSurface(input, view, width, height) {
  const { groups, range, p, segments } = input;
  const iso = view === 0,
    section = view === 2 && p.cut === "cut";
  const a = ((iso ? p.turn : view === 2 && p.cut === "end" ? 90 : 0) * Math.PI) / 180,
    b = ((iso ? p.raise : view === 1 ? 90 : 0) * Math.PI) / 180;
  const ca = Math.cos(a),
    sa = Math.sin(a),
    cb = Math.cos(b),
    sb = Math.sin(b);
  const [x0, y0, z0] = range.center;
  const spread =
    iso && groups.length > 1 ? ((p.spread / 100) * range.span * 0.59) / (groups.length - 1) : 0;
  const n = width * height,
    pixels = new Uint8ClampedArray(n * 4),
    depth = new Float32Array(n),
    normals = new Uint16Array(n);
  const plain = p.palette === "paper",
    tone = p.palette === "ink";
  depth.fill(-1e20);
  let l = Infinity,
    r = -Infinity,
    t = Infinity,
    h = -Infinity;
  function project(v, shift) {
    const u = new Float64Array(v.length);
    for (let i = 0; i < v.length; i += 3) {
      const x = v[i] - x0,
        y = v[i + 1] - y0,
        z = v[i + 2] - z0 + shift,
        horiz = sa * x - ca * y,
        X = x * ca + y * sa,
        Y = sb * horiz - cb * z;
      u[i] = X;
      u[i + 1] = Y;
      u[i + 2] = cb * horiz + sb * z;
      l = Math.min(l, X);
      r = Math.max(r, X);
      t = Math.min(t, Y);
      h = Math.max(h, Y);
    }
    return u;
  }
  const byHeight = groups.slice().sort((g, h) => g.height - h.height);
  const all = groups.map((g, k) => {
    const shift = byHeight.indexOf(g) * spread,
      pigment = parseInt(g.color.slice(1), 16);
    const shade = [(pigment >> 16) & 255, (pigment >> 8) & 255, pigment & 255];
    const color = plain
      ? [244, 242, 236]
      : tone
      ? [148 - (k % 3) * 28, 181 - (k % 3) * 18, 179 - (k % 3) * 16]
      : shade.map((c) => 55 + 0.75 * c);
    return {
      color,
      mesh: project(g.mesh, shift),
      lines: project(g.lines, shift),
      points: project(g.points, shift),
    };
  });
  const scale = Math.min(
    (0.925 * width) / Math.max(1e-9, r - l),
    (0.87 * height) / Math.max(1e-9, h - t),
  );
  const dx = width * 0.5 - (l + r) * scale * 0.5,
    dy = height * 0.5 - (t + h) * scale * 0.5;
  const cutZ = section ? -range.size[1] * (p.position / 100 - 0.5) * scale : Infinity;
  const shiftAll = (arr) => {
    for (let i = 0; i < arr.length; i += 3) {
      arr[i] = arr[i] * scale + dx;
      arr[i + 1] = arr[i + 1] * scale + dy;
      arr[i + 2] *= scale;
    }
  };
  function draw(i, color, k) {
    const p = i * 4;
    pixels[p] = color[0] * k;
    pixels[p + 1] = color[1] * k;
    pixels[p + 2] = color[2] * k;
    pixels[p + 3] = 255;
  }
  function fill(arr, j, rgb) {
    const x = arr[j],
      y = arr[j + 1],
      z = arr[j + 2],
      X = arr[j + 3],
      Y = arr[j + 4],
      Z = arr[j + 5],
      U = arr[j + 6],
      V = arr[j + 7],
      B = arr[j + 8];
    if (z > cutZ && Z > cutZ && B > cutZ) return;
    const ax = X - x,
      ay = Y - y,
      az = Z - z,
      bx = U - x,
      by = V - y,
      bz = B - z;
    const det = ax * by - ay * bx;
    if (Math.abs(det) < 0.000001) return;
    const left = Math.max(0, Math.floor(Math.min(x, X, U))),
      right = Math.min(width - 1, Math.ceil(Math.max(x, X, U)));
    const top = Math.max(0, Math.floor(Math.min(y, Y, V))),
      bottom = Math.min(height - 1, Math.ceil(Math.max(y, Y, V)));
    const inv = 1 / det,
      mx = by * inv,
      my = -bx * inv,
      nx = -ay * inv,
      ny = ax * inv;
    const sx = az * mx + bz * nx,
      sy = az * my + bz * ny;
    const nl = Math.sqrt(1 + sx * sx + sy * sy);
    const light = bound((sx * 0.28 + sy * 0.67 + 0.36) / nl, -1, 1);
    const tone = (plain ? 0.86 : 0.82) + light * (plain ? 0.16 : 0.26);
    const face = ((Math.round((110 * sx) / nl) + 111) << 8) + (Math.round((110 * sy) / nl) + 111);
    for (let k = top; k <= bottom; k++) {
      const q = k + 0.5 - y;
      let d = (left + 0.5 - x) * mx + q * my,
        e = (left + 0.5 - x) * nx + q * ny;
      for (let i = left; i <= right; i++, d += mx, e += nx) {
        if (d < -1e-6 || e < -1e-6 || d + e > 1.000001) continue;
        const key = i + k * width,
          value = z + d * az + e * bz;
        if (value > cutZ || value <= depth[key]) continue;
        draw(key, rgb, tone);
        depth[key] = value;
        normals[key] = face;
      }
    }
  }
  const bound = (n, a, b) => Math.max(a, Math.min(n, b));
  const outline = plain ? [62, 78, 75] : tone ? [26, 63, 72] : [55, 54, 44];
  const paper = [251, 250, 246],
    shadow = [225, 225, 216];
  for (let i = 0; i < n; i++) draw(i, paper, 1);
  for (const g of all) {
    shiftAll(g.mesh);
    shiftAll(g.lines);
    shiftAll(g.points);
    for (let j = 0; j < g.mesh.length; j += 9) fill(g.mesh, j, g.color);
  }
  const diff = (a, b) => {
    if (!b) return true;
    const x = (a >> 8) - (b >> 8),
      y = (a & 255) - (b & 255);
    return x * x + y * y > 1156;
  };
  const step = width > 1800 ? 2 : 1;
  function rim(i, j) {
    const d = depth[i],
      s = depth[j];
    return d - s > 3.5 * step || diff(normals[i], normals[j]);
  }
  for (let y = step; y < height - step; y++)
    for (let x = step; x < width - step; x++) {
      const i = y * width + x;
      if (!normals[i]) {
        if (iso && x > 9 * step && y > 12 * step && normals[i - 6 * step - 9 * step * width])
          draw(i, shadow, 1);
        continue;
      }
      const u = step * width;
      if (rim(i, i + step) || rim(i, i - step) || rim(i, i + u) || rim(i, i - u)) {
        draw(i, outline, 1);
      } else if (iso) {
        const d = depth[i];
        let shade = 1;
        for (const offset of [-5 * width, -7, -4 * width - 4, -13 * width]) {
          const z = depth[i + offset * step] - d;
          if (z > 2 * step && z < 60 * step) shade -= 0.035;
        }
        if (shade < 1) for (let k = 4 * i; k < 4 * i + 3; k++) pixels[k] *= shade;
      }
    }
  function circle(x, y, z, r, c, force) {
    const a = Math.round(x),
      b = Math.round(y);
    for (let v = -r; v <= r; v++)
      for (let u = -r; u <= r; u++) {
        const i = (v + b) * width + u + a;
        if (u * u + v * v > r * r || v + b < 0 || u + a < 0 || u + a >= width || b + v >= height)
          continue;
        if (force || (depth[i] < z + 1 && z <= cutZ)) draw(i, c, 1);
      }
  }
  function pen(x, y, z, u, v, q, r, c, force = false) {
    const steps = Math.max(1, Math.ceil(Math.hypot(x - u, y - v) * 1.15));
    if (steps > 8000) return;
    for (let j = 0; j <= steps; j++) {
      const t = j / steps;
      circle(x + (u - x) * t, y + (v - y) * t, z + (q - z) * t, r, c, force);
    }
  }
  for (const g of all) {
    const c = plain ? outline : g.color.map((x) => x * 0.57),
      a = g.lines;
    for (let j = 0; j < a.length; j += 6)
      pen(a[j], a[j + 1], a[j + 2], a[j + 3], a[j + 4], a[j + 5], step === 2 ? 1 : 0, c);
    for (let j = 0; j < g.points.length; j += 3)
      circle(g.points[j], g.points[j + 1], g.points[j + 2], step * 3, c);
  }
  if (section)
    for (const [, x, z, X, Z] of segments)
      pen(
        (x - x0) * scale + dx,
        (z0 - z) * scale + dy,
        0,
        (X - x0) * scale + dx,
        (z0 - Z) * scale + dy,
        0,
        Math.ceil(width / 670),
        [182, 73, 32],
        true,
      );
  if (view === 1 && p.cut === "cut") {
    const cut = dy - range.size[1] * (p.position / 100 - 0.5) * scale;
    for (let i = width * 0.02; i < width * 0.98; i += width / 51)
      pen(i, cut, 0, i + width / 82, cut, 0, step, [182, 73, 32], true);
  }
  return { width, height, pixels };
}
