import { need, number } from "./base.js";
const maxCols = (m) => m.reduce((n, row) => Math.max(n, row.length), 0);
export function transpose(input) {
  const n = maxCols(input);
  need(
    input.length <= 90 && n <= 10000 && input.length * n <= 160000,
    "横竖互换适合 90 行以内的横排数据。可以只选需要的几行。",
  );
  return Array.from({ length: n }, (_, j) => input.map((r) => r[j] ?? ""));
}
export function stack(input, start, end) {
  const data = input.slice(start, end),
    n = maxCols(data);
  need(n >= 3 && n <= 32, "第一列放组别数字，后面放 2 到 31 次重复读数。");
  const rows = [];
  for (const [i, row] of data.entries()) {
    need(
      Number.isFinite(number(row[0])),
      "第 " + (i + 1 + start) + " 行的首列应为组别数字。只选择平行测量的区域。",
    );
    for (let j = 1; j < n; j++) {
      need(
        Number.isFinite(number(row[j])),
        "第 " + (i + 1 + start) + " 行第 " + (j + 1) + " 列缺少数字。次数不一致时请用两列长表。",
      );
      rows.push([row[0], row[j]]);
    }
  }
  need(rows.length <= 10000, "展开后超过 10,000 行，请减少组数。");
  return rows;
}
