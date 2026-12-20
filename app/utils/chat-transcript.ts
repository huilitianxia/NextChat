import type { ChatMessage, ChatSession } from "../store/chat";
import { hideCredentials } from "./local-privacy";
import { splitReasoning } from "./reasoning";

// Keep this wire format independent of the store. Imported data must never
// choose a system prompt, a model endpoint, a tool invocation or a local URL.
export type TranscriptMessage = Pick<ChatMessage, "id" | "date"> & {
  role: "user" | "assistant";
  content: string;
};
export type Transcript = {
  id: string;
  topic: string;
  lastUpdate: number;
  messages: TranscriptMessage[];
  clearContextIndex?: number;
};
export const MAX_TRANSCRIPT_BYTES = 4 * 1024 * 1024;
const validId = (s: unknown): s is string =>
  typeof s === "string" &&
  /^[\p{L}\p{N}_-]{1,160}$/u.test(s) &&
  s !== "__proto__" &&
  s !== "prototype" &&
  s !== "constructor";

function visibleText(value: string, role: TranscriptMessage["role"]) {
  // A legacy/malformed Markdown fence must never let a file's body slip
  // through. Our composer appends every attachment after the typed question.
  const prompt = value.replace(
    /^\[附件：[^\r\n]*\][\s\S]*/m,
    "〔附件保留在原设备〕",
  );
  const answer =
    role === "assistant" && /<think>/i.test(prompt)
      ? splitReasoning(prompt).answer
      : prompt;
  return hideCredentials(
    answer.replace(
      /(?:data:[^\s,]*;base64,[A-Za-z0-9+/=]+|blob:https?:\/\/[^\s)]+)/gi,
      "〔媒体保留在原设备〕",
    ),
  );
}

export function transcriptFor(session: ChatSession): Transcript | null {
  const messages: TranscriptMessage[] = [];
  let clearContextIndex = 0;
  for (const [index, msg] of session.messages.entries()) {
    if (
      msg.streaming ||
      msg.isError ||
      (msg.role !== "user" && msg.role !== "assistant")
    )
      continue;
    const text =
      typeof msg.content === "string"
        ? msg.content
        : msg.content
            .map((part) =>
              part.type === "text" ? part.text : "〔图片保留在原设备〕",
            )
            .join("\n");
    const content = visibleText(text, msg.role);
    if (!content.trim()) continue;
    messages.push({ id: msg.id, date: msg.date, role: msg.role, content });
    if (index < (session.clearContextIndex ?? 0)) clearContextIndex++;
  }
  if (!messages.length) return null;
  return readTranscript({
    id: session.id,
    topic: visibleText(session.topic, "user").slice(0, 256),
    lastUpdate: session.lastUpdate,
    messages,
    clearContextIndex,
  });
}

// Validate again on receipt, even after decryption. Never spread input fields.
export function readTranscript(input: unknown): Transcript {
  const data = input as Transcript;
  const invalid = () => new Error("对话格式无效，请在原设备重新生成。");
  if (
    !data ||
    !validId(data.id) ||
    typeof data.topic !== "string" ||
    data.topic.length > 256 ||
    !Number.isSafeInteger(data.lastUpdate) ||
    data.lastUpdate < 0 ||
    data.lastUpdate > 8640000000000000 ||
    !Array.isArray(data.messages) ||
    !data.messages.length ||
    data.messages.length > 10000
  )
    throw invalid();
  const boundary = data.clearContextIndex ?? 0;
  if (
    !Number.isInteger(boundary) ||
    boundary < 0 ||
    boundary > data.messages.length
  )
    throw invalid();
  const ids = new Set<string>();
  const messages = data.messages.map((row) => {
    if (
      !row ||
      !validId(row.id) ||
      ids.has(row.id) ||
      typeof row.date !== "string" ||
      row.date.length > 128 ||
      (row.role !== "user" && row.role !== "assistant") ||
      typeof row.content !== "string" ||
      !row.content.trim()
    )
      throw invalid();
    ids.add(row.id);
    return { id: row.id, role: row.role, content: row.content, date: row.date };
  });
  return {
    id: data.id,
    topic: data.topic,
    lastUpdate: data.lastUpdate,
    messages,
    ...(boundary ? { clearContextIndex: boundary } : {}),
  };
}

export function sameMessage(a: TranscriptMessage, b: TranscriptMessage) {
  return a.id === b.id && a.content === b.content && a.role === b.role;
}

// A phone may bring a longer continuation back to the laptop. Only extend
// matching prefixes. Preserve original attachments, edits, and divergent work.
export function transferPlan(local: ChatSession[], incoming: Transcript) {
  let extend: { id: string; start: number } | undefined;
  let conflict = false;
  for (const session of local) {
    if (session.id !== incoming.id && session.handoffOf !== incoming.id)
      continue;
    conflict = true;
    if (session.messages.some((m) => m.streaming)) continue;
    // A malformed legacy row must not make a valid incoming conversation
    // impossible to preview. Keep the original and take the copy path.
    let snapshot: Transcript | null;
    try {
      snapshot = transcriptFor(session);
    } catch {
      continue;
    }
    if (!snapshot || snapshot.clearContextIndex !== incoming.clearContextIndex)
      continue;
    const start = Math.min(snapshot.messages.length, incoming.messages.length);
    if (
      !snapshot.messages
        .slice(0, start)
        .every((row, i) => sameMessage(row, incoming.messages[i]))
    )
      continue;
    if (start === incoming.messages.length)
      return { kind: "open" as const, id: session.id };
    const ids = new Set(session.messages.map((m) => m.id));
    if (
      !incoming.messages.slice(start).some((m) => ids.has(m.id)) &&
      (!extend || start > extend.start)
    )
      extend = { id: session.id, start };
  }
  return extend
    ? { kind: "append" as const, ...extend }
    : { kind: conflict ? ("copy" as const) : ("create" as const) };
}
