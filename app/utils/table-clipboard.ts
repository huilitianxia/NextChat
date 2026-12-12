import { linearMathML } from "./mathml-text";
import { escapeHtml } from "./client-runtime";

// Rebuild from text rather than copying the page's scripts, links, UI or attributes.
export function tableClipboard(table: HTMLTableElement) {
  const rows: string[][] = [];
  const htmlRows = Array.from(table.rows, (row) => {
    const values: string[] = [];
    const cells = Array.from(row.cells, (cell) => {
      const content = cell.cloneNode(true) as HTMLTableCellElement;
      for (const formula of content.querySelectorAll(".katex")) {
        const math = formula.querySelector(".katex-mathml math");
        if (math) formula.replaceWith(linearMathML(math));
      }
      content
        .querySelectorAll(".katex-mathml")
        .forEach((node) => node.remove());
      content.querySelectorAll("br").forEach((node) => node.replaceWith("\n"));
      const value = content.textContent?.trim() ?? "";
      values.push(value);
      const tag = cell.tagName === "TH" ? "th" : "td";
      return (
        "<" +
        tag +
        ">" +
        escapeHtml(value).replace(/\n/g, "<br>") +
        "</" +
        tag +
        ">"
      );
    });
    rows.push(values);
    return "<tr>" + cells.join("") + "</tr>";
  });
  const tsv = rows
    .map((row) =>
      row
        .map((value) =>
          /[\t\n"]/.test(value) ? '"' + value.replace(/"/g, '""') + '"' : value,
        )
        .join("\t"),
    )
    .join("\n");
  return { rows, tsv, html: "<table>" + htmlRows.join("") + "</table>" };
}

export async function copyTableClipboard({
  html,
  tsv,
}: {
  html: string;
  tsv: string;
}) {
  if (navigator.clipboard?.write && typeof ClipboardItem === "function") {
    try {
      await navigator.clipboard.write([
        new ClipboardItem({
          "text/html": new Blob([html], { type: "text/html" }),
          "text/plain": new Blob([tsv], { type: "text/plain" }),
        }),
      ]);
      return true;
    } catch {
      /* Embedded browsers may expose this API while denying rich writes. */
    }
  }
  let rich = false;
  const write = (event: ClipboardEvent) => {
    if (!event.clipboardData) return;
    event.clipboardData.setData("text/plain", tsv);
    event.clipboardData.setData("text/html", html);
    event.preventDefault();
    rich = true;
  };
  document.addEventListener("copy", write);
  try {
    if (document.execCommand?.("copy") && rich) return true;
  } catch {
    // Older WebViews may refuse execCommand while still allowing writeText.
  } finally {
    document.removeEventListener("copy", write);
  }
  await navigator.clipboard.writeText(tsv);
  return false;
}
