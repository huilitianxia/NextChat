import { need, number } from "./base.js";
const i3 = (v) => String(v).padStart(3, " ");
const fixed = (v) => {
  const s = v.toFixed(4);
  need(s.length <= 10, "坐标超出固定列格式范围。请保留原始文件。");
  return s.padStart(10, " ");
};
export function molfile(atoms, pairs, flat = false) {
  const xyz = atoms.map(
    ([s, x, y, z]) =>
      fixed(x) + fixed(y) + fixed(z) + " " + s.padEnd(3) + " 0  0  0  0  0  0  0  0  0  0  0  0",
  );
  const bonds = pairs.map(([a, b, type]) => i3(a + 1) + i3(b + 1) + i3(type) + "  0");
  return [
    "Classroom model",
    "  Campus".padEnd(20) + (flat ? "2D" : "3D"),
    "Illustration for study",
    i3(atoms.length) + i3(pairs.length) + "  0  0  0  0  0  0  0  0999 V2000",
    ...xyz,
    ...bonds,
    "M  END",
    "",
  ].join("\n");
}
export function readMol(raw, allowed) {
  const records = raw.replace(/^\ufeff/, "").split(/^\$\$\$\$\s*$/m);
  need(
    !records.slice(1).some((v) => v.trim()),
    "一次打开一个分子。请在原软件中选择一个分子并另存为 MOL。",
  );
  const lines = records[0].split(/\r?\n/),
    meta = lines[3] || "";
  need(
    /V2000\s*$/i.test(meta),
    "支持 V2000 格式的单个结构。请在原来的绘图软件中另存为 MDL MOL（V2000）。",
  );
  const n = number(meta.slice(0, 3)),
    k = number(meta.slice(3, 6));
  need(
    Number.isInteger(n) &&
      n >= 2 &&
      n <= 140 &&
      Number.isInteger(k) &&
      k >= 0 &&
      k <= 340 &&
      lines.length >= 5 + n + k,
    "支持 2 至 140 个原子、最多 340 条键的完整 MOL 文件。",
  );
  const atoms = lines.slice(4, 4 + n).map((line, i) => {
    const tag = line.slice(31, 34).trim(),
      xyz = [0, 10, 20].map((a) => number(line.slice(a, a + 10)));
    need(
      Object.hasOwn(allowed, tag) && xyz.every((x) => Number.isFinite(x) && Math.abs(x) < 1e5),
      "请检查第 " + (i + 1) + " 个原子的元素和坐标。仅支持常见元素的简单结构。",
    );
    return [tag, ...xyz];
  });
  let advanced = false;
  const id = new Set();
  const pairs = lines.slice(4 + n, 4 + n + k).map((row, i) => {
    const [a, b, t] = [0, 3, 6].map((v) => number(row.slice(v, v + 3)));
    need(
      [a, b].every((x) => Number.isInteger(x) && x > 0 && x <= n) &&
        a !== b &&
        [1, 2, 3, 4].includes(t),
      "第 " + (i + 1) + " 条键无效，或属于暂不支持的查询键。",
    );
    const key = [a, b].sort((x, y) => x - y).join("/");
    need(!id.has(key), "同一对原子出现重复键，请检查源文件。");
    id.add(key);
    if (+row.slice(9, 12) > 0) advanced = true;
    return [a - 1, b - 1, t];
  });
  const rest = lines.slice(4 + n + k),
    end = rest.findIndex((s) => /^M\s+END\s*$/.test(s));
  need(end >= 0, "没有找到完整结构的结束标志。");
  if (end || lines.slice(4, n + 4).some((a) => /[1-9]/.test(a.slice(34)))) advanced = true;
  const flat = !atoms.some((a) => a[3] !== 0) && !/^3D/i.test(lines[1]?.slice(20, 22));
  return { atoms, pairs, flat, advanced };
}
export function knownBonds(key, pairs) {
  return pairs.map(([a, b]) => {
    let order = 1;
    if (
      key === "carbon" ||
      (key === "ethene" && a === 0 && b === 3) ||
      (key === "benzene" && a < 6 && a % 2 === 0 && b === a + 1)
    )
      order = 2;
    return [a, b, order];
  });
}
