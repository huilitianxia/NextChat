import { cloudflareAIGatewayUrl } from "../../utils/cloudflare";
import { upstreamUrl } from "../campus-shared";

// Keep custom OpenAI-compatible gateways on their normal JSON contract.
// On the official endpoint, allow headers to arrive before the image is ready.
export function generationEndpoint() {
  const url = new URL(
    cloudflareAIGatewayUrl(upstreamUrl("images/generations")),
  );
  if (
    !/^https?:$/.test(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  )
    throw new Error("Invalid image endpoint");
  return {
    url: url.href,
    streaming:
      url.origin === "https://api.openai.com" &&
      url.pathname === "/v1/images/generations",
  };
}

const MAX_BASE64 = 20 * 1024 * 1024;
const MAX_RESPONSE = MAX_BASE64 + 1024 * 1024;
export class InvalidImagePayload extends Error {}

function parse(text: string) {
  try {
    return JSON.parse(text);
  } catch {
    throw new InvalidImagePayload();
  }
}

// A generated PNG is one very long line. Avoid concatenating progressively
// larger byte arrays in an SSE parser. Partial previews are never final images.
export async function readImagePayload(response: Response) {
  if (!response.body) throw new InvalidImagePayload();
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const sse = response.headers
    .get("content-type")
    ?.toLowerCase()
    .includes("text/event-stream");
  const parts: string[] = [];
  let bytes = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      bytes += value?.byteLength || 0;
      if (bytes > (response.ok ? MAX_RESPONSE : 128 * 1024))
        throw new InvalidImagePayload();
      const chunk = decoder.decode(value, { stream: !done });
      if (!sse) {
        parts.push(chunk);
        if (done) return parse(parts.join(""));
        continue;
      }
      const lines = chunk.split("\n");
      for (let i = 0; i < lines.length; i++) {
        parts.push(lines[i]);
        if (i === lines.length - 1 && !done) break;
        const line = parts.join("").trim();
        parts.length = 0;
        if (!line.startsWith("data:")) continue;
        const payload = line.slice(5).trim();
        if (!payload) continue;
        if (payload === "[DONE]") throw new InvalidImagePayload();
        const event = parse(payload);
        if (event?.type === "image_generation.completed")
          return { data: [{ b64_json: event.b64_json }] };
        if (event?.error || event?.type === "error")
          throw new InvalidImagePayload();
      }
      if (done) throw new InvalidImagePayload();
    }
  } finally {
    void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

export function isGeneratedPng(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length <= MAX_BASE64 &&
    value.startsWith("iVBORw0KGgo") &&
    value.length % 4 === 0 &&
    /^[A-Za-z0-9+/]+={0,2}$/.test(value)
  );
}

const knownFailures = new Set([
  "EAI_AGAIN",
  "ECONNRESET",
  "ECONNREFUSED",
  "ENOTFOUND",
  "ETIMEDOUT",
  "UND_ERR_CONNECT_TIMEOUT",
  "UND_ERR_HEADERS_TIMEOUT",
  "UND_ERR_SOCKET",
  "CERT_HAS_EXPIRED",
  "ERR_TLS_CERT_ALTNAME_INVALID",
  "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
]);

// Never emit Error.message, URLs, headers or request/response bodies.
export function networkReason(error: unknown) {
  const cause = (error as { cause?: { code?: string } } | null)?.cause?.code;
  return cause && knownFailures.has(cause) ? cause : "transport";
}
