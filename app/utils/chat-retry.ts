import type { ChatMessage, ChatSession } from "../store/chat";
import { timelinePatch } from "./conversation-edit";

export const OFFLINE_HINT =
  "当前已离线。草稿和待发附件留在本页，联网后请手动发送。";
export const browserOffline = () =>
  typeof navigator !== "undefined" && navigator.onLine === false;

export type RetryTarget = { question: ChatMessage; answer?: ChatMessage };
type Pending = { target: RetryTarget; reply: ChatMessage };
// A replacement is a transient preview until it succeeds. Keeping it outside
// persisted state also protects the previous reply across a tab crash/reload.
const previews = new WeakMap<ChatSession, Pending>();

export function retryTarget(
  messages: ChatMessage[],
  id: string,
): RetryTarget | undefined {
  let index = messages.findIndex((m) => m.id === id);
  if (index < 0) return;
  if (messages[index].role === "assistant") index--;
  const question = messages[index],
    next = messages[index + 1];
  if (question?.role !== "user" || question.streaming) return;
  const answer = next?.role === "assistant" ? next : undefined;
  if (answer?.streaming || (question.id !== id && answer?.id !== id)) return;
  return { question: { ...question }, answer: answer && { ...answer } };
}

function position(session: ChatSession, target: RetryTarget) {
  const index = session.messages.findIndex((m) => m.id === target.question.id);
  const q = session.messages[index],
    next = session.messages[index + 1];
  if (!q || q.role !== "user" || q.content !== target.question.content)
    return -1;
  if (
    target.answer
      ? next?.id !== target.answer.id ||
        next.role !== "assistant" ||
        next.content !== target.answer.content
      : next?.role === "assistant"
  )
    return -1;
  return index;
}
export function retryHistory(
  session: ChatSession,
  target: RetryTarget,
): ChatSession {
  const index = position(session, target);
  if (index < 0) throw new Error("原问题有更新，请重新选择要生成的回复。");
  // A later answer, file or legacy rolling summary must never influence
  // an earlier question. activeSummary also checks its covered prefix.
  return {
    ...session,
    messages: session.messages.slice(0, index),
    memoryPrompt: "",
  };
}

export function beginRetry(
  session: ChatSession,
  target: RetryTarget,
  reply: ChatMessage,
) {
  if (position(session, target) < 0)
    throw new Error("原问题已改变，请重新选择。");
  previews.set(session, { target, reply });
}
export function hasRetry(session: ChatSession) {
  return previews.has(session);
}
export function retryPreview(session: ChatSession) {
  const pending = previews.get(session);
  if (!pending) return session.messages;
  const index = position(session, pending.target);
  if (index < 0) return session.messages;
  const rows = session.messages.slice();
  rows.splice(index + 1, pending.target.answer ? 1 : 0, pending.reply);
  return rows;
}

export function finishRetry(
  session: ChatSession,
  reply: ChatMessage,
  notice?: string,
) {
  const pending = previews.get(session);
  if (!pending || pending.reply !== reply) return false;
  previews.delete(session);
  const index = position(session, pending.target);
  if (index < 0) return false;
  const rows = session.messages.slice();
  const old = pending.target.answer ? rows[index + 1] : undefined;
  if (notice && old && (!old.isError || old.content.length)) {
    rows[index + 1] = { ...old, replyNotice: "已保留原回复。" + notice };
    session.messages = rows;
    return false;
  }
  rows[index] = { ...rows[index] };
  if (notice) {
    rows[index].isError = true;
    reply.isError = true;
    reply.replyNotice = notice;
  } else delete rows[index].isError;
  rows.splice(index + 1, old ? 1 : 0, reply);
  const patch = timelinePatch(session, rows);
  if (old && index + 1 < (session.clearContextIndex ?? 0))
    patch.clearContextIndex = session.clearContextIndex;
  Object.assign(session, patch);
  return !notice;
}
