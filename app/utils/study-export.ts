import { splitReasoning } from "./reasoning";
import { deckOutline } from "./slides";
import { parseQuiz, quizStudyNotes } from "./quiz";
import { prepareReportBody, readExportReport } from "./report-protocol";
import { markdownTree } from "./doc-io";
import {
  readSlideReply,
  type PresentationDraft,
  presentationKey,
} from "./deck-schema";
import { normalizeMarkdownMath } from "./markdown-math";

export function studyName(text: string) {
  const main =
    text.match(/^#{1,3}\s+(.{1,96})$/m)?.[1] ||
    text
      .split(/\r?\n/)
      .find((t) => t.trim() && !/^\s*(?:[\x60~#>|]|!\[)/.test(t))
      ?.trim()
      .slice(0, 30);
  const title = main
    ?.replace(/[*_\x60]/g, "")
    .replace(/[\\/:*?"<>|\x00-\x1f]/g, "_")
    .trim();
  return title && title.length > 1 ? title.slice(0, 80) : "NextChat 学习笔记";
}

export function readableReply(markdown: string, draft?: PresentationDraft) {
  const structured = readSlideReply(markdown);
  let readable = markdown;
  if (structured?.deck) {
    const deck =
      draft?.source === presentationKey(markdown)
        ? draft.deck
        : structured.deck;
    readable = [structured.note, deckOutline(deck)]
      .filter(Boolean)
      .join("\n\n");
  }
  if (/^ {0,3}(?:\x60{3,}|~{3,})quiz\s*$/im.test(readable)) {
    readable = readable.replace(
      /^ {0,3}(\x60{3,}|~{3,})quiz[ \t]*\r?\n([\s\S]*?)^ {0,3}\1[ \t]*\r?$/gim,
      (all, _fence, src) => {
        try {
          const quiz = parseQuiz(src);
          return "# " + quiz.title + "\n\n" + quizStudyNotes(quiz);
        } catch {
          return all;
        }
      },
    );
  }
  return readable;
}
// Copy, reading aloud, bookmarks and text-only shares need the same visible answer.
// Keep this synchronous for Safari's transient clipboard permission.
export function reuseAnswer(
  raw: string,
  request = "",
  draft?: PresentationDraft,
  saved?: import("./report-draft").ReportDraft,
) {
  const answer = splitReasoning(raw).answer;
  const report = readExportReport(answer, request);
  let body = answer;
  if (report?.complete) {
    const cleaned = prepareReportBody(
      { ...report, complete: false },
      request,
      [],
      () => [],
    ).body;
    body = [
      cleaned.split("\n", 1)[0]?.replace(/^# /, "") === report.title
        ? ""
        : "# " + report.title,
      cleaned,
    ]
      .filter(Boolean)
      .join("\n\n");
  }
  if (saved && !saved.manual) body = "# " + saved.title + "\n\n" + saved.body;
  return readableReply(body, draft).replace(
    /^(?:\x60{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^(?:\x60{3,}|~{3,})[ \t]*$|(?![\s\S]))|!\[([^\]]*)\]\(upload:\/\/img_(\d+)\)/gm,
    (whole, alt, index) =>
      index ? "[" + (alt || "配图 " + index) + "]" : whole,
  );
}

export const followUps = {
  换个例子讲:
    "请换一个生活或课堂例子，先说直觉，再把它和原来的概念逐个对应。最后问一道检查我是否理解的小题，先别公布答案。",
  出三道题:
    "请根据这条回复里的要点出三道互动自测题，覆盖基础概念、容易混淆的地方和迁移应用。每题要解释错因和解题依据。",
  模拟答辩:
    "请扮演课程答辩老师，针对这条回复追问。每次只问一个问题，等我作答后先点评，再根据我的薄弱处继续追问。先从关键结论的依据开始。",
  核对依据:
    "请挑出这条回复里值得复核的假设、数据、单位、出处或推导。区分明确错误与证据不足，各给出一条我能动手验证的方法。不要杜撰来源。",
} as const;
export function followUpDraft(kind: keyof typeof followUps, answer: string) {
  const text = answer.trim();
  const cut = text.length > 2400;
  const shown = cut
    ? Array.from(text.slice(0, 2400))
        .join("")
        .replace(/[\ud800-\udbff]$/, "")
    : text;
  return (
    followUps[kind] +
    "\n\n" +
    (cut
      ? "以下仅摘录回复开头，其他部分请结合本轮上文，缺少的材料请向我确认。"
      : "以下是要继续讨论的内容。") +
    "\n" +
    shown
      .split(/\r?\n/)
      .map((line) => "> " + line)
      .join("\n")
  );
}

export async function plainStudyText(markdown: string) {
  const root = await markdownTree(normalizeMarkdownMath(markdown), true);
  const visit = async (node: any): Promise<string> => {
    if (node.type === "inlineMath" || node.type === "math") {
      const { readableEquation } = await import("./word-math");
      return (await readableEquation(node.value)).replace(
        /^【公式线性表示】/,
        "",
      );
    }
    if (node.type === "image")
      return node.alt ? "[" + node.alt + "]" : "[图片]";
    if (node.type === "break") return "\n";
    if (typeof node.value === "string") return node.value;
    const children: string[] = [];
    for (const child of node.children ?? []) children.push(await visit(child));
    if (node.type === "tableRow") return children.join("\t");
    if (node.type === "list")
      return children
        .map(
          (s, i) =>
            (node.ordered ? String((node.start || 1) + i) + ". " : "• ") + s,
        )
        .join("\n");
    if (node.type === "link") return children.join("") + " (" + node.url + ")";
    if (node.type === "thematicBreak") return "——";
    return children.join(
      node.type === "root"
        ? "\n\n"
        : ["blockquote", "table", "listItem"].includes(node.type)
        ? "\n"
        : "",
    );
  };
  return (await visit(root)).trim();
}

export async function studyTextFile(markdown: string, plain: boolean) {
  const text = plain ? await plainStudyText(markdown) : markdown.trim();
  return new Blob(["\uFEFF", text.replace(/\r?\n/g, "\r\n")], {
    type: plain ? "text/plain;charset=utf-8" : "text/markdown;charset=utf-8",
  });
}
