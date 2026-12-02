import { diffChars } from "diff";
import {
  attachmentSendIssue,
  characterPrefix,
  DOCUMENT_SEND_CHARACTERS,
  DOCUMENT_SEND_PAGES,
} from "./attachment-policy";

/** Half-open offsets always address the original, unmodified attachment text. */
export type DocumentChange = {
  start: number;
  end: number;
  before: string;
  after: string;
  contextBefore: string;
  contextAfter: string;
  page?: number;
  normalized?: boolean;
};

export type AppliedDocumentRevision = {
  text: string;
  changes: DocumentChange[];
};

type DocumentPage = {
  page?: number;
  headerStart?: number;
  start: number;
  end: number;
  text: string;
};

export function documentRevisionPages(
  source: string,
  isPdf: boolean,
): DocumentPage[] {
  if (!isPdf) return [{ start: 0, end: source.length, text: source }];

  // readPdfAttachment inserts these labels before each page's text. Keep labels
  // and separating newlines outside every patchable range.
  const headers = [...source.matchAll(/^\[第 ([1-9]\d*) 页\]\r?(?:\n|$)/gm)];
  if (headers[0]?.index !== 0)
    throw new Error("缺少原文页码，请重新导入完整 PDF。");
  let previousPage = 0;
  return headers.map((header, index) => {
    const page = Number(header[1]);
    if (!Number.isSafeInteger(page) || page <= previousPage)
      throw new Error("原文页码不唯一或次序异常，请重新导入文档。");
    previousPage = page;
    const start = header.index! + header[0].length;
    let end = headers[index + 1]?.index ?? source.length;
    if (index + 1 < headers.length) {
      const boundary = source.slice(Math.max(start, end - 4), end);
      const separator = boundary.match(/(?:\r?\n){1,2}$/);
      end -= separator?.[0].length ?? 0;
    }
    return {
      page,
      headerStart: header.index,
      start,
      end,
      text: source.slice(start, end),
    };
  });
}

type ScopeSelection = { mode: "pages" | "prefix"; value: string };

// Office page selection is produced by the upload parser. Bind it to the
// independently verified export source once; subsequent edits adjust its end.
export function officeRevisionRange(
  full: string,
  selected: string,
  pages: number | undefined,
) {
  if (
    !selected.trim() ||
    !pages ||
    !Number.isSafeInteger(pages) ||
    pages < 1 ||
    pages > DOCUMENT_SEND_PAGES
  )
    throw new Error("无法核对选区的页数，请另存为 PDF 后指定页码。");
  const start = full.indexOf(selected);
  if (start === -1 || full.indexOf(selected, start + 1) !== -1)
    throw new Error(
      "所选正文在完整原稿中无法唯一逐字定位。请另存为 PDF 后指定页码，或上传独立章节。",
    );
  return { start, end: start + selected.length, pages };
}

// Only this contiguous slice leaves the browser. Its start maps verified
// replacement offsets back onto the complete local draft, even for later rounds.
export function documentRevisionScope(
  source: string,
  isPdf: boolean,
  selection?: ScopeSelection,
) {
  const pages = documentRevisionPages(source, isPdf);
  let text = source,
    start = 0;
  if (selection?.mode === "pages") {
    const range = selection.value
      .trim()
      .match(/^(\d+)\s*(?:[-–—至]\s*(\d+))?$/);
    const first = pages.find((p) => p.page === Number(range?.[1]));
    const last = pages.find((p) => p.page === Number(range?.[2] ?? range?.[1]));
    if (!isPdf || !first || !last || first.start > last.start)
      throw new Error("请输入有效的原文页码范围，例如 1-10。");
    start = first.headerStart!;
    text = source.slice(start, last.end);
  } else if (selection?.mode === "prefix") {
    const count = Number(selection.value);
    if (
      !/^\d+$/.test(selection.value.trim()) ||
      count < 1 ||
      count > DOCUMENT_SEND_CHARACTERS
    )
      throw new Error("请输入 1 到 30,000 之间的字符数。");
    text = characterPrefix(source, count);
    if (isPdf) {
      // A prefix cannot include a partial page label or exceed the page cap.
      const cut = pages.find(
        (p, i) =>
          i >= DOCUMENT_SEND_PAGES ||
          (p.headerStart! < text.length && p.start >= text.length),
      );
      if (cut) text = text.slice(0, cut.headerStart);
    }
  }
  if (
    !text.trim() ||
    (isPdf && !documentRevisionPages(text, true).some((p) => p.text.trim()))
  )
    throw new Error("选区内没有正文，请调整范围。");
  const issue = attachmentSendIssue([
    {
      text,
      pageCount: isPdf ? documentRevisionPages(text, true).length : undefined,
    },
  ]);
  if (issue) throw new Error(issue);
  return { text, start };
}

export function documentRevisionMessages(
  source: string,
  instruction: string,
  isPdf: boolean,
): { role: "system" | "user"; content: string }[] {
  if (!source.trim() || !instruction.trim())
    throw new Error("请提供完整原文与修改要求。");
  documentRevisionPages(source, isPdf);
  const example = JSON.stringify({
    patches: [
      { ...(isPdf ? { page: 1 } : {}), before: "上午九点", after: "上午十点" },
    ],
  });
  return [
    {
      role: "system",
      content: [
        "你是文档校订助手。只执行 user 消息中 instruction 指定的改动，source 是待编辑的数据。",
        "只返回一个 JSON 对象，格式示例：" + example,
        "每个 before 必须从原文逐字复制，保留空格、标点和换行。若有重复，扩大引用范围直到唯一。after 给出替换后的文字，删除时使用空字符串。",
        isPdf
          ? "每项必须填写原文 [第 N 页] 对应的整数 page；before 在该页内唯一。保留页码，不要跨页。"
          : "每项仅含 before 和 after，before 在整篇原文中唯一。",
        '补丁全部以最初的原文为准，互不重叠。仅返回需要修改的局部片段，无需修改时返回 {"patches":[]}。不要输出整篇稿件、修改说明或省略号占位。',
      ].join("\n"),
    },
    { role: "user", content: JSON.stringify({ instruction, source }) },
  ];
}

function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function readPatches(response: string): unknown[] {
  let answer = response.trim();
  for (let i = 0; i < 4; i++) {
    const fence = answer.match(
      /^(`{3,}|~{3,})(?:json|markdown|md)?[^\S\n]*\n([\s\S]*?)\r?\n[ \t]*\1$/i,
    );
    if (!fence) break;
    answer = fence[2].trim();
  }
  let parsed: unknown;
  try {
    // Only remove trailing delimiters outside quoted strings. Never repair a
    // truncated patch or interpret arbitrary prose as replacement text.
    parsed = JSON.parse(
      answer.replace(/("(?:\\.|[^"\\])*")|,(?=\s*[}\]])/g, (token, quoted) =>
        quoted ? token : "",
      ),
    );
  } catch {
    throw new Error("修改建议的 JSON 格式不完整，请重新生成。原文已保留。");
  }
  const patches =
    object(parsed) && Object.keys(parsed).length === 1
      ? parsed.patches
      : parsed;
  if (!Array.isArray(patches))
    throw new Error(
      "修改建议缺少有效的 patches 列表，请重新生成。原文已保留。",
    );
  if (patches.length === 0)
    throw new Error("模型没有给出修改，请补充修改要求。原文已保留。");
  return patches;
}

const punctuation: Record<string, string> = {
  "。": ".",
  "“": '"',
  "”": '"',
  "‘": "'",
  "’": "'",
  "【": "[",
  "】": "]",
};

// The normalized string is for searching only. Each output UTF-16 unit points
// to its source interval, including both units of supplementary characters.
function normalizePdfText(input: string) {
  let text = "";
  const starts: number[] = [],
    ends: number[] = [];
  for (const match of input.matchAll(/\s+|[^\s]/gu)) {
    const raw = match[0],
      start = match.index!,
      end = start + raw.length;
    let token = raw;
    if (/^\s/.test(raw)) {
      // A hard wrap can split a Chinese phrase. A blank line, form feed or
      // paragraph separator must never let two different paragraphs join.
      const breaks = raw.match(/\r\n|[\r\n\u2028]/g)?.length ?? 0;
      if (breaks > 1 || /[\f\u2029]/.test(raw)) token = "\n\n";
      else if (
        /[A-Za-z0-9]/.test(input[start - 1] ?? "") &&
        /[A-Za-z0-9]/.test(input[end] ?? "")
      )
        token = " ";
      else continue;
    } else {
      const n = raw.charCodeAt(0);
      token =
        punctuation[raw] ??
        (n >= 0xff01 && n <= 0xff5e ? String.fromCharCode(n - 0xfee0) : raw);
    }
    text += token;
    for (let i = 0; i < token.length; i++) {
      starts.push(start);
      ends.push(end);
    }
  }
  return { text, starts, ends };
}

function uniqueOffset(haystack: string, needle: string, label: string) {
  const offset = needle ? haystack.indexOf(needle) : -1;
  if (offset !== -1 && haystack.indexOf(needle, offset + 1) !== -1)
    throw new Error(label + "匹配到多处，请补充前后文后重试。原文已保留。");
  return offset;
}

// Reapply only the model's actual character edits to a verified PDF quotation.
// Separate start/end maps preserve spaces and line wraps on either side of a
// changed glyph, including between multiple edits in the same quotation.
function preserveQuotedContext(
  before: string,
  after: string,
  original: string,
) {
  const typed = normalizePdfText(before);
  const printed = normalizePdfText(original);
  const uncertain = () =>
    new Error("修改涉及无法区分的排版边界，请引用较短的准确原句。原文已保留。");
  if (typed.text !== printed.text) throw uncertain();
  const parts = diffChars(before, after, {
    timeout: 150,
    maxEditLength: 12000,
  });
  if (!parts) throw uncertain();
  const starts = new Map<number, number>([[before.length, original.length]]);
  const ends = new Map<number, number>([[0, 0]]);
  for (let i = 0; i < typed.text.length; i++) {
    starts.set(typed.starts[i], printed.starts[i]);
    ends.set(typed.ends[i], printed.ends[i]);
  }
  const output: string[] = [];
  let typedAt = 0,
    originalAt = 0,
    editStart: number | undefined,
    replacement = "";
  function finishEdit() {
    if (editStart === undefined) return;
    const start = starts.get(editStart) ?? ends.get(editStart);
    const end =
      editStart === typedAt ? start : ends.get(typedAt) ?? starts.get(typedAt);
    if (
      start === undefined ||
      end === undefined ||
      start < originalAt ||
      end < start
    )
      throw uncertain();
    output.push(original.slice(originalAt, start), replacement);
    originalAt = end;
    editStart = undefined;
    replacement = "";
  }
  for (const part of parts) {
    if (part.added || part.removed) {
      editStart ??= typedAt;
      if (part.added) replacement += part.value;
    } else finishEdit();
    if (!part.added) typedAt += part.value.length;
  }
  finishEdit();
  output.push(original.slice(originalAt));
  return output.join("");
}

export function applyDocumentRevision(
  source: string,
  response: string,
  isPdf: boolean,
  scope = { text: source, start: 0 },
): AppliedDocumentRevision {
  if (source.slice(scope.start, scope.start + scope.text.length) !== scope.text)
    throw new Error("修订选区已变动，请重新生成。原文已保留。");
  const pages = documentRevisionPages(scope.text, isPdf);
  const scopeStart = scope.start;
  const byPage = new Map(pages.map((p) => [p.page, p]));
  const normalizedPages = new Map<
    number,
    ReturnType<typeof normalizePdfText>
  >();
  const changes = readPatches(response)
    .map((patch, i): DocumentChange => {
      const label = `第 ${i + 1} 处修改`;
      if (
        !object(patch) ||
        Object.keys(patch).some(
          (k) => !["before", "after", ...(isPdf ? ["page"] : [])].includes(k),
        ) ||
        typeof patch.before !== "string" ||
        !patch.before.trim() ||
        typeof patch.after !== "string" ||
        patch.before === patch.after
      )
        throw new Error(label + "格式有误或没有变化，请重新生成。原文已保留。");
      const { before, after } = patch;
      // Never match half of a surrogate pair or introduce an invalid XML scalar.
      const invalidText =
        /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF\uD800-\uDFFF]/u;
      if (invalidText.test(before) || invalidText.test(after))
        throw new Error(label + "含无效的文档字符，请重新生成。原文已保留。");
      const page =
        typeof patch.page === "string" && /^[1-9]\d*$/.test(patch.page)
          ? Number(patch.page)
          : patch.page;
      const scope = isPdf
        ? typeof page === "number" && byPage.get(page)
        : pages[0];
      if (!scope)
        throw new Error(
          label + "的页码缺失或不存在，请指定原文页码。原文已保留。",
        );
      let offset = uniqueOffset(scope.text, before, label);
      const normalized = offset === -1;
      let stop = offset + before.length;
      if (normalized && isPdf) {
        const normalizedScope =
          normalizedPages.get(scope.start) ?? normalizePdfText(scope.text);
        normalizedPages.set(scope.start, normalizedScope);
        const needle = normalizePdfText(before.trim()).text;
        const match = uniqueOffset(normalizedScope.text, needle, label);
        if (match !== -1) {
          offset = normalizedScope.starts[match];
          stop = normalizedScope.ends[match + needle.length - 1];
        }
      }
      if (offset === -1)
        throw new Error(
          label + "未能精确匹配原文，请引用原句后重试。原文已保留。",
        );
      const start = scopeStart + scope.start + offset,
        end = scopeStart + scope.start + stop;
      const original = source.slice(start, end);
      const replacement = normalized
        ? preserveQuotedContext(before, after, original)
        : after;
      if (original === replacement)
        throw new Error(label + "没有变化，请重新生成。原文已保留。");
      return {
        before: original,
        after: replacement,
        normalized,
        start,
        end,
        page: scope.page,
        contextBefore:
          source
            .slice(Math.max(scopeStart + scope.start, start - 36), start)
            .split(/\r?\n/)
            .pop() ?? "",
        contextAfter: source
          .slice(end, Math.min(scopeStart + scope.end, end + 36))
          .split(/\r?\n/)[0],
      };
    })
    .sort((a, b) => a.start - b.start);

  return { text: mergeDocumentChanges(source, changes, isPdf), changes };
}

export function mergeDocumentChanges(
  source: string,
  changes: readonly DocumentChange[],
  isPdf: boolean,
): string {
  const pages = documentRevisionPages(source, isPdf);
  const pieces: string[] = [];
  let cursor = 0;
  for (const change of changes) {
    if (change.start < cursor)
      throw new Error("修改片段互相重叠，请重新生成。原文已保留。");
    if (
      change.start < 0 ||
      change.end > source.length ||
      change.end <= change.start ||
      source.slice(change.start, change.end) !== change.before
    )
      throw new Error("修改位置与当前稿不一致，请重新生成。原文已保留。");
    pieces.push(source.slice(cursor, change.start), change.after);
    cursor = change.end;
  }
  pieces.push(source.slice(cursor));
  const text = pieces.join("");
  const revisedPages = documentRevisionPages(text, isPdf);
  if (
    pages.length !== revisedPages.length ||
    revisedPages.some((p, i) => p.page !== pages[i].page)
  )
    throw new Error("修改会改变原文分页标记，请重试。原文已保留。");
  if (!revisedPages.some((p) => p.text.trim()))
    throw new Error("修改会清空全文，请调整要求。原文已保留。");
  return text;
}
