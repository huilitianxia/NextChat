import { identityStorageKey } from "./identity-storage";

export type SyncMark = { group: string; remote: string; base?: string };
export type SyncPreference = {
  group: string;
  enabled: boolean;
  follow: boolean;
  // A previously received chat may have been deleted on this device.
  // It should not return on the next poll.
  seen: string[];
};

export const preferenceKey = (owner: string) =>
  identityStorageKey("chat-sync-v1", owner);

export function syncPreference(owner: string): SyncPreference | undefined {
  try {
    const value = JSON.parse(
      localStorage.getItem(preferenceKey(owner)) || "null",
    );
    if (
      value &&
      typeof value.group === "string" &&
      /^[a-zA-Z0-9_-]{8,100}$/.test(value.group) &&
      typeof value.enabled === "boolean" &&
      typeof value.follow === "boolean" &&
      Array.isArray(value.seen) &&
      value.seen.length <= 2000 &&
      value.seen.every((id: unknown) => typeof id === "string")
    )
      return value;
  } catch {
    // Blocked or corrupt preference storage must never opt a user in.
  }
}

export function savePreference(owner: string, preference: SyncPreference) {
  try {
    localStorage.setItem(preferenceKey(owner), JSON.stringify(preference));
  } catch {
    throw new Error("无法保存本机同步设置，请检查浏览器存储权限。");
  }
}

export function firstTurnSyncMark(
  owner: string,
  id: string,
): SyncMark | undefined {
  const pref = syncPreference(owner);
  return pref?.enabled && pref.follow
    ? { group: pref.group, remote: id }
    : undefined;
}
