import { attachmentPreview, characterPrefix } from "./attachment-policy";
export type ReadingPage = {
  name: string;
  page: number;
  title: string;
  source: string;
  notice?: string;
};

export function referencedPages(answer: string) {
  const refs = new Set<number>();
  const prose = answer
    .slice(0, 180000)
    .replace(/^ {0,3}(\x60{3,}|~{3,})[^\n]*\n[\s\S]*?^ {0,3}\1[ \t]*$/gm, "")
    .replace(/\x60[^\x60\n]*\x60/g, "");
  for (const match of prose.matchAll(
    /(?:第\s*(\d{1,5})(?:\s*[-–—~至到]\s*(?:第\s*)?(\d{1,5}))?\s*(?:页|张幻灯片)|\bp(?:age)?\.\s*(\d{1,5})\b)/giu,
  )) {
    const first = Number(match[1] || match[3]),
      last = Number(match[2] || first);
    if (!first || last < first || last - first > 24) continue;
    for (let i = first; i <= last && refs.size < 25; i++) refs.add(i);
    if (refs.size === 25) break;
  }
  return [...refs];
}

export function readingPages(message: string) {
  const attachments = attachmentPreview(message);
  const pages: ReadingPage[] = [];
  for (const file of attachments?.files ?? []) {
    if (!/\.(?:pptx|pdf)$/i.test(file.name)) continue;
    const body = file.source
      .slice(file.source.indexOf("\n") + 1, file.source.lastIndexOf("\n"))
      .trimEnd();
    const marks = Array.from(
      body.matchAll(/^\[第 ([1-9]\d{0,4}) (页|张幻灯片)\]\r?$/gm),
    );
    // Only trust the extractor's prefix and ordered page markers, never numbers inside prose.
    if (
      !marks.length ||
      marks[0].index !== 0 ||
      marks.length > 25 ||
      marks.some(
        (m, i) =>
          m[2] !== (/\.pdf$/i.test(file.name) ? "页" : "张幻灯片") ||
          (i > 0 && +marks[i - 1][1] >= +m[1]),
      )
    )
      continue;
    for (const [i, mark] of marks.entries()) {
      const text = body
        .slice(mark.index! + mark[0].length, marks[i + 1]?.index ?? body.length)
        .trim();
      if (!text || text === "此页无可提取的文字。") continue;
      pages.push({
        name: file.name,
        page: Number(mark[1]),
        title: mark[0].trim().slice(1, -1),
        source: text,
        notice: file.notice,
      });
    }
  }
  return pages;
}

export function askAboutPage(item: ReadingPage) {
  const excerpt = characterPrefix(item.source, 1800);
  return (
    "请对照《" +
    item.name +
    "》" +
    item.title +
    "，说明这部分内容能支持上一条回复的哪些判断。先引用一句原文，再讲推导，材料里没有的内容请分开说明。" +
    (excerpt.length < item.source.length ? "下方只截取了本页开头。" : "") +
    "\n\n" +
    excerpt
      .split(/\r?\n/)
      .map((line) => "> " + line)
      .join("\n")
  );
}
