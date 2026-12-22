import { hideCredentials } from "./local-privacy";

export const MAX_QUOTE = 12000;

// The picker only receives the visible answer. Never copy an embedded image
// payload or a private file address into a second question.
export function cleanQuote(text: string) {
  return hideCredentials(text.replace(/\r\n?/g, "\n"))
    .replace(/data:[^,\s]{1,100};base64,[A-Za-z0-9+/_=-]+/gi, "[内嵌文件]")
    .replace(/blob:https?:\/\/[^\s)]+/gi, "[本地文件]")
    .trim();
}

export function passages(answer: string) {
  const lines = cleanQuote(answer).split("\n");
  const pieces: string[] = [];
  let block: string[] = [],
    fence = "",
    math = false;
  const flush = () => {
    const text = block.join("\n").trim();
    block = [];
    // A pasted document may be a single paragraph. Give it selectable
    // sections as well, preferring a line or sentence break near the limit.
    let start = 0;
    while (text.length - start > 2000) {
      const part = text.slice(start, start + 2000);
      const last = Math.max(
        ...["\n", "。", "！", "？", ". "].map((c) => part.lastIndexOf(c)),
      );
      let n = last >= 900 ? last + 1 : part.length;
      if (/[\ud800-\udbff]/.test(part[n - 1])) n--;
      pieces.push(text.slice(start, start + n));
      start += n;
    }
    if (start < text.length) pieces.push(text.slice(start));
  };
  for (const line of lines) {
    const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (fence) {
      block.push(line);
      if (marker && marker.startsWith(fence) && line.trim() === marker) {
        fence = "";
        flush();
      }
      continue;
    }
    if (line.trim() === "$$") {
      if (!math) flush();
      block.push(line);
      math = !math;
      if (!math) flush();
    } else if (math) {
      block.push(line);
    } else if (marker) {
      flush();
      fence = marker;
      block.push(line);
    } else if (!line.trim()) flush();
    else {
      if (/^ {0,3}(?:#{1,6}|[-+*]|\d+[.)])\s/.test(line)) flush();
      block.push(line);
    }
  }
  flush();
  return pieces;
}

export function appendQuote(draft: string, text: string) {
  const content = cleanQuote(text);
  if (!content || content.length > MAX_QUOTE) return;
  const mark = content
    .split("\n")
    .map((line) => "> " + line)
    .join("\n");
  const gap =
    !draft || draft.endsWith("\n\n")
      ? ""
      : draft.endsWith("\n")
      ? "\n"
      : "\n\n";
  const next = draft + gap + mark + "\n\n";
  return {
    next,
    // Only undo our own untouched insertion. Preserve anything typed later.
    undo(current: string) {
      if (!current.startsWith(next)) return;
      const suffix = current.slice(next.length);
      return draft + (suffix ? gap : "") + suffix;
    },
  };
}

export function quoteToolbarPosition(
  range: Pick<DOMRect, "left" | "width" | "top" | "bottom">,
  size: { width: number; height: number },
  view: { left: number; top: number; width: number; height: number },
) {
  const pad = 10;
  const left = Math.max(
    view.left + pad,
    Math.min(
      range.left + (range.width - size.width) / 2,
      view.left + view.width - pad - size.width,
    ),
  );
  const maxTop = view.top + view.height - size.height - pad;
  const minTop = view.top + pad;
  const above = range.top - size.height - (view.width < 600 ? 18 : 9);
  const below = range.bottom + (view.width < 600 ? 18 : 9);
  const top =
    above >= minTop
      ? above
      : below <= maxTop
      ? below
      : range.top - view.top > view.top + view.height - range.bottom
      ? minTop
      : maxTop;
  return { left, top: Math.max(minTop, Math.min(maxTop, top)) };
}
