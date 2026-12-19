import { checkAbort } from "./check-abort";
import {
  AttachmentTextBuffer,
  attachmentCharacterCount,
} from "./attachment-policy";

const DRAWING_NAMESPACES = [
  "http://schemas.openxmlformats.org/drawingml/2006/main",
  "http://purl.oclc.org/ooxml/drawingml/main",
];
const RELATIONSHIP_NAMESPACES = [
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
  "http://purl.oclc.org/ooxml/officeDocument/relationships",
];
const READ_ERROR =
  "无法读取此 PPTX，请确认文件未损坏或加密，或另存为 PDF 后重试。";

function targetsFor(xml: Document, part: string, type: string) {
  const targets = new Map<string, string>();
  for (const rel of xml.getElementsByTagNameNS("*", "Relationship")) {
    const id = rel.getAttribute("Id");
    const target = rel.getAttribute("Target");
    if (
      !id ||
      !target ||
      !rel.getAttribute("Type")?.endsWith("/" + type) ||
      rel.getAttribute("TargetMode") === "External"
    )
      continue;
    const path = new URL(target, "https://pptx.invalid/" + part);
    if (path.origin === "https://pptx.invalid" && !path.search && !path.hash)
      targets.set(id, decodeURIComponent(path.pathname.slice(1)));
  }
  return targets;
}

function paragraphText(paragraph: Element) {
  return Array.from(
    paragraph.getElementsByTagNameNS(paragraph.namespaceURI, "*"),
    (node) =>
      node.localName === "t"
        ? node.textContent
        : node.localName === "br"
        ? "\n"
        : "",
  ).join("");
}

function slideLines(xml: Document, verifyTextOnly: boolean) {
  const lines: string[] = [];
  let table: Element | undefined;
  for (const node of xml.getElementsByTagName("*")) {
    if (!DRAWING_NAMESPACES.includes(node.namespaceURI ?? "")) continue;
    if (node.localName === "tbl") {
      table = node;
      lines.push("表格（按行排列）");
      for (const row of node.getElementsByTagNameNS(node.namespaceURI, "tr")) {
        const cells = Array.from(
          row.getElementsByTagNameNS(node.namespaceURI, "tc"),
          (cell) =>
            Array.from(
              cell.getElementsByTagNameNS(node.namespaceURI, "p"),
              paragraphText,
            )
              .join(" ")
              .trim(),
        );
        lines.push(cells.join("\t"));
      }
    } else if (node.localName === "p" && !table?.contains(node)) {
      const value = paragraphText(node);
      if (verifyTextOnly && (!value.trim() || value.trim() !== value))
        throw new Error(READ_ERROR);
      if (value.trim()) lines.push(value.trim());
    }
  }
  return lines;
}

function speakerNotes(xml: Document) {
  const lines: string[] = [];
  for (const shape of xml.getElementsByTagNameNS("*", "sp")) {
    const placeholder = shape.getElementsByTagNameNS("*", "ph")[0];
    if (
      placeholder &&
      ["sldImg", "sldNum", "hdr", "ftr", "dt"].includes(
        placeholder.getAttribute("type") ?? "",
      )
    )
      continue;
    for (const p of shape.getElementsByTagNameNS("*", "p")) {
      if (!DRAWING_NAMESPACES.includes(p.namespaceURI ?? "")) continue;
      const value = paragraphText(p).trim();
      if (value) lines.push(value);
    }
  }
  return lines;
}

export async function extractPresentationText(
  data: ArrayBuffer,
  text: AttachmentTextBuffer,
  signal?: AbortSignal,
  range?: { start: number; end: number },
  verifyTextOnly = false,
) {
  try {
    const { default: JSZip } = await import("jszip");
    const zip = await JSZip.loadAsync(data);
    if (
      verifyTextOnly &&
      Object.keys(zip.files).some((path) =>
        /^ppt\/(?:media|notesSlides|charts|comments|threadedComments|diagrams|embeddings|activeX|ink)\/.+/i.test(
          path,
        ),
      )
    )
      throw new Error(READ_ERROR);
    const readXml = async (path: string) => {
      checkAbort(signal);
      const source = await zip.file(path)?.async("string");
      checkAbort(signal);
      if (!source || /<!\s*(?:DOCTYPE|ENTITY)\b/i.test(source))
        throw new Error(READ_ERROR);
      const xml = new DOMParser().parseFromString(source, "application/xml");
      if (xml.getElementsByTagName("parsererror").length)
        throw new Error(READ_ERROR);
      return xml;
    };
    const [presentation, rels] = await Promise.all([
      readXml("ppt/presentation.xml"),
      readXml("ppt/_rels/presentation.xml.rels"),
    ]);
    const targets = targetsFor(rels, "ppt/presentation.xml", "slide");
    const slides = presentation.getElementsByTagNameNS("*", "sldId");
    const first = range?.start ?? 1;
    const last = range?.end ?? slides.length;
    if (first < 1 || last > slides.length || last < first)
      throw new Error(READ_ERROR);
    async function extractSlide(index: number) {
      const slide = slides[index];
      const id = RELATIONSHIP_NAMESPACES.map((ns) =>
        slide.getAttributeNS(ns, "id"),
      ).find(Boolean);
      const target = id && targets.get(id);
      if (!target) throw new Error(READ_ERROR);
      const relations = target.replace(/([^/]+)$/, "_rels/$1.rels");
      const [xml, links] = await Promise.all([
        readXml(target),
        zip.file(relations) ? readXml(relations) : undefined,
      ]);
      if (
        verifyTextOnly &&
        Array.from(xml.getElementsByTagName("*")).some(
          (node) =>
            [
              "pic",
              "graphicFrame",
              "cxnSp",
              "grpSp",
              "oleObj",
              "contentPart",
              "AlternateContent",
              "fld",
              "br",
              "buAutoNum",
              "buChar",
              "hlinkClick",
              "hlinkMouseOver",
              "blip",
              "custGeom",
              "timing",
            ].includes(node.localName) ||
            (node.localName === "prstGeom" &&
              node.getAttribute("prst") !== "rect") ||
            (node.localName === "sp" &&
              !node.getElementsByTagNameNS("*", "t").length),
        )
      )
        throw new Error(READ_ERROR);
      const paragraphs = slideLines(xml, verifyTextOnly);
      if (links) {
        const notes = targetsFor(links, target, "notesSlide");
        for (const note of notes.values()) {
          if (verifyTextOnly) throw new Error(READ_ERROR);
          const lines = speakerNotes(await readXml(note));
          if (lines.length) paragraphs.push("演讲者备注：", ...lines);
        }
      }
      if (verifyTextOnly && !paragraphs.length) throw new Error(READ_ERROR);
      return paragraphs.join("\n") || "此页无可提取的文字。";
    }

    // JSZip yields between reads. Small batches avoid a long chain of
    // timers on WebKit while preserving slide order and text offsets.
    const batchSize = 6;
    const pageStarts: number[] = [];
    for (let start = first - 1; start < last; start += batchSize) {
      checkAbort(signal);
      const count = Math.min(batchSize, last - start);
      const pages = await Promise.all(
        Array.from({ length: count }, (_, i) => extractSlide(start + i)),
      );
      checkAbort(signal);
      pages.forEach((content, i) => {
        pageStarts.push(text.characterCount);
        if (text.characterCount) text.append("\n\n");
        text.append(`[第 ${start + i + 1} 张幻灯片]\n${content}`);
      });
    }
    return { pages: slides.length, pageStarts };
  } catch {
    checkAbort(signal);
    throw new Error(READ_ERROR);
  }
}

export async function editablePresentationSource(file: File, expected: string) {
  const buffer = new AttachmentTextBuffer(attachmentCharacterCount(expected));
  try {
    await extractPresentationText(
      await file.arrayBuffer(),
      buffer,
      undefined,
      undefined,
      true,
    );
    if (
      buffer.characterCount !== attachmentCharacterCount(expected) ||
      buffer.text !== expected
    )
      throw new Error(READ_ERROR);
    return expected;
  } catch {
    throw new Error(
      "此课件无法核对为完整的纯文字幻灯片。可继续问答，或另存为文字版 PDF 后选择需要修订的页码。",
    );
  }
}
