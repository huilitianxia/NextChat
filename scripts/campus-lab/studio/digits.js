// Compare isolated printed digits with the device's own fonts. Used as a sanity
// check only: every disagreement is called out and the original row stays visible.
const side = 16,
  height = 23;
function descriptor(data, stride, left, top, width, h) {
  const out = new Float32Array(side * height);
  for (let i = 0; i < side; i++)
    for (let j = 0; j < height; j++) {
      let v = 0;
      for (const a of [0.2, 0.5, 0.8])
        for (const b of [0.2, 0.5, 0.8]) {
          const x = left + Math.floor((width * (i + a)) / side),
            y = top + Math.floor((h * (j + b)) / height);
          if (data[y * stride + x]) v++;
        }
      out[j * side + i] = v / 9;
    }
  return { out, ratio: width / h };
}
let refs;
function fonts() {
  if (refs) return refs;
  refs = Array.from({ length: 10 }, () => []);
  const c = document.createElement("canvas");
  c.width = 80;
  c.height = 90;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  for (const f of [
    "Arial",
    "Segoe UI",
    "Microsoft YaHei",
    "Times New Roman",
    "Consolas",
    "Courier New",
    "sans-serif",
    "system-ui",
    "monospace",
  ]) {
    for (const weight of [400, 700]) {
      ctx.font = weight + " 62px " + f;
      for (let n = 0; n <= 9; n++) {
        ctx.clearRect(0, 0, 80, 90);
        ctx.fillText(String(n), 8, 70);
        const raw = ctx.getImageData(0, 0, 80, 90).data,
          m = new Uint8Array(7200);
        let left = 80,
          top = 90,
          right = -1,
          bottom = -1;
        for (let i = 0; i < m.length; i++)
          if (raw[i * 4 + 3] > 118) {
            const x = i % 80,
              y = Math.floor(i / 80);
            m[i] = 1;
            left = Math.min(left, x);
            right = Math.max(right, x);
            top = Math.min(top, y);
            bottom = Math.max(bottom, y);
          }
        if (right > left && bottom > top)
          refs[n].push(descriptor(m, 80, left, top, right - left + 1, bottom - top + 1));
      }
    }
  }
  c.width = c.height = 0;
  return refs;
}
function recognize(d) {
  const v = fonts()
    .map((group, n) => {
      let min = 1;
      for (const t of group) {
        let score = 0;
        for (let i = 0; i < d.out.length; i++) score += (t.out[i] - d.out[i]) ** 2;
        score = score / d.out.length + 0.17 * (t.ratio - d.ratio) ** 2;
        if (score < min) min = score;
      }
      return { n, min };
    })
    .sort((a, b) => a.min - b.min);
  return {
    value: v[0].n,
    clear: v[0].min < 0.095 && v[1].min - v[0].min > 0.018,
    likely: v[0].min < 0.13 && v[1].min - v[0].min > 0.005,
  };
}
export function checkGlyphs(mask, w, x, y, digits, neg, dotCount, pos) {
  if (
    !digits.length ||
    digits.length > 13 ||
    dotCount > 1 ||
    (dotCount === 1 && (pos < 1 || pos >= digits.length))
  )
    return null;
  const groups = digits.slice().sort((a, b) => a.x0 - b.x0);
  if (
    groups.some(
      (v, i) => v.height < 10 || v.width > v.height * 1.02 || (i && v.x0 <= groups[i - 1].x1),
    )
  )
    return null;
  const v = groups.map((k) => recognize(descriptor(mask, w, x + k.x0, y + k.y0, k.width, k.height)));
  return {
    text: (neg ? "-" : "") + v.map((r, i) => (i === pos ? "." : "") + r.value).join(""),
    clear: v.every((r) => r.clear),
    likely: v.every((r) => r.likely),
  };
}
