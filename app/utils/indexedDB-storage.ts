import type { StateStorage } from "zustand/middleware";
import { get, set, del, update } from "idb-keyval";
import { historySnapshot, mergeHistory } from "./concurrent-history";

export const STORAGE_ERROR_EVENT = "nextchat:storage-error";
export const STORAGE_FULL_MESSAGE =
  "浏览器存储空间已满。新内容仍在当前页面，可先复制或导出，再释放存储空间。";

let lastStorageError = 0;
let pendingWarning = "";
let stalled = false;
export const databaseStalled = () => stalled;
const protectedRecords = new Set<string>();

// An unavailable or unreadable record must never be replaced by a freshly
// initialized (empty) store. Only this tab enters temporary mode.
export function protectLocalRecord(name: string) {
  protectedRecords.add(name);
  reportStorageError(new Error("unreadable local record"));
}

export function takeStorageWarning() {
  const message = pendingWarning;
  pendingWarning = "";
  return message;
}

async function readDatabase(name: string) {
  if (stalled) throw new Error("storage unavailable");
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      get<string>(name),
      new Promise<never>((_, reject) => {
        timeout = setTimeout(() => {
          // A blocked IDB open can prevent every subsequent store from
          // hydrating. Do not queue writes against the unopened database.
          stalled = true;
          reject(new Error("database open timed out"));
        }, 8000);
      }),
    ]);
  } catch (error) {
    protectedRecords.add(name);
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

export function reportStorageError(error: unknown) {
  const quota =
    (error as { name?: string } | null)?.name === "QuotaExceededError";
  storageWarning(
    quota
      ? STORAGE_FULL_MESSAGE
      : "无法完整读写本地资料，新内容可能只保留在本页。离开前请先复制或导出。",
  );
}

function storageWarning(message: string) {
  if (typeof window === "undefined" || Date.now() - lastStorageError < 30000)
    return;
  lastStorageError = Date.now();
  pendingWarning = message;
  window.dispatchEvent(
    new CustomEvent(STORAGE_ERROR_EVENT, { detail: pendingWarning }),
  );
}

function legacyItem(name: string) {
  try {
    return window.localStorage.getItem(name);
  } catch {
    return null;
  }
}

function removeLegacy(name: string) {
  try {
    window.localStorage.removeItem(name);
  } catch {
    // The database can still be used if browser policy disables localStorage.
  }
}

function lastUpdated(value: string) {
  try {
    const state = JSON.parse(value)?.state;
    return Math.max(
      Number(state?.lastUpdateTime) || 0,
      Number(state?.lastUpdate) || 0,
    );
  } catch {
    return 0;
  }
}

// Share the migration with drafts. An old copy remains recoverable if the new
// database write fails, and a newer in-flight draft wins over a legacy copy.
const writes = new Map<string, Promise<void>>();

export async function readLocalRecord(name: string): Promise<string | null> {
  if (typeof window === "undefined") return null;
  try {
    await writes.get(name);
    const legacy = legacyItem(name);
    const saved = await readDatabase(name);
    const pendingWrite = writes.get(name);
    if (pendingWrite) {
      await pendingWrite;
      return (await readDatabase(name)) ?? null;
    }
    if (
      legacy !== null &&
      (saved == null || lastUpdated(legacy) > lastUpdated(saved))
    ) {
      await writeLocalRecord(name, legacy);
      return legacy;
    }
    if (saved != null && legacy !== null) removeLegacy(name);
    return saved ?? null;
  } catch (error) {
    reportStorageError(error);
    return legacyItem(name);
  }
}

function enqueueWrite(name: string, write: () => Promise<void>) {
  if (typeof window === "undefined") return Promise.resolve();
  const operation = (writes.get(name) ?? Promise.resolve())
    .catch(() => {})
    .then(async () => {
      if (stalled || protectedRecords.has(name))
        throw new Error("storage protected");
      await write();
      removeLegacy(name);
    });
  writes.set(name, operation);
  return operation.finally(() => {
    if (writes.get(name) === operation) writes.delete(name);
  });
}

export function writeLocalRecord(name: string, value: string | null) {
  return enqueueWrite(name, () =>
    value === null ? del(name) : set(name, value),
  );
}

export const indexedDBStorage = {
  getItem: readLocalRecord,
  async setItem(name, value) {
    if (!JSON.parse(value)?.state?._hasHydrated) return;
    try {
      await writeLocalRecord(name, value);
    } catch (error) {
      reportStorageError(error);
    }
  },
  async removeItem(name) {
    try {
      await writeLocalRecord(name, null);
    } catch (error) {
      reportStorageError(error);
    }
  },
} satisfies StateStorage;

let viewingCommit: string | undefined;
let historySaved: ((name: string) => void) | undefined;

// The notification carries no messages or credentials. Every reader loads
// its own verified partition. A purely visual refresh must not save an older
// snapshot over another window, or cause a ping-pong of writes.
export function listenForHistory(name: string, display: (raw: string) => void) {
  let closed = false;
  let channel: BroadcastChannel | undefined;
  let readTimer: number | undefined, writeTimer: number | undefined;
  let request = 0;
  const schedule = () => {
    const sequence = ++request;
    window.clearTimeout(readTimer);
    readTimer = window.setTimeout(async () => {
      if (closed || stalled || protectedRecords.has(name)) return;
      const raw = await readLocalRecord(name);
      if (closed || sequence !== request || !raw || protectedRecords.has(name))
        return;
      if (writes.has(name)) return schedule();
      try {
        viewingCommit = name;
        display(raw);
      } catch {
        // A mixed-version or damaged record is left untouched for recovery.
      } finally {
        viewingCommit = undefined;
      }
    }, 100);
  };
  try {
    if (typeof BroadcastChannel !== "undefined") {
      channel = new BroadcastChannel("campus-history/" + name);
      channel.onmessage = (event) => {
        if (event.data === 1) schedule();
      };
    }
  } catch {
    /* Browsers with partitioning restrictions can still use focus. */
  }
  const notify = (saved: string) => {
    if (saved !== name || !channel || closed) return;
    window.clearTimeout(writeTimer);
    writeTimer = window.setTimeout(() => {
      try {
        channel?.postMessage(1);
      } catch {
        /* closing window */
      }
    }, 280);
  };
  const resume = () => {
    if (document.visibilityState !== "hidden") schedule();
  };
  historySaved = notify;
  if (!channel) window.addEventListener("focus", resume);
  window.addEventListener("pageshow", resume);
  document.addEventListener("visibilitychange", resume);
  return () => {
    closed = true;
    if (historySaved === notify) historySaved = undefined;
    channel?.close();
    window.clearTimeout(readTimer);
    window.clearTimeout(writeTimer);
    window.removeEventListener("pageshow", resume);
    window.removeEventListener("focus", resume);
    document.removeEventListener("visibilitychange", resume);
  };
}

// A conversation list is shared by windows, but each window may be working
// on a different snapshot. Read and merge inside a single IDB transaction.
export function createHistoryStorage() {
  type Snapshot = { name: string; before: string | null; ready: boolean };
  let active: Snapshot | undefined;
  return {
    async getItem(name) {
      const snapshot: Snapshot = { name, before: null, ready: false };
      active = snapshot;
      snapshot.before = await readLocalRecord(name);
      snapshot.ready = true;
      return snapshot.before;
    },
    async setItem(name, value) {
      const snapshot = active;
      if (!snapshot?.ready || name !== snapshot.name) return;
      try {
        const serialized = historySnapshot(value);
        if (serialized === null) return;
        if (viewingCommit === name) {
          snapshot.before = serialized;
          return;
        }
        await enqueueWrite(name, async () => {
          if (snapshot.before === serialized) return;
          let removed = false;
          await update<string>(name, (existing) =>
            mergeHistory(snapshot.before, serialized, existing, () => {
              removed = true;
            }),
          );
          // Advance only after the transaction commits. Pending writes for a
          // previous identity retain their own key, never the new snapshot.
          snapshot.before = serialized;
          if (snapshot === active) historySaved?.(name);
          if (removed && snapshot === active) {
            storageWarning(
              "这段对话已在其他页面删除。新消息只保留在当前页，离开前请先复制或导出。",
            );
          }
        });
      } catch (error) {
        reportStorageError(error);
      }
    },
    removeItem: indexedDBStorage.removeItem,
  } satisfies StateStorage;
}

export const lightweightStorage = {
  async getItem(name) {
    if (typeof window === "undefined") return null;
    const local = legacyItem(name);
    let saved: string | undefined;
    try {
      saved = await readDatabase(name);
      if (saved == null) return local;
      const preferred =
        local !== null && lastUpdated(local) > lastUpdated(saved)
          ? local
          : saved;
      window.localStorage.setItem(name, preferred);
      if (window.localStorage.getItem(name) === preferred) await del(name);
      return preferred;
    } catch (error) {
      if (local === null) reportStorageError(error);
      return legacyItem(name) ?? saved ?? null;
    }
  },
  async setItem(name, value) {
    if (
      !JSON.parse(value)?.state?._hasHydrated ||
      typeof window === "undefined"
    )
      return;
    try {
      window.localStorage.setItem(name, value);
      if (window.localStorage.getItem(name) !== value)
        throw new Error("storage not writable");
      // A previous write may have fallen back to IndexedDB in private mode.
      if (!stalled && !protectedRecords.has(name))
        void del(name).catch(() => {});
    } catch (error) {
      reportStorageError(error);
      await indexedDBStorage.setItem(name, value);
    }
  },
  async removeItem(name) {
    await indexedDBStorage.removeItem(name);
    removeLegacy(name);
  },
} satisfies StateStorage;
