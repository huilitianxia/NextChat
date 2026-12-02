import { fitChatHistory } from "../app/utils/chat-payload";
import { chatMessagesBytes } from "../app/utils/attachment-policy";
import { normalizeMarkdownMath } from "../app/utils/markdown-math";
import { isChatNetworkInterruption } from "../app/utils/chat-stream-protocol";
import type { RequestMessage } from "../app/client/api";

test("preserves the system, attachment turn and last three turns when trimming", () => {
  const system: RequestMessage = { role: "system", content: "系统" };
  const old: RequestMessage[] = [
    { role: "user", content: "早期冗余".repeat(100) },
    { role: "assistant", content: "reply" },
  ];
  const attachment: RequestMessage[] = [
    {
      role: "user",
      content: [
        { type: "text", text: "[附件：课件.pdf]\n正文" },
        { type: "image_url", image_url: { url: "data:image/png;base64,AA==" } },
      ],
    },
    { role: "assistant", content: "附件结论" },
  ];
  const recent: RequestMessage[] = ["前两轮", "上一轮", "当前"].map(
    (content) => ({ role: "user", content }),
  );
  const kept = [system, ...attachment, ...recent];
  const history = [system, ...old, ...attachment, ...recent];
  expect(fitChatHistory(history, chatMessagesBytes(kept))).toEqual({
    messages: kept,
    removed: 1,
  });
  expect(history).toHaveLength(8);
});

test("a mandatory attachment that cannot fit produces the new-session notice", () => {
  const history: RequestMessage[] = [
    { role: "user", content: "[附件：课件.pdf]\n" + "文".repeat(1000) },
  ];
  expect(() => fitChatHistory(history, 1000)).toThrow(
    "当前会话附件过大，建议开启新对话继续追问",
  );
});

const attachment = (body: string) =>
  `[附件：课程]\n\x60\x60\x60text\n${body}\n\x60\x60\x60`;
const user = (content: string, attachmentPageCount?: number) => ({
  role: "user" as const,
  content,
  attachmentPageCount,
});
const system = { role: "system" as const, content: "系统说明" };
const reply = { role: "assistant" as const, content: "上轮回复" };

test("the outgoing request caps document characters across turns, removing the old question and its answer together", () => {
  const first = user(attachment("甲".repeat(18_000)));
  const second = user(attachment("乙".repeat(18_000)));
  const history = [system, first, reply, second];
  expect(fitChatHistory(history)).toEqual({
    messages: [system, { role: "user", content: second.content }],
    removed: 1,
  });
  expect(history).toHaveLength(4);
});

test("known Word or scan page totals survive retry locally and never appear in outbound messages", () => {
  const a = user(attachment("一段摘录"), 15);
  const b = user(attachment("第二份短稿"), 15);
  const question = user("总结两份资料");
  const updated = fitChatHistory([system, a, reply, b, reply, question]);
  expect(updated.removed).toBe(1);
  expect(updated.messages).toEqual([
    system,
    { role: "user", content: b.content },
    reply,
    { role: "user", content: question.content },
  ]);
  expect(b.attachmentPageCount).toBe(15);
  expect(() =>
    fitChatHistory([system, user(attachment("短正文"), 26)]),
  ).toThrow("重新添加");
});

test("legacy paged text with CRLF is counted across turns, and a lone oversized legacy document blocks a misleading follow-up", () => {
  const pages = (n: number) =>
    attachment(
      Array.from({ length: n }, (_, i) => `[第 ${i + 1} 页]\n正文`).join("\n"),
    ).replace(/\n/g, "\r\n");
  const valid = user(pages(13)),
    tooBig = user(pages(26)),
    follow = user("这份文档的结论呢");
  expect(fitChatHistory([system, valid, reply, user(pages(13))]).removed).toBe(
    1,
  );
  expect(() => fitChatHistory([system, tooBig, reply, follow])).toThrow(
    "重新添加文档",
  );
  expect(
    fitChatHistory([system, valid, reply, tooBig, reply, follow]).messages,
  ).toContainEqual({ role: "user", content: valid.content });
  expect(() =>
    fitChatHistory([system, user(attachment("旧".repeat(30_001)))]),
  ).toThrow("30,001");
});

test("preserves dollar-delimited equations and escapes prices in prose", () => {
  expect(
    normalizeMarkdownMath("标价 $19.99 或 $25。然后算 $2x + 3$ 和 $4$。"),
  ).toBe("标价 \\$19.99 或 \\$25。然后算 $2x + 3$ 和 $4$。");
  expect(normalizeMarkdownMath("USD $19.99, and $20 if shipped")).toBe(
    "USD \\$19.99, and \\$20 if shipped",
  );
});

test("normalizes backslash math outside inline and fenced code", () => {
  const code = "``const price = '$10'; \\(ignore\\)``\n~~~txt\n\\[keep\\]\n~~~";
  expect(
    normalizeMarkdownMath("变量 \\( x + 2 \\)，方程 \\[x^2 = 1\\]\n" + code),
  ).toBe("变量 $x + 2$，方程 \n\n$$\nx^2 = 1\n$$\n\n\n" + code);
});

test("classifies browser network aborts separately from application errors", () => {
  expect(
    isChatNetworkInterruption(new DOMException("Failed", "AbortError")),
  ).toBe(true);
  expect(isChatNetworkInterruption(new TypeError("Load failed"))).toBe(true);
  expect(isChatNetworkInterruption(new Error("请求被限流"))).toBe(false);
});
