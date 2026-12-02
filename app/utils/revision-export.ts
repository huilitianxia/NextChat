import type { PDFFont } from "pdf-lib";
import { saveFile } from "./doc-io";
import { documentRevisionPages } from "./document-revision";

import {
  documentTypeface,
  fontFamily,
  type Typeface,
} from "./document-typeface";
const pageSize = { width: 595.28, height: 841.89 }; // A4, in points
const margin = 54;
const fontSize = 12;
const lineHeight = 20;

async function wordDocument(pages: string[], title: string, font: Typeface) {
  const d = await import("docx");
  const textFont = {
    ascii: fontFamily,
    hAnsi: fontFamily,
    eastAsia: fontFamily,
    cs: fontFamily,
  };
  const bodies = [];
  for (const page of pages) {
    if (/\$|\\[([]|^\s*(?:\x60{3,}|~{3,})|\|.*\n\s*\|?\s*:?-{3,}/m.test(page)) {
      const { wordBody } = await import("./doc-io");
      bodies.push(await wordBody(page, undefined, true));
    } else {
      bodies.push(
        page.split("\n").map(
          (line) =>
            new d.Paragraph({
              children: [
                new d.TextRun({
                  font: textFont,
                  children: line
                    .split("\t")
                    .flatMap((text, i) => (i ? [new d.Tab(), text] : [text])),
                }),
              ],
            }),
        ),
      );
    }
  }
  return d.Packer.toBlob(
    new d.Document({
      title,
      creator: "NextChat",
      // docx types the embedding input as Node Buffer. Its OOXML writer reads byte
      // slices from a Uint8Array; the browser does not need a global Buffer shim.
      fonts: [
        {
          name: fontFamily,
          data: font.bytes as Buffer,
          // Tell Word's East Asian font selector that the embedded face is Chinese.
          characterSet: d.CharacterSet.GB_2312,
        },
      ],
      styles: {
        default: {
          document: {
            run: { font: textFont, size: fontSize * 2 },
            paragraph: {
              spacing: {
                before: 0,
                after: 0,
                line: lineHeight * 20,
                lineRule: d.LineRuleType.AT_LEAST,
              },
            },
          },
        },
      },
      sections: bodies.map((children) => ({
        properties: {
          page: {
            size: {
              width: Math.round(pageSize.width * 20),
              height: Math.round(pageSize.height * 20),
            },
            margin: {
              top: margin * 20,
              bottom: margin * 20,
              left: margin * 20,
              right: margin * 20,
            },
          },
        },
        children,
      })),
    }),
  );
}

// Measure the font which will actually be embedded. Do not depend on the
// browser's Chinese font fallback or split a supplementary character in half.
function lineWriter(font: PDFFont) {
  const widths = new Map<string, number>();
  const maxWidth = pageSize.width - 2 * margin;
  function measure(character: string) {
    let width = widths.get(character);
    if (width === undefined) {
      width = font.widthOfTextAtSize(character, fontSize);
      widths.set(character, width);
    }
    return width;
  }
  return (line: string, draw: (value: string) => void) => {
    let buffer = "";
    let width = 0;
    // Keep ordinary Latin words together. Chinese and overlong words may
    // wrap between characters, without removing any whitespace or text.
    for (const token of line
      .replace(/\t/g, "    ")
      .match(/[a-zA-Z0-9]+|./gsu) ?? []) {
      if (buffer && token.length > 1 && /^[a-zA-Z0-9]/.test(token)) {
        const wordWidth = Array.from(token).reduce(
          (sum, c) => sum + measure(c),
          0,
        );
        if (wordWidth <= maxWidth && width + wordWidth > maxWidth) {
          draw(buffer);
          buffer = "";
          width = 0;
        }
      }
      for (const character of token) {
        const advance = measure(character);
        if (buffer && width + advance > maxWidth) {
          draw(buffer);
          buffer = "";
          width = 0;
        }
        buffer += character;
        width += advance;
      }
    }
    draw(buffer);
  };
}

async function pdfDocument(pages: string[], title: string, type: Typeface) {
  const { PDFDocument } = await import("pdf-lib");
  const pdf = await PDFDocument.create();
  pdf.setTitle(title);
  pdf.registerFontkit(type.fontkit);
  // Keep the original glyph IDs and composite outlines. The fontkit runtime
  // subsetter can emit searchable Chinese text whose glyphs print blank.
  // Most documents already use the smaller, prebuilt static common font.
  const font = await pdf.embedFont(type.bytes, { subset: false });
  const writeLine = lineWriter(font);
  for (const text of pages) {
    let page = pdf.addPage([pageSize.width, pageSize.height]);
    let y = pageSize.height - margin - fontSize;
    const draw = (line: string) => {
      if (y < margin) {
        page = pdf.addPage([pageSize.width, pageSize.height]);
        y = pageSize.height - margin - fontSize;
      }
      if (line) page.drawText(line, { x: margin, y, font, size: fontSize });
      y -= lineHeight;
    };
    for (const line of text.split("\n")) writeLine(line, draw);
  }
  return new Blob([await pdf.save()], { type: "application/pdf" });
}

export async function downloadRevisedDocument(
  sourceName: string,
  fullText: string,
  format: "docx" | "pdf",
  isPdf: boolean,
  isCurrent: () => boolean = () => true,
  onReady?: (blob: Blob, filename: string) => void,
) {
  const pages = documentRevisionPages(fullText, isPdf).map((p) =>
    p.text.replace(/\r\n?/g, "\n"),
  );
  const title =
    (sourceName.replace(/\.[^.]+$/, "").slice(0, 110) || "文档") + "-修改稿";
  const font = await documentTypeface(pages);
  if (!isCurrent()) return;
  const file =
    format === "docx"
      ? await wordDocument(pages, title, font)
      : await pdfDocument(pages, title, font);
  if (isCurrent()) {
    const filename = title + "." + format;
    onReady?.(file, filename);
    await saveFile(file, filename);
  }
}
