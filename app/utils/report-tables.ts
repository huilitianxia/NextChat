/** A data fence sometimes replaces the requested Excel table. Accept only
 * rectangular, complete data. Quoted tabs, escaped quotes and numeric codes
 * remain literal. Ambiguous input stays visible as the original evidence. */
export function delimitedRows(source: string, separator: string) {
  if (source.length > 300000) return;
  const matrix: string[][] = [];
  let row: string[] = [],
    value = "",
    quoted = false,
    endQuote = false;
  const add = () => {
    row.push(value);
    value = "";
    endQuote = false;
  };
  const data = source.replace(/\r\n?/g, "\n").replace(/^\uFEFF/, "");
  for (let i = 0; i <= data.length; i++) {
    const ch = i < data.length ? data[i] : "\n";
    if (quoted) {
      if (ch === '"' && data[i + 1] === '"') {
        value += '"';
        i++;
      } else if (ch === '"') {
        quoted = false;
        endQuote = true;
      } else if (ch === "\n") return;
      else value += ch;
    } else if (ch === separator) add();
    else if (ch === "\n") {
      if (row.length || value || endQuote) {
        add();
        if (matrix.length && row.length !== matrix[0].length) return;
        matrix.push(row);
        row = [];
      }
    } else if (endQuote) return;
    else if (ch === '"' && !value) quoted = true;
    else value += ch;
  }
  if (
    quoted ||
    matrix.length < 2 ||
    matrix[0].length < 2 ||
    matrix[0].length > 200 ||
    matrix.some((r) => r.every((cell) => !cell.trim()))
  )
    return;
  return matrix;
}

export function tabularSource(input: string) {
  // Match the entire enclosing fence so a csv example in a code block never
  // becomes live Markdown. Escape markup inside every cell, including images.
  return input
    .replace(
      /^ {0,3}(\x60{3,}|~{3,})([^\n]*)\n([\s\S]*?)\n^ {0,3}\1[ \t]*$/gm,
      (full, mark, lang: string, raw: string) => {
        if (!/^(?:csv|tsv)$/i.test(lang.trim())) return full;
        const rows = delimitedRows(raw, /tsv/i.test(lang) ? "\t" : ",");
        if (!rows) return full;
        const encode = (s: string) => s.replace(/[\\|\x60*_[\]<>~$&]/g, "\\$&");
        const table = rows.map(
          (row) => "| " + row.map(encode).join(" | ") + " |",
        );
        table.splice(1, 0, "| " + rows[0].map(() => "---").join(" | ") + " |");
        return "\n" + table.join("\n") + "\n";
      },
    )
    .trim();
}
