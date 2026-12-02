import { normalizeMarkdownMath } from "./markdown-math";

async function mathML(latex: string, displayMode: boolean) {
  const { default: katex } = await import("katex");
  return katex
    .renderToString(latex, {
      output: "mathml",
      displayMode,
      throwOnError: true,
      trust: false,
      strict: "ignore",
      maxExpand: 1000,
      maxSize: 20,
    })
    .match(/<math\b[\s\S]*?<\/math>/)?.[0]
    ?.replace(/<annotation\b[^>]*>[\s\S]*?<\/annotation>/g, "");
}
export async function latexToOmml(
  latex: string,
  display = false,
): Promise<string | null> {
  if (typeof window === "undefined") throw new Error("请在浏览器中导出 Word。");
  if (!latex.trim() || latex.length > 12000) return null;
  try {
    const [mathml, { mml2omml }] = await Promise.all([
      mathML(latex, display),
      import("mathml2omml"),
    ]);
    if (!mathml) return null;
    const omml = mml2omml(mathml);
    const xml = new DOMParser().parseFromString(omml, "application/xml");
    if (
      xml.querySelector("parsererror") ||
      xml.documentElement.localName !== "oMath" ||
      !xml.getElementsByTagNameNS(
        "http://schemas.openxmlformats.org/officeDocument/2006/math",
        "t",
      ).length
    )
      return null;
    // The converter can leave bare operator text beside runs (e.g. sum i + sqrt x).
    // OMML requires runs; mixed text also makes docx's XML importer lose siblings.
    const mathNS = "http://schemas.openxmlformats.org/officeDocument/2006/math";
    const walker = xml.createTreeWalker(
      xml.documentElement,
      NodeFilter.SHOW_TEXT,
    );
    const bare: Node[] = [];
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement;
      if (
        node.textContent?.trim() &&
        parent?.namespaceURI === mathNS &&
        parent.localName !== "t"
      )
        bare.push(node);
    }
    for (const node of bare) {
      const run = xml.createElementNS(mathNS, "m:r"),
        text = xml.createElementNS(mathNS, "m:t");
      text.setAttributeNS(
        "http://www.w3.org/XML/1998/namespace",
        "xml:space",
        "preserve",
      );
      text.textContent = node.textContent;
      run.appendChild(text);
      node.parentNode!.replaceChild(run, node);
    }
    const normalized = new XMLSerializer().serializeToString(
      xml.documentElement,
    );
    return display
      ? `<m:oMathPara xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math">${normalized}</m:oMathPara>`
      : normalized;
  } catch {
    return null;
  }
}

// Use the presentation MathML, with explicit grouping for non-linear constructs.
// If KaTeX itself rejects a macro, its name and arguments remain available to
// identify the symbol, without inventing a mathematical interpretation for it.
export async function readableEquation(latex: string) {
  if (latex.length <= 12000) {
    try {
      const markup = await mathML(latex, false);
      if (markup) {
        const root = new DOMParser().parseFromString(
          markup,
          "application/xml",
        ).documentElement;
        const linear = (el: Element): string => {
          const a = Array.from(el.children, linear);
          if (!a.length) return el.textContent || "";
          switch (el.localName) {
            case "mfrac":
              return "(" + a[0] + ")/(" + a[1] + ")";
            case "msqrt":
              return "√(" + a.join("") + ")";
            case "mroot":
              return "root(" + a[0] + ", " + a[1] + ")";
            case "msub":
              return a[0] + "₍" + a[1] + "₎";
            case "msup":
              return a[0] + "^(" + a[1] + ")";
            case "msubsup":
              return a[0] + "₍" + a[1] + "₎^(" + a[2] + ")";
            case "mtr":
              return a.join(", ");
            case "mtable":
              return "[" + a.join("; ") + "]";
            default:
              return a.join("");
          }
        };
        if (root.localName === "math") return "【公式线性表示】" + linear(root);
      }
    } catch {
      /* Invalid macro or delimiter. Keep its readable operands below. */
    }
  }
  const notation = latex
    .replace(/\\([a-zA-Z]+)\b/g, "$1")
    .replace(/\\([^\s])/g, "$1")
    .replace(/\{/g, "(")
    .replace(/\}/g, ")");
  return "【未识别的公式，请核对符号】" + notation;
}

// Convert only math, GFM tables and fenced code in a revised source. Paragraphs,
// tabs, Markdown-looking names and blank lines outside these spans stay literal.
export function revisionWordNodes(source: string, tree: any) {
  type Span = { start: number; end: number; block: boolean; node: any };
  const spans: Span[] = [];
  function visit(node: any, top = false) {
    const start = node.position?.start.offset,
      end = node.position?.end.offset;
    const raw = source.slice(start, end);
    const block =
      top &&
      (node.type === "table" ||
        node.type === "math" ||
        (node.type === "code" && /^ {0,3}(?:\x60{3,}|~{3,})/.test(raw)));
    if (block || node.type === "inlineMath") {
      spans.push({ start, end, block, node });
      return;
    }
    if (node.type !== "code" && node.type !== "inlineCode")
      for (const child of node.children ?? []) visit(child);
  }
  for (const child of tree.children) visit(child, true);
  const result: any[] = [];
  let line: any[] = [],
    cursor = 0,
    pending = true;
  function flush() {
    result.push({ type: "paragraph", children: line });
    line = [];
  }
  function literal(text: string) {
    if (!text) return;
    const lines = text.split("\n");
    for (let i = 0; i < lines.length; i++) {
      if (i) flush();
      if (lines[i]) line.push({ type: "text", value: lines[i] });
    }
    pending = true;
  }
  for (const span of spans) {
    literal(source.slice(cursor, span.start));
    cursor = span.end;
    if (span.block) {
      if (line.length) flush();
      result.push(span.node);
      if (source[cursor] === "\n") cursor++;
      pending = cursor === source.length && source.endsWith("\n");
    } else {
      line.push(span.node);
      pending = true;
    }
  }
  literal(source.slice(cursor));
  if (pending) flush();
  return result;
}

export const normalizeMathDelimiters = normalizeMarkdownMath;
