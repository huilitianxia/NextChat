export type LessonChart = {
  type: "line" | "bar";
  name: string;
  labels: string[];
  values: number[];
};
export const GRAPH_LIMIT = 24;
export function checkChart(raw: unknown): LessonChart {
  const value = raw as LessonChart | undefined;
  const label = (t: unknown): t is string =>
    typeof t === "string" &&
    !!t.trim() &&
    t.length <= 80 &&
    !/[\u0000-\u001f]/.test(t);
  if (
    !value ||
    !["bar", "line"].includes(value.type) ||
    !label(value.name) ||
    !Array.isArray(value.labels) ||
    !Array.isArray(value.values) ||
    value.labels.length !== value.values.length ||
    value.labels.length < 2 ||
    value.labels.length > GRAPH_LIMIT ||
    !value.labels.every(label) ||
    !value.values.every(
      (n) => typeof n === "number" && Number.isFinite(n) && Math.abs(n) <= 1e15,
    )
  )
    throw new Error("图表需有 2 至 24 个等长的标签和数值。");
  return {
    type: value.type,
    name: value.name.trim(),
    labels: value.labels.map((s) => s.trim()),
    values: value.values.slice(),
  };
}

// Keep scientific notation, fractions, signs and units explicit. Missing data are never zero.
export function parseReading(text: string) {
  const s = text.normalize("NFKC").trim().replaceAll("−", "-");
  const match =
    /^([+-]?(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)\s*([\p{L}µμ°%Ω‰$·\^][\p{L}\dµμ°%Ω‰·./^²³⁻-]{0,22})?$/u.exec(
      s,
    );
  if (!match) return;
  const value = Number(match[1].replaceAll(",", ""));
  if (!Number.isFinite(value) || Math.abs(value) > 1e15) return;
  return { value, unit: match[2] || "" };
}

export function extractSeries(
  rows: readonly string[][],
  x: number,
  y: number,
  start: number,
  end: number,
  type: LessonChart["type"],
) {
  if (
    !Number.isInteger(start) ||
    !Number.isInteger(end) ||
    start < 1 ||
    end >= rows.length ||
    start >= end
  )
    throw new Error("请选择至少两行有效数据，行号从表头下的第一行开始。");
  if (end - start + 1 > GRAPH_LIMIT)
    throw new Error("手机作图一次最多 24 行，请缩小范围。");
  if (
    !Number.isInteger(x) ||
    !Number.isInteger(y) ||
    x < -1 ||
    x >= rows[0].length ||
    y < 0 ||
    y >= rows[0].length ||
    x === y
  )
    throw new Error("请选择不同的标签列和数值列。");
  const values: number[] = [],
    labels: string[] = [];
  let unit: string | undefined;
  for (let n = start; n <= end; n++) {
    const reading = parseReading(rows[n]?.[y] || "");
    if (!reading)
      throw new Error("第 " + n + " 行缺值或不是单个数值，请换列或调整范围。");
    if (unit !== undefined && reading.unit !== unit)
      throw new Error("第 " + n + " 行的单位与前面不同，请先统一单位。");
    unit = reading.unit;
    const title = x === -1 ? String(n) : rows[n]?.[x]?.trim();
    if (!title) throw new Error("第 " + n + " 行没有标签。可以改用行号。");
    if (title.length > 80) throw new Error("标签过长，请改用行号。");
    values.push(reading.value);
    labels.push(title);
  }
  const title = rows[0][y]?.trim() || "读数";
  return checkChart({
    type,
    labels,
    values,
    name: unit && !title.includes(unit) ? title + " (" + unit + ")" : title,
  });
}

// Prefer an actual measurement over constant control parameters in the initial
// range. Keep the chosen labels and all rows intact. Manual choices always win.
export function initialChartColumns(rows: readonly string[][]) {
  const count = rows[0]?.length ?? 0;
  if (count < 2) return { x: -1, y: 0 };
  const last = Math.min(12, rows.length - 1);
  const x = rows
    .slice(1, last + 1)
    .every((row) => !!row[0]?.trim() && row[0].trim().length <= 80)
    ? 0
    : -1;
  let constant: number | undefined;
  for (let y = 1; y < count; y++) {
    if (!parseReading(rows[1]?.[y] ?? "")) continue;
    try {
      const series = extractSeries(rows, x, y, 1, last, "bar");
      if (series.values.some((v) => v !== series.values[0])) return { x, y };
      constant ??= y;
    } catch {
      // A column with gaps or unlike units is still available for manual review.
    }
  }
  return { x, y: constant ?? 1 };
}

export function chartLimits(values: number[]) {
  const bottom = Math.min(0, ...values),
    top = Math.max(0, ...values);
  const span = top - bottom || 1,
    step = span / 4;
  const magnitude = Math.pow(10, Math.max(-300, Math.floor(Math.log10(step))));
  const unit =
    ([1, 2, 2.5, 5, 10].find((n) => n * magnitude >= step) || 10) * magnitude;
  return {
    min: Math.floor(bottom / unit) * unit,
    max: Math.ceil((top || (!bottom ? 1 : 0)) / unit) * unit,
    step: unit,
  };
}
export function valueLabel(value: number) {
  return Math.abs(value) >= 1000000 || (value !== 0 && Math.abs(value) < 0.0001)
    ? value.toExponential(2)
    : String(Number(value.toPrecision(6)));
}
export function chartTable(chart: LessonChart) {
  const safe = (cell: string) =>
    cell.replaceAll("|", "\\|").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  return [
    "| 项目 | " + safe(chart.name) + " |",
    "| --- | ---: |",
    ...chart.labels.map(
      (l, i) => "| " + safe(l) + " | " + chart.values[i] + " |",
    ),
  ].join("\n");
}
