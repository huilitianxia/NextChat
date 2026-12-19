import type { ChatMessage, ChatSession } from "../store/chat";

export const REOPENED_REPLY =
  "上次回复已中断。若其他页面还在生成，请回到原页面查看，或点击「重新生成」。";

type RecordEnvelope = {
  state: {
    sessions: ChatSession[];
    currentSessionIndex: number;
    _hasHydrated?: boolean;
  };
  version: number;
};

// The interruption badge belongs to the reader: the original tab may still
// be receiving the answer. Serialize the original in-flight status so opening
// another window cannot overwrite its successful completion with an error.
export function historySnapshot(raw: string) {
  const data = JSON.parse(raw) as RecordEnvelope;
  if (!data?.state?._hasHydrated) return null;
  if (!raw.includes(REOPENED_REPLY)) return raw;
  for (const { messages } of data.state.sessions) {
    for (const [i, reply] of messages.entries()) {
      if (reply.replyNotice !== REOPENED_REPLY) continue;
      delete reply.isError;
      delete reply.replyNotice;
      reply.streaming = true;
      if (messages[i - 1]?.role === "user") delete messages[i - 1].isError;
    }
  }
  return JSON.stringify(data);
}

function parse(raw: string): RecordEnvelope {
  const data = JSON.parse(raw);
  if (!Array.isArray(data?.state?.sessions)) throw new Error("Invalid history");
  return data;
}

function byId<T extends { id: string }>(rows: T[]) {
  const index = new Map<string, T>();
  for (const row of rows) {
    if (!row?.id || index.has(row.id)) throw new Error("Invalid history IDs");
    index.set(row.id, row);
  }
  return index;
}

function unchanged(a: unknown, b: unknown) {
  return a === b || JSON.stringify(a) === JSON.stringify(b);
}

// Apply only fields this tab changed. Older tabs must not reset a newer
// title, a finished reply, a student's edits or their model choice.
function applyFields<T extends object>(
  before: T,
  next: T,
  stored: T,
  skip?: keyof T,
) {
  const result = { ...stored };
  const keys = new Set([...Object.keys(before), ...Object.keys(next)]);
  for (const name of keys) {
    if (name === "__proto__") continue;
    const key = name as keyof T;
    if (key === skip || unchanged(before[key], next[key])) continue;
    if (Object.hasOwn(next, key)) result[key] = next[key];
    else delete result[key];
  }
  return result;
}

function mergeMessages(
  before: ChatMessage[],
  next: ChatMessage[],
  stored: ChatMessage[],
) {
  const previous = byId(before);
  const local = byId(next);
  const current = byId(stored);
  const merged: ChatMessage[] = [];
  for (const row of stored) {
    const old = previous.get(row.id);
    const update = local.get(row.id);
    if (!old) merged.push(row);
    else if (update) merged.push(applyFields(old, update, row));
    // Missing from this tab's updated list: explicitly deleted or regenerated.
  }
  // Append complete turns in insertion order. Localized dates may be equal
  // to the second, so sorting by date can separate a question and its answer.
  for (const row of next) {
    if (!previous.has(row.id) && !current.has(row.id)) merged.push(row);
  }
  return merged;
}

// "before" is what this particular tab last read or saved, not a merged
// snapshot that its UI has never seen. Only the persisted copy is reconciled.
export function mergeHistory(
  before: string | null,
  next: string,
  stored: string | undefined,
  onRemoved?: () => void,
) {
  if ((stored ?? null) === before || stored === next) return next;
  if (stored === undefined) throw new Error("History cleared elsewhere");
  if (next === before) return stored;
  const incoming = parse(next);
  const existing = parse(stored);
  const start = before === null ? null : parse(before);
  if (
    existing.version !== incoming.version ||
    (start && start.version !== incoming.version)
  ) {
    throw new Error("History version changed");
  }
  const previousRows = start?.state.sessions ?? [];
  const localRows = incoming.state.sessions;
  const latest = existing.state.sessions;
  const previous = byId(previousRows);
  const current = byId(latest);
  const local = byId(localRows);
  if (
    previousRows.some((row) => {
      const changed = local.get(row.id);
      return (
        changed &&
        !current.has(row.id) &&
        !unchanged(row.messages, changed.messages)
      );
    })
  )
    onRemoved?.();
  const selected = localRows[incoming.state.currentSessionIndex]?.id;
  const additions = localRows.filter(
    (row) => !previous.has(row.id) && !current.has(row.id),
  );
  const surviving = latest.filter(
    (row) => !previous.has(row.id) || local.has(row.id),
  );
  const updates = surviving.map((row) => {
    const old = previous.get(row.id);
    const changed = local.get(row.id);
    if (!old || !changed) return row;
    const result = applyFields(old, changed, row, "messages");
    result.messages = mergeMessages(
      old.messages,
      changed.messages,
      row.messages,
    );
    result.lastUpdate = Math.max(row.lastUpdate, changed.lastUpdate);
    return result;
  });
  // An explicit reorder affects only the rows visible to the student.
  const order = localRows
    .filter((row) => previous.has(row.id) && current.has(row.id))
    .map((row) => row.id);
  const original = previousRows
    .filter((row) => local.has(row.id) && current.has(row.id))
    .map((row) => row.id);
  if (!unchanged(order, original)) {
    const reordered = byId(updates);
    let at = 0;
    for (let i = 0; i < updates.length; i++) {
      if (previous.has(updates[i].id)) updates[i] = reordered.get(order[at++])!;
    }
  }
  const sessions = [...additions, ...updates];
  if (!sessions.length)
    throw new Error("Concurrent removal of all conversations");
  incoming.state.sessions = sessions;
  incoming.state.currentSessionIndex = Math.max(
    0,
    sessions.findIndex((row) => row.id === selected),
  );
  return JSON.stringify(incoming);
}
