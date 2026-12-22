import { useEffect, useSyncExternalStore } from "react";
import type { ChatSession } from "../store/chat";

export type ReplyActivity = {
  state: "preparing" | "writing" | "ready" | "interrupted";
  id: string;
};

// Keep transient delivery state out of history, backups and cross-device
// transfers. Forks, imported sessions and new tabs start without badges.
function createActivity() {
  let value: ReplyActivity | undefined;
  const listeners = new Set<() => void>();
  function update(next?: ReplyActivity) {
    if (value === next) return;
    value = next;
    listeners.forEach((fn) => fn());
  }
  return {
    read: () => value,
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    seen(item: ReplyActivity) {
      if (
        item === value &&
        (item.state === "ready" || item.state === "interrupted")
      )
        update();
    },
    prepare() {
      const previous = value;
      const pending: ReplyActivity = { state: "preparing", id: "" };
      update(pending);
      // Preparation may fail before a message exists. Never clear a reply
      // that has already started or completed when the promise settles.
      return () => {
        if (value === pending) update(previous);
      };
    },
    start(id: string) {
      const request: ReplyActivity = { state: "writing", id };
      update(request);
      return (state: "ready" | "interrupted" | "discard", target = id) => {
        // An old abort may arrive after another answer has already begun.
        if (value !== request) return;
        update(state === "discard" ? undefined : { id: target, state });
      };
    },
  };
}

const activities = new WeakMap<
  ChatSession,
  ReturnType<typeof createActivity>
>();
export function replyActivity(session: ChatSession) {
  let item = activities.get(session);
  if (!item) {
    item = createActivity();
    activities.set(session, item);
  }
  return item;
}

export function useReplyActivity(session: ChatSession) {
  const entry = replyActivity(session);
  return useSyncExternalStore(entry.subscribe, entry.read, () => undefined);
}

export function useReadReplies(session: ChatSession, visible: boolean) {
  const latest = useReplyActivity(session);
  useEffect(() => {
    if (
      !visible ||
      !latest ||
      latest.state === "writing" ||
      latest.state === "preparing"
    )
      return;
    const mark = () => {
      if (!document.hidden) replyActivity(session).seen(latest);
    };
    mark();
    document.addEventListener("visibilitychange", mark);
    return () => document.removeEventListener("visibilitychange", mark);
  }, [visible, latest, session]);
}
