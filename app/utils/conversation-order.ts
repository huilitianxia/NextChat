import type { ChatSession } from "../store/chat";

type Row = Pick<ChatSession, "id" | "pinned">;

// Pinning is a local view over manual order. Unpinning restores the row's
// place. Selection, undo, exports and storage always use the underlying index.
export function conversationOrder(sessions: readonly Row[]) {
  const pinned: number[] = [],
    regular: number[] = [];
  sessions.forEach((row, i) =>
    (row.pinned === true ? pinned : regular).push(i),
  );
  return pinned.concat(regular);
}

export function historyMove(
  sessions: readonly Row[],
  id: string,
  from: number,
  to: number,
) {
  const order = conversationOrder(sessions);
  const source = order[from],
    target = order[to];
  // An import or a second tab can change the list during a drag.
  if (
    !sessions[source] ||
    sessions[source].id !== id ||
    !sessions[target] ||
    from === to
  )
    return;
  if ((sessions[source].pinned === true) !== (sessions[target].pinned === true))
    return "boundary" as const;
  return { from: source, to: target };
}

export function nextConversation(
  sessions: readonly Row[],
  index: number,
  delta: number,
) {
  const order = conversationOrder(sessions);
  if (!order.length) return 0;
  const next = (Math.max(0, order.indexOf(index)) + delta) % order.length;
  return order[next < 0 ? next + order.length : next];
}

export function reusableBlank(
  session: Pick<
    ChatSession,
    | "messages"
    | "topic"
    | "pinned"
    | "workflowId"
    | "initialPrompt"
    | "webSearch"
    | "mask"
  >,
  defaultTitle: string,
  pending: boolean | undefined,
) {
  return (
    pending === false &&
    !session.messages.length &&
    session.topic === defaultTitle &&
    !session.pinned &&
    !session.workflowId &&
    !session.initialPrompt &&
    !session.webSearch &&
    !session.mask.context.length
  );
}
