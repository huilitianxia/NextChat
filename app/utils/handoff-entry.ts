// Keep recognition cheap in the composer. The lazy dialog verifies and
// decrypts the packet locally. A pasted URL is never fetched or followed.
export function handoffInput(text: string) {
  const value = text.trim();
  if (/^C1[ZT]\.[\w-]{22}\.[\w-]{16}\.[\w-]+$/.test(value)) return value;
  const link = /^(?:https?:\/\/[^\s#]+)?#\/continue=(\S*)$/i.exec(value);
  return link ? link[1] || "invalid" : undefined;
}

export function transferFileKind(filename: string) {
  if (/\.campus-chat(?:\s*\(\d+\))?\.txt$/i.test(filename)) return "chat";
  if (/\.campus-vault$/i.test(filename)) return "vault";
  return undefined;
}

// Messengers and system pickers sometimes replace the entire filename.
// Only sniff the small, fixed header; full validation belongs to the reader.
export async function detectTransferFile(file: File) {
  const kind = transferFileKind(file.name);
  if (kind) return kind;
  if (
    file.size < 60 ||
    (file.name.includes(".") &&
      !/\.(txt|json|bin|dat|campus-chat)$/i.test(file.name) &&
      !/^(?:text\/plain|application\/(?:json|octet-stream))$/i.test(file.type))
  )
    return;
  try {
    const header = (await file.slice(0, 192).text()).trimStart();
    if (/^C1[ZT]\.[\w-]{22}\.[\w-]{16}\.[\w-]{22,}\s*$/.test(header))
      return "chat";
    if (isBackupText(header)) return "vault";
  } catch {
    /* The original file reader will report any unreadable files. */
  }
}

export function isBackupText(value: string) {
  return /^\s*\{\s*"format"\s*:\s*"campus-vault"\s*,\s*"version"\s*:\s*1\s*,/.test(
    value,
  );
}
export const BACKUP_HINT =
  "这是加密漫游包。请从「设置与数据 → 跨设备迁移」打开。";

export function redactHandoff(text: string) {
  return text.replace(
    /C1[ZT]\.[\w-]{22}\.[\w-]{16}\.[\w-]+/g,
    "【续聊密文已隐藏】",
  );
}
