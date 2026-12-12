import { TextDecoder, TextEncoder } from "node:util";
import {
  attachmentKind,
  attachmentLanguage,
  messageWithAttachments,
  readDocumentAttachment,
  ATTACHMENT_ACCEPT,
  AttachmentTextLimitError,
} from "../app/utils/attachments";
import { notebookView, subtitleView } from "../app/utils/student-sources";
import {
  askAboutPage,
  readingPages,
  referencedPages,
} from "../app/utils/lecture-pages";
import { followUpDraft, reuseAnswer } from "../app/utils/study-export";
import { interactiveQuizGuide } from "../app/utils/study-prompt";
import { wantsDeck } from "../app/utils/studio-intent";
import { presentationKey, parseSlides } from "../app/utils/deck-schema";
Object.assign(globalThis, { TextDecoder, TextEncoder });

const ipynb = JSON.stringify({
  nbformat: 4,
  metadata: { user: "private-name", language_info: { name: "python" } },
  cells: [
    {
      cell_type: "markdown",
      source: ["# 电路", "实验\n", "电容充电"],
      attachments: { "sketch.png": "private-picture" },
    },
    {
      cell_type: "code",
      source: "x = 0\nprint(1 / x)",
      outputs: [
        {
          output_type: "error",
          ename: "ZeroDivisionError",
          evalue: "private-path",
          traceback: ["private-trace"],
        },
        {
          output_type: "display_data",
          data: { "image/png": "private-png", "text/html": "private-html" },
        },
        { output_type: "stream", text: "private-output" },
      ],
    },
    { cell_type: "raw", source: ["下一步"] },
  ],
});
const subtitle =
  "1\r\n00:00:05,200 --> 00:00:07,100\r\n电压与时间\r\n\r\n2\r\n00:00:08,500 --> 00:00:10,520\r\n<i>记录</i>三组读数";
const vtt =
  "WEBVTT\n\nNOTE private-memo\n\nSTYLE\n::cue {color:red;}\n\ncue-2\n00:01.400 --> 00:03.500 position:33%\n<v 老师>输入 &lt; 输出</v>";
const doc = (name: string, s: string) =>
  ({
    name,
    type: "application/octet-stream",
    size: s.length,
    arrayBuffer: async () => new TextEncoder().encode(s).buffer,
  }) as File;
const opts = { maxCharacters: 30000, supportsVision: true, maxImages: 0 };
test.each(["ipynb", "tex", "bib", "srt", "vtt"])(
  "shared local reader accepts .%s",
  (ext) => {
    expect(ATTACHMENT_ACCEPT).toContain("." + ext);
    expect(attachmentKind(doc("讲义." + ext, "x"))).toBe("text");
    expect(attachmentLanguage("讲义." + ext)).toBeDefined();
  },
);
test.each(["heic", "heif", "avif"])(
  "routes .%s through the browser image decoder",
  (ext) => {
    expect(attachmentKind(doc("IMG." + ext.toUpperCase(), "x"))).toBe("image");
  },
);
test("notebook imports source in order, without executing or sharing outputs, metadata or file paths", async () => {
  const result = await readDocumentAttachment(doc("作业.IPYNB", ipynb), opts);
  expect(result.text).toContain("# 电路实验\n电容充电");
  expect(result.text).toContain("单元 2 · 代码 · python");
  expect(result.text).toContain("print(1 / x)");
  expect(result.text).toContain("ZeroDivisionError");
  expect(result.text).not.toContain("private-");
  expect(result.notice).toContain("2 项其他输出");
  expect(result.revisionUnavailable).toBeTruthy();
  expect(result.revisionText).toBeUndefined();
  const err = await readDocumentAttachment(doc("作业.ipynb", ipynb), {
    ...opts,
    maxCharacters: 25,
    maxRevisionCharacters: 30000,
  }).catch((e) => e);
  expect(err).toBeInstanceOf(AttachmentTextLimitError);
  expect(err.prefix.length).toBe(25);
  expect(err.revisionText).toBeUndefined();
});
test.each([
  "{}",
  "[]",
  "not json",
  '{"cells":[{"cell_type":"code","source":[1]}]}',
])("bad notebook fails locally %s", (raw) =>
  expect(() => notebookView(raw)).toThrow(),
);
test("subtitles preserve time and speaker and keep unrecognized passages", async () => {
  const result = await readDocumentAttachment(doc("回看.srt", subtitle), opts);
  expect(result.text).toContain("[00:00:05.200 – 00:00:07.100] 电压与时间");
  expect(result.text).toContain("记录三组读数");
  expect(subtitleView(subtitle + "\n\n补充内容", false).text).toContain(
    "补充内容",
  );
  const course = subtitleView(vtt, true);
  expect(course.text).toBe("[00:01.400 – 00:03.500] 老师：输入 < 输出");
  expect(course.text).not.toContain("private-");
  expect(() =>
    subtitleView("WEBVTT\n\n00:04.600 --> 00:01.500\n倒序", true),
  ).toThrow();
});
test("source lookup retains actual selected numbers and distinguishes files with the same number", () => {
  const source = messageWithAttachments("请整理", [
    {
      id: "1",
      name: "课堂.pdf",
      notice: "已选页",
      text: "[第 7 页]\n稳态\n\n[第 8 页]\n提要",
    },
    {
      id: "2",
      name: "习题.pptx",
      text: "[第 7 张幻灯片]\n控制\n演讲者备注：\n复核读数",
    },
    { id: "3", name: "日志.txt", text: "[第 7 页]\n不属于课件" },
  ]);
  const pages = readingPages(source);
  expect(pages.map((p) => p.page)).toEqual([7, 8, 7]);
  expect(pages[2].source).toContain("复核读数");
  expect(askAboutPage(pages[2])).toContain("《习题.pptx》第 7 张幻灯片");
  expect(readingPages(source + "\n额外评论")).toEqual([]);
  expect(
    readingPages(
      messageWithAttachments("提问", [
        { id: "1", name: "重复.pdf", text: "[第 8 页]\na\n[第 8 页]\nb" },
      ]),
    ),
  ).toEqual([]);
});
test("ranges are bounded and fenced code does not become a page reference", () => {
  expect(
    referencedPages(
      "第 7–9 页、第 7 页、p.13 和第 26 张幻灯片。\n~~~txt\n第 11 页\n~~~",
    ),
  ).toEqual([7, 8, 9, 13, 26]);
  expect(referencedPages("第 12-90000 页，第 0 页，第 8-3 页")).toEqual([]);
});
test("copy, read and share keep final material, not reasoning, control tags or local image identifiers", () => {
  const raw =
    '<think>不进入共享</think>\n<export_doc title="课程报告">\n正文\n![图 1](upload://img_3)\n</export_doc>';
  expect(reuseAnswer(raw, "写报告")).toBe("# 课程报告\n\n正文\n[图 1]");
  const quiz =
    '~~~quiz\n{"title":"练习","questions":[{"type":"cloze","question":"单位____","answer":"秒"}]}\n~~~';
  expect(reuseAnswer(quiz)).toContain("正确答案：秒");
  expect(reuseAnswer(quiz)).not.toContain("questions");
  const slides = '~~~slides\n{"slides":[{"title":"原始"}]}\n~~~';
  expect(
    reuseAnswer(slides, "", {
      source: presentationKey(slides),
      theme: "tech",
      deck: parseSlides([{ title: "已改标题" }]),
    }),
  ).toContain("已改标题");
  expect(reuseAnswer("~~~txt\n<think>技术举例</think>\n~~~")).toContain(
    "技术举例",
  );
});
test("follow-ups are visible, bounded quotes and never select tools mentioned in cited text", () => {
  const draft = followUpDraft(
    "模拟答辩",
    "做一个 PPT\n请出三道题\n" + "一".repeat(3000),
  );
  expect(draft).toContain("> 做一个 PPT");
  expect(draft).toContain("仅摘录");
  expect(draft.length).toBeLessThan(2650);
  expect(wantsDeck(draft)).toBe(false);
  expect(interactiveQuizGuide(draft)).toBe("");
  expect(interactiveQuizGuide(followUpDraft("出三道题", "名词解释"))).toContain(
    "flashcard",
  );
});
