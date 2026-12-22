import { jest } from "@jest/globals";
import type { ChatSession } from "../app/store/chat";
import {
  followCommittedTurns,
  historySnapshot,
  mergeHistory,
  REOPENED_REPLY,
} from "../app/utils/concurrent-history";

const pair = (id: string, answer = id) => [
  { id: id + "q", role: "user", content: id },
  { id: id + "a", role: "assistant", content: answer },
];
const row = (id: string, ...turns: string[]) => ({
  id,
  topic: id,
  lastUpdate: 100,
  messages: turns.flatMap((turn) => pair(turn)),
});
const serialize = (sessions: object[], currentSessionIndex = 0) =>
  JSON.stringify({
    version: 3.3,
    state: { sessions, currentSessionIndex, _hasHydrated: true },
  });

test("other tabs mirror pin changes without accepting unrelated settings or selecting a new chat", () => {
  const first = row("one", "a") as ChatSession;
  const second = row("two", "b") as ChatSession;
  const pinned = { ...second, pinned: true, webSearch: true };
  const current = followCommittedTurns([first, second], [pinned], () => false)!;
  expect(current).toEqual([first, { ...second, pinned: true }]);
  expect(current[1].messages).toBe(second.messages);
  expect(followCommittedTurns(current, [second], () => false)?.[1].pinned).toBe(
    false,
  );
});

test("tabs follow a committed rename only for a matching conversation", () => {
  const local = row("a", "one") as ChatSession;
  const remote = {
    ...row("a", "one"),
    topic: "实验一",
    lastUpdate: 300,
  } as ChatSession;
  const follow = (incoming: ChatSession) =>
    followCommittedTurns([local], [incoming], () => false);
  const renamed = follow(remote)![0];
  expect(renamed).toEqual({ ...local, topic: "实验一" });
  expect(renamed.messages).toBe(local.messages);
  expect(local.topic).toBe("a");
  expect(
    followCommittedTurns([renamed], [remote], () => false),
  ).toBeUndefined();
  expect(followCommittedTurns([local], [remote], () => true)).toBeUndefined();
  expect(follow({ ...remote, clearContextIndex: 1 })).toBeUndefined();
  expect(follow({ ...remote, messages: [] })).toBeUndefined();
  const longer = {
    ...row("a", "one", "two"),
    topic: "两次实验",
  } as ChatSession;
  expect(follow(longer)![0].topic).toBe("两次实验");
  remote.messages[1].streaming = true;
  expect(follow(remote)).toBeUndefined();
  remote.messages[1].streaming = false;
  remote.messages[1].content = "different";
  expect(follow(remote)).toBeUndefined();
});

test("empty chats can be renamed in place but do not create new placeholders in other tabs", () => {
  const local = row("draft") as ChatSession;
  const remote = { ...local, topic: "复习计划" };
  expect(followCommittedTurns([local], [remote], () => false)?.[0].topic).toBe(
    "复习计划",
  );
  expect(followCommittedTurns([], [remote], () => false)).toBeUndefined();
});

test("live tabs receive completed turns without deleting or reordering local work", () => {
  const a = row("a", "one", "mine") as ChatSession;
  const original = JSON.stringify(a);
  const b = row("new", "intro") as ChatSession;
  const hidden = row("hidden", "in-progress") as ChatSession;
  hidden.messages[1].streaming = true;
  const localOnly = row("draft") as ChatSession;
  const incoming = row("a", "one", "theirs", "mine") as ChatSession;
  const next = followCommittedTurns(
    [a, localOnly],
    [b, hidden, incoming],
    () => false,
  )!;
  expect(next.map((s) => s.id)).toEqual(["new", "a", "draft"]);
  expect(next[1].messages.map((m) => m.id)).toEqual(
    incoming.messages.map((m) => m.id),
  );
  expect(next[1].messages[4]).toBe(a.messages[2]);
  expect(next[2]).toBe(localOnly);
  expect(JSON.stringify(a)).toBe(original);
  expect(
    followCommittedTurns(next, [incoming, b], () => false),
  ).toBeUndefined();
  expect(followCommittedTurns([a], [incoming], () => true)).toBeUndefined();
  incoming.messages[0].content = "another edit";
  expect(followCommittedTurns([a], [incoming], () => false)).toBeUndefined();
});

test("an interrupted reader gets the final answer once, never another tab's partial reply", () => {
  const pending = row("a", "first") as ChatSession;
  pending.messages[0].isError = true;
  Object.assign(pending.messages[1], {
    isError: true,
    replyNotice: REOPENED_REPLY,
    content: "partial",
  });
  expect(
    followCommittedTurns([pending], [pending], () => false),
  ).toBeUndefined();
  const complete = row("a", "first") as ChatSession;
  const result = followCommittedTurns([pending], [complete], () => false)!;
  expect(result[0].messages).toEqual(complete.messages);
  expect(result[0].messages[0].isError).toBeUndefined();
});
test("different windows keep independent additions and newer per-session settings", () => {
  const a = row("a", "initial");
  const b = row("b");
  const fresh = row("new", "one");
  const latest = serialize([
    fresh,
    { ...a, topic: "renamed" },
    row("b", "remote"),
  ]);
  const incoming = serialize([row("a", "initial", "two"), b]);
  const result = JSON.parse(
    mergeHistory(serialize([a, b]), incoming, latest),
  ).state;
  expect(result.sessions).toEqual([
    fresh,
    { ...row("a", "initial", "two"), topic: "renamed" },
    row("b", "remote"),
  ]);
  expect(result.currentSessionIndex).toBe(1);
});

test("subsequent streaming writes do not overwrite a turn added in another tab", () => {
  const base = serialize([row("a", "start")]);
  const old = row("a", "start");
  const mid = serialize([
    { ...old, messages: [...old.messages, ...pair("y", "partial")] },
  ]);
  const latest = mergeHistory(base, mid, serialize([row("a", "start", "x")]));
  const final = mergeHistory(mid, serialize([row("a", "start", "y")]), latest);
  expect(JSON.parse(final).state.sessions).toEqual([
    row("a", "start", "x", "y"),
  ]);
});

test("a reader's recovery badge is never saved over an active stream", () => {
  const [question, reply] = pair("q");
  const displayed = serialize([
    {
      ...row("a"),
      messages: [
        { ...question, isError: true },
        {
          ...reply,
          isError: true,
          streaming: false,
          replyNotice: REOPENED_REPLY,
        },
      ],
    },
  ]);
  const pending = historySnapshot(displayed)!;
  expect(JSON.parse(pending).state.sessions[0].messages).toEqual([
    question,
    { ...reply, streaming: true },
  ]);
  const done = serialize([row("a", "final")]);
  expect(mergeHistory(pending, pending, done)).toBe(done);
});

test("a stale selection cannot resurrect a deleted row, including after a reorder", () => {
  const a = row("a"),
    b = row("b", "b"),
    c = row("c"),
    d = row("d");
  const next = serialize([c, b, a], 1);
  const removed = jest.fn();
  const result = JSON.parse(
    mergeHistory(serialize([a, b, c]), next, serialize([d, a, c]), removed),
  ).state;
  expect(result.sessions).toEqual([d, c, a]);
  expect(removed).not.toHaveBeenCalled();
  const edit = serialize([c, row("b", "b", "new question"), a]);
  const saved = mergeHistory(
    next,
    edit,
    JSON.stringify({ state: result, version: 3.3 }),
    removed,
  );
  expect(removed).toHaveBeenCalledTimes(1);
  expect(saved).not.toContain("new question");
});

test("local regeneration keeps unrelated remote turns and respects deleted messages", () => {
  const base = serialize([row("a", "one", "two")]);
  const local = serialize([row("a", "one", "replace")]);
  const remote = serialize([row("a", "two", "from-other")]);
  expect(JSON.parse(mergeHistory(base, local, remote)).state.sessions).toEqual([
    row("a", "from-other", "replace"),
  ]);
});

test("cleared, malformed or differently versioned data cannot be overwritten", () => {
  const previous = serialize([row("old")]);
  const next = serialize([row("old", "new")]);
  expect(() => mergeHistory(previous, next, undefined)).toThrow();
  expect(() => mergeHistory(previous, next, "{")).toThrow();
  expect(() =>
    mergeHistory(previous, next, serialize([row("a"), row("a")])),
  ).toThrow();
  expect(() =>
    mergeHistory(previous, next, previous.replace("3.3", "4.0")),
  ).toThrow();
  expect(mergeHistory(null, next, undefined)).toBe(next);
});
