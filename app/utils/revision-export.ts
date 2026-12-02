import type { PDFFont } from "pdf-lib";
import { saveFile } from "./doc-io";
import { documentRevisionPages } from "./document-revision";

const fontFamily = "NextChat Document SC";
const pageSize = { width: 595.28, height: 841.89 }; // A4, in points
const margin = 54;
const fontSize = 12;
const lineHeight = 20;

type Coverage = "Common" | "Regular";

async function loadTypeface(coverage: Coverage) {
  const [{ default: fontkit }, response] = await Promise.all([
    import("@pdf-lib/fontkit"),
    fetch(`/document-fonts/NextChatDocumentSC-${coverage}.ttf`),
  ]);
  if (!response.ok) throw new Error("未能加载中文导出字体，请重试。");
  const bytes = new Uint8Array(await response.arrayBuffer());
  return { bytes, fontkit, face: fontkit.create(bytes) };
}
const typefaces = new Map<Coverage, ReturnType<typeof loadTypeface>>();

function getTypeface(coverage: Coverage) {
  const existing = typefaces.get(coverage);
  if (existing) return existing;
  const pending = loadTypeface(coverage).catch((error) => {
    typefaces.delete(coverage);
    throw error;
  });
  typefaces.set(coverage, pending);
  return pending;
}
type Typeface = Awaited<ReturnType<typeof loadTypeface>>;

async function documentTypeface(pages: string[]) {
  let font = await getTypeface("Common");
  let complete = false;
  const seen = new Set<string>();
  for (const page of pages) {
    for (const character of page) {
      if (character === "\n" || character === "\t" || seen.has(character))
        continue;
      seen.add(character);
      const code = character.codePointAt(0)!;
      if (!complete && code >= 32 && !font.face.hasGlyphForCodePoint(code)) {
        font = await getTypeface("Regular");
        complete = true;
      }
      if (code < 32 || !font.face.hasGlyphForCodePoint(code)) {
        const label = "U+" + code.toString(16).toUpperCase().padStart(4, "0");
        throw new Error(
          `导出字体无法完整呈现「${character}」(${label})。请保留原文，或替换该字符后重新导出。`,
        );
      }
    }
  }
  return font;
}

async function wordDocument(pages: string[], title: string, font: Typeface) {
  const d = await import("docx");
  const textFont = {
    ascii: fontFamily,
    hAnsi: fontFamily,
    eastAsia: fontFamily,
    cs: fontFamily,
  };
  const paragraphs = pages.flatMap((page, pageIndex) =>
    page.split("\n").map(
      (line, lineIndex) =>
        new d.Paragraph({
          pageBreakBefore: pageIndex > 0 && lineIndex === 0,
          children: [
            new d.TextRun({
              font: textFont,
              children: line
                .split("\t")
                .flatMap((text, index) =>
                  index ? [new d.Tab(), text] : [text],
                ),
            }),
          ],
        }),
    ),
  );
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
                lineRule: d.LineRuleType.EXACT,
              },
            },
          },
        },
      },
      sections: [
        {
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
          children: paragraphs,
        },
      ],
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
