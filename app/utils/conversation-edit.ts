import type { ChatMessage, ChatSession } from "../store/chat";

type Editable = Pick<ChatSession, "id" | "topic" | "messages">;

// Renaming does not need a copy of the transcript. Resolve the live row by
// ID and compare only the title, so a new reply never conflicts with a rename.
export function prepareTitleChange(
  live: Pick<Editable, "id" | "topic"> | undefined,
  before: Pick<Editable, "id" | "topic">,
  name: string,
): Partial<Pick<ChatSession, "topic">> {
  if (!live || live.id !== before.id)
    throw new Error("这段对话已不存在，请重新打开对话列表。");
  const topic = name.trim();
  if (!topic) throw new Error("请输入对话名称。");
  if (topic === before.topic.trim() || topic === live.topic.trim()) return {};
  if (live.topic !== before.topic)
    throw new Error("对话名称已有更新，请重新打开后再改名。");
  return { topic };
}

export function captureConversation(session: Editable): Editable {
  // Each turn can still be updating in place while the dialog is open.
  return {
    id: session.id,
    topic: session.topic,
    messages: session.messages.map((m) => ({ ...m })),
  };
}

function unchanged(a: ChatMessage, b: ChatMessage) {
  return (
    a.id === b.id &&
    a.role === b.role &&
    (a.content === b.content ||
      (Array.isArray(a.content) &&
        Array.isArray(b.content) &&
        JSON.stringify(a.content) === JSON.stringify(b.content)))
  );
}

export function timelinePatch(
  session: ChatSession,
  messages: ChatMessage[],
): Partial<ChatSession> {
  // Preserve an explicit "clear context" boundary by ID on edits,
  // reorder and deletion. Never re-enable a previously excluded message.
  const old = session.clearContextIndex ?? 0;
  const hidden = new Set(session.messages.slice(0, old).map((m) => m.id));
  const boundary = messages.reduce(
    (last, m, i) => (hidden.has(m.id) ? i + 1 : last),
    0,
  );
  return {
    messages,
    clearContextIndex: boundary || undefined,
    lastUpdate: Date.now(),
    lastRequestTokens: undefined,
    contextSummary: undefined,
    memoryPrompt: "",
    lastSummarizeIndex: 0,
  };
}

export function prepareConversationEdit(
  live: ChatSession,
  before: Editable,
  draft: Editable,
): Partial<ChatSession> {
  if (live.id !== before.id || before.id !== draft.id)
    throw new Error("当前对话已切换，请回到原对话再编辑。");
  const changed =
    draft.messages.length !== before.messages.length ||
    draft.messages.some((m, i) => !unchanged(m, before.messages[i]));
  const title =
    draft.topic === before.topic
      ? {}
      : prepareTitleChange(live, before, draft.topic);
  // A title-only edit must not roll back a new reply or a sync.
  if (!changed) return title;
  if (live.messages.some((m) => m.streaming))
    throw new Error("还有回复正在生成，请等回复完成后再确认。");
  const conflict = () =>
    new Error(
      "原消息有更新，未覆盖最新内容。请先复制需要保留的修改，再重新打开编辑。",
    );
  if (
    before.messages.length > live.messages.length ||
    before.messages.some((m, i) => !unchanged(m, live.messages[i]))
  )
    throw conflict();
  const current = new Map(live.messages.map((m) => [m.id, m]));
  const changedRows = draft.messages.map((m) => {
    const saved = current.get(m.id);
    if (!saved) return m;
    return unchanged(saved, m)
      ? saved
      : { ...saved, content: m.content, role: m.role };
  });
  const rows = changedRows.concat(live.messages.slice(before.messages.length));
  if (new Set(rows.map((m) => m.id)).size !== rows.length) throw conflict();
  return { ...timelinePatch(live, rows), ...title };
}
