import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import { normalizeMarkdownMath } from "./markdown-math";

// Used in the lazy report view only. Keep code, ordinary links and formulas
// distinct from real image nodes in the same Markdown dialect as the preview.
const markdown = unified().use(remarkParse).use(remarkGfm).use(remarkMath);
export function renderedReportFigures(body: string): string[] {
  const urls: string[] = [];
  type Node = { type: string; url?: string; children?: Node[] };
  function visit(node: Node) {
    if (node.type === "image" && node.url) urls.push(node.url);
    if (node.type === "imageReference") urls.push("reference-style");
    node.children?.forEach(visit);
  }
  visit(markdown.parse(normalizeMarkdownMath(body)));
  return urls;
}
