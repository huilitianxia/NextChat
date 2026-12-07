import type { MultimodalContent, RequestMessage } from "../client/api";

type UploadMessage = RequestMessage & {
  id: string;
  uploadImageIds?: number[];
  reportUploadIds?: number[];
};

export function validUploadNumber(id: unknown): id is number {
  return (
    typeof id === "number" &&
    Number.isSafeInteger(id) &&
    id > 0 &&
    id < Number.MAX_SAFE_INTEGER
  );
}

function localImage(part: MultimodalContent) {
  const url = part.type === "image_url" && part.image_url?.url;
  if (!url) return;
  if (/^data:image\/(?:jpeg|png|webp|gif);base64,/i.test(url)) return url;
  // Older clients stored compressed images in this origin's service-worker cache.
  if (typeof location !== "undefined" && url.includes("/api/cache/")) {
    try {
      const parsed = new URL(url, location.origin);
      if (
        parsed.origin === location.origin &&
        !parsed.search &&
        !parsed.hash &&
        /^\/api\/cache\/[A-Za-z0-9_-]+\.(?:jpe?g|png|webp|gif)$/i.test(
          parsed.pathname,
        )
      )
        return parsed.pathname;
    } catch {
      /* A malformed or remote URL isn't an uploaded local file. */
    }
  }
}

function imageSources(message: RequestMessage): string[] {
  if (message.role !== "user" || !Array.isArray(message.content)) return [];
  return message.content.flatMap((part) => localImage(part) || []);
}

// Assign old saves once at the next successful send. The high-water mark
// survives removal of a turn, so a missing image can never point at a new one.
function imageIndex(messages: readonly UploadMessage[], lastNumber = 0) {
  let highest = validUploadNumber(lastNumber) ? lastNumber : 0;
  for (const message of messages) {
    for (const n of message.uploadImageIds ?? [])
      if (validUploadNumber(n)) highest = Math.max(highest, n);
    for (const n of message.reportUploadIds ?? [])
      if (validUploadNumber(n)) highest = Math.max(highest, n);
  }
  const byMessage = new Map<string, { ids: number[]; urls: string[] }>();
  function add(message: UploadMessage, retry?: UploadMessage) {
    const urls = imageSources(message);
    if (!urls.length) return;
    const previous = retry && byMessage.get(retry.id);
    const stored =
      previous &&
      previous.urls.length === urls.length &&
      urls.every((url, i) => previous.urls[i] === url)
        ? previous.ids
        : message.uploadImageIds;
    const ids =
      stored?.length === urls.length && stored.every(validUploadNumber)
        ? stored
        : urls.map(() => ++highest);
    byMessage.set(message.id, { ids, urls });
  }
  for (const message of messages) add(message);
  return {
    byMessage,
    add,
    get lastNumber() {
      return highest;
    },
  };
}

export function prepareReportUploads(
  history: readonly UploadMessage[],
  draft: UploadMessage,
  lastNumber?: number,
  replaceIds?: readonly string[],
) {
  const index = imageIndex(history, lastNumber);
  index.add(
    draft,
    replaceIds &&
      history.find((m) => m.role === "user" && replaceIds.includes(m.id)),
  );
  // fitChatHistory retains content arrays by reference while removing older
  // turns and local metadata. Remember exactly which labelled images survived.
  const sentIds = new Map<RequestMessage["content"], number[]>();
  return {
    lastNumber: index.lastNumber,
    record<T extends UploadMessage>(message: T): T {
      const entry = index.byMessage.get(message.id);
      return entry && message.uploadImageIds !== entry.ids
        ? { ...message, uploadImageIds: entry.ids }
        : message;
    },
    label<T extends UploadMessage>(message: T): T {
      const entry = index.byMessage.get(message.id);
      if (!entry || !Array.isArray(message.content)) return message;
      const content: MultimodalContent[] = [];
      let image = 0;
      for (const part of message.content) {
        if (localImage(part)) {
          const id = entry.ids[image++];
          content.push({
            type: "text",
            text: "[上传图片 upload://img_" + id + "]",
          });
        }
        content.push(part);
      }
      sentIds.set(content, entry.ids);
      return { ...message, content };
    },
    visibleIds(request: readonly RequestMessage[]) {
      return [
        ...new Set(
          request.flatMap((message) => sentIds.get(message.content) ?? []),
        ),
      ];
    },
  };
}

/** Resolve references strictly inside this conversation and the requested reply. */
export function reportUploadMap(
  messages: readonly UploadMessage[],
  throughMessageId?: string,
): ReadonlyMap<string, string> {
  const at =
    throughMessageId === undefined
      ? messages.length - 1
      : messages.findIndex((m) => m.id === throughMessageId);
  const result = new Map<string, string>();
  if (at < 0) return result;
  const visible = messages[at]?.reportUploadIds;
  const allowed =
    throughMessageId !== undefined && visible ? new Set(visible) : undefined;
  if (allowed?.size === 0) return result;
  const source = allowed ? messages : messages.slice(0, at + 1);
  const { byMessage } = imageIndex(source);
  const ambiguous = new Set<string>();
  for (const { ids, urls } of byMessage.values()) {
    ids.forEach((id, i) => {
      if (allowed && !allowed.has(id)) return;
      const key = "upload://img_" + id;
      if (result.has(key) && result.get(key) !== urls[i]) ambiguous.add(key);
      else result.set(key, urls[i]);
    });
  }
  for (const key of ambiguous) result.delete(key);
  return result;
}
