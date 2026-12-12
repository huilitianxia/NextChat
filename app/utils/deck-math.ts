import type { CampusDeck, CampusSlide } from "./deck-schema";
import { normalizeMarkdownMath } from "./markdown-math";

const equation = /\$|\\[([]/;
export function hasSlideMath(deck: CampusDeck) {
  return (
    equation.test(deck.title) ||
    deck.slides.some((slide) =>
      [slide.title, slide.subtitle, slide.notes, ...slide.bullets].some(
        (value) => equation.test(value),
      ),
    )
  );
}

// Read only math nodes. Offsets use the same currency-safe, length-preserving pass
// as the full Word revision exporter, so prices and inline source stay literal.
export async function linearSlideMath(source: string): Promise<string> {
  if (!equation.test(source)) return source;
  const { markdownTree } = await import("./doc-io");
  const tree = await markdownTree(normalizeMarkdownMath(source, true), true);
  const spans: { start: number; end: number; expression: string }[] = [];
  function collect(node: any) {
    if (node.type === "math" || node.type === "inlineMath") {
      const start = node.position.start.offset,
        end = node.position.end.offset;
      if (
        node.type === "math" &&
        !/(?:\${2,}|\\\])\s*$/.test(source.slice(start, end))
      )
        return;
      spans.push({ start, end, expression: node.value });
      return;
    }
    if (!["code", "inlineCode", "html"].includes(node.type))
      for (const child of node.children ?? []) collect(child);
  }
  collect(tree);
  if (!spans.length) return source;
  const { readableEquation } = await import("./word-math");
  let cursor = 0,
    result = "";
  for (const { start, end, expression } of spans) {
    result += source.slice(cursor, start);
    result += (await readableEquation(expression)).replace(
      /^【公式线性表示】/,
      "",
    );
    cursor = end;
  }
  return result + source.slice(cursor);
}

// Keep the draft intact for the Word path, which can render native OMML.
export async function displayDeck(original: CampusDeck): Promise<CampusDeck> {
  if (!hasSlideMath(original)) return original;
  const memo = new Map<string, Promise<string>>();
  const render = (source: string) => {
    if (!equation.test(source)) return source;
    if (!memo.has(source)) memo.set(source, linearSlideMath(source));
    return memo.get(source)!;
  };
  const slides: CampusSlide[] = [];
  for (const slide of original.slides) {
    const bullets: string[] = [];
    for (const bullet of slide.bullets) bullets.push(await render(bullet));
    slides.push({
      ...slide,
      title: await render(slide.title),
      subtitle: await render(slide.subtitle),
      notes: await render(slide.notes),
      bullets,
    });
  }
  return { title: await render(original.title), slides };
}
