import type { NextRequest } from "next/server";
import {
  authorize,
  boundedBody,
  failure,
  RequestError,
  upstreamHeaders,
  upstreamUrl,
} from "../campus-shared";
import {
  ART_TIMEOUT,
  imageServiceMessage,
  isArtRequest,
} from "../../utils/image-workspace";
import {
  checkSecurityPrompt,
  SECURITY_BLOCK_MESSAGE,
} from "../../utils/security-guard";
export const runtime = "edge";
export const dynamic = "force-dynamic";

function unsupportedModel(data: any, status: number) {
  if (![400, 404, 422].includes(status)) return false;
  const code = data?.error?.code;
  return (
    code === "model_not_found" ||
    code === "unsupported_model" ||
    (code === "unsupported_value" && data?.error?.param === "model")
  );
}

export async function POST(req: NextRequest) {
  try {
    await authorize(req);
    if (
      !req.headers
        .get("content-type")
        ?.toLowerCase()
        .startsWith("application/json")
    )
      throw new RequestError("请使用 JSON 提交绘图要求。", 415);
    const bytes = await boundedBody(req);
    if (bytes.byteLength > 32 * 1024)
      throw new RequestError("请缩短画面描述。", 413);
    let request: unknown;
    try {
      request = JSON.parse(new TextDecoder().decode(bytes));
    } catch {
      throw new RequestError("画面要求格式有误。");
    }
    if (!isArtRequest(request))
      throw new RequestError(
        "请填写 1–4,000 字的描述，并选择支持的画幅与画质。",
      );
    const { prompt, size, quality } = request;
    if (!checkSecurityPrompt(prompt).allowed)
      throw new RequestError(SECURITY_BLOCK_MESSAGE);
    // Keep model, quantity and destination on the server. Never auto-retry a billable generation.
    const models = [
      ...new Set([
        process.env.IMAGE_GENERATION_MODEL?.trim() || "gpt-image-2.6-sunburst",
        process.env.IMAGE_GENERATION_FALLBACK_MODEL?.trim() ||
          "gpt-image-2.5-flare",
      ]),
    ];
    const stop = new AbortController();
    let closed = false,
      timedOut = false;
    let beat: ReturnType<typeof setInterval>,
      timer: ReturnType<typeof setTimeout>;
    function cleanup() {
      clearInterval(beat);
      clearTimeout(timer);
      req.signal.removeEventListener("abort", abort);
    }
    function abort() {
      stop.abort();
      cleanup();
    }
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        function send(item: object) {
          if (!closed)
            controller.enqueue(encoder.encode(JSON.stringify(item) + "\n"));
        }
        try {
          if (req.signal.aborted) return;
          req.signal.addEventListener("abort", abort, { once: true });
          timer = setTimeout(() => {
            timedOut = true;
            stop.abort();
          }, 225000);
          send({ type: "pending" });
          beat = setInterval(() => {
            if (!stop.signal.aborted) send({ type: "pending" });
          }, 12000);
          for (const [index, model] of models.entries()) {
            if (stop.signal.aborted) break;
            const response = await fetch(upstreamUrl("images/generations"), {
              method: "POST",
              cache: "no-store",
              redirect: "error",
              headers: upstreamHeaders(req, true),
              signal: stop.signal,
              body: JSON.stringify({
                model,
                prompt: prompt.trim(),
                size,
                quality,
                n: 1,
                output_format: "png",
              }),
            });
            const data = await response.json().catch(() => null);
            if (!response.ok) {
              if (
                index + 1 < models.length &&
                unsupportedModel(data, response.status)
              )
                continue;
              send({
                type: "error",
                error: imageServiceMessage(response.status),
              });
              return;
            }
            const value = data?.data?.[0]?.b64_json;
            if (
              typeof value !== "string" ||
              value.length > 20 * 1024 * 1024 ||
              !value.startsWith("iVBOR") ||
              !/^[a-z0-9+/]+=*$/i.test(value)
            ) {
              send({
                type: "error",
                error: "图片服务未返回可读取的 PNG，请稍后重试。",
              });
              return;
            }
            send({
              type: "result",
              model,
              image: "data:image/png;base64," + value,
            });
            return;
          }
          if (timedOut) send({ type: "error", error: ART_TIMEOUT });
        } catch {
          if (!closed && !req.signal.aborted)
            send({
              type: "error",
              error: timedOut
                ? ART_TIMEOUT
                : "图片服务连接中断，已保留你的要求。",
            });
        } finally {
          cleanup();
          if (!closed) {
            closed = true;
            controller.close();
          }
        }
      },
      cancel() {
        closed = true;
        abort();
      },
    });
    return new Response(stream, {
      headers: {
        "Content-Type": "application/x-ndjson; charset=utf-8",
        "Cache-Control": "no-store, no-transform, private",
        "X-Accel-Buffering": "no",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (e) {
    return failure(e);
  }
}
