import { checkAbort } from "./check-abort";
import {
  attachmentCharacterCount,
  type AttachmentTextBuffer,
} from "./attachment-policy";

type SheetRow = { text: string; size: number; number: number };
type SheetPreview = {
  name: string;
  heading: SheetRow;
  rows: SheetRow[];
  total: number;
  kept: number;
};

function line(text: string, number: number): SheetRow {
  return { text, size: attachmentCharacterCount(text), number };
}

// Allocate complete headers before distributing the remaining budget across sheets.
// The sparse cell walk avoids iterating millions of blank rows for a distant cell.
export async function spreadsheetText(
  data: ArrayBuffer | string,
  text: AttachmentTextBuffer,
  signal?: AbortSignal,
  limit = 30_000,
  csvName?: string,
) {
  const XLSX = await import("xlsx");
  checkAbort(signal);
  const workbook = XLSX.read(data, {
    type: typeof data === "string" ? "string" : "array",
    dense: false,
    cellFormula: false,
    cellHTML: false,
    raw: true,
  });
  const selected: SheetPreview[] = [];
  let remaining = limit,
    omittedSheets = 0;
  let sawHeader = false;
  for (const name of workbook.SheetNames) {
    checkAbort(signal);
    const sheet = workbook.Sheets[name];
    const ref = sheet?.["!ref"];
    if (!ref) continue;
    const { s, e } = XLSX.utils.decode_range(ref);
    const cells = Object.keys(sheet)
      .flatMap((address) => {
        if (!/^[A-Z]{1,3}[1-9]\d*$/.test(address) || sheet[address]?.v == null)
          return [];
        const { r, c } = XLSX.utils.decode_cell(address);
        return r < s.r || r > e.r || c < s.c || c > e.c
          ? []
          : [{ address, r, c }];
      })
      .sort((a, b) => a.r - b.r || a.c - b.c);
    let header = "",
      headerRow = 0,
      row = -1,
      column = s.c,
      total = 0,
      rowBudget = limit;
    let parts: string[] = [];
    const rows: SheetRow[] = [];
    function finishRow() {
      if (!parts.length) return;
      const record =
        "第 " +
        (row + 1) +
        " 行" +
        (!header ? "（表头）" : "") +
        "\t" +
        parts.join("");
      if (!header) {
        header = record;
        headerRow = row + 1;
      } else {
        total++;
        if (rowBudget >= 0) {
          const candidate = line("\n" + record, row + 1);
          rowBudget -= candidate.size;
          if (rowBudget >= 0) rows.push(candidate);
        }
      }
      parts = [];
    }
    for (const { address, r, c } of cells) {
      const value = XLSX.utils
        .format_cell(sheet[address])
        .replace(/[\t\r\n]+/g, " ");
      if (!value.trim()) continue;
      if (row !== r) {
        finishRow();
        row = r;
        column = s.c;
      }
      const gap = c - column;
      if (parts.length) parts.push("\t");
      parts.push(gap > 32 ? "[" + address + "] " : "\t".repeat(gap), value);
      column = c + 1;
    }
    finishRow();
    if (!header) continue;
    sawHeader = true;
    const label = (csvName ?? name).replace(/[\r\n\t]/g, " ");
    const heading = line(
      (selected.length ? "\n\n" : "") +
        "[工作表：" +
        label +
        "] · " +
        total +
        " 个有效数据行\n" +
        header,
      headerRow,
    );
    if (heading.size > remaining) {
      omittedSheets++;
      continue;
    }
    remaining -= heading.size;
    selected.push({ name: label, heading, rows, total, kept: 0 });
  }
  if (!selected.length)
    throw new Error(
      sawHeader
        ? "当前剩余 " +
          limit.toLocaleString("zh-CN") +
          " 字符不足以容纳完整表头，请减少列数或移除其他附件。"
        : "工作簿没有可读取的单元格。",
    );
  let available = selected;
  while (available.length) {
    available = available.filter((sheet) => {
      const row = sheet.rows[sheet.kept];
      if (!row || row.size > remaining) return false;
      remaining -= row.size;
      sheet.kept++;
      return true;
    });
  }
  let omittedRows = 0;
  for (const sheet of selected) {
    text.append(sheet.heading.text);
    for (const row of sheet.rows.slice(0, sheet.kept)) text.append(row.text);
    omittedRows += sheet.total - sheet.kept;
  }
  const ranges = selected
    .slice(0, 4)
    .map(
      (sheet) =>
        sheet.name +
        (sheet.kept
          ? ` 第 ${sheet.heading.number}–${
              sheet.rows[sheet.kept - 1].number
            } 行`
          : " 仅表头"),
    )
    .join("、");
  if (omittedRows || omittedSheets)
    return (
      "已按预算截取：" +
      ranges +
      (selected.length > 4 ? "等；各表实际行号见正文" : "") +
      "（空行略过），略过 " +
      omittedRows +
      " 个数据行" +
      (omittedSheets ? "及 " + omittedSheets + " 张超出预算的工作表" : "") +
      "。如需其他行，请另存所需区域后上传。"
    );
}
