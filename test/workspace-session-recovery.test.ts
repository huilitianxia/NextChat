import { jest } from "@jest/globals";
import type { ChatSession } from "../app/store/chat";

const undo: Array<() => void> = [];
jest.unstable_mockModule("@/app/components/ui-lib", () => ({
  showToast: (_: string, action?: { onClick: () => void }) => {
    if (action) undo.push(action.onClick);
  },
}));

await import("../app/client/api");
const { useChatStore, createMessage } = await import("../app/store/chat");
const { ChatControllerPool } = await import("../app/client/controller");
const { composerDraft } = await import("../app/utils/composer-draft");
const { activateIdentity } = await import("../app/utils/identity-storage");
const chat = useChatStore.getState;
const restore = (sessions: ChatSession[], currentSessionIndex = 0) =>
  useChatStore.persist.getOptions().merge!(
    { sessions, currentSessionIndex },
    chat(),
  );

beforeEach(() => {
  undo.length = 0;
  chat().clearSessions();
});

test("restoring an interrupted turn keeps its partial text without replaying the question", () => {
  const session = chat().currentSession();
  session.messages = [
    createMessage({ content: "我的问题" }),
    createMessage({ role: "assistant", streaming: true, content: "前半段" }),
  ];
  const restored = restore([session]).sessions[0];
  expect(restored.messages[0].isError).toBe(true);
  expect(restored.messages[1]).toMatchObject({
    content: "前半段",
    isError: true,
    replyNotice: expect.stringContaining("已中断"),
    streaming: false,
  });
  expect(restore([restored]).sessions[0].messages).toEqual(restored.messages);
  expect(session.messages[1].streaming).toBe(true);
});

test("do not interrupt a request that still has a live controller", () => {
  const session = chat().currentSession();
  const reply = createMessage({ role: "assistant", streaming: true });
  session.messages = [reply];
  ChatControllerPool.addController(session.id, reply.id, new AbortController());
  try {
    expect(restore([session]).sessions[0].messages[0].streaming).toBe(true);
    ChatControllerPool.stop(session.id, reply.id);
    expect(restore([session]).sessions[0].messages[0].replyNotice).toContain(
      "已中断",
    );
  } finally {
    ChatControllerPool.remove(session.id, reply.id);
  }
});

test("an empty saved list or unusable index still has a selected conversation", () => {
  expect(restore([], 3).sessions.length).toBe(1);
  expect(restore([chat().currentSession()], -7).currentSessionIndex).toBe(0);
});

test("missing session settings can be rebuilt without replacing the actual messages", () => {
  const message = createMessage({ content: "保留问题" });
  const restored = restore([{ id: "old", messages: [message] } as ChatSession]);
  expect(restored.sessions[0].messages[0]).toEqual(message);
  expect(restored.sessions[0].mask.context).toEqual([]);
  expect(restored.sessions[0].mask.modelConfig.model).toBeTruthy();
  expect(restored.sessions[0].stat.charCount).toBe(0);
});

test("one damaged conversation does not prevent the others from being read", () => {
  const a = chat().currentSession();
  const saved = [
    null,
    a,
    { id: "broken", messages: {} },
    { ...a, messages: [null] },
  ] as unknown as ChatSession[];
  const restored = restore(saved);
  expect(restored.sessions).toHaveLength(2);
  expect(restored.sessions[0]).toEqual(a);
  expect(restored.sessions[1].id).not.toEqual(a.id);
  expect(restored.sessions[1].messages).toEqual([]);
});

test("undo merges one conversation and keeps later edits, deletions and selection", () => {
  const a = chat().currentSession();
  chat().newSession();
  const b = chat().currentSession();
  chat().newSession();
  const c = chat().currentSession();
  chat().deleteSession(1);
  chat().deleteSession(1);
  chat().newSession();
  const fresh = chat().currentSession();
  undo[0]();
  undo[0]();
  expect(chat().sessions).toEqual([fresh, c, b]);
  expect(chat().currentSession()).toBe(fresh);
  expect(chat().sessions).not.toContain(a);
});

test("undo cannot restore old conversations after clearing history or changing identity", async () => {
  const original = chat().currentSession();
  chat().deleteSession(0);
  chat().clearSessions();
  undo[0]();
  expect(chat().sessions).not.toContain(original);
  const second = chat().currentSession();
  chat().deleteSession(0);
  await activateIdentity("qa-second");
  undo[1]();
  expect(chat().sessions).not.toContain(second);
  await activateIdentity("locked");
});

test("undo drops only an untouched placeholder after deleting the last row", () => {
  const original = chat().currentSession();
  chat().deleteSession(0);
  undo[0]();
  expect(chat().sessions).toEqual([original]);
  chat().deleteSession(0);
  const fresh = chat().currentSession();
  composerDraft(fresh).touched = true;
  undo[1]();
  expect(chat().sessions).toEqual([fresh, original]);
  expect(chat().currentSession()).toBe(fresh);
});

test("file drafts are session local and an earlier send never clears new files", () => {
  const session = chat().currentSession();
  const draft = composerDraft(session);
  const notify = jest.fn();
  const unsubscribe = draft.subscribe(notify);
  const first = { ...draft.read(), images: ["image1"], sources: [null] };
  draft.update(first);
  expect(composerDraft({ ...session }).read().images).toEqual([]);
  expect(JSON.stringify(session)).not.toContain("image1");
  const next = { ...first, images: ["image2"] };
  draft.update(next);
  draft.sent(first);
  expect(composerDraft(session).read()).toBe(next);
  unsubscribe();
  draft.sent(next);
  expect(draft.read().images).toEqual([]);
  expect(notify).toHaveBeenCalledTimes(2);
  draft.update(first);
  chat().clearSessions();
  expect(composerDraft(session).read().images).toEqual([]);
});
