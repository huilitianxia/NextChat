import { checkAbort } from "./check-abort";
import type { ImageRevision } from "./campus-types";

export const ART_SIZES = {
  "1024x1024": "方图 1:1",
  "1536x864": "课件 16:9",
  "1536x1024": "横图 3:2",
  "1024x1536": "海报 2:3",
} as const;
export const ART_QUALITY = {
  low: "草图",
  medium: "标准",
  high: "精细",
} as const;
export type ArtSize = keyof typeof ART_SIZES;
export type ArtQuality = keyof typeof ART_QUALITY;
export type ArtRequest = { prompt: string; size: ArtSize; quality: ArtQuality };
// Count Unicode code points as characters, including supplementary CJK.
export const ART_PROMPT_LIMIT = 32000;
export function artPromptLength(prompt: string) {
  return Array.from(prompt.trim()).length;
}
export function isArtRequest(value: unknown): value is ArtRequest {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.prompt === "string" &&
    v.prompt.trim().length > 0 &&
    artPromptLength(v.prompt) <= ART_PROMPT_LIMIT &&
    typeof v.size === "string" &&
    Object.prototype.hasOwnProperty.call(ART_SIZES, v.size) &&
    typeof v.quality === "string" &&
    Object.prototype.hasOwnProperty.call(ART_QUALITY, v.quality)
  );
}

export const ART_TIMEOUT =
  "生成时间较长，本次连接已结束。可先用草图，或稍后查看额度再重试。";
export function imageServiceMessage(status: number) {
  if (status === 401 || status === 403)
    return "图片服务未授权，请重新登录或联系站点管理员确认模型权限。";
  if (status === 429) return "图片请求较多或额度不足，请稍后再试。";
  if (status === 413) return "图片和蒙版太大，请先裁剪或压缩后重试。";
  if (status === 408 || status === 504) return ART_TIMEOUT;
  if (status === 400 || status === 422)
    return "这次图片要求未被接受，试试简化描述或换一个画幅。";
  return "图片服务暂时没有完成请求，请稍后重试。";
}

export async function readArtResult(
  response: Response,
  prompt: string,
  before: string,
  signal: AbortSignal,
): Promise<ImageRevision> {
  if (!response.ok || !response.body) {
    const error = await response.json().catch(() => null);
    throw new Error(
      typeof error?.error === "string" && error.error.length < 160
        ? error.error
        : imageServiceMessage(response.status),
    );
  }
  const reader = response.body.getReader(),
    decoder = new TextDecoder();
  let line = "";
  try {
    while (true) {
      checkAbort(signal);
      const { value, done } = await reader.read();
      // PNG data can span hundreds of chunks. Scan only newly arrived text.
      const from = line.length;
      line += decoder.decode(value, { stream: !done });
      if (line.length > 24 * 1024 * 1024)
        throw new Error("图片过大，请降低画质后重试。");
      let boundary,
        start = from;
      while (
        (boundary = line.indexOf("\n", start)) >= 0 ||
        (done && line.length)
      ) {
        start = 0;
        const raw = boundary < 0 ? line : line.slice(0, boundary);
        line = boundary < 0 ? "" : line.slice(boundary + 1);
        if (!raw.trim()) continue;
        let event;
        try {
          event = JSON.parse(raw);
        } catch {
          throw new Error("图片传输中断，已保留你的要求。");
        }
        if (event?.type === "error")
          throw new Error(
            typeof event.error === "string"
              ? event.error
              : "图片处理失败，请稍后重试。",
          );
        if (event?.type === "result") {
          if (
            typeof event.image !== "string" ||
            !/^data:image\/(?:png|jpeg|webp);base64,[a-z0-9+/]+=*$/i.test(
              event.image,
            )
          )
            throw new Error("图片格式异常，请稍后重试。");
          // The result is terminal. A lost connection after it must not
          // discard an already delivered image or prompt a second purchase.
          checkAbort(signal);
          return {
            before,
            after: event.image,
            model: String(event.model || "GPT Image"),
            prompt,
          };
        }
      }
      if (done) break;
    }
  } finally {
    void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
  checkAbort(signal);
  throw new Error("图片连接中断，已保留要求。重新生成可能会再次消耗额度。");
}

export async function verifyArt(data: string) {
  const image = new Image();
  image.src = data;
  try {
    await image.decode();
  } catch {
    throw new Error("收到的图片无法解码，请稍后重试。");
  }
  if (!image.naturalWidth || !image.naturalHeight)
    throw new Error("未能读取图片尺寸。");
}
