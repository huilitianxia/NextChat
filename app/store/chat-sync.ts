import { create } from "zustand";
import { createEmptySession, useChatStore } from "./chat";
import { useAccessStore } from "./access";
import { conversationTitle } from "../utils/conversation-title";
import { hasRetry } from "../utils/chat-retry";
import { currentIdentity, identityChanging } from "../utils/identity-storage";
import {
  preferenceKey,
  savePreference,
  syncPreference,
  type SyncPreference,
} from "../utils/chat-sync-preference";
import {
  exchangeSync,
  syncRound,
  SyncReset,
  type SyncAction,
  type SyncCache,
} from "../utils/chat-sync-client";

type View = {
  owner: string;
  busy: boolean;
  error: boolean;
  message: string;
  pref?: SyncPreference;
  cloud?: { id: string; topic: string }[];
};

const inactive: View = {
  owner: "",
  busy: false,
  error: false,
  message: "",
  pref: undefined,
  cloud: undefined,
};
export const useChatSync = create<View>(() => inactive);

type Controller = {
  refresh: (action?: SyncAction) => Promise<void>;
  pause: () => void;
  clear: () => Promise<void>;
  dispose: () => void;
};
let controller: Controller | undefined;
export function refreshChats(action: SyncAction = {}) {
  return controller?.refresh(action);
}
export function pauseSync() {
  controller?.pause();
}
export function clearRemote() {
  return controller?.clear();
}

export function startChatSync(owner: string) {
  controller?.dispose();
  const valid = () => {
    const auth = useAccessStore.getState();
    return (
      currentIdentity() === owner &&
      !identityChanging() &&
      auth.friendProfile?.identityId === owner &&
      auth.canSync &&
      auth.identityVerified &&
      Boolean(auth.accessCode)
    );
  };
  if (!valid()) return;
  let disposed = false;
  let cache: SyncCache | undefined;
  let current: AbortController | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let lastRun = 0,
    revision = 0,
    applying = false;
  let queued = false;
  let suspended = false;
  const enabled = () => !suspended && syncPreference(owner)?.enabled;
  const update = (patch: Partial<View>) => {
    if (!disposed && valid()) useChatSync.setState(patch);
  };
  const reset = () => {
    current?.abort();
    current = undefined;
    clearTimeout(timer);
    queued = false;
    cache = undefined;
  };
  function pause(message = "已暂停。云端与此设备的记录都会保留。") {
    if (disposed || !valid()) return;
    reset();
    suspended = true;
    const pref = syncPreference(owner);
    try {
      if (pref) savePreference(owner, { ...pref, enabled: false });
      update({ ...inactive, owner, pref: syncPreference(owner), message });
    } catch {
      update({
        busy: false,
        error: true,
        message: "未能保存暂停设置。请检查存储权限，或退出此身份。",
      });
    }
  }
  function schedule(after: number) {
    if (disposed || !valid() || !enabled()) return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (current) {
        queued = true;
        return;
      }
      void refresh();
    }, after);
  }
  async function perform(action: SyncAction, clear = false) {
    if (disposed || !valid() || current) return;
    const pref = syncPreference(owner);
    if ((!pref?.enabled || suspended) && !action.enable) return;
    if (!navigator.onLine) {
      update({
        busy: false,
        error: true,
        message: "当前离线。本机仍可保留记录，联网后再同步。",
      });
      return;
    }
    const abort = new AbortController();
    if (action.enable) {
      // Do not send anything if the device can't remember the student's
      // choice, including opt-out. This probe contains no chat information.
      try {
        const key = preferenceKey(owner) + ":probe";
        localStorage.setItem(key, "1");
        localStorage.removeItem(key);
        suspended = false;
      } catch {
        update({
          busy: false,
          error: true,
          message: "此浏览器不能保存同步设置。请允许本机存储，或用手动续聊。",
        });
        return;
      }
    }
    const expiry = setTimeout(() => abort.abort(), 30000);
    current = abort;
    const check = () => {
      if (
        current !== abort ||
        disposed ||
        !valid() ||
        abort.signal.aborted ||
        (pref?.enabled && !enabled())
      )
        throw new Error("同步已停止，请稍后重试。");
    };
    const identity = { owner, code: useAccessStore.getState().accessCode };
    lastRun = Date.now();
    update({
      busy: true,
      error: false,
      message: clear ? "正在清空云端…" : "正在同步…",
    });
    try {
      if (clear) {
        if (!cache) throw new Error("请先刷新云端记录。");
        const result = await exchangeSync(
          identity,
          { op: "clear", revision: cache.revision },
          abort.signal,
        );
        check();
        if (result?.revision !== null)
          throw new Error("未确认清空，请刷新后检查。");
        pause("已清空云端并暂停同步，本机对话仍保留。");
        return;
      }
      const result = await syncRound({
        pref,
        identity,
        action,
        cache,
        check,
        createLocal: createEmptySession,
        exchange: (body) => {
          check();
          return exchangeSync(identity, body, abort.signal);
        },
        snapshot() {
          const start = revision;
          const sessions = useChatStore.getState().sessions;
          if (
            sessions.some(
              (s) => hasRetry(s) || s.messages.some((m) => m.streaming),
            )
          )
            throw new Error("等回复完成后再同步。");
          return { sessions, changed: () => revision !== start };
        },
      });
      check();
      if (JSON.stringify(pref) !== JSON.stringify(result.pref))
        savePreference(owner, result.pref);
      if (result.sessions) {
        applying = true;
        try {
          useChatStore.getState().applySyncedChats(result.sessions);
        } finally {
          applying = false;
        }
      }
      cache = result.cache;
      const cloud = cache.book.chats.map((chat) => ({
        id: chat.id,
        topic: conversationTitle(chat),
      }));
      const time = new Date().toLocaleTimeString("zh-CN", {
        hour: "2-digit",
        minute: "2-digit",
      });
      update({
        pref: result.pref,
        cloud,
        error: false,
        message:
          "已同步 · " +
          time +
          " · " +
          cloud.length +
          " 段对话" +
          (result.forks ? "，有不同编辑的对话已保留副本。" : ""),
      });
    } catch (error) {
      if (current !== abort || disposed || !valid()) return;
      if (error instanceof SyncReset) pause(error.message);
      else
        update({
          error: true,
          message: abort.signal.aborted
            ? "同步超时，稍后请重试。"
            : error instanceof Error
            ? error.message
            : "同步失败，本机记录会保留。",
        });
    } finally {
      clearTimeout(expiry);
      if (current === abort) {
        current = undefined;
        update({ busy: false });
        if (queued) {
          queued = false;
          schedule(1000);
        }
      }
    }
  }
  const refresh = (action: SyncAction = {}) => perform(action);
  // No permanent polling. Recheck on a visible return, after a finished
  // turn, or when a device reconnects. Do not make requests per stream token.
  const focus = () => {
    if (document.visibilityState !== "hidden" && Date.now() - lastRun > 12000)
      schedule(200);
  };
  const online = () => schedule(150);
  const historyOpened = () => {
    if (Date.now() - lastRun > 5000) schedule(120);
  };
  const storage = (event: StorageEvent) => {
    if (event.key !== null && event.key !== preferenceKey(owner)) return;
    reset();
    suspended = false;
    update({ ...inactive, owner, pref: syncPreference(owner) });
    schedule(500);
  };
  const unsubscribe = useChatStore.subscribe((state) => {
    if (applying || disposed || !valid()) return;
    revision++;
    if (suspended || !useChatSync.getState().pref?.enabled) return;
    if (
      state.sessions.some((s) => hasRetry(s) || s.messages.at(-1)?.streaming)
    ) {
      clearTimeout(timer);
      return;
    }
    if (state.sessions.some((s) => s.syncMark)) schedule(1500);
  });
  window.addEventListener("online", online);
  window.addEventListener("campus:history-opened", historyOpened);
  window.addEventListener("focus", focus);
  document.addEventListener("visibilitychange", focus);
  window.addEventListener("storage", storage);
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    reset();
    unsubscribe();
    window.removeEventListener("online", online);
    window.removeEventListener("campus:history-opened", historyOpened);
    window.removeEventListener("focus", focus);
    document.removeEventListener("visibilitychange", focus);
    window.removeEventListener("storage", storage);
    if (controller?.dispose === dispose) {
      controller = undefined;
      useChatSync.setState(inactive);
    }
  };
  controller = {
    refresh,
    pause: () => pause(),
    clear: () => perform({}, true),
    dispose,
  };
  update({ ...inactive, owner, pref: syncPreference(owner) });
  schedule(200);
  return dispose;
}
