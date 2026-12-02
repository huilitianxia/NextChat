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
      signal?.throwIfAborted();
      const source = await zip.file(path)?.async("string");
      if (!source || /<!\s*(?:DOCTYPE|ENTITY)\b/i.test(source))
        throw new Error(READ_ERROR);
      const xml = new DOMParser().parseFromString(source, "application/xml");
      if (xml.getElementsByTagName("parsererror").length)
        throw new Error(READ_ERROR);
      return xml;
    };
    const presentation = await readXml("ppt/presentation.xml");
    const rels = await readXml("ppt/_rels/presentation.xml.rels");
    const targets = new Map<string, string>();
    for (const rel of rels.getElementsByTagNameNS("*", "Relationship")) {
      const id = rel.getAttribute("Id");
      const target = rel.getAttribute("Target");
      if (
        !id ||
        !target ||
        rel.getAttribute("TargetMode") === "External" ||
        !rel.getAttribute("Type")?.endsWith("/slide")
      )
        continue;
      // Resolve the relationship within the package only. No resource is fetched.
      const path = new URL(target, "https://pptx.invalid/ppt/presentation.xml");
      if (
        path.origin === "https://pptx.invalid" &&
        !path.search &&
        !path.hash
      ) {
        targets.set(id, decodeURIComponent(path.pathname.slice(1)));
      }
    }
    const slides = presentation.getElementsByTagNameNS("*", "sldId");
    const first = range?.start ?? 1;
    const last = range?.end ?? slides.length;
    if (first < 1 || last > slides.length || last < first)
      throw new Error(READ_ERROR);
    const pageStarts: number[] = [];
    for (let index = first - 1; index < last; index++) {
      pageStarts.push(text.characterCount);
      const slide = slides[index];
      const id = RELATIONSHIP_NAMESPACES.map((ns) =>
        slide.getAttributeNS(ns, "id"),
      ).find(Boolean);
      const target = id && targets.get(id);
      if (!target) throw new Error(READ_ERROR);
      const xml = await readXml(target);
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
      const paragraphs = Array.from(xml.getElementsByTagNameNS("*", "p"))
        .filter((paragraph) =>
          DRAWING_NAMESPACES.includes(paragraph.namespaceURI ?? ""),
        )
        .map((paragraph) =>
          Array.from(
            paragraph.getElementsByTagNameNS(paragraph.namespaceURI, "t"),
            (node) => node.textContent ?? "",
          ).join(""),
        )
        .map((line) => {
          if (verifyTextOnly && (!line.trim() || line.trim() !== line))
            throw new Error(READ_ERROR);
          return line.trim();
        })
        .filter(Boolean);
      if (verifyTextOnly && !paragraphs.length) throw new Error(READ_ERROR);
      if (paragraphs.length) {
        if (text.characterCount) text.append("\n\n");
        text.append(`[第 ${index + 1} 张幻灯片]\n${paragraphs.join("\n")}`);
      }
    }
    return { pages: slides.length, pageStarts };
  } catch {
    signal?.throwIfAborted();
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
