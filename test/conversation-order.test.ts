import type { ChatSession } from "../app/store/chat";
import {
  conversationOrder,
  historyMove,
  nextConversation,
  reusableBlank,
} from "../app/utils/conversation-order";
import { composerDraft } from "../app/utils/composer-draft";

const row = (id: string, pinned = false) =>
  ({
    id,
    pinned,
    messages: [],
    topic: "新的聊天",
    mask: { context: [] },
  }) as unknown as ChatSession;

test("pinning is a stable view over original order; navigation includes pinned chats", () => {
  const chats = [row("a"), row("b", true), row("c"), row("d", true), row("e")];
  expect(conversationOrder(chats)).toEqual([1, 3, 0, 2, 4]);
  expect(nextConversation(chats, 3, 1)).toBe(0);
  expect(nextConversation(chats, 1, -1)).toBe(4);
  expect(nextConversation(chats, 4, 1)).toBe(1);
  expect(chats.map((x) => x.id)).toEqual(["a", "b", "c", "d", "e"]);
  chats[1].pinned = false;
  expect(conversationOrder(chats)).toEqual([3, 0, 1, 2, 4]);
});

test("moves go to the matching real indexes and never unpin or drag a different row on refresh", () => {
  const chats = [row("a"), row("b", true), row("c"), row("d", true), row("e")];
  expect(historyMove(chats, "b", 0, 1)).toEqual({ from: 1, to: 3 });
  expect(historyMove(chats, "e", 4, 2)).toEqual({ from: 4, to: 0 });
  expect(historyMove(chats, "c", 3, 1)).toBe("boundary");
  expect(historyMove(chats, "gone", 2, 4)).toBeUndefined();
  expect(historyMove(chats, "a", 2, 9)).toBeUndefined();
  expect(historyMove(chats, "a", 2, 2)).toBeUndefined();
});

test("a new question can only reuse a blank whose draft has finished loading", () => {
  const current = row("a"),
    draft = composerDraft(current);
  const canReuse = () => reusableBlank(current, "新的聊天", draft.pending());
  expect(canReuse()).toBe(false);
  draft.noteText("");
  expect(canReuse()).toBe(true);
  draft.noteText("试卷上的半个问题");
  expect(canReuse()).toBe(false);
  draft.noteText("");
  draft.update({ ...draft.read(), images: ["local-only"] });
  expect(canReuse()).toBe(false);
  draft.sent(draft.read());
  expect(canReuse()).toBe(true);
  current.pinned = true;
  expect(canReuse()).toBe(false);
  current.pinned = false;
  current.workflowId = "practice";
  expect(canReuse()).toBe(false);
  delete current.workflowId;
  current.topic = "已命名";
  expect(canReuse()).toBe(false);
});

test("notify a draft badge only on transitions; files stay scoped to the live row", () => {
  const chat = row("one"),
    draft = composerDraft(chat),
    states: (boolean | undefined)[] = [];
  const stop = draft.subscribe(() => states.push(draft.pending()));
  draft.noteText("开头");
  draft.noteText("开头和后文");
  draft.noteText(" ");
  expect(states).toEqual([true, false]);
  stop();
  draft.update({ ...draft.read(), images: ["photo"] });
  expect(draft.pending()).toBe(true);
  expect(composerDraft({ ...chat }).pending()).toBeUndefined();
  expect(JSON.stringify(chat)).not.toContain("photo");
  expect(JSON.stringify(chat)).not.toContain("开头");
});
