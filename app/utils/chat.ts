import { isHeic, heicJpeg } from "./heic-photo";
import {
  EFFORTS,
  isReasoningModel,
  reportEffort,
  type ReasoningEffort,
} from "./reasoning";
import {
  CHAT_INTERRUPTED_MESSAGE,
  ChatReplyError,
  EMPTY_REPLY,
  INVALID_REPLY,
  replyFailure,
  CHAT_STREAM_EFFORT,
  CHAT_STREAM_ERROR,
  CHAT_STREAM_HEADER,
  GATEWAY_TIMEOUT_MESSAGE,
  isGatewayTimeout,
} from "./chat-stream-protocol";
import {
  ApiPath,
  CACHE_URL_PREFIX,
  OpenaiPath,
  UPLOAD_URL,
  REQUEST_TIMEOUT_MS,
  REQUEST_TIMEOUT_MS_FOR_THINKING,
} from "@/app/constant";
import { MultimodalContent, RequestMessage } from "@/app/client/api";
import Locale from "@/app/locales";
import {
  EventStreamContentType,
  fetchEventSource,
} from "@fortaine/fetch-event-source";
import { prettyObject } from "./format";
import { fetch as tauriFetch } from "./stream";

export function compressImage(file: Blob, maxSize: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (readerEvent: any) => {
      const image = new Image();
      image.onload = () => {
        let canvas = document.createElement("canvas");
        let ctx = canvas.getContext("2d");
        let width = image.width;
        let height = image.height;
        let quality = 0.9;
        let dataUrl;

        do {
          canvas.width = width;
          canvas.height = height;
          ctx?.clearRect(0, 0, canvas.width, canvas.height);
          ctx?.drawImage(image, 0, 0, width, height);
          dataUrl = canvas.toDataURL("image/jpeg", quality);

          if (dataUrl.length < maxSize) break;

          if (quality > 0.5) {
            // Prioritize quality reduction
            quality -= 0.1;
          } else {
            // Then reduce the size
            width *= 0.9;
            height *= 0.9;
          }
        } while (dataUrl.length > maxSize);

        resolve(dataUrl);
      };
      image.onerror = reject;
      image.src = readerEvent.target.result;
    };
    reader.onerror = reject;

    if (isHeic(file)) {
      void heicJpeg(file)
        .then((image) => reader.readAsDataURL(image))
        .catch(reject);
      return;
    }
    reader.readAsDataURL(file);
  });
}

export async function preProcessImageContentBase(
  content: RequestMessage["content"],
  transformImageUrl: (url: string) => Promise<{ [key: string]: any }>,
) {
  if (typeof content === "string") {
    return content;
  }
  const result = [];
  for (const [index, part] of content.entries()) {
    if (part?.type == "image_url" && part?.image_url?.url) {
      try {
        const url = await cacheImageToBase64Image(part?.image_url?.url);
        result.push(await transformImageUrl(url));
      } catch (error) {
        const previous = content[index - 1];
        if (
          previous?.type === "text" &&
          /^\[上传图片 upload:\/\/img_[1-9]\d*\]$/.test(previous.text ?? "")
        )
          throw new Error(
            previous.text + " 无法读取，请重新添加该图片后再发送。",
          );
        console.error("Error processing image URL:", error);
      }
    } else {
      result.push({ ...part });
    }
  }
  return result;
}

export async function preProcessImageContent(
  content: RequestMessage["content"],
) {
  return preProcessImageContentBase(content, async (url) => ({
    type: "image_url",
    image_url: { url },
  })) as Promise<MultimodalContent[] | string>;
}

export async function preProcessImageContentForAlibabaDashScope(
  content: RequestMessage["content"],
) {
  return preProcessImageContentBase(content, async (url) => ({
    image: url,
  }));
}

const imageCaches: Record<string, string> = {};
export function cacheImageToBase64Image(imageUrl: string) {
  if (imageUrl.includes(CACHE_URL_PREFIX)) {
    if (!imageCaches[imageUrl]) {
      const reader = new FileReader();
      return fetch(imageUrl, {
        method: "GET",
        mode: "cors",
        credentials: "include",
      })
        .then((res) => res.blob())
        .then(
          async (blob) =>
            (imageCaches[imageUrl] = await compressImage(blob, 256 * 1024)),
        ); // compressImage
    }
    return Promise.resolve(imageCaches[imageUrl]);
  }
  return Promise.resolve(imageUrl);
}

export function base64Image2Blob(base64Data: string, contentType: string) {
  const byteCharacters = atob(base64Data);
  const byteNumbers = new Array(byteCharacters.length);
  for (let i = 0; i < byteCharacters.length; i++) {
    byteNumbers[i] = byteCharacters.charCodeAt(i);
  }
  const byteArray = new Uint8Array(byteNumbers);
  return new Blob([byteArray], { type: contentType });
}

export function uploadImage(file: Blob): Promise<string> {
  if (!window._SW_ENABLED) {
    // if serviceWorker register error, using compressImage
    return compressImage(file, 256 * 1024);
  }
  const body = new FormData();
  body.append("file", file);
  return fetch(UPLOAD_URL, {
    method: "post",
    body,
    mode: "cors",
    credentials: "include",
  })
    .then((res) => res.json())
    .then((res) => {
      // console.log("res", res);
      if (res?.code == 0 && res?.data) {
        return res?.data;
      }
      throw Error(`upload Error: ${res?.msg}`);
    });
}

export function removeImage(imageUrl: string) {
  return fetch(imageUrl, {
    method: "DELETE",
    mode: "cors",
    credentials: "include",
  });
}

export function stream(
  chatPath: string,
  requestPayload: any,
  headers: any,
  tools: any[],
  funcs: Record<string, Function>,
  controller: AbortController,
  parseSSE: (text: string, runTools: any[]) => string | undefined,
  processToolMessage: (
    requestPayload: any,
    toolCallMessage: any,
    toolCallResult: any[],
  ) => void,
  options: any,
) {
  let responseText = "";
  let remainText = "";
  let finished = false;
  let running = false;
  let runTools: any[] = [];
  let responseRes: Response;

  // animate response to make it looks smooth
  function animateResponseText() {
    if (finished || controller.signal.aborted) {
      responseText += remainText;
      console.log("[Response Animation] finished");
      if (responseText?.length === 0) {
        options.onError?.(new Error("empty response from server"));
      }
      return;
    }

    if (remainText.length > 0) {
      const fetchCount = Math.max(1, Math.round(remainText.length / 60));
      const fetchText = remainText.slice(0, fetchCount);
      responseText += fetchText;
      remainText = remainText.slice(fetchCount);
      options.onUpdate?.(responseText, fetchText);
    }

    requestAnimationFrame(animateResponseText);
  }

  // start animaion
  animateResponseText();

  const finish = () => {
    if (!finished) {
      if (!running && runTools.length > 0) {
        const toolCallMessage = {
          role: "assistant",
          tool_calls: [...runTools],
        };
        running = true;
        runTools.splice(0, runTools.length); // empty runTools
        return Promise.all(
          toolCallMessage.tool_calls.map((tool) => {
            options?.onBeforeTool?.(tool);
            return Promise.resolve(
              // @ts-ignore
              funcs[tool.function.name](
                // @ts-ignore
                tool?.function?.arguments
                  ? JSON.parse(tool?.function?.arguments)
                  : {},
              ),
            )
              .then((res) => {
                let content = res.data || res?.statusText;
                // hotfix #5614
                content =
                  typeof content === "string"
                    ? content
                    : JSON.stringify(content);
                if (res.status >= 300) {
                  return Promise.reject(content);
                }
                return content;
              })
              .then((content) => {
                options?.onAfterTool?.({
                  ...tool,
                  content,
                  isError: false,
                });
                return content;
              })
              .catch((e) => {
                options?.onAfterTool?.({
                  ...tool,
                  isError: true,
                  errorMsg: e.toString(),
                });
                return e.toString();
              })
              .then((content) => ({
                name: tool.function.name,
                role: "tool",
                content,
                tool_call_id: tool.id,
              }));
          }),
        ).then((toolCallResult) => {
          processToolMessage(requestPayload, toolCallMessage, toolCallResult);
          setTimeout(() => {
            // call again
            console.debug("[ChatAPI] restart");
            running = false;
            chatApi(chatPath, headers, requestPayload, tools); // call fetchEventSource
          }, 60);
        });
        return;
      }
      if (running) {
        return;
      }
      console.debug("[ChatAPI] end");
      finished = true;
      options.onFinish(responseText + remainText, responseRes); // 将res传递给onFinish
    }
  };

  controller.signal.onabort = finish;

  function chatApi(
    chatPath: string,
    headers: any,
    requestPayload: any,
    tools: any,
  ) {
    const chatPayload = {
      method: "POST",
      body: JSON.stringify({
        ...requestPayload,
        tools: tools && tools.length ? tools : undefined,
      }),
      signal: controller.signal,
      headers,
    };
    const requestTimeoutId = setTimeout(
      () => controller.abort(),
      REQUEST_TIMEOUT_MS,
    );
    fetchEventSource(chatPath, {
      fetch: tauriFetch as any,
      ...chatPayload,
      async onopen(res) {
        clearTimeout(requestTimeoutId);
        const contentType = res.headers.get("content-type");
        console.log("[Request] response content type: ", contentType);
        responseRes = res;
        reportEffort(res, options.onEffort);

        if (contentType?.startsWith("text/plain")) {
          responseText = await res.clone().text();
          return finish();
        }

        if (
          !res.ok ||
          !res.headers
            .get("content-type")
            ?.startsWith(EventStreamContentType) ||
          res.status !== 200
        ) {
          const responseTexts = [responseText];
          let extraInfo = await res.clone().text();
          try {
            const resJson = await res.clone().json();
            extraInfo = prettyObject(resJson);
          } catch {}

          if (res.status === 401) {
            responseTexts.push(Locale.Error.Unauthorized);
          }

          if (extraInfo) {
            responseTexts.push(extraInfo);
          }

          responseText = responseTexts.join("\n\n");

          return finish();
        }
      },
      onmessage(msg) {
        if (msg.data === "[DONE]" || finished) {
          return finish();
        }
        const text = msg.data;
        // Skip empty messages
        if (!text || text.trim().length === 0) {
          return;
        }
        try {
          const chunk = parseSSE(text, runTools);
          if (chunk) {
            remainText += chunk;
          }
        } catch (e) {
          console.error("[Request] parse error", text, msg, e);
        }
      },
      onclose() {
        finish();
      },
      onerror(e) {
        options?.onError?.(e);
        throw e;
      },
      openWhenHidden: true,
    });
  }
  console.debug("[ChatAPI] start");
  chatApi(chatPath, headers, requestPayload, tools); // call fetchEventSource
}

export function streamWithThink(
  chatPath: string,
  requestPayload: any,
  headers: any,
  tools: any[],
  funcs: Record<string, Function>,
  controller: AbortController,
  parseSSE: (
    text: string,
    runTools: any[],
  ) => {
    isThinking: boolean;
    content: string | undefined;
    finishReason?: string;
  },
  processToolMessage: (
    requestPayload: any,
    toolCallMessage: any,
    toolCallResult: any[],
  ) => void,
  options: any,
) {
  let responseText = "";
  let remainText = "";
  let finished = false;
  let failed = false;
  let running = false;
  let runTools: any[] = [];
  let responseRes: Response;
  let isInThinkingMode = false;
  let completionReason: string | undefined;
  let streamDeadline: ReturnType<typeof setTimeout> | undefined;
  const openAIChat = chatPath === ApiPath.OpenAI + "/" + OpenaiPath.ChatPath;
  let paintFrame: number | undefined;
  let lastPaint = -Infinity;
  function queuePaint() {
    if (!finished && !controller.signal.aborted && paintFrame === undefined)
      paintFrame = requestAnimationFrame(animateResponseText);
  }
  function cancelPaint() {
    if (paintFrame !== undefined) cancelAnimationFrame(paintFrame);
    paintFrame = undefined;
  }

  function fail(error: unknown) {
    if (finished || controller.signal.aborted) return;
    finished = true;
    cancelPaint();
    clearTimeout(streamDeadline);
    failed = true;
    if (isInThinkingMode) remainText += "</think>\n\n";
    if (remainText) options.onUpdate?.(responseText + remainText, "");
    options.onError?.(
      error instanceof Error ? error : new Error(String(error)),
    );
  }

  // Use the arrival cadence for the campus stream. Re-parsing all Markdown
  // for one letter per frame can fall thousands of characters behind on a
  // phone. Coalesce bursts and do no work while waiting for the first byte.
  function animateResponseText(now: number) {
    paintFrame = undefined;
    if (finished || controller.signal.aborted) {
      if (!openAIChat && !failed && !(responseText + remainText).length) {
        options.onError?.(new Error("empty response from server"));
      }
      return;
    }

    if (remainText.length > 0) {
      const interval =
        responseText.length > 12000
          ? 100
          : responseText.length > 4000
          ? 65
          : 32;
      if (openAIChat && now - lastPaint < interval) return queuePaint();
      lastPaint = now;
      const fetchCount = openAIChat
        ? remainText.length
        : Math.max(1, Math.round(remainText.length / 60));
      const fetchText = remainText.slice(0, fetchCount);
      responseText += fetchText;
      remainText = remainText.slice(fetchCount);
      options.onUpdate?.(responseText, fetchText);
    }

    if (!openAIChat) queuePaint();
  }

  if (!openAIChat) queuePaint();

  const finish = () => {
    if (!finished) {
      if (openAIChat && !controller.signal.aborted) {
        if (runTools.length) return fail(new ChatReplyError(INVALID_REPLY));
        if (completionReason === "length")
          return fail(
            new ChatReplyError(
              "回复达到长度上限，内容可能不完整。请缩小提问范围或分段提问。",
            ),
          );
        if (completionReason === "content_filter")
          return fail(
            new ChatReplyError("模型未能完成这次回复，请调整提问后再试。"),
          );
        if (!(responseText + remainText).trim())
          return fail(new ChatReplyError(EMPTY_REPLY));
      }
      if (!openAIChat && !running && runTools.length > 0) {
        const toolCallMessage = {
          role: "assistant",
          tool_calls: [...runTools],
        };
        running = true;
        runTools.splice(0, runTools.length); // empty runTools
        return Promise.all(
          toolCallMessage.tool_calls.map((tool) => {
            options?.onBeforeTool?.(tool);
            return Promise.resolve(
              // @ts-ignore
              funcs[tool.function.name](
                // @ts-ignore
                tool?.function?.arguments
                  ? JSON.parse(tool?.function?.arguments)
                  : {},
              ),
            )
              .then((res) => {
                let content = res.data || res?.statusText;
                // hotfix #5614
                content =
                  typeof content === "string"
                    ? content
                    : JSON.stringify(content);
                if (res.status >= 300) {
                  return Promise.reject(content);
                }
                return content;
              })
              .then((content) => {
                options?.onAfterTool?.({
                  ...tool,
                  content,
                  isError: false,
                });
                return content;
              })
              .catch((e) => {
                options?.onAfterTool?.({
                  ...tool,
                  isError: true,
                  errorMsg: e.toString(),
                });
                return e.toString();
              })
              .then((content) => ({
                name: tool.function.name,
                role: "tool",
                content,
                tool_call_id: tool.id,
              }));
          }),
        ).then((toolCallResult) => {
          processToolMessage(requestPayload, toolCallMessage, toolCallResult);
          setTimeout(() => {
            // call again
            console.debug("[ChatAPI] restart");
            running = false;
            chatApi(chatPath, headers, requestPayload, tools); // call fetchEventSource
          }, 60);
        });
        return;
      }
      if (running) {
        return;
      }
      console.debug("[ChatAPI] end");
      finished = true;
      if (openAIChat) cancelPaint();
      clearTimeout(streamDeadline);
      if (isInThinkingMode) {
        remainText += "</think>";
        isInThinkingMode = false;
      }
      options.onFinish(responseText + remainText, responseRes);
    }
  };

  controller.signal.onabort = finish;

  function chatApi(
    chatPath: string,
    headers: any,
    requestPayload: any,
    tools: any,
  ) {
    const chatPayload = {
      method: "POST",
      body: JSON.stringify({
        ...requestPayload,
        ...(openAIChat ? { stream: true } : {}),
        tools: tools && tools.length ? tools : undefined,
      }),
      signal: controller.signal,
      headers: openAIChat ? { ...headers, [CHAT_STREAM_HEADER]: "1" } : headers,
    };
    const requestTimeoutId = setTimeout(
      () => {
        if (openAIChat) fail(new Error(GATEWAY_TIMEOUT_MESSAGE));
        controller.abort();
      },
      openAIChat && isReasoningModel(requestPayload.model ?? "")
        ? REQUEST_TIMEOUT_MS_FOR_THINKING
        : REQUEST_TIMEOUT_MS,
    );
    void fetchEventSource(chatPath, {
      fetch: tauriFetch as any,
      ...chatPayload,
      async onopen(res) {
        clearTimeout(requestTimeoutId);
        if (
          isGatewayTimeout(res.status, res.headers.get("x-vercel-error") ?? "")
        )
          throw new Error(GATEWAY_TIMEOUT_MESSAGE);

        const contentType = res.headers.get("content-type");
        console.log("[Request] response content type: ", contentType);
        responseRes = res;
        reportEffort(res, options.onEffort);

        if (openAIChat) {
          if (!res.ok) throw replyFailure(res.status);
          // The gateway sends headers before contacting the model. Bound the
          // wait for a stalled body as well (server deadline + 30s grace).
          streamDeadline = setTimeout(() => {
            fail(new ChatReplyError(GATEWAY_TIMEOUT_MESSAGE));
            controller.abort();
          }, 270000);
          if (contentType?.toLowerCase().startsWith("application/json")) {
            const payload = await res
              .clone()
              .json()
              .catch(() => null);
            const answer = payload?.choices?.[0]?.message?.content;
            if (payload?.error || typeof answer !== "string")
              throw new ChatReplyError(INVALID_REPLY);
            responseText = answer;
            completionReason = payload.choices[0].finish_reason;
            return finish();
          }
          if (!contentType?.toLowerCase().startsWith(EventStreamContentType))
            throw new ChatReplyError(INVALID_REPLY);
          return;
        }

        if (contentType?.startsWith("text/plain")) {
          const text = await res.clone().text();
          if (isGatewayTimeout(undefined, text))
            throw new Error(GATEWAY_TIMEOUT_MESSAGE);
          responseText = text;
          return finish();
        }

        if (
          !res.ok ||
          !res.headers
            .get("content-type")
            ?.startsWith(EventStreamContentType) ||
          res.status !== 200
        ) {
          const responseTexts = [responseText];
          let extraInfo = await res.clone().text();
          if (isGatewayTimeout(undefined, extraInfo))
            throw new Error(GATEWAY_TIMEOUT_MESSAGE);
          try {
            extraInfo = prettyObject(JSON.parse(extraInfo));
          } catch {}

          if (res.status === 401) {
            responseTexts.push(Locale.Error.Unauthorized);
          }

          if (extraInfo) {
            responseTexts.push(extraInfo);
          }

          responseText = responseTexts.join("\n\n");

          return finish();
        }
      },
      onmessage(msg) {
        if (finished) return;
        if (msg.event === CHAT_STREAM_ERROR) {
          const { status, message } = JSON.parse(msg.data);
          if (openAIChat)
            throw replyFailure(
              isGatewayTimeout(status, message) ? 504 : status,
              true,
            );
          throw new Error(
            isGatewayTimeout(status, message)
              ? GATEWAY_TIMEOUT_MESSAGE
              : message || "模型服务连接中断，请重试。",
          );
        }
        if (msg.event === CHAT_STREAM_EFFORT) {
          const { effective, fallback } = JSON.parse(msg.data) as {
            effective: ReasoningEffort;
            fallback?: boolean;
          };
          if (EFFORTS.includes(effective))
            options.onEffort?.(effective, fallback === true);
          return;
        }
        if (msg.data.trim() === "[DONE]") return finish();
        const text = msg.data;
        // Skip empty messages
        if (!text || text.trim().length === 0) {
          return;
        }
        try {
          const chunk = parseSSE(text, runTools);
          if (chunk?.finishReason) completionReason = chunk.finishReason;
          // Skip if content is empty
          if (!chunk?.content || chunk.content.length === 0) {
            return;
          }

          if (chunk.isThinking) {
            if (!isInThinkingMode) {
              remainText += "<think>";
              isInThinkingMode = true;
            }
            remainText += chunk.content;
          } else {
            if (isInThinkingMode) {
              remainText += "</think>\n\n";
              isInThinkingMode = false;
            }
            remainText += chunk.content;
          }
          if (openAIChat) queuePaint();
        } catch (e) {
          if (openAIChat)
            throw e instanceof ChatReplyError
              ? e
              : new ChatReplyError(CHAT_INTERRUPTED_MESSAGE);
          console.error("[Request] parse error", e);
        }
      },
      onclose() {
        // HTTP EOF alone does not prove that an answer completed.
        if (!finished && openAIChat && !completionReason) {
          fail(new ChatReplyError(CHAT_INTERRUPTED_MESSAGE));
          return;
        }
        finish();
      },
      onerror(error) {
        throw error;
      },
      openWhenHidden: true,
    })
      .catch(fail)
      .finally(() => {
        clearTimeout(requestTimeoutId);
        clearTimeout(streamDeadline);
      });
  }
  console.debug("[ChatAPI] start");
  chatApi(chatPath, headers, requestPayload, tools); // call fetchEventSource
}
