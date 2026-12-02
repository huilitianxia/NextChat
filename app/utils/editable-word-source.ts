// Read paragraph and run boundaries directly. The chat extractor is intentionally
// lossy (e.g. Mammoth omits headers), so its summary alone cannot certify a full draft.
export async function editableWordSource(file: File): Promise<string> {
  const { default: JSZip } = await import("jszip");
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const unsupported = () =>
    new Error(
      "这份 Word 含有当前文本重排无法完整保留的结构。可继续问答，或将需要修改的正文另存为纯文本文档。",
    );
  if (
    Object.keys(zip.files).some((path) =>
      /^word\/(?:header\d*\.xml|footer\d*\.xml|comments\.xml|media\/|embeddings\/)/i.test(
        path,
      ),
    )
  )
    throw unsupported();
  const ns = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
  // Word writers often create both note parts even when the document has no
  // notes. Their built-in separator runs carry no authored content.
  const separatorElements = new Set([
    "p",
    "pPr",
    "pStyle",
    "spacing",
    "r",
    "rPr",
    "rStyle",
    "footnoteRef",
    "endnoteRef",
    "separator",
    "continuationSeparator",
  ]);
  for (const note of ["footnote", "endnote"]) {
    const part = zip.file(`word/${note}s.xml`);
    if (!part) continue;
    const root = new DOMParser().parseFromString(
      await part.async("string"),
      "application/xml",
    ).documentElement;
    if (
      root.namespaceURI !== ns ||
      root.localName !== note + "s" ||
      root.textContent?.trim()
    )
      throw unsupported();
    for (const entry of root.children) {
      if (
        entry.namespaceURI !== ns ||
        entry.localName !== note ||
        !["separator", "continuationSeparator"].includes(
          entry.getAttributeNS(ns, "type") ?? "",
        ) ||
        Array.from(entry.getElementsByTagName("*")).some(
          (el) =>
            el.namespaceURI !== ns || !separatorElements.has(el.localName),
        )
      )
        throw unsupported();
    }
  }
  const source = await zip.file("word/document.xml")?.async("string");
  if (!source) throw new Error("未能读取 Word 正文。");
  const xml = new DOMParser().parseFromString(source, "application/xml");
  const body = xml.getElementsByTagNameNS(ns, "body")[0];
  if (!body || xml.getElementsByTagName("parsererror").length)
    throw new Error("未能核对 Word 正文结构。");
  const rendered = body.getElementsByTagNameNS(
    ns,
    "lastRenderedPageBreak",
  ).length;
  const properties = await zip.file("docProps/app.xml")?.async("string");
  const declared =
    properties &&
    Number(
      new DOMParser()
        .parseFromString(properties, "application/xml")
        .getElementsByTagNameNS("*", "Pages")[0]?.textContent,
    );
  const useRendered = !!rendered && (!declared || rendered + 1 === declared);

  function inline(node: Element): string {
    if (node.namespaceURI !== ns) throw unsupported();
    switch (node.localName) {
      case "pPr":
        if (
          ["numPr", "sectPr"].some(
            (tag) => node.getElementsByTagNameNS(ns, tag).length,
          )
        )
          throw unsupported();
        const pageBreak = node.getElementsByTagNameNS(ns, "pageBreakBefore")[0];
        return !useRendered &&
          pageBreak &&
          pageBreak.getAttributeNS(ns, "val") !== "0"
          ? "\n"
          : "";
      case "rPr":
      case "proofErr":
      case "bookmarkStart":
      case "bookmarkEnd":
        return "";
      case "r":
        return Array.from(node.children, inline).join("");
      case "t":
        return node.textContent ?? "";
      case "tab":
        return "\t";
      case "br":
        if (node.getAttributeNS(ns, "type") === "page")
          return useRendered ? "" : "\n\n";
        if (node.getAttributeNS(ns, "type") === "column") throw unsupported();
        return "\n";
      case "lastRenderedPageBreak":
        return useRendered ? "\n\n" : "";
      case "cr":
        return "\n";
      default:
        throw unsupported();
    }
  }
  const text = Array.from(body.children)
    .filter((node) => node.namespaceURI !== ns || node.localName !== "sectPr")
    .map((p) => {
      if (p.namespaceURI !== ns || p.localName !== "p") throw unsupported();
      return Array.from(p.children, inline).join("");
    })
    .join("\n");
  if (!text.trim()) throw new Error("Word 中没有可编辑的正文段落。");
  return text;
}
