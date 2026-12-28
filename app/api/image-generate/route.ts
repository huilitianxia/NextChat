import type { NextRequest } from "next/server";
import {
  authorize,
  boundedBody,
  failure,
  RequestError,
  upstreamHeaders,
} from "../campus-shared";
import {
  ART_PROMPT_LIMIT,
  ART_TIMEOUT,
  imageServiceMessage,
  isArtRequest,
} from "../../utils/image-workspace";
import {
  checkSecurityPrompt,
  SECURITY_BLOCK_MESSAGE,
} from "../../utils/security-guard";
import {
  generationEndpoint,
  InvalidImagePayload,
  isGeneratedPng,
  networkReason,
  readImagePayload,
} from "./upstream";

export const runtime = "nodejs";
export const maxDuration = 300;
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
    if (bytes.byteLength > 192 * 1024)
      throw new RequestError("请缩短画面描述。", 413);
    let request: unknown;
    try {
      request = JSON.parse(new TextDecoder().decode(bytes));
    } catch {
      throw new RequestError("画面要求格式有误。");
    }
    if (!isArtRequest(request))
      throw new RequestError(
        `请填写 1–${ART_PROMPT_LIMIT.toLocaleString(
          "zh-CN",
        )} 字的描述，并选择支持的画幅与画质。`,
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
    // Next 14 can resolve req.headers through requestAsyncStorage. Once
    // the response is being pulled that request context may be gone.
    // Only capture the new, allowlisted upstream headers, never req itself.
    const signal = req.signal;
    const reference = crypto.randomUUID().slice(0, 8);
    let endpoint: ReturnType<typeof generationEndpoint>;
    let headers: Headers;
    try {
      endpoint = generationEndpoint();
      headers = upstreamHeaders(req, true);
      headers.set(
        "Accept",
        endpoint.streaming ? "text/event-stream" : "application/json",
      );
      headers.set("Cache-Control", "no-store");
    } catch {
      console.warn("[campus-image]", { reference, stage: "config" });
      throw new RequestError(
        "图片服务配置异常，请联系管理员。（编号 " + reference + "）",
        502,
      );
    }
    const stop = new AbortController();
    const encoder = new TextEncoder();
    const started = Date.now();
    let closed = false;
    let stage: "connect" | "read" | "send" = "connect";
    let output: ReadableStreamDefaultController<Uint8Array>;
    let beat: ReturnType<typeof setInterval>,
      timer: ReturnType<typeof setTimeout>;

    function send(item: object) {
      if (!closed) output.enqueue(encoder.encode(JSON.stringify(item) + "\n"));
    }
    function finish(closeBody = true) {
      if (closed) return;
      closed = true;
      clearInterval(beat);
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
      stop.abort();
      if (closeBody) output.close();
    }
    function abort() {
      finish();
    }
    function fail(reason: string, message: string) {
      if (closed) return;
      console.warn("[campus-image]", {
        reference,
        stage,
        reason,
        elapsedMs: Date.now() - started,
      });
      send({ type: "error", error: message + "（编号 " + reference + "）" });
      finish();
    }

    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        output = controller;
        if (signal.aborted) return finish();
        signal.addEventListener("abort", abort, { once: true });
        timer = setTimeout(() => fail("timeout", ART_TIMEOUT), 225000);
        send({ type: "pending" });
        beat = setInterval(() => {
          if ((output.desiredSize ?? 0) > 0) send({ type: "pending" });
        }, 12000);
      },
      async pull() {
        if (closed) return;
        try {
          const { url, streaming } = endpoint;
          for (const [index, model] of models.entries()) {
            if (closed) return;
            stage = "connect";
            const response = await fetch(url, {
              method: "POST",
              cache: "no-store",
              redirect: "manual",
              headers,
              signal: stop.signal,
              body: JSON.stringify({
                model,
                prompt: prompt.trim(),
                size,
                quality,
                n: 1,
                output_format: "png",
                ...(streaming ? { stream: true } : {}),
              }),
            });
            if (closed || (response.status >= 300 && response.status < 400)) {
              void response.body?.cancel().catch(() => {});
              return fail(
                "redirect",
                "图片接口发生跳转，请联系管理员核对服务地址。",
              );
            }
            stage = "read";
            if (!response.ok) {
              const data = await readImagePayload(response).catch(() => null);
              if (
                index + 1 < models.length &&
                unsupportedModel(data, response.status)
              )
                continue;
              return fail(
                "http_" + response.status,
                imageServiceMessage(response.status),
              );
            }
            const data = await readImagePayload(response);
            const value = data?.data?.[0]?.b64_json;
            if (!isGeneratedPng(value)) throw new InvalidImagePayload();
            stage = "send";
            send({
              type: "result",
              model,
              image: "data:image/png;base64," + value,
            });
            return;
          }
        } catch (e) {
          if (closed) return;
          if (e instanceof InvalidImagePayload)
            return fail(
              "invalid_payload",
              "未收到完整的 PNG 图片。已保留描述，重试可能再次计费。",
            );
          const hint =
            stage === "connect" ? "暂时无法连接图片服务" : "图片传输中断";
          fail(networkReason(e), hint + "。已保留画面描述，重试可能再次计费。");
        } finally {
          finish();
        }
      },
      cancel() {
        finish(false);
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
