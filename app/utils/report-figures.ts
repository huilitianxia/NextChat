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
/** Normalize unusual inline figures before assigning any editable offsets.
 * Keep code examples inert, and keep the URL tied to the original upload.
 * Captions with math are ordinary Markdown so all four renderers can read it. */
export function canonicalFigures(source: string) {
  if (!source.includes("![")) return source;
  const tree = markdown.parse(normalizeMarkdownMath(source, true));
  type Item = {
    type: string;
    url?: string;
    children?: Item[];
    position?: { start: { offset?: number }; end: { offset?: number } };
  };
  const edits: { start: number; end: number; after: string }[] = [];
  for (const node of tree.children as Item[]) {
    const figures: string[] = [];
    function walk(child: Item, parent?: Item) {
      if (
        child.type === "image" &&
        child.url &&
        /^upload:\/\/img_[1-9]\d*$/.test(child.url)
      ) {
        const left = child.position?.start.offset,
          right = child.position?.end.offset;
        if (left === undefined || right === undefined) return;
        const token = source.slice(left, right),
          alt = token.slice(2, token.lastIndexOf("]("));
        const separate = /\\[([]|\$[^$]+\$/.test(alt);
        const frame = "![" + (separate ? "" : alt) + "](" + child.url + ")";
        const picture = frame + (separate ? "\n\n" + alt : "");
        if (node.type === "paragraph" && parent === node) {
          if (node.children?.length === 1 && !separate) return;
          edits.push({
            start: left,
            end: right,
            after: "\n\n" + picture + "\n\n",
          });
        } else {
          // A full photograph in a table or a link is unreadable on A4.
          // Keep the caption in place and lay the figure below the block.
          edits.push({ start: left, end: right, after: alt || "配图" });
          figures.push("![](" + child.url + ")");
        }
        return;
      }
      child.children?.forEach((n) => walk(n, child));
    }
    walk(node);
    const at = node.position?.end.offset;
    if (figures.length && at !== undefined)
      edits.push({ start: at, end: at, after: "\n\n" + figures.join("\n\n") });
  }
  if (!edits.length) return source;
  const spans: string[] = [];
  let cursor = 0;
  for (const { start, end, after } of edits) {
    spans.push(source.slice(cursor, start), after);
    cursor = end;
  }
  spans.push(source.slice(cursor));
  return spans.join("").trim();
}
