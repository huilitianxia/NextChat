import { act, renderHook } from "@testing-library/react";
import type { ChatSession } from "../app/store/chat";
import { replyActivity, useReadReplies } from "../app/utils/reply-activity";
const session = () => ({ id: "chat", messages: [] }) as unknown as ChatSession;

test("a slow preparatory step has its own state, clears on cancellation and never hides an answer", () => {
  const row = replyActivity(session());
  const cancel = row.prepare();
  expect(row.read()?.state).toBe("preparing");
  row.seen(row.read()!);
  expect(row.read()?.state).toBe("preparing");
  cancel();
  expect(row.read()).toBeUndefined();
  const settled = row.prepare();
  row.start("response")("ready");
  settled();
  expect(row.read()).toEqual({ id: "response", state: "ready" });
});
test("reply signals don't enter local, imported or shared histories", () => {
  const first = session();
  const activity = replyActivity(first);
  const changes: string[] = [];
  const unsubscribe = activity.subscribe(() =>
    changes.push(activity.read()?.state || "read"),
  );
  const finish = activity.start("reply1");
  expect(JSON.stringify(first)).toEqual(JSON.stringify(session()));
  expect(replyActivity({ ...first }).read()).toBeUndefined();
  finish("ready");
  const ready = activity.read()!;
  expect(ready.id).toBe("reply1");
  activity.seen(ready);
  unsubscribe();
  activity.start("detached")("discard");
  expect(changes).toEqual(["writing", "ready", "read"]);
});

test("late completion and acknowledgement can never replace a new request", () => {
  const state = replyActivity(session());
  const late = state.start("old");
  const current = state.start("new");
  late("interrupted");
  expect(state.read()).toEqual({ id: "new", state: "writing" });
  current("ready");
  const receipt = state.read()!;
  state.start("retry")("interrupted", "preserved");
  state.seen(receipt);
  expect(state.read()).toEqual({ id: "preserved", state: "interrupted" });
});
test("reading a completed reply clears only its badge, not a running turn", () => {
  const thread = session();
  const state = replyActivity(thread);
  const view = renderHook(({ visible }) => useReadReplies(thread, visible), {
    initialProps: { visible: true },
  });
  let finish: ReturnType<typeof state.start>;
  act(() => {
    finish = state.start("still-writing");
  });
  expect(state.read()?.state).toBe("writing");
  view.rerender({ visible: false });
  act(() => finish("ready"));
  expect(state.read()?.state).toBe("ready");
  view.rerender({ visible: true });
  expect(state.read()).toBeUndefined();
  view.unmount();
  state.start("late")("interrupted");
  expect(state.read()?.state).toBe("interrupted");
});
