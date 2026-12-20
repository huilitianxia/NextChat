import {
  encryptVaultBytes,
  decryptVaultBytes,
  VAULT_ITERATIONS,
} from "./vault-crypto";
import {
  MAX_TRANSCRIPT_BYTES,
  readTranscript,
  type Transcript,
} from "./chat-transcript";

export const LINK_LIMIT = 6000;
export const FILE_LIMIT = Math.ceil((MAX_TRANSCRIPT_BYTES * 4) / 3) + 120;
export const QR_LIMIT = 1350;
export type DeviceIdentity = { owner: string; code: string };

function passphrase(identity: DeviceIdentity, purpose: string) {
  if (
    !identity.code.trim() ||
    !identity.owner ||
    ["public", "locked"].includes(identity.owner)
  )
    throw new Error("请先用个人访问密码登录，再使用跨设备续聊。");
  return JSON.stringify([
    "campus-device-v1",
    purpose,
    identity.owner,
    identity.code.trim(),
  ]);
}

function compact(b64: string) {
  return b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function expand(str: string) {
  return str
    .replace(/-/g, "+")
    .replace(/_/g, "/")
    .padEnd(Math.ceil(str.length / 4) * 4, "=");
}

async function transform(
  bytes: Uint8Array,
  stream: CompressionStream | DecompressionStream,
  limit: number,
) {
  const reader = new Blob([bytes]).stream().pipeThrough(stream).getReader();
  let size = 0;
  const parts: Uint8Array[] = [];
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw new Error("内容过大，请改用加密漫游包。");
    }
    parts.push(value);
  }
  const result = new Uint8Array(size);
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
}

// Authentication metadata is fixed by format version. No code, plaintext,
// identity id, or decryption key is included in the URL or exported file.
export async function sealDeviceData(
  value: unknown,
  identity: DeviceIdentity,
  purpose: "handoff" | "sync",
) {
  const key = passphrase(identity, purpose);
  const plain = new TextEncoder().encode(JSON.stringify(value));
  if (plain.byteLength > MAX_TRANSCRIPT_BYTES)
    throw new Error("文字超过 4 MB，请改用加密漫游包。");
  const zipped =
    typeof CompressionStream !== "undefined"
      ? await transform(
          plain,
          new CompressionStream("deflate"),
          MAX_TRANSCRIPT_BYTES + 65536,
        )
      : plain;
  const useZip = zipped.byteLength < plain.byteLength;
  const vault = await encryptVaultBytes(useZip ? zipped : plain, key);
  return [
    useZip ? "C1Z" : "C1T",
    compact(vault.salt),
    compact(vault.iv),
    compact(vault.data),
  ].join(".");
}

export function verifyEnvelope(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length <= FILE_LIMIT &&
    /^C1[ZT]\.[\w-]{22}\.[\w-]{16}\.[\w-]{22,}$/.test(value)
  );
}

export async function openDeviceData(
  value: string,
  identity: DeviceIdentity,
  purpose: "handoff" | "sync",
): Promise<unknown> {
  if (!verifyEnvelope(value))
    throw new Error("续聊内容不完整，请重新传送或选择原文件。");
  const key = passphrase(identity, purpose);
  const [format, salt, iv, data] = value.split(".");
  if (format === "C1Z" && typeof DecompressionStream === "undefined")
    throw new Error("请用新版系统浏览器打开此内容。");
  try {
    const decoded = await decryptVaultBytes(
      {
        format: "campus-vault",
        version: 1,
        kdf: "PBKDF2-SHA256",
        cipher: "AES-256-GCM",
        iterations: VAULT_ITERATIONS,
        salt: expand(salt),
        iv: expand(iv),
        data: expand(data),
      },
      key,
    );
    const plain =
      format === "C1Z"
        ? await transform(
            decoded,
            new DecompressionStream("deflate"),
            MAX_TRANSCRIPT_BYTES,
          )
        : decoded;
    if (plain.byteLength > MAX_TRANSCRIPT_BYTES) throw new Error();
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(plain));
  } catch {
    throw new Error(
      "无法解密，请确认两台设备用的是同一访问密码，且内容未被截断。",
    );
  }
}

export async function encodeHandoff(
  transcript: Transcript,
  identity: DeviceIdentity,
) {
  return sealDeviceData(
    { version: 1, chat: readTranscript(transcript) },
    identity,
    "handoff",
  );
}

export async function decodeHandoff(value: string, identity: DeviceIdentity) {
  const data = (await openDeviceData(value.trim(), identity, "handoff")) as {
    version: 1;
    chat: unknown;
  };
  if (data?.version !== 1)
    throw new Error("续聊版本不兼容，请在原设备重新生成。");
  return readTranscript(data.chat);
}

export function handoffUrl(base: string, token: string) {
  if (!verifyEnvelope(token)) return "";
  const url = new URL("/", base);
  url.hash = "/continue=" + token;
  return url.href.length <= LINK_LIMIT ? url.href : "";
}
