import type { ChatMessage, ChatSession } from "../app/store/chat";
import {
  captureConversation,
  prepareConversationEdit,
  prepareTitleChange,
  timelinePatch,
} from "../app/utils/conversation-edit";

function item(id: string, role: "user" | "assistant" = "user"): ChatMessage {
  return { id, role, date: "12:00", content: "text-" + id };
}
function chat() {
  return {
    id: "one",
    topic: "原始标题",
    messages: [item("q1"), item("a1", "assistant")],
    clearContextIndex: 2,
    memoryPrompt: "old",
    lastSummarizeIndex: 2,
  } as ChatSession;
}
test("editing a title without confirming leaves the store untouched", () => {
  const active = chat();
  const draft = captureConversation(active);
  draft.topic = "临时标题";
  draft.messages[0].content = "临时内容";
  expect(active.topic).toBe("原始标题");
  expect(active.messages[0].content).toBe("text-q1");
});
test("list rename targets the conversation by ID, even as later turns arrive", () => {
  const active = chat();
  const before = { id: active.id, topic: active.topic };
  active.messages.push({ ...item("next", "assistant"), streaming: true });
  const patch = prepareTitleChange(active, before, "  电路实验 🔋  ");
  expect(patch).toEqual({ topic: "电路实验 🔋" });
  expect(active.topic).toBe("原始标题");
  expect(prepareTitleChange(active, before, " 原始标题 ")).toEqual({});
  expect(() => prepareTitleChange(active, before, "　 ")).toThrow(/输入/);
  expect(() => prepareTitleChange(undefined, before, "失效")).toThrow(/不存在/);
  expect(() =>
    prepareTitleChange({ ...active, id: "another" }, before, "失效"),
  ).toThrow(/不存在/);
});
test("a stale rename in either editor cannot overwrite a newer title", () => {
  const active = chat();
  const before = captureConversation(active);
  active.topic = "另一窗口刚改的名称";
  expect(prepareTitleChange(active, before, active.topic)).toEqual({});
  expect(prepareTitleChange(active, before, before.topic)).toEqual({});
  expect(() => prepareTitleChange(active, before, "旧窗口的修改")).toThrow(
    /名称已有更新/,
  );
  expect(() =>
    prepareConversationEdit(active, before, {
      ...before,
      topic: "旧窗口的修改",
    }),
  ).toThrow(/名称已有更新/);
});
test("a title-only change leaves incoming responses intact, including a streaming turn", () => {
  const active = chat(),
    before = captureConversation(active);
  active.messages.push({ ...item("answer", "assistant"), streaming: true });
  expect(
    prepareConversationEdit(active, before, {
      ...before,
      topic: "  新的名字  ",
    }),
  ).toEqual({ topic: "新的名字" });
  expect(prepareConversationEdit(active, before, before)).toEqual({});
});
test("merges a newly received turn into the draft on save without rewriting newer local annotations", () => {
  const active = chat(),
    before = captureConversation(active);
  const draft = captureConversation(active);
  draft.messages[0].content = "修改后的问题";
  active.messages[1].reasoningDurationMs = 433;
  active.messages.push(item("q2"), item("a2", "assistant"));
  active.topic = "最新标题";
  const after = {
    ...active,
    ...prepareConversationEdit(active, before, draft),
  };
  expect(after.topic).toBe("最新标题");
  expect(after.messages.map((m) => m.id)).toEqual(["q1", "a1", "q2", "a2"]);
  expect(after.messages[0].content).toBe("修改后的问题");
  expect(after.messages[1].reasoningDurationMs).toBe(433);
  expect(after.memoryPrompt).toBe("");
  expect(after.clearContextIndex).toBe(2);
});
test("edits do not silently overwrite a replaced, deleted or in-progress turn or a different conversation", () => {
  const active = chat(),
    before = captureConversation(active);
  const draft = { ...before, messages: [item("q1")] };
  expect(() =>
    prepareConversationEdit({ ...active, id: "another" }, before, draft),
  ).toThrow(/切换/);
  active.messages[1].streaming = true;
  expect(() => prepareConversationEdit(active, before, draft)).toThrow(/生成/);
  active.messages[1].streaming = false;
  active.messages[1].content = "changed remotely";
  expect(() => prepareConversationEdit(active, before, draft)).toThrow(
    /原消息有更新/,
  );
  active.messages.pop();
  expect(() => prepareConversationEdit(active, before, draft)).toThrow(
    /原消息有更新/,
  );
});
test("deleting or moving earlier turns never leaks excluded messages into the next context", () => {
  const active = chat();
  active.messages.push(item("q2"), item("a2", "assistant"));
  const removed = timelinePatch(active, active.messages.slice(1));
  expect(removed.clearContextIndex).toBe(1);
  expect(
    timelinePatch(active, active.messages.slice(2)).clearContextIndex,
  ).toBeUndefined();
  expect(
    timelinePatch(active, [
      active.messages[0],
      active.messages[2],
      active.messages[1],
      active.messages[3],
    ]).clearContextIndex,
  ).toBe(3);
});
