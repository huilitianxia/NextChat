import { jest } from "@jest/globals";
import JSZip from "jszip";
import {
  AttachmentTextLimitError,
  importWordExcerpt,
  messageWithAttachments,
  readDocumentAttachment,
} from "../app/utils/attachments";
import {
  attachmentCharacterCount,
  attachmentSendIssue,
  savedAttachmentUsage,
} from "../app/utils/attachment-policy";
import {
  wordBody,
  wordExcerptOptions,
  wordExcerptText,
} from "../app/utils/word-excerpt";

// The browser tests use real .docx files. Here a fixed Mammoth result allows
// deterministic assertions on offsets independently of the converter version.
const html = [
  "<p>实验二　周期变化</p><p>目录</p>",
  "<h1>实验一　测量</h1><p>不要发送甲</p>",
  "<h1>实验二　周期变化</h1><h2>原始记录</h2><p>🌐读数</p>",
  "<table><tr><td>次数</td><td>结果</td></tr><tr><td>1</td><td>待填写</td></tr></table>",
  "<h1>实验三　光学</h1><p>不要发送乙</p>",
  "<h1>实验四　数据处理</h1><p>选取末段。</p>",
].join("");
jest.unstable_mockModule("mammoth", () => ({
  convertToHtml: async () => ({ value: html, messages: [] }),
  images: { imgElement: jest.fn() },
}));

const options = {
  supportsVision: false,
  maxImages: 0,
  maxCharacters: 30000,
  maxPages: 25,
  maxRevisionCharacters: 50000,
};
async function fixture(pages: number, breaks = 0, extension = "docx") {
  const z = new JSZip();
  z.file(
    "docProps/app.xml",
    `<Properties><Pages>${pages}</Pages></Properties>`,
  );
  const body = Array.from(
    { length: breaks + 1 },
    (_, i) => `<w:p><w:r><w:t>段落${i + 1}</w:t></w:r></w:p>`,
  ).join("<w:p><w:r><w:lastRenderedPageBreak/></w:r></w:p>");
  z.file(
    "word/document.xml",
    `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}</w:body></w:document>`,
  );
  const data = await z.generateAsync({ type: "arraybuffer" });
  return {
    name: "示例." + extension,
    type: "",
    size: data.byteLength,
    arrayBuffer: async () => data,
  } as File;
}
async function overflow(file: File, patch: Partial<typeof options> = {}) {
  try {
    await readDocumentAttachment(file, { ...options, ...patch });
  } catch (e) {
    if (e instanceof AttachmentTextLimitError) return e;
    throw e;
  }
  throw new Error("预计触发范围选择");
}

test("cached 27-page Word documents with missing breaks permit explicit excerpts, not invented page ranges", async () => {
  const file = await fixture(27, 5);
  const e = await overflow(file);
  expect(e.word).toMatchObject({ sourcePages: 27, remainingPages: 25 });
  expect(e.pdf).toBeUndefined();
  expect(e.revisionText).toBeUndefined();
  const sections = e.word!.sections;
  expect(sections).toHaveLength(5);
  expect(sections[2].title).toBe("实验二 周期变化");
  expect(sections[2].text).toContain("原始记录");
  expect(sections[2].text).toContain("[表格]\n次数\t结果\n1\t待填写");
  const selected = wordExcerptText(sections, new Set([4, 2]));
  expect(selected).toMatch(/^实验二[\s\S]*选取末段。$/);
  expect(selected).not.toMatch(/目录|不要发送/);
  const result = importWordExcerpt(e, selected);
  expect(result.revisionText).toBe(selected);
  expect(result.pageCount).toBeUndefined();
  expect(result.revisionPages).toBeUndefined();
  expect(result.selectedText).toBeUndefined();
  expect(attachmentSendIssue([result])).toBeUndefined();
  const content = messageWithAttachments("整理实验记录", [
    { id: "one", name: "示例-文字摘录.txt", ...result },
  ]);
  expect(content).not.toMatch(/目录|不要发送/);
  expect(savedAttachmentUsage(content)).toEqual({
    characters: attachmentCharacterCount(selected),
    pages: 0,
  });
  await expect(
    readDocumentAttachment(file, {
      ...options,
      pdfRange: { start: 26, end: 27 },
    }),
  ).rejects.toThrow("没有可靠的分页位置");
});

test("Word still follows exact page markers, existing short imports and a full page budget", async () => {
  const file = await fixture(27, 26);
  const e = await overflow(file);
  expect(e.pdf).toMatchObject({ pages: 27, maxPages: 25 });
  expect(e.word).toBeUndefined();
  const result = await readDocumentAttachment(file, {
    ...options,
    pdfRange: { start: 26, end: 27 },
  });
  expect(result.text).toBe("段落26\n\n段落27");
  expect(result.pageCount).toBe(2);
  const short = await fixture(4);
  const usual = await readDocumentAttachment(short, options);
  expect(usual.pageCount).toBe(4);
  expect(usual.revisionText).toBe(usual.text);
  expect(usual.wordExcerpt).toBeUndefined();
  await expect(
    readDocumentAttachment(short, { ...options, maxPages: 0 }),
  ).rejects.toThrow("已选满 25 页");
  expect((await overflow(short, { maxPages: 2 })).word?.remainingPages).toBe(2);
});

test("a short but text-heavy document can be trimmed to the remaining Unicode character budget", async () => {
  const e = await overflow(await fixture(3), { maxCharacters: 5 });
  expect(
    (await overflow(await fixture(0), { maxCharacters: 5 })).word,
  ).toBeDefined();
  expect(e.word?.sourcePages).toBe(3);
  expect(importWordExcerpt(e, " 文字🌐𠮷好 ").text).toBe("文字🌐𠮷好");
  expect(() => importWordExcerpt(e, "文字🌐𠮷好！")).toThrow("5 字符");
  expect(() => importWordExcerpt(e, "   ")).toThrow("未找到");
  expect(() => importWordExcerpt(e, "a\u0001x")).toThrow("二进制");
});

test("unstyled handouts retain all text, headings and complete table cells without executing HTML", () => {
  const doc = new DOMParser().parseFromString(
    "<p>实验一 开始……2</p><p>实验一 量取</p><p>段落内容</p><p>实验二 记录</p><p>&lt;script&gt;示例&lt;/script&gt;</p>",
    "text/html",
  );
  const { text, headings } = wordBody(doc.body);
  const { sections } = wordExcerptOptions(text, headings, 30, 25, 30000);
  expect(sections).toHaveLength(3);
  expect(sections[2].text).toContain("<script>示例</script>");
  expect(wordExcerptText(sections, new Set([0, 1, 2]))).toBe(text);
});

test("nested lesson headings can be selected, while entries within table rows stay with their table", () => {
  const nested = wordBody(
    new DOMParser().parseFromString(
      "<h1>说明</h1><h1>实践</h1><h2>实验一 观察</h2><h3>原理</h3><p>数据</p><h2>实验二 记录</h2>",
      "text/html",
    ).body,
  );
  const sheet = wordExcerptOptions(nested.text, nested.headings, 28, 20, 30000);
  expect(sheet.sections.map((section) => section.title)).toEqual([
    "说明",
    "实践",
    "实验一 观察",
    "实验二 记录",
  ]);
  const table =
    "实验一 课堂\n\n[表格]\n实验二 示例\t1\n实验三 对照\t2\n\n实验四 笔记";
  const plain = wordExcerptOptions(table, [], 28, 20, 30000);
  expect(plain.sections.map((section) => section.title)).toEqual([
    "实验一 课堂",
    "实验四 笔记",
  ]);
  expect(plain.characters).toBe(attachmentCharacterCount(table));
});

test("unbroken paragraphs remain selectable to the final character, with no split surrogate pairs", () => {
  const text = "甲" + "🌍".repeat(4200) + "尾声";
  const { sections } = wordExcerptOptions(text, [], 34, 25, 3000);
  expect(sections.length).toBeGreaterThan(1);
  expect(
    sections.every(
      (s) => s.characters <= 2400 && !/[\uD800-\uDBFF]$/.test(s.text),
    ),
  ).toBe(true);
  expect(sections.at(-1)!.text.endsWith("尾声")).toBe(true);
  expect(wordExcerptText(sections, new Set(sections.map((_, i) => i)))).toBe(
    text,
  );
});

test("mask secrets before building previews even when a key spans multiple blocks", () => {
  const t =
    "实验一 起点\n\n-----BEGIN PRIVATE KEY-----\n\nPRIVATE-ROW\n\n-----END PRIVATE KEY-----\n\n实验二 终点";
  const data = wordExcerptOptions(t, [], 27, 25, 30000);
  expect(data.redacted).toBe(true);
  expect(JSON.stringify(data)).not.toContain("PRIVATE-ROW");
  expect(data.sections[0].text).toContain("密钥已隐藏");
  expect(data.sections[1].title).toBe("实验二 终点");
});

test("a DOCX package renamed to .doc uses the same pagination controls", async () => {
  const e = await overflow(await fixture(27, 0, "doc"));
  expect(e.word?.sections).toHaveLength(5);
});
