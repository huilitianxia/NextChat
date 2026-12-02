import { currentIdentity, identityStorageKey } from "./identity-storage";

const active = new Set<string>();
const updated = "nextchat-request-count";
// Each open page writes its own bucket, so two tabs cannot overwrite each other's counts.
const writer = Math.random().toString(36).slice(2);
const fallback = new Map<string, number>();
function dayKey() {
  const now = new Date();
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()].join("-");
}
function prefix(owner: string) {
  return identityStorageKey("requests:", owner);
}

export function todayRequests(owner: string) {
  const today = prefix(owner) + dayKey() + ":";
  let total = fallback.get(today) ?? 0;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key?.startsWith(today))
        total += Number(localStorage.getItem(key)) || 0;
    }
  } catch {
    /* Private browsing can disable storage. */
  }
  return total;
}

function countRequest(owner: string) {
  const scope = prefix(owner);
  const today = scope + dayKey() + ":";
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const old = localStorage.key(i);
      if (old?.startsWith(scope) && !old.startsWith(today))
        localStorage.removeItem(old);
    }
    const key = today + writer;
    localStorage.setItem(
      key,
      String((Number(localStorage.getItem(key)) || 0) + 1),
    );
  } catch {
    fallback.set(today, (fallback.get(today) ?? 0) + 1);
  }
  if (typeof window !== "undefined") window.dispatchEvent(new Event(updated));
}

export function subscribeRequestCount(notify: () => void) {
  window.addEventListener(updated, notify);
  window.addEventListener("storage", notify);
  window.addEventListener("focus", notify);
  let timer: number;
  function watchMidnight() {
    const next = new Date();
    next.setHours(24, 0, 0, 0);
    timer = window.setTimeout(() => {
      notify();
      watchMidnight();
    }, next.getTime() - Date.now());
  }
  watchMidnight();
  return () => {
    window.clearTimeout(timer);
    window.removeEventListener(updated, notify);
    window.removeEventListener("storage", notify);
    window.removeEventListener("focus", notify);
  };
}

export function startSessionRequest(owner: string, sessionId: string) {
  const key = JSON.stringify([owner, sessionId]);
  if (active.has(key))
    throw new Error("本会话的请求正在处理中，请等待完成或先停止生成。");
  active.add(key);
  let released = false,
    sent = false;
  return {
    sent() {
      if (!released && !sent) {
        sent = true;
        countRequest(owner);
      }
    },
    release() {
      if (released) return;
      released = true;
      active.delete(key);
    },
  };
}

export type SessionRequest = ReturnType<typeof startSessionRequest>;

// Preparation may reject before any model call. A streaming transport can return
// before the last chunk, so only its terminal callbacks release a dispatched turn.
export function guardChatRequest<Args extends unknown[]>(
  sessionId: () => string,
  prepare: (ticket: SessionRequest, ...args: Args) => Promise<void>,
) {
  return async (...args: Args) => {
    const ticket = startSessionRequest(currentIdentity(), sessionId());
    try {
      await prepare(ticket, ...args);
    } catch (error) {
      ticket.release();
      throw error;
    }
  };
}
