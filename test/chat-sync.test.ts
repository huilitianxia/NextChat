/** @jest-environment node */
import {
  freshBook,
  readBook,
  reconcileChats,
  type SyncBook,
} from "../app/utils/chat-sync-merge";
import {
  syncRound,
  SyncConflict,
  SyncReset,
  type SyncInput,
} from "../app/utils/chat-sync-client";
import { sealDeviceData, openDeviceData } from "../app/utils/chat-handoff";
import type { ChatSession } from "../app/store/chat";
import type { TranscriptMessage } from "../app/utils/chat-transcript";
const identity = { owner: "test-private-first", code: "only-test-local" };
const group = "test_group_123";
function pair(id: string): TranscriptMessage[] {
  return [
    { id: "q_" + id, role: "user", content: id, date: "12:00" },
    { id: "a_" + id, role: "assistant", content: "Reply " + id, date: "12:00" },
  ];
}
function session(id = "test", turn = "topic"): ChatSession {
  return {
    id,
    topic: "topic",
    lastUpdate: 17,
    mask: {},
    stat: {},
    messages: pair(turn),
  } as unknown as ChatSession;
}
const createLocal = () => session("newLocal");
const book = (): SyncBook => ({ ...freshBook(), group });
const include = { include: ["test"] };
const reconcile = (
  local: ChatSession[],
  state: SyncBook = book(),
  selection: { include?: string[]; remove?: string[]; restore?: boolean } = {},
  seen: string[] = [],
) => reconcileChats({ local, book: state, seen, selection, createLocal });
test("no old conversation is uploaded by default, selected sessions sync as text only; repeated sync is a no-op", async () => {
  const a = { ...session(), memoryPrompt: "private prompt" };
  const older = session("older", "not shared");
  expect((await reconcile([a, older])).book.chats).toEqual([]);
  const first = await reconcile([a, older], book(), include);
  expect(first.book.chats).toHaveLength(1);
  expect(first.sessions[1]).toBe(older);
  expect(JSON.stringify(first.book)).not.toMatch(
    /private prompt|not shared|mask|stat/,
  );
  const again = await reconcile(first.sessions, first.book);
  expect(again.write).toBe(false);
  expect(again.changed).toBe(false);
  const mobile = await reconcile([], first.book);
  expect(mobile.sessions[0].messages).toEqual(a.messages);
  expect(mobile.write).toBe(false);
});
test("automatic opt-in only applies to a newly tagged first turn", async () => {
  const a = { ...session(), syncMark: { group, remote: "test" } };
  const result = await reconcile([a, session("private")]);
  expect(result.book.chats.map((c) => c.id)).toEqual(["test"]);
  await expect(
    reconcile([
      { ...a, messages: a.messages.map((m) => ({ ...m, streaming: true })) },
    ]),
  ).rejects.toThrow(/回复/);
});
test("append preserves attachment bodies and annotations on their source device", async () => {
  const pc = session();
  pc.messages[0].content = "题目\n[附件：input.txt]\n文件私有正文";
  pc.messages[1].reasoningDurationMs = 342;
  const first = await reconcile([pc], book(), include);
  const phone = (await reconcile([], first.book)).sessions[0];
  expect(phone.messages[0].content).not.toContain("文件私有正文");
  const next = await reconcile(
    [{ ...phone, messages: phone.messages.concat(pair("phone")) }],
    first.book,
  );
  const receive = await reconcile(first.sessions, next.book);
  expect(receive.sessions[0].messages[0]).toBe(pc.messages[0]);
  expect(receive.sessions[0].messages[1]).toHaveProperty(
    "reasoningDurationMs",
    342,
  );
  expect(receive.sessions[0].messages).toHaveLength(4);
  expect(receive.write).toBe(false);
});
test("concurrent offline continuations retain complete pairs in one consistent order", async () => {
  const start = await reconcile([session()], book(), include);
  const [original] = start.sessions;
  const pc = await reconcile(
    [{ ...original, messages: original.messages.concat(pair("PC")) }],
    start.book,
  );
  const phone = await reconcile(
    [{ ...original, messages: original.messages.concat(pair("phone")) }],
    pc.book,
  );
  const next = await reconcile(pc.sessions, phone.book);
  expect(next.sessions[0].messages).toEqual([
    ...pair("topic"),
    ...pair("PC"),
    ...pair("phone"),
  ]);
  expect(next.sessions[0].messages).toEqual(phone.sessions[0].messages);
  expect(next.write).toBe(false);
});
test("two edits to one question create a durable branch without rewriting the original", async () => {
  const start = await reconcile([session()], book(), include);
  const edit = (text: string) => ({
    ...start.sessions[0],
    messages: pair("topic").map((m) => ({ ...m, content: text })),
  });
  const pc = await reconcile([edit("A")], start.book);
  const forked = await reconcile([edit("B")], pc.book, {}, ["test"]);
  expect(forked.book.chats.map((c) => c.messages[0].content)).toEqual([
    "A",
    "B",
  ]);
  expect(forked.forks).toBe(1);
  expect(new Set(forked.sessions.map((s) => s.id)).size).toBe(2);
  expect((await reconcile(forked.sessions, forked.book)).changed).toBe(false);
});
test("deleting only here does not resurrect it on focus, while a deliberate restore works", async () => {
  const a = await reconcile([session()], book(), include);
  expect((await reconcile([], a.book, {}, ["test"])).sessions).toEqual([]);
  expect(
    (await reconcile([], a.book, { restore: true }, ["test"])).sessions,
  ).toHaveLength(1);
});
test("removing a cloud chat keeps devices intact and an offline stale copy cannot resurrect it", async () => {
  const a = await reconcile([session()], book(), include);
  const removed = await reconcile(a.sessions, a.book, { remove: ["test"] });
  expect(removed.sessions[0].messages).toEqual(a.sessions[0].messages);
  expect(removed.sessions[0].syncMark).toBeUndefined();
  const stale = await reconcile(a.sessions, removed.book);
  expect(stale.write).toBe(false);
  expect(stale.book.chats).toEqual([]);
  expect(stale.sessions[0].syncMark).toBeUndefined();
  const reselect = await reconcile(stale.sessions, removed.book, include);
  expect(reselect.book.chats).toHaveLength(1);
  expect(reselect.book.chats[0].id).not.toBe("test");
});
test("stale local mark for a different group never publishes a chat to a new cloud", async () => {
  const a = await reconcile([session()], book(), include);
  expect((await reconcile(a.sessions, freshBook())).book.chats).toHaveLength(0);
  expect(() => readBook({ ...a.book, removed: ["test"] })).toThrow();
});
const pref = { group, follow: true, enabled: true, seen: [] };
function input(exchange: SyncInput["exchange"]): SyncInput {
  return {
    exchange,
    identity,
    action: include,
    pref,
    createLocal,
    check: () => {},
    snapshot: () => ({ sessions: [session()], changed: () => false }),
  };
}
test("a cleared account halts a stale browser before upload", async () => {
  const operations: string[] = [];
  await expect(
    syncRound(
      input(async (req) => {
        operations.push(req.op);
        return { revision: null, sealed: null };
      }),
    ),
  ).rejects.toBeInstanceOf(SyncReset);
  expect(operations).toEqual(["read"]);
});
test("a stale write re-reads and merges after a conflict, no write without an explicit revision", async () => {
  const old = await sealDeviceData(book(), identity, "sync");
  const current = await sealDeviceData(
    (
      await reconcile([session("new-device")], book(), {
        include: ["new-device"],
      })
    ).book,
    identity,
    "sync",
  );
  const actions: string[] = [];
  let uploaded = "";
  const result = await syncRound(
    input(async (req) => {
      actions.push(req.op + ":" + String(req.revision));
      if (req.op === "read")
        return actions.length === 1
          ? { revision: "r1", sealed: old }
          : { revision: "r2", sealed: current };
      if (req.op !== "write") throw new Error();
      if (req.revision === "r1") throw new SyncConflict();
      uploaded = req.sealed;
      return { revision: "r3" };
    }),
  );
  expect(actions).toEqual(["read:null", "write:r1", "read:null", "write:r2"]);
  expect(uploaded).not.toMatch(/Reply|only-test-local/);
  expect(
    readBook(await openDeviceData(uploaded, identity, "sync")).chats,
  ).toHaveLength(2);
  expect(result.cache.revision).toBe("r3");
});
test("expired identity, corrupted ciphertext, and a paused preference all fail closed", async () => {
  const operations: string[] = [];
  const arg = input(async (request) => {
    operations.push(request.op);
    return { revision: "revision", sealed: "invalid" };
  });
  await expect(syncRound(arg)).rejects.toThrow();
  await expect(
    syncRound({
      ...arg,
      check: () => {
        throw new Error("switched");
      },
    }),
  ).rejects.toThrow("switched");
  await expect(
    syncRound({ ...arg, pref: { ...pref, enabled: false } }),
  ).rejects.toThrow(/开启/);
  expect(operations).toEqual(["read"]);
});
