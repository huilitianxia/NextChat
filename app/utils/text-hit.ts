import { attachmentPreview } from "./attachment-policy";

export function matchingAttachment(text: string, query: string) {
  if (!query.trim() || !text.includes("[附件：")) return;
  const preview = attachmentPreview(text);
  if (!preview) return;
  const question = preview.question.toLowerCase();
  const terms = query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .slice(0, 12)
    .filter((word) => !question.includes(word));
  if (!terms.length) return;
  const index = preview.files.findIndex((file) => {
    const name = file.name.toLowerCase();
    const body = file.source.toLowerCase();
    return terms.some((word) => !name.includes(word) && body.includes(word));
  });
  return index >= 0 ? index : undefined;
}

// Search only text rendered as the message itself. The student's selection
// and React-owned Markdown tree must survive finding and leaving a result.
export function findVisibleRanges(block: Element, query: string): Range[] {
  const words = Array.from(
    new Set(query.trim().split(/\s+/).filter(Boolean).slice(0, 12)),
  );
  if (!words.length) return [];
  const pattern = new RegExp(
    words
      .sort((a, b) => b.length - a.length)
      .map((token) => token.replace(/[.*+?^$\x7b\x7d()|[\]\\]/g, "\\$&"))
      .join("|"),
    "gi",
  );
  const ranges: Range[] = [];
  const doc = block.ownerDocument;
  const nodes = doc.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  let node: Node | null;
  while ((node = nodes.nextNode()) && ranges.length < 64) {
    const parent = node.parentElement;
    if (
      !parent ||
      parent.closest(
        "button,textarea,script,style,[hidden],[aria-hidden=true],.katex-mathml,svg",
      )
    )
      continue;
    const text = node.nodeValue;
    if (!text) continue;
    pattern.lastIndex = 0;
    let match;
    while ((match = pattern.exec(text)) && ranges.length < 64) {
      const range = doc.createRange();
      range.setStart(node, match.index);
      range.setEnd(node, match.index + match[0].length);
      if (
        typeof range.getClientRects === "function" &&
        !range.getClientRects().length
      )
        continue;
      ranges.push(range);
    }
  }
  return ranges;
}

// A match in an uploaded document or a wide code block can be clipped by
// multiple scrollers. Position the innermost one first, then the chat list.
export function revealNestedHit(
  hit: Range,
  start: HTMLElement,
  list: HTMLElement,
) {
  if (typeof hit.getBoundingClientRect !== "function") return;
  for (
    let node: HTMLElement | null = start;
    node && node !== list;
    node = node.parentElement
  ) {
    if (
      !node.matches(
        "pre,code,[data-file-source],.code-block,table,[role=region]",
      )
    )
      continue;
    if (!node.clientWidth || !node.clientHeight) continue;
    const parent = node.getBoundingClientRect(),
      rect = hit.getBoundingClientRect();
    if (node.scrollHeight > node.clientHeight + 1)
      node.scrollTop +=
        rect.top - parent.top - Math.min(70, node.clientHeight / 4);
    if (
      node.scrollWidth > node.clientWidth + 1 &&
      (rect.left < parent.left || rect.right > parent.right)
    )
      node.scrollLeft +=
        rect.left - parent.left - Math.min(35, node.clientWidth / 4);
  }
}

// Older embedded browsers can still scroll to and outline the paragraph.
export function highlightRanges(ranges: Range[]) {
  const api = window as unknown as {
    Highlight?: new (...ranges: Range[]) => unknown;
    CSS?: { highlights?: Map<string, unknown> };
  };
  const registry = api.CSS?.highlights;
  if (!ranges.length || !registry || !api.Highlight) return;
  const mark = new api.Highlight(...ranges);
  registry.set("campus-find", mark);
  return () => {
    if (registry.get("campus-find") === mark) registry.delete("campus-find");
  };
}
