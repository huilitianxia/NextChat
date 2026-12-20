import {
  verifyEnvelope,
  openDeviceData,
  sealDeviceData,
  type DeviceIdentity,
} from "./chat-handoff";
import {
  freshBook,
  readBook,
  reconcileChats,
  type SyncBook,
  type SyncSelection,
} from "./chat-sync-merge";
import {
  SYNC_MAX,
  validRevision,
  type SyncRequest,
} from "./chat-sync-protocol";
import type { ChatSession } from "../store/chat";
import type { SyncPreference } from "./chat-sync-preference";

export class SyncConflict extends Error {}
export class SyncReset extends Error {}

export type SyncCache = { revision: string; book: SyncBook };
export type SyncAction = SyncSelection & { enable?: boolean; follow?: boolean };
type Result = {
  revision: string | null;
  sealed?: string | null;
  unchanged?: boolean;
};
type Exchange = (request: SyncRequest) => Promise<Result>;

export async function exchangeSync(
  identity: DeviceIdentity,
  request: SyncRequest,
  signal: AbortSignal,
): Promise<Result> {
  let response: Response;
  try {
    response = await fetch("/api/chat-sync", {
      method: "POST",
      cache: "no-store",
      redirect: "error",
      signal,
      headers: {
        "content-type": "application/json",
        "x-nextchat-access-code": encodeURIComponent(identity.code),
      },
      body: JSON.stringify(request),
    });
  } catch {
    throw new Error("网络暂不可用，恢复连接后请再同步。");
  }
  if (response.status === 409)
    throw new SyncConflict("云端刚有变化，请刷新后重试。");
  if (response.status === 401 || response.status === 403)
    throw new Error("请用个人访问密码重新登录。");
  if (response.status === 413)
    throw new Error("同步数据过大，请减少对话或改用加密漫游包。");
  if (response.status === 429)
    throw new Error("同步请求较多，请稍等一分钟再试。");
  if (!response.ok) throw new Error("暂时无法连接云端，请稍后再试。");
  try {
    return await response.json();
  } catch {
    throw new Error("云端返回异常，请确认网络已连接。");
  }
}

function invalid() {
  return new Error("云端数据不完整，已保留本机记录。");
}
async function readRemote(
  identity: DeviceIdentity,
  exchange: Exchange,
  cache?: SyncCache,
) {
  const data = await exchange({
    op: "read",
    revision: cache?.revision ?? null,
  });
  if (data?.revision === null && data.sealed === null) return;
  if (!data || !validRevision(data.revision)) throw invalid();
  if (data.unchanged && data.revision === cache?.revision) return cache;
  if (!verifyEnvelope(data.sealed) || data.sealed.length > SYNC_MAX)
    throw invalid();
  return {
    revision: data.revision,
    book: readBook(await openDeviceData(data.sealed, identity, "sync")),
  };
}

export type SyncInput = {
  identity: DeviceIdentity;
  pref?: SyncPreference;
  action: SyncAction;
  cache?: SyncCache;
  exchange: Exchange;
  // The caller checks live authentication again after every async boundary.
  check: () => void;
  snapshot: () => { sessions: ChatSession[]; changed: () => boolean };
  createLocal: () => ChatSession;
};

export async function syncRound(input: SyncInput) {
  const { identity, pref, action, exchange, check, snapshot, createLocal } =
    input;
  if (!pref?.enabled && !action.enable) throw new Error("请先开启本机同步。");
  let cache = input.cache;
  for (let attempt = 0; attempt < 3; attempt++) {
    check();
    const remote = await readRemote(identity, exchange, cache);
    check();
    if (pref?.enabled && remote?.book.group !== pref.group) {
      throw new SyncReset("云端已清空或重新启用，本机同步已暂停。");
    }
    // A destructive action always refers to exactly the snapshot shown to
    // the user. Never repeat a delete against a newer revision.
    if (
      action.remove?.length &&
      (!cache || cache.revision !== remote?.revision)
    )
      throw new SyncConflict("云端刚有变化，请刷新后重选要移除的记录。");
    const book = remote?.book ?? freshBook();
    const local = snapshot();
    const result = await reconcileChats({
      local: local.sessions,
      book,
      seen: book.group === pref?.group ? pref.seen : [],
      selection: action,
      createLocal,
    });
    check();
    if (local.changed()) continue;
    let revision = remote?.revision;
    if (!remote || result.write) {
      const sealed = await sealDeviceData(result.book, identity, "sync");
      if (sealed.length > SYNC_MAX)
        throw new Error("加密后超过 3 MB，请减少选中的记录或改用加密漫游包。");
      check();
      if (local.changed()) continue;
      try {
        const saved = await exchange({
          op: "write",
          revision: remote?.revision ?? null,
          sealed,
        });
        if (!validRevision(saved?.revision)) throw invalid();
        revision = saved.revision;
      } catch (error) {
        if (error instanceof SyncConflict && !action.remove?.length) {
          cache = undefined;
          continue;
        }
        throw error;
      }
    }
    check();
    if (!revision) throw invalid();
    cache = { revision, book: result.book };
    if (local.changed() && !action.remove?.length) continue;
    return {
      cache,
      sessions:
        result.changed && !local.changed() ? result.sessions : undefined,
      forks: result.forks,
      pref: {
        group: book.group,
        enabled: true,
        follow: action.follow ?? pref?.follow ?? true,
        seen: result.book.chats.map((chat) => chat.id),
      },
    };
  }
  throw new SyncConflict("对话正在更新，请稍后再同步。");
}
