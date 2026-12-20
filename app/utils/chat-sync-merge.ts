import { nanoid } from "nanoid";
import type { ChatSession } from "../store/chat";
import {
  readTranscript,
  sameMessage,
  transcriptFor,
  type Transcript,
} from "./chat-transcript";

export type SyncBook = {
  version: 1;
  group: string;
  chats: Transcript[];
  removed: string[];
};
export type SyncSelection = {
  include?: string[];
  remove?: string[];
  restore?: boolean;
};
export const freshBook = (): SyncBook => ({
  version: 1,
  group: nanoid(),
  chats: [],
  removed: [],
});

const idPattern = /^[\p{L}\p{N}_-]{1,160}$/u;
export function readBook(raw: unknown): SyncBook {
  const data = raw as SyncBook;
  const invalid = () => new Error("云端记录格式异常，已停止合并。");
  if (
    data?.version !== 1 ||
    typeof data.group !== "string" ||
    !/^[\w-]{8,100}$/.test(data.group) ||
    !Array.isArray(data.chats) ||
    !Array.isArray(data.removed) ||
    data.chats.length > 2000 ||
    data.removed.length > 10000
  )
    throw invalid();
  const chats = data.chats.map(readTranscript);
  const keys = [...chats.map((c) => c.id), ...data.removed];
  if (
    keys.some((k) => typeof k !== "string" || !idPattern.test(k)) ||
    new Set(keys).size !== keys.length
  )
    throw invalid();
  return {
    version: 1,
    group: data.group,
    chats,
    removed: data.removed.slice(),
  };
}

// Device clocks, localized dates and the local revision flag must not
// determine which text wins. Keep only a digest of the last shared text.
async function fingerprint(chat: Transcript) {
  const bytes = new TextEncoder().encode(
    JSON.stringify([
      chat.topic,
      chat.clearContextIndex ?? 0,
      chat.messages.map((m) => [m.id, m.role, m.content]),
    ]),
  );
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}

function isPrefix(a: Transcript, b: Transcript) {
  return (
    a.clearContextIndex === b.clearContextIndex &&
    a.messages.length <= b.messages.length &&
    a.messages.every((m, i) => sameMessage(m, b.messages[i]))
  );
}

// Two devices can complete different turns offline. Append whole turns after
// the shared prefix, never sort question/answer pairs by wall-clock time.
function joinTurns(local: Transcript, remote: Transcript) {
  if (local.clearContextIndex !== remote.clearContextIndex) return;
  const a = local.messages,
    b = remote.messages;
  let at = 0;
  while (at < a.length && at < b.length && sameMessage(a[at], b[at])) at++;
  if (
    !at ||
    a[at]?.role !== "user" ||
    b[at]?.role !== "user" ||
    a.at(-1)?.role !== "assistant" ||
    b.at(-1)?.role !== "assistant"
  )
    return;
  const keys = new Set(b.map((m) => m.id));
  if (a.slice(at).some((m) => keys.has(m.id))) return;
  return {
    ...remote,
    messages: b.concat(a.slice(at)),
    lastUpdate: Math.max(remote.lastUpdate, local.lastUpdate),
  };
}

type MergeInput = {
  local: ChatSession[];
  book: SyncBook;
  seen: string[];
  selection?: SyncSelection;
  createLocal: () => ChatSession;
};

export async function reconcileChats({
  local,
  book,
  seen,
  selection = {},
  createLocal,
}: MergeInput) {
  const { group } = book;
  const cloud = new Map(book.chats.map((t) => [t.id, t]));
  const removed = new Set(book.removed);
  const selected = new Set(selection.include);
  const known = new Set(seen);
  const claimed = new Set<string>();
  const ids = new Set(local.map((s) => s.id));
  const sessions: ChatSession[] = [];
  const added: ChatSession[] = [];
  let write = false,
    changed = false,
    forks = 0;
  for (const id of selection.remove ?? []) {
    if (cloud.delete(id)) {
      removed.add(id);
      write = true;
    }
  }
  for (const session of local) {
    const mark =
      session.syncMark?.group === group ? session.syncMark : undefined;
    const requested = selected.has(session.id);
    if (!mark && !requested) {
      sessions.push(session);
      continue;
    }
    if (session.messages.some((m) => m.streaming))
      throw new Error("等当前回复完成后再同步。");
    let key = mark?.remote ?? session.id;
    const gone = removed.has(key) || (mark?.base && !cloud.has(key));
    if (gone && !requested) {
      // An offline device cannot undo a removal by uploading an old snapshot.
      sessions.push({ ...session, syncMark: undefined });
      changed = true;
      continue;
    }
    if (gone || claimed.has(key)) key = nanoid();
    const snapshot = transcriptFor(session);
    if (!snapshot) {
      sessions.push(session);
      continue;
    }
    const own = { ...snapshot, id: key };
    const other = cloud.get(key);
    const ownHash = await fingerprint(own);
    const otherHash = other && (await fingerprint(other));
    let updated = session;
    let next = own;
    if (other && ownHash !== otherHash) {
      if (
        isPrefix(own, other) &&
        (own.messages.length < other.messages.length || ownHash === mark?.base)
      ) {
        // Keep local rich messages, images and original files. Add only new text.
        updated = {
          ...session,
          topic: other.topic,
          lastUpdate: Math.max(session.lastUpdate, other.lastUpdate),
          messages: session.messages.concat(
            other.messages.slice(own.messages.length),
          ),
        };
        next = other;
      } else if (
        mark?.base !== otherHash &&
        (!isPrefix(other, own) || ownHash === mark?.base)
      ) {
        const joined =
          mark?.base && ownHash !== mark.base
            ? joinTurns(own, other)
            : undefined;
        if (joined) {
          const originals = new Map(session.messages.map((m) => [m.id, m]));
          const ordered = joined.messages.map((m) => originals.get(m.id) ?? m);
          const kept = new Set(ordered.map((m) => m.id));
          const extras = session.messages.filter((m) => !kept.has(m.id));
          updated = {
            ...session,
            topic: joined.topic,
            messages: ordered.concat(extras),
            lastUpdate: joined.lastUpdate,
          };
          next = joined;
        } else if (ownHash === mark?.base) {
          // A remote edit replaced text. Keep this device's former version
          // and attachments as a local copy, then add the new version below.
          sessions.push({
            ...session,
            syncMark: undefined,
            topic: session.topic + "（本机副本）",
          });
          known.delete(key);
          changed = true;
          forks++;
          continue;
        } else {
          // Conflicting edits to the same turn: keep both versions.
          key = "branch-" + ownHash;
          if (
            removed.has(key) ||
            claimed.has(key) ||
            (cloud.has(key) && (await fingerprint(cloud.get(key)!)) !== ownHash)
          )
            key = nanoid();
          next = { ...own, id: key };
          known.delete(other.id);
          forks++;
        }
      }
    }
    if (next !== other && (key !== other?.id || ownHash !== otherHash)) {
      cloud.set(key, next);
      write = true;
    }
    const base =
      next === own
        ? ownHash
        : next === other
        ? otherHash
        : await fingerprint(next);
    if (
      !mark ||
      mark.remote !== key ||
      mark.base !== base ||
      updated !== session
    ) {
      updated = { ...updated, syncMark: { group, remote: key, base } };
      changed = true;
    }
    sessions.push(updated);
    claimed.add(key);
  }
  for (const chat of cloud.values()) {
    if (claimed.has(chat.id) || (known.has(chat.id) && !selection.restore))
      continue;
    const fresh = createLocal();
    const id = ids.has(chat.id) ? fresh.id : chat.id;
    ids.add(id);
    added.push({
      ...fresh,
      ...chat,
      id,
      syncMark: { group, remote: chat.id, base: await fingerprint(chat) },
    });
    changed = true;
  }
  const result = readBook({
    version: 1,
    group,
    chats: [...cloud.values()],
    removed: [...removed],
  });
  return {
    book: result,
    sessions: added
      .sort((a, b) => b.lastUpdate - a.lastUpdate)
      .concat(sessions),
    write,
    changed,
    forks,
  };
}
