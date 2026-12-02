/** Half-open offsets always address the original, unmodified attachment text. */
export type DocumentChange = {
  start: number;
  end: number;
  before: string;
  after: string;
  contextBefore: string;
  contextAfter: string;
  page?: number;
};

export type AppliedDocumentRevision = {
  text: string;
  changes: DocumentChange[];
};

type DocumentPage = {
  page?: number;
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
    return { page, start, end, text: source.slice(start, end) };
  });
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
  const answer = response.trim();
  const fence = answer.match(/^```(?:json)?[ \t]*\r?\n([\s\S]*?)\r?\n```$/i);
  let parsed: unknown;
  try {
    parsed = JSON.parse(fence?.[1] ?? answer);
  } catch {
    throw new Error("修改建议的 JSON 格式不完整，请重新生成。原文已保留。");
  }
  if (
    !object(parsed) ||
    Object.keys(parsed).length !== 1 ||
    !Array.isArray(parsed.patches)
  )
    throw new Error(
      "修改建议缺少有效的 patches 列表，请重新生成。原文已保留。",
    );
  if (parsed.patches.length === 0)
    throw new Error("模型没有给出修改，请补充修改要求。原文已保留。");
  return parsed.patches;
}

export function applyDocumentRevision(
  source: string,
  response: string,
  isPdf: boolean,
): AppliedDocumentRevision {
  const pages = documentRevisionPages(source, isPdf);
  const byPage = new Map(pages.map((p) => [p.page, p]));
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
      const scope = isPdf
        ? typeof patch.page === "number" && byPage.get(patch.page)
        : pages[0];
      if (!scope)
        throw new Error(
          label + "的页码缺失或不存在，请指定原文页码。原文已保留。",
        );
      const offset = scope.text.indexOf(before);
      if (offset === -1)
        throw new Error(
          label + "未能精确匹配原文，请引用原句后重试。原文已保留。",
        );
      if (scope.text.indexOf(before, offset + 1) !== -1)
        throw new Error(label + "匹配到多处，请补充前后文后重试。原文已保留。");
      const start = scope.start + offset,
        end = start + before.length;
      return {
        before,
        after,
        start,
        end,
        page: scope.page,
        contextBefore:
          source
            .slice(Math.max(scope.start, start - 36), start)
            .split(/\r?\n/)
            .pop() ?? "",
        contextAfter: source
          .slice(end, Math.min(scope.end, end + 36))
          .split(/\r?\n/)[0],
      };
    })
    .sort((a, b) => a.start - b.start);

  const pieces: string[] = [];
  let cursor = 0;
  for (const change of changes) {
    if (change.start < cursor)
      throw new Error("修改片段互相重叠，请重新生成。原文已保留。");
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
  return { text, changes };
}
