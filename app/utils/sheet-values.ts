export type SheetScalar = { t: "n"; v: number; z?: string } | string;
const identifier =
  /编号|编码|学号|证件|账号|电话|手机|邮编|型号|批号|条码|身份证|订单号|序列号|代码|产品号|工号|货号|^id$|(?:^|\s)(?:sku|code|identifier|serial|zip|phone)(?:\s|$)/i;
/** Preserve identifiers, precision, units, dates and literal formulas. Only
 * complete, unambiguous numeric cells are converted, never partial parses. */
export function sheetScalar(raw: string, header = ""): SheetScalar {
  const value = raw
    .trim()
    .replace(/^[−－]/, "-")
    .replace(/％$/, "%");
  if (
    identifier.test(header.trim()) ||
    value.length > 55 ||
    !/^[+-]?(?:(?:0|[1-9]\d*|[1-9]\d{0,2}(?:,\d{3})+)(?:\.\d+)?|\.\d+)(?:e[+-]?\d{1,3})?%?$/i.test(
      value,
    )
  )
    return raw;
  const normalized = value.replace(/,/g, "").replace(/%$/, "");
  const mantissa = normalized.split(/e/i)[0];
  if (mantissa.replace(/[^0-9]/g, "").replace(/^0+/, "").length > 15)
    return raw;
  const percent = value.endsWith("%");
  const v = Number(normalized) / (percent ? 100 : 1);
  if (
    !Number.isFinite(v) ||
    (v !== 0 && Math.abs(v) < 2.23e-308) ||
    (v === 0 && /[1-9]/.test(mantissa))
  )
    return raw;
  const fraction = mantissa.split(".")[1]?.length ?? 0;
  if (fraction > 15) return raw;
  const z =
    (value.includes(",") ? "#,##0" : "0") +
    (fraction ? "." + "0".repeat(fraction) : "") +
    (/e/i.test(normalized) ? "E+00" : "") +
    (percent ? "%" : "");
  return { t: "n", v, z };
}

export function numericColumns(rows: readonly (readonly string[])[]) {
  return (rows[0] ?? []).flatMap((header, col) => {
    const values = rows.slice(1).flatMap((row) => {
      const v = sheetScalar(row[col] ?? "", header);
      return typeof v === "string" ? [] : [v.v];
    });
    if (!values.length) return [];
    return [{ col, header, values }];
  });
}
