import React from "react";
import { jest } from "@jest/globals";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { parseQuiz } from "../app/utils/quiz";
import {
  applyGradeRecord,
  cleanQuizRecords,
  quizKey,
  validGrades,
  quizTotals,
  drillPrompt,
  type QuizBinding,
  type QuizRecords,
} from "../app/utils/quiz-progress";
import {
  savedWork,
  findWork,
  findMessages,
} from "../app/utils/study-collection";
import { validateStudyPayload } from "../app/utils/vault-merge";
import { QuizTracker } from "../app/components/quiz-tracker";
import QuizCard from "../app/components/quiz-card";
import {
  shareableFile,
  WeChatDownloadHint,
} from "../app/components/wechat-download";
import { presentationKey, readSlideReply } from "../app/utils/deck-schema";
import type { ChatMessage } from "../app/store/chat";

const code = JSON.stringify({
  title: "电路章节",
  questions: [
    {
      id: "a",
      type: "single",
      options: ["电阻", "电容"],
      question: "R 通常代表什么？",
      answer: [0],
      explanation: "电阻常用 R 标记。",
    },
    {
      id: "b",
      type: "cloze",
      question: "电流单位是 ____ 。",
      answer: "安培",
      aliases: ["A"],
    },
    { id: "c", type: "flashcard", question: "电容符号?", answer: "C" },
  ],
});
const key = quizKey(code),
  question = parseQuiz(code);
const graded = { a: [1], b: "A", c: true };
const asMessage = (a: Partial<ChatMessage>) =>
  ({
    id: "one",
    role: "assistant",
    date: "2026-12-08",
    content: "回答",
    ...a,
  }) as ChatMessage;
const results = { [key]: graded };
const quizText = "```quiz\n" + code + "\n```";
const slidesText =
  "```slides\n" +
  JSON.stringify({ title: "汇报", slides: [{ title: "第一页" }] }) +
  "\n```";
afterEach(cleanup);
test("restored answer snapshots are bounded and scored only against current questions", () => {
  expect(quizTotals(question, graded)).toMatchObject({
    answered: 3,
    correct: 2,
    total: 3,
  });
  expect(quizTotals(question, graded).mistakes.map((q) => q.id)).toEqual(["a"]);
  expect(
    validGrades(question, { a: [-1], b: true, c: "C", unknown: true }),
  ).toEqual({});
  expect(drillPrompt(question, graded)).toContain("R 通常代表什么");
  expect(drillPrompt(question, graded)).not.toContain("电容符号");
  expect(drillPrompt(question, { a: [0] })).toBe("");
  expect(
    cleanQuizRecords({
      bad: { a: [2] },
      [key]: { junk: ["7"], a: [1], b: true },
    }),
  ).toEqual({ [key]: { a: [1], b: true } });
  expect(applyGradeRecord(results, key, {})).toBeUndefined();
  expect(quizKey(code + "\r\n")).toBe(quizKey(code));
});
test("quiz progress and slide edits round-trip through the existing portable data whitelist", () => {
  const deck = readSlideReply(slidesText)!.deck!;
  const payload = validateStudyPayload({
    format: "campus-study-data",
    version: 1,
    createdAt: "2026",
    macros: [],
    notes: [],
    appearance: { mode: "light", palette: "paper" },
    sessions: [
      {
        id: "first",
        topic: "课程",
        lastUpdate: 100,
        memoryPrompt: "",
        messages: [
          asMessage({ quizRecords: results, content: quizText }),
          asMessage({
            id: "two",
            presentationDraft: {
              theme: "clay",
              deck,
              source: presentationKey(slidesText),
            },
            content: slidesText,
          }),
          asMessage({
            id: "three",
            imageRevision: {
              before: "",
              after: "data:image/png;base64,MTIz",
              prompt: "校园",
              model: "art",
            },
          }),
          asMessage({ role: "user", id: "four", quizRecords: results }),
        ],
      },
    ],
  });
  const [q, s, art, plain] = payload.sessions[0].messages;
  expect(q.quizRecords).toEqual(results);
  expect(s.presentationDraft.deck.title).toBe("汇报");
  expect(art.imageRevision.before).toBe("");
  expect(plain).not.toHaveProperty("quizRecords");
});
test("discovery is local and excludes failed or unfinished replies and arbitrary user code", () => {
  const items = savedWork([
    {
      id: "x",
      topic: "实验",
      lastUpdate: 3,
      messages: [
        asMessage({ content: quizText, quizRecords: results }),
        asMessage({ content: slidesText, id: "deck" }),
        asMessage({ content: slidesText, role: "user", id: "my-code" }),
        asMessage({ content: quizText, isError: true, id: "oops" }),
        asMessage({ content: slidesText, streaming: true, id: "loading" }),
        asMessage({
          content: "提取\n\n[附件：第六章.md]\n```markdown\n小节正文\n```",
          role: "user",
          id: "file",
        }),
        asMessage({
          content: '<export_doc title="实训报告">\n# 实训\n正文\n</export_doc>',
          id: "report",
        }),
        asMessage({
          content: "生成完成",
          id: "photo",
          imageRevision: {
            before: "",
            after: "data:image/png;base64,MA==",
            model: "x",
            prompt: "校园海报",
          },
        }),
      ],
    },
  ]);
  expect(items).toHaveLength(5);
  expect(findWork(items, "全部", "", true).map((r) => r.messageId)).toEqual([
    "one",
  ]);
  expect(findWork(items, "演示稿", "实验 汇报")[0].messageId).toBe("deck");
  expect(findWork(items, "资料", "第六章")[0].messageId).toBe("file");
  expect(findWork(items, "图片", "校园")[0].messageId).toBe("photo");
  expect(findWork(items, "报告", "实训")[0].messageId).toBe("report");
  expect(findWork(items, "全部", "找不到的文件")).toHaveLength(0);
});
test("single question practice restores answers, offers a focused drill and keeps other answers on a partial restart", () => {
  let records: QuizRecords | undefined = results;
  const prepare = jest.fn();
  const tracker: QuizBinding = {
    records,
    record: (k, g) => {
      records = applyGradeRecord(records, k, g);
    },
    prepare,
  };
  render(
    <QuizTracker.Provider value={tracker}>
      <QuizCard code={code} />
    </QuizTracker.Provider>,
  );
  const body = within(screen.getByRole("region", { name: "电路章节" }));
  const click = (name: string) =>
    fireEvent.click(body.getByRole("button", { name }));
  expect(body.getByText("已做 3/3 · 正确率 67%")).toBeVisible();
  expect(body.getByRole("radio", { name: "B. 电容" })).toBeChecked();
  expect(body.getByLabelText("第 2 题填空答案")).toHaveValue("A");
  click("逐题练习");
  expect(body.getAllByRole("group")).toHaveLength(1);
  click("下一题");
  expect(body.getByLabelText("第 2 题填空答案")).toBeVisible();
  click("围绕错题再出一组");
  expect(prepare).toHaveBeenCalledWith(expect.stringContaining("R 通常"));
  click("仅看错题");
  click("重新练习");
  expect(records?.[key]).toEqual({ b: "A", c: true });
  fireEvent.click(body.getByRole("radio", { name: "A. 电阻" }));
  expect(records?.[key]).toEqual({ ...graded, a: [0] });
  expect(body.getByText("已做 3/3 · 正确率 100%")).toBeVisible();
});
test("system share is opt-in, sanitized and unavailable without a supported file handoff", async () => {
  const original = Object.getOwnPropertyDescriptors(navigator);
  const share = jest.fn(async () => undefined);
  const canShare = jest.fn(() => true);
  try {
    Object.defineProperties(navigator, {
      userAgent: { configurable: true, value: "Mobile MicroMessenger/8" },
      share: { configurable: true, value: share },
      canShare: { configurable: true, value: canShare },
    });
    const file = shareableFile(
      new Blob(["test"], { type: "text/plain" }),
      "a/b.txt",
    );
    expect(file?.name).toBe("a_b.txt");
    render(
      <WeChatDownloadHint
        text="课堂"
        file={{ name: "课堂", url: "blob:mock", payload: file }}
      />,
    );
    expect(share).not.toHaveBeenCalled();
    fireEvent.click(
      screen.getByRole("button", { name: "系统分享 / 存到文件" }),
    );
    expect(share).toHaveBeenCalledWith({ files: [file] });
    canShare.mockReturnValue(false);
    expect(shareableFile(new Blob(["test"]), "ok.txt")).toBeUndefined();
  } finally {
    for (const key of ["userAgent", "share", "canShare"]) {
      const descriptor = Object.getOwnPropertyDescriptor(original, key)?.value;
      if (descriptor) Object.defineProperty(navigator, key, descriptor);
      else Reflect.deleteProperty(navigator, key);
    }
  }
});
test("full-text search finds excerpts, hides thinking and ignores unrequested binary and system data", () => {
  const sessions = [
    {
      id: "s",
      topic: "实验",
      lastUpdate: 41,
      messages: [
        asMessage({ id: "a", role: "system", content: "不要展示的文字" }),
        asMessage({ id: "b", role: "user", content: "试验报告里的半衰期" }),
        asMessage({ id: "c", content: "<think>草稿词</think>\n结论为2.4 s。" }),
        asMessage({ id: "d", content: "data:image/png;base64,VGVzdEJsb2I=" }),
        asMessage({ id: "e", content: "输错的材料", isError: true }),
        asMessage({ id: "f", content: quizText }),
      ],
    },
  ];
  expect(findMessages(sessions, "半衰期")[0].messageId).toBe("b");
  expect(findMessages(sessions, "实验 2.4 S")[0].detail).toContain("结论");
  expect(findMessages(sessions, "草稿词")).toEqual([]);
  expect(findMessages(sessions, "VGVzdE")).toEqual([]);
  expect(findMessages(sessions, "不要展示")).toEqual([]);
  expect(findMessages(sessions, "输错")).toEqual([]);
  expect(findMessages(sessions, "电容符号")[0].detail).not.toContain(
    "questions",
  );
  expect(findMessages(sessions, "实验")).toHaveLength(1);
});
test("full-text search prefers real matches over a title generated from the first question", () => {
  const first = {
    id: "acoustics",
    topic: "新的聊天",
    lastUpdate: 100,
    messages: [
      asMessage({ id: "q1", role: "user", content: "为什么会出现声学干涉？" }),
      asMessage({ id: "a1", content: "先比较两条传播路径的长度。" }),
      asMessage({ id: "q2", role: "user", content: "再出一道题。" }),
      asMessage({ id: "a2", content: "已知波长为三米。" }),
    ],
  };
  expect(findMessages([first], "声学干涉").map((x) => x.messageId)).toEqual([
    "q1",
  ]);
  expect(
    findMessages([first], "声学干涉 波长").map((x) => x.messageId),
  ).toEqual(["a2"]);
  expect(
    findMessages([{ ...first, topic: "本周复习" }], "本周复习"),
  ).toMatchObject([
    { messageId: "a2", detail: expect.stringContaining("标题匹配") },
  ]);
  expect(findMessages([first], "")).toHaveLength(1);
});
test("history filters respect the active conversation, pinned rows, and the original author", () => {
  const sessions = [
    {
      id: "one",
      topic: "声学",
      lastUpdate: 3,
      pinned: true,
      messages: [
        asMessage({ id: "q", role: "user", content: "混响时间" }),
        asMessage({ id: "reply", content: "解释混响时间。" }),
        asMessage({
          id: "q2",
          role: "user",
          content: "关于频响\n[附件：记录.txt]\n附件正文",
        }),
      ],
    },
    {
      id: "two",
      topic: "讨论记录",
      lastUpdate: 5,
      messages: [
        asMessage({ id: "other", role: "user", content: "另一个混响实验" }),
        asMessage({
          id: "image",
          role: "user",
          content: [
            {
              type: "image_url",
              image_url: { url: "data:image/png;base64,ABCD" },
            },
          ],
        }),
      ],
    },
  ];
  expect(
    findMessages(sessions, "混响", 24, {
      scope: "current",
      currentId: "two",
      source: "any",
    }).map((x) => x.messageId),
  ).toEqual(["other"]);
  expect(
    findMessages(sessions, "混响", 24, {
      scope: "pinned",
      source: "assistant",
    }).map((x) => x.messageId),
  ).toEqual(["reply"]);
  expect(
    findMessages(sessions, "", 24, { scope: "pinned", source: "user" }).map(
      (x) => x.messageId,
    ),
  ).toEqual(["q2", "q"]);
  const files = findMessages(sessions, "", 24, {
    scope: "all",
    source: "files",
  });
  expect(files.map((x) => x.messageId)).toEqual(["image", "q2"]);
  expect(JSON.stringify(files)).not.toContain("ABCD");
});

test("full-text lookup sorts conversations by their latest activity and limits the result window", () => {
  const sessions = [1, 3, 2, 4].map((n) => ({
    id: "s" + n,
    topic: "课堂",
    lastUpdate: n,
    messages: [asMessage({ content: "作业" })],
  }));
  expect(
    findMessages(sessions, "作业", 2).map((item) => item.sessionId),
  ).toEqual(["s4", "s3", "s2"]);
  expect(sessions.map((s) => s.lastUpdate)).toEqual([1, 3, 2, 4]);
});
