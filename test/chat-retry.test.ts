import type { ChatSession, ChatMessage } from "../app/store/chat";
import {
  retryTarget,
  retryHistory,
  retryPreview,
  beginRetry,
  finishRetry,
  hasRetry,
} from "../app/utils/chat-retry";
function question(id: string): ChatMessage {
  return { id: "q" + id, role: "user", content: "问" + id, date: "1" };
}
function reply(id: string): ChatMessage {
  return { id: "a" + id, role: "assistant", content: "答" + id, date: "1" };
}
function session(): ChatSession {
  return {
    id: "study",
    topic: "课程",
    memoryPrompt: "未来的摘要",
    messages: [question("1"), reply("1"), question("2"), reply("2")],
  } as ChatSession;
}

test("an earlier retry cannot see future questions, answers or an unbounded rolling summary", () => {
  const s = session();
  const a = retryTarget(s.messages, "a1")!;
  expect(retryHistory(s, a).messages).toEqual([]);
  expect(retryHistory(s, a).memoryPrompt).toBe("");
  const b = retryTarget(s.messages, "q2")!;
  expect(retryHistory(s, b).messages).toEqual(s.messages.slice(0, 2));
});
test("orphaned questions cannot steal another question's answer", () => {
  const s = session();
  s.messages.splice(1, 1);
  expect(retryTarget(s.messages, "q1")?.answer).toBeUndefined();
  expect(retryTarget([reply("2")], "a2")).toBeUndefined();
  expect(retryTarget(s.messages, "gone")).toBeUndefined();
  const next = reply("new");
  beginRetry(s, retryTarget(s.messages, "q1")!, next);
  expect(finishRetry(s, next)).toBe(true);
  expect(s.messages.map((m) => m.id)).toEqual(["q1", "anew", "q2", "a2"]);
});
test("preview never overwrites the saved history; failed or cancelled regeneration retains original answer", () => {
  const s = session(),
    old = JSON.stringify(s);
  const draft = { ...reply("new"), streaming: true };
  beginRetry(s, retryTarget(s.messages, "a1")!, draft);
  expect(hasRetry(s)).toBe(true);
  expect(retryPreview(s).map((m) => m.id)).toEqual(["q1", "anew", "q2", "a2"]);
  expect(JSON.stringify(s)).toBe(old);
  expect(finishRetry(s, draft, "网络中断")).toBe(false);
  expect(hasRetry(s)).toBe(false);
  expect(s.messages[1].content).toBe("答1");
  expect(s.messages[1].isError).toBeFalsy();
  expect(s.messages[1].replyNotice).toMatch(/已保留/);
});
test("success replaces only the correct answer and preserves message order, image id and explicit context break", () => {
  const s = session();
  s.clearContextIndex = 2;
  s.messages[0].uploadImageIds = [22];
  const draft = reply("new");
  beginRetry(s, retryTarget(s.messages, "q1")!, draft);
  expect(finishRetry(s, draft)).toBe(true);
  expect(s.messages.map((m) => m.id)).toEqual(["q1", "anew", "q2", "a2"]);
  expect(s.messages[0].uploadImageIds).toEqual([22]);
  expect(s.memoryPrompt).toBe("");
  expect(s.clearContextIndex).toBe(2);
});
test("a simultaneous edit or deletion wins over a late replacement", () => {
  const s = session(),
    target = retryTarget(s.messages, "q1")!,
    draft = reply("new");
  beginRetry(s, target, draft);
  s.messages[1].content = "手工编辑";
  expect(finishRetry(s, draft)).toBe(false);
  expect(s.messages[1].content).toBe("手工编辑");
  expect(hasRetry(s)).toBe(false);
  expect(() => retryHistory(s, target)).toThrow();
});
test("a successful retry repairs the failed pair for subsequent prompts", () => {
  const s = session(),
    draft = reply("new");
  s.messages[0].isError = true;
  s.messages[1].isError = true;
  beginRetry(s, retryTarget(s.messages, "a1")!, draft);
  expect(finishRetry(s, draft)).toBe(true);
  expect(s.messages[0].isError).toBeUndefined();
  expect(s.messages[1].isError).toBeUndefined();
});
