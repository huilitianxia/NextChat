export const CHAT_STREAM_HEADER = "x-nextchat-chat-stream";
export const CHAT_STREAM_ERROR = "nextchat.error";
export const CHAT_STREAM_EFFORT = "nextchat.effort";
export const GATEWAY_TIMEOUT_MESSAGE =
  "模型思考时间过长触发了网关超时，请点击重试，或尝试将推理强度调低后再试";
export const CHAT_INTERRUPTED_MESSAGE =
  "回复中途断开，内容可能不完整。请检查网络后点击「重新生成」。";
export const EMPTY_REPLY = "没有收到回复正文，请点击「重新生成」重试。";
export const INVALID_REPLY =
  "没有收到有效的模型回复。请检查网络是否需要登录，再点击「重新生成」。";

// Only locally authored messages may become notices. A proxy may send a
// complete HTML document, private gateway details or its own JSON on failure.
export class ChatReplyError extends Error {}

export function replyFailure(status?: number, upstream = false) {
  if (status === 504 || status === 408)
    return new ChatReplyError(GATEWAY_TIMEOUT_MESSAGE);
  if (status === 413)
    return new ChatReplyError(
      "本次内容过大，请减少图片或课件页数，或新建对话后再试。",
    );
  if (status === 401 || status === 403)
    return new ChatReplyError(
      upstream
        ? "模型服务暂时无法授权，请稍后重试或联系工作台管理员。"
        : "访问验证未通过，请在「设置与数据」中切换访问身份并重新验证。",
    );
  if (status === 429)
    return new ChatReplyError("请求过于频繁，请稍后点击「重新生成」。");
  if (status && status >= 500)
    return new ChatReplyError("模型服务暂时不可用，请稍后点击「重新生成」。");
  if (status && status >= 400)
    return new ChatReplyError("请求未通过，请检查所选模型、提问和附件后再试。");
  return new ChatReplyError(INVALID_REPLY);
}

export function isChatNetworkInterruption(error: unknown) {
  if (!error || typeof error !== "object") return false;
  const { name, message } = error as { name?: string; message?: string };
  return (
    name === "AbortError" ||
    /load failed|failed to fetch|network\s?error|network request failed/i.test(
      message || "",
    )
  );
}

export function isGatewayTimeout(status?: number, detail = "") {
  return status === 504 || /\bFUNCTION_INVOCATION_TIMEOUT\b/i.test(detail);
}
