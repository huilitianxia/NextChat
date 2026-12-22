import type { ChatSession } from "../app/store/chat";
import { historySelector } from "../app/utils/history-view";
const row = (id: string) =>
  ({
    id,
    topic: "新的聊天",
    messages: [
      { role: "user", content: "第一步" },
      { role: "assistant", content: "" },
    ],
    lastUpdate: 100,
  }) as ChatSession;

test("stream tokens do not invalidate an unchanged history list", () => {
  const select = historySelector("新的聊天");
  const state = { sessions: [row("a"), row("b")] };
  const before = select(state);
  for (let n = 0; n < 200; n++) {
    state.sessions[0].messages[1].content += "新";
    state.sessions[0].messages = state.sessions[0].messages.slice();
    expect(select(state)).toBe(before);
  }
  state.sessions[0].lastUpdate++;
  expect(select(state)).not.toBe(before);
});
test("updates to mutable titles, first questions, pins and order stay visible", () => {
  const select = historySelector("新的聊天");
  const a = row("a"),
    b = row("b");
  const state = { sessions: [a, b] };
  function change(action: () => void) {
    const previous = select(state);
    action();
    const current = select(state);
    expect(current).not.toBe(previous);
    expect(current).toEqual(state.sessions);
    expect(select(state)).toBe(current);
  }
  change(() => {
    a.messages[0].content = "重写的问题";
  });
  const part = { type: "text" as const, text: "图片文字" };
  change(() => {
    a.messages[0].content = [part];
  });
  change(() => {
    part.text = "新的图片文字";
  });
  change(() => {
    a.pinned = true;
  });
  change(() => {
    a.topic = "电学";
  });
  change(() => {
    a.messages.splice(0, 1);
  });
  change(() => state.sessions.reverse());
  change(() => {
    state.sessions[0] = { ...b };
  });
  change(() => state.sessions.splice(0, 1));
});
