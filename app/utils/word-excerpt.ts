import { attachmentCharacterCount, characterPrefix } from "./attachment-policy";
import { hideCredentials } from "./local-privacy";

export type WordHeading = { offset: number; level: number; title?: string };
export type WordTemplateInfo = {
  forms: number;
  objects: number;
  incompleteTables: boolean;
};
export type WordSection = { title: string; text: string; characters: number };
export type WordExcerpt = {
  sourcePages: number;
  remainingPages: number;
  sections: WordSection[];
  characters: number;
  redacted: boolean;
  template?: WordTemplateInfo;
};

// Retain the locations of real Word headings while flattening. Matching by
// title alone would also select identical entries in a table of contents.
export function wordBody(body: Element) {
  const headings: WordHeading[] = [];
  const blocks: string[] = [];
  let offset = 0;
  function walk(element: Element) {
    const tag = element.tagName;
    if (!/^(TABLE|P|H[1-6]|LI|BLOCKQUOTE)$/.test(tag)) {
      for (const child of element.children) walk(child);
      return;
    }
    let block = (element.textContent || "").trim();
    if (tag === "TABLE") {
      const rows = [...element.querySelectorAll("tr")].map((row) =>
        [...row.children]
          .map((cell) => (cell.textContent || "").trim().replace(/\s+/g, " "))
          .join("\t"),
      );
      block = "[表格]\n" + rows.join("\n");
    } else if (!block) return;
    else if (tag === "LI") block = "- " + block;
    else if (/^H[1-6]$/.test(tag))
      headings.push({ offset, level: Number(tag[1]) });
    blocks.push(block);
    offset += block.length + 2;
  }
  walk(body);
  return { text: blocks.join("\n\n").trim(), headings };
}

// In unstyled handouts only treat short standalone lines as headings. Never
// interpret a table of contents' trailing numbers as physical page positions.
const lesson =
  /^(?:(?:实验|实训|项目|任务)\s*[一二三四五六七八九十百零〇0-9０-９]+|第\s*[一二三四五六七八九十百零〇0-9０-９]+\s*[章节篇讲]|(?:chapter|experiment|lab)\s+\d+)(?:$|[\s.．、：:（(—-])/i;

function chapterStarts(text: string, headings: WordHeading[]) {
  const levels = new Map<number, number>();
  for (const { level } of headings)
    levels.set(level, (levels.get(level) || 0) + 1);
  const primary = [...levels.keys()]
    .sort()
    .find((level) => levels.get(level)! >= 2);
  const starts = new Set<number>();
  for (const { level, offset } of headings)
    if (
      level <= (primary ?? 6) ||
      lesson.test(text.slice(offset, offset + 90).split("\n", 1)[0])
    )
      starts.add(offset);
  if (starts.size < 2) {
    for (const match of text.matchAll(/^([^\n]{1,90})$/gm)) {
      // Table rows use single newlines; they belong to the enclosing chapter.
      const at = match.index!;
      if (at && !text.startsWith("\n\n", at - 2)) continue;
      const line = match[1].trim();
      if (lesson.test(line) && !/(?:\.{2,}|…|\t)\s*\d+$/.test(line))
        starts.add(at);
    }
  }
  return [...starts].sort((a, b) => a - b);
}

function shortTitle(value: string) {
  const line = value.split("\n", 1)[0].trim().replace(/\s+/g, " ");
  const brief = characterPrefix(line, 42);
  return brief === line ? brief : brief + "…";
}

export function wordExcerptOptions(
  raw: string,
  headings: WordHeading[],
  sourcePages: number,
  remainingPages: number,
  available: number,
  template?: WordTemplateInfo,
): WordExcerpt {
  // Mask the whole document before splitting, including keys spanning paragraphs.
  const text = hideCredentials(raw);
  const redacted = text !== raw;
  const chapters = chapterStarts(text, redacted ? [] : headings);
  const boundaries = new Set(chapters);
  const labels = new Map(
    redacted
      ? []
      : headings.map(({ offset, title }) => [offset, title] as const),
  );
  const starts = [0, ...chapters.filter((at) => at > 0), text.length];
  const sections: WordSection[] = [];
  for (let i = 0; i < starts.length - 1; i++) {
    const start = starts[i];
    const end = starts[i + 1];
    const named = boundaries.has(start);
    const title = named
      ? shortTitle(labels.get(start) ?? text.slice(start, end))
      : chapters.length
      ? "文档开头"
      : "";
    const limit = Math.max(800, Math.min(available, named ? 12000 : 2400));
    let cursor = start;
    let part = 0;
    // Prefer real paragraph boundaries. A single enormous paragraph is
    // split by code point, so every part remains usable on a phone.
    while (cursor < end) {
      let stop =
        cursor + characterPrefix(text.slice(cursor, end), limit).length;
      if (stop < end) {
        const line = text
          .slice(cursor, Math.min(stop + 2, end))
          .lastIndexOf("\n\n");
        if (line > 0) stop = cursor + line + 2;
      }
      const chunk = text.slice(cursor, stop).trim();
      if (chunk) {
        part++;
        sections.push({
          title: title
            ? title + (part === 1 ? "" : `（续 ${part}）`)
            : shortTitle(chunk),
          text: text.slice(cursor, stop),
          characters: attachmentCharacterCount(chunk),
        });
      }
      cursor = stop;
    }
  }
  return {
    sourcePages,
    remainingPages,
    sections,
    redacted,
    template,
    characters: attachmentCharacterCount(text),
  };
}

export function wordExcerptText(
  sections: WordSection[],
  selected: ReadonlySet<number>,
) {
  let previous = -1;
  let text = "";
  sections.forEach((section, index) => {
    if (!selected.has(index)) return;
    if (previous >= 0 && previous + 1 !== index) text = text.trimEnd() + "\n\n";
    text += section.text;
    previous = index;
  });
  return text.trim();
}
