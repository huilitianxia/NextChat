// Word pagination is layout dependent. A cached page total alone cannot tell
// where a chapter starts. Offer page selection only when actual break positions
// agree with the total. Otherwise the caller can offer a text-only excerpt.
export async function wordPagination(data: ArrayBuffer) {
  const { default: JSZip } = await import("jszip");
  const zip = await JSZip.loadAsync(data);
  const detail = await zip.file("docProps/app.xml")?.async("string");
  const parser = new DOMParser();
  const stats = detail && parser.parseFromString(detail, "application/xml");
  const declared = Number(
    stats && stats.getElementsByTagNameNS("*", "Pages")[0]?.textContent,
  );
  const source = await zip.file("word/document.xml")?.async("string");
  if (!source) throw new Error("未能读取 Word 正文。");
  const xml = parser.parseFromString(source, "application/xml");
  const body = xml.getElementsByTagNameNS("*", "body")[0];
  if (!body || xml.getElementsByTagName("parsererror").length)
    throw new Error("未能读取 Word 分页结构。");
  const ns = body.namespaceURI;
  const nodes = Array.from(body.getElementsByTagNameNS(ns, "*"));
  // A saved layout can contain both the explicit break command and its
  // resulting lastRenderedPageBreak marker. Prefer the complete rendered map.
  const rendered = nodes.filter(
    (node) => node.localName === "lastRenderedPageBreak",
  ).length;
  const useRendered = rendered > 0 && (!declared || rendered + 1 === declared);
  const parts: string[][] = [[]];
  for (const node of nodes) {
    if (
      (useRendered && node.localName === "lastRenderedPageBreak") ||
      (!useRendered &&
        ((node.localName === "br" &&
          node.getAttributeNS(ns, "type") === "page") ||
          (node.localName === "pageBreakBefore" &&
            node.getAttributeNS(ns, "val") !== "0")))
    ) {
      parts.push([]);
    } else if (node.localName === "t") {
      parts[parts.length - 1].push(node.textContent ?? "");
    } else if (node.localName === "p" || node.localName === "br") {
      parts[parts.length - 1].push("\n");
    } else if (node.localName === "tab") {
      parts[parts.length - 1].push("\t");
    }
  }
  const pages = Math.max(
    Number.isSafeInteger(declared) ? declared : 0,
    parts.length,
  );
  return {
    pages,
    pageTexts:
      pages === parts.length
        ? parts.map((parts) => parts.join("").trim())
        : undefined,
  };
}
