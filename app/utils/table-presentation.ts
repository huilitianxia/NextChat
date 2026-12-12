import { createPresentation } from "./slides";
import { textWidth, wrapSlideText } from "./deck-scene";

type TableSheet = {
  rows: string[][];
  heights: number[];
  widths: number[];
  font: number;
  start: number;
  first: number;
  last: number;
};
const tooBig = "这张表不适合整表投影，请导出 Excel 或选取部分行列后再排版。";
const tableWidth = 12;
const heightBudget = 5.34;

export function tableSheets(data: readonly string[][]) {
  const cols = data[0]?.length;
  if (!cols || data.length < 2 || data.some((row) => row.length !== cols))
    throw new Error("请使用包含完整表头与数据行的表格。");
  if (cols > 30 || data.length > 501) throw new Error(tooBig);
  if (
    data.some((row) =>
      row.some(
        (cell) =>
          cell.length > 450 || /[\u0000-\u0008\u000b-\u001f]/.test(cell),
      ),
    )
  )
    throw new Error(tooBig);
  const sheets: TableSheet[] = [];
  // Preserve the identifier column on every group of a wide table.
  for (let start = 1; start < Math.max(2, cols); start += 5) {
    const last = Math.min(start + 4, cols - 1);
    const part = data.map((row) => [row[0], ...row.slice(start, last + 1)]);
    const count = part[0].length;
    const font = count >= 5 ? 14 : data.length < 7 ? 18 : 16;
    const weights = part[0].map((_, i) =>
      Math.sqrt(
        Math.min(40, Math.max(3, ...part.map((row) => textWidth(row[i])))),
      ),
    );
    const sum = weights.reduce((a, b) => a + b, 0);
    const widths = weights.map(
      (w) => 1.08 + ((tableWidth - 1.08 * count) * w) / sum,
    );
    const heights = part.map((row, r) => {
      const lines = Math.max(
        1,
        ...row.map(
          (cell, c) =>
            wrapSlideText(cell, ((widths[c] - 0.29) * 72) / (font * 1.12))
              .length,
        ),
      );
      return Math.max(r === 0 ? 0.57 : 0.48, (lines * font * 1.52) / 72 + 0.19);
    });
    let row = 1;
    while (row < part.length) {
      const first = row;
      let height = heights[0];
      while (row < part.length && height + heights[row] <= heightBudget)
        height += heights[row++];
      if (first === row || sheets.length >= 80) throw new Error(tooBig);
      sheets.push({
        rows: [part[0], ...part.slice(first, row)],
        heights: [heights[0], ...heights.slice(first, row)],
        font,
        widths,
        start: first,
        first: start,
        last,
      });
    }
  }
  return sheets;
}

export async function tablePresentation(
  data: readonly string[][],
  title: string,
) {
  const sheets = tableSheets(data);
  const pptx = await createPresentation(title);
  for (const [index, page] of sheets.entries()) {
    const slide = pptx.addSlide();
    slide.background = { color: "FCFEFD" };
    slide.addShape(pptx.ShapeType.rect, {
      x: 0.65,
      y: 0.49,
      w: 0.08,
      h: 0.37,
      line: { transparency: 100 },
      fill: { color: "087365" },
    });
    slide.addText(title, {
      x: 0.88,
      y: 0.27,
      w: 11.65,
      h: 0.77,
      bold: true,
      fontFace: "Microsoft YaHei",
      fontSize: 26,
      color: "132F31",
      fit: "shrink",
      margin: 0,
    });
    const markers = [
      "第 " +
        page.start +
        "–" +
        (page.start + page.rows.length - 2) +
        " 行，共 " +
        (data.length - 1) +
        " 行",
    ];
    if (data[0].length > 6)
      markers.push(
        "首列及第 " + (page.first + 1) + "–" + (page.last + 1) + " 列",
      );
    slide.addText(markers.join("   /   "), {
      x: 0.71,
      w: 10,
      y: 6.83,
      h: 0.3,
      fontFace: "Microsoft YaHei",
      fontSize: 12,
      color: "476D6A",
      margin: 0,
    });
    slide.addText(String(index + 1) + " / " + sheets.length, {
      x: 11.3,
      y: 6.83,
      w: 1.3,
      h: 0.3,
      align: "right",
      color: "087365",
      fontSize: 12,
      bold: true,
      margin: 0,
    });
    slide.addTable(
      page.rows.map((row, i) =>
        row.map((text, c) => ({
          text,
          options: {
            bold: i === 0 || c === 0,
            color: i ? "183C3B" : "FFFFFF",
            fill: { color: !i ? "0A7265" : i % 2 ? "FFFFFF" : "EFF6F3" },
          },
        })),
      ),
      {
        x: 0.67,
        y: 1.23,
        w: tableWidth,
        rowH: page.heights,
        colW: page.widths,
        autoPage: false,
        border: { type: "solid", pt: 0.6, color: "D6E6E1" },
        fontFace: "Microsoft YaHei",
        fontSize: page.font,
        margin: [0.05, 0.12, 0.05, 0.12],
        valign: "middle",
        objectName: "可编辑数据表",
      },
    );
  }
  return (await pptx.write({ outputType: "blob", compression: true })) as Blob;
}

export function tableHeading(table: HTMLElement) {
  const head = Array.from(
    table.closest(".markdown-body")?.querySelectorAll("h1,h2,h3,h4,h5,h6") ??
      [],
  )
    .filter(
      (h) =>
        (h.compareDocumentPosition(table) &
          Node.DOCUMENT_POSITION_FOLLOWING) !==
        0,
    )
    .at(-1);
  const label = head?.textContent?.replace(/\s+/g, " ").trim();
  return label && label.length <= 65 ? label : "课堂数据对照表";
}
