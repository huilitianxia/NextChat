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

/** Keep only complete, ordered batches visible to this answer. The immediate
 * "生成个 PDF" follow-up may refer to the previous upload without saying 图.
 * Do not silently pull unrelated pictures from an older conversation turn. */
export function reportImageScope(
  messages: readonly UploadMessage[],
  replyId: string,
  userId: string | undefined,
  request: string,
  body: string,
) {
  const at = messages.findIndex((m) => m.id === replyId);
  const through = messages.slice(0, Math.max(0, at) + 1);
  const userAt = through.findIndex((m) => m.id === userId && m.role === "user");
  const images = reportUploadMap(messages, replyId);
  const allowed = through[at]?.reportUploadIds;
  const index = imageIndex(through);
  const key = (id: number) => "upload://img_" + id;
  const idsAt = (m: UploadMessage) =>
    (m.uploadImageIds ?? index.byMessage.get(m.id)?.ids ?? []).map(key);
  const own = userAt >= 0 ? idsAt(through[userAt]) : [];
  const previous = through
    .slice(0, Math.max(userAt, 0))
    .filter((m) => m.role === "user")
    .reverse();
  const previousOnly =
    /(?:之前|上次|上一条|上(?:一)?轮|前面|上面|刚才|上传的|此前|前一条|上一批).{0,12}(?:图|照片|相片|张)/.test(
      request,
    );
  const currentOnly =
    /(?:本次|这一批|这次|这一轮|本轮|刚刚).{0,12}(?:图片|相片|照片|截图|题图|张)/.test(
      request,
    ) && !previousOnly;
  const all = /(?:全部|所有).{0,10}(?:图|照片)/.test(request);
  let ids = own,
    inherited = false;
  const prior = previous.find((m) => idsAt(m).length);
  const hasFile =
    userAt >= 0 &&
    (typeof through[userAt].content === "string"
      ? String(through[userAt].content).includes("[附件：")
      : (through[userAt].content as MultimodalContent[]).some(
          (p) => p.type === "text" && p.text?.includes("[附件："),
        ));
  const implicit =
    !currentOnly &&
    !hasFile &&
    previous[0] === prior &&
    (/【.{0,18}(?:插入|添加|粘贴).{0,10}(?:图|照片)/.test(body) ||
      (request.length < 100 &&
        request
          .replace(
            /(?:请|再|帮我|把|就|给我|直接|按|这些|上面|前面|的|以|用|它|内容|这个|上条|上一条|上述|上文|上次|之前|刚才|材料|资料|结果|实验|整理|做|成|个|一|份|生成|转|写|输出|导出|制作|下载|可|和|及|与|word|pdf|pptx?|xlsx?|excel|docx|文档|文件|报告|吧|下|一下|[.，。；：、,+ /！!])/gi,
            "",
          )
          .trim().length === 0) ||
      /(?:附图|图文|上述.{0,5}图|带图|配图|五张|图片|截图|照片)/.test(request));
  if (currentOnly && own.length) {
    return {
      ids,
      images: new Map([...images].filter(([url]) => ids.includes(url))),
      inherited,
    };
  }
  if (all && !currentOnly) {
    ids = allowed
      ? [...new Set(allowed)].sort((a, b) => a - b).map(key)
      : [...images.keys()];
    inherited = ids.some((id) => !own.includes(id));
  } else if (!ids.length && prior && (previousOnly || implicit)) {
    ids = idsAt(prior);
    inherited = true;
  }
  return { ids, images, inherited };
}
