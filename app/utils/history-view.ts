import type { ChatSession } from "../store/chat";
import { isDefaultTitle } from "./conversation-title";

// A session is mutated in place, including its message list. Neither the array
// identity nor a shallow comparison of sessions tells us if a row changed.
function firstQuestion(session: ChatSession, fallback: string) {
  if (!isDefaultTitle(session.topic?.trim(), fallback)) return;
  return session.messages.find((message) => message.role === "user");
}
function visibleText(
  content: ChatSession["messages"][number]["content"] | undefined,
) {
  return typeof content === "string"
    ? content
    : content?.find((part) => part.type === "text")?.text;
}

function record(session: ChatSession, fallback: string) {
  const first = firstQuestion(session, fallback);
  return {
    session,
    topic: session.topic,
    pinned: session.pinned,
    time: session.lastUpdate,
    count: session.messages.length,
    first: first?.content,
    text: visibleText(first?.content),
  };
}

export function historySelector(fallback: string) {
  let previous: ReturnType<typeof record>[] = [];
  let rows: ChatSession[] = [];
  return function select({ sessions }: { sessions: ChatSession[] }) {
    if (
      sessions.length === previous.length &&
      sessions.every((session, i) => {
        const last = previous[i];
        if (
          last.session !== session ||
          last.topic !== session.topic ||
          last.pinned !== session.pinned ||
          last.time !== session.lastUpdate ||
          last.count !== session.messages.length
        )
          return false;
        const first = firstQuestion(session, fallback);
        return (
          last.first === first?.content &&
          last.text === visibleText(first?.content)
        );
      })
    )
      return rows;
    previous = sessions.map((session) => record(session, fallback));
    rows = sessions.slice();
    return rows;
  };
}
