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

export function redactHandoff(text: string) {
  return text.replace(
    /C1[ZT]\.[\w-]{22}\.[\w-]{16}\.[\w-]+/g,
    "【续聊密文已隐藏】",
  );
}
