import type { RequestMessage } from "../client/api";
import { CACHE_URL_PREFIX } from "../constant";

export const MAX_ATTACHMENT_BYTES = 100 * 1024 * 1024;
export const STANDARD_ATTACHMENT_CHARACTERS = 50_000;
export const MAX_CHAT_REQUEST_BYTES = 4 * 1024 * 1024;
// A pre-existing cached image is converted to a data URL of at most this size on send.
export const INLINE_IMAGE_LIMIT = 256 * 1024;

export function attachmentBudget(model: string, windowSize?: number) {
  // The context meter can select 256k on a model that supports a larger window.
  const supports1M = /^(?:gpt-6(?:[.-]|$)|gpt-(?:4\.1|5\.[456])(?:-|$))/i.test(
    model,
  );
  const use256k = supports1M
    ? windowSize === 256_000
    : /^gpt-5(?:\.[0123])?(?:-(?:mini|nano|pro|\d{4}-\d{2}-\d{2}))*$/i.test(
        model,
      );
  const use1M = supports1M && !use256k;
  return {
    model,
    label: use1M ? "1M" : use256k ? "256k" : "常规",
    limit: use1M ? 500_000 : use256k ? 150_000 : STANDARD_ATTACHMENT_CHARACTERS,
  };
}

export type AttachmentBudget = ReturnType<typeof attachmentBudget>;

export const numberLabel = (count: number) => count.toLocaleString("zh-CN");

export function fileSizeLabel(bytes: number) {
  if (bytes < 1024 * 1024) return `${numberLabel(bytes)} 字节`;
  return `${numberLabel(bytes / (1024 * 1024))} MB（${numberLabel(
    bytes,
  )} 字节）`;
}

// The local revision buffer can be much larger than a single chat request.
// All send-time hints must describe the limit actually enforced at submit.
export function documentSendLimit(budget: AttachmentBudget) {
  return Math.min(DOCUMENT_SEND_CHARACTERS, budget.limit);
}

export function attachmentLimitLabel(budget: AttachmentBudget) {
  return `每条消息的文档合计最多 ${DOCUMENT_SEND_PAGES} 页、${numberLabel(
    documentSendLimit(budget),
  )} 字符。`;
}

export function attachmentCharacterCount(text: string) {
  const pairs = /[\uD800-\uDBFF][\uDC00-\uDFFF]/g;
  let count = text.length;
  while (pairs.test(text)) count--;
  return count;
}

export function attachmentCharacters(documents: readonly { text: string }[]) {
  return documents.reduce(
    (sum, { text }) => sum + attachmentCharacterCount(text),
    0,
  );
}

export const DOCUMENT_SEND_CHARACTERS = 30_000;
export const DOCUMENT_SEND_PAGES = 25;

export function attachmentPages(documents: readonly { pageCount?: number }[]) {
  return documents.reduce((sum, doc) => sum + (doc.pageCount ?? 0), 0);
}

export function attachmentSendIssue(
  documents: readonly { text: string; pageCount?: number }[],
) {
  const pages = attachmentPages(documents);
  const characters = attachmentCharacters(documents);
  return documentUsageIssue({ pages, characters });
}

export function documentUsageIssue({
  pages,
  characters,
}: {
  pages: number;
  characters: number;
}) {
  if (pages > DOCUMENT_SEND_PAGES || characters > DOCUMENT_SEND_CHARACTERS) {
    return `本次文档合计 ${numberLabel(characters)} 字符、${numberLabel(
      pages,
    )} 个已知页面。单次发送上限为 30,000 字符、25 页，请缩小导入范围后重试。`;
  }
}

const attachmentBlock =
  /^\[附件：[^\r\n]*\]\r?\n(?:\[导入说明：[^\r\n]*\]\r?\n)?(\x60{3,})[a-z0-9]{1,20}\r?\n([\s\S]*?)\r?\n\1(?=\r?\n|$)/gm;

// Only collapse the consecutive suffix written by messageWithAttachments.
// An edited message may have notes after a fence; leave those messages intact.
export function attachmentPreview(content: string) {
  if (!content.includes("[附件：")) return;
  const files = [];
  let first = -1;
  let end = 0;
  for (const match of content.matchAll(attachmentBlock)) {
    const start = match.index!;
    if (first < 0) first = start;
    else if (content.slice(end, start).trim()) return;
    const block = match[0];
    const fenceStart = block.indexOf("\n" + match[1]) + 1;
    const [header, notice] = block.slice(0, fenceStart).split(/\r?\n/);
    files.push({
      name: header.slice("[附件：".length, -1),
      notice: notice?.slice("[导入说明：".length, -1),
      characters: attachmentCharacterCount(match[2]),
      source: block.slice(fenceStart),
    });
    end = start + block.length;
  }
  if (first < 0 || content.slice(end).trim()) return;
  return { question: content.slice(0, first).trimEnd(), files };
}

export function attachmentReferencesOnly(message: string) {
  return message.replace(
    attachmentBlock,
    (block) =>
      block.slice(0, block.indexOf("\n")).trimEnd() + "（原件保留在对话中）",
  );
}

// Resent messages from older versions only have the serialized attachment blocks.
export function savedAttachmentUsage(message: string) {
  const blocks = message.matchAll(attachmentBlock);
  let characters = 0,
    pages = 0;
  for (const [, , text] of blocks) {
    characters += attachmentCharacterCount(text);
    pages += Array.from(
      text.matchAll(/^\[第 \d+ (?:页|张幻灯片)\]\r?$/gm),
    ).length;
  }
  return { characters, pages };
}

export function savedAttachmentIssue(message: string) {
  return documentUsageIssue(savedAttachmentUsage(message));
}

export function characterPrefix(text: string, limit: number) {
  let end = 0;
  for (let count = 0; count < limit && end < text.length; count++) {
    end += text.codePointAt(end)! > 0xffff ? 2 : 1;
  }
  return text.slice(0, end);
}

// For paged/structured documents, count every extracted character while keeping
// only the prefix that can be attached. The browser need not join the full book.
export class AttachmentTextBuffer {
  private parts: string[] = [];
  characterCount = 0;

  constructor(private readonly limit: number) {}

  append(text: string) {
    const size = attachmentCharacterCount(text);
    const remaining = this.limit - this.characterCount;
    if (size && remaining > 0) {
      this.parts.push(
        size <= remaining ? text : characterPrefix(text, remaining),
      );
    }
    this.characterCount += size;
  }

  get text() {
    return this.parts.join("");
  }
}

export function attachmentOverflowLabel(
  characters: number,
  budget: AttachmentBudget,
  alreadyAttached = 0,
) {
  const used = alreadyAttached
    ? `已添加 ${numberLabel(alreadyAttached)} 字符，本条还可添加 ${numberLabel(
        Math.max(0, documentSendLimit(budget) - alreadyAttached),
      )} 字符。`
    : "";
  return `当前文字 ${numberLabel(characters)} 字符。${attachmentLimitLabel(
    budget,
  )}${used}`;
}

export function attachmentPrefixPercent(kept: number, total: number) {
  const percent = Math.min(99.99, Math.floor((kept * 10_000) / total) / 100);
  return percent > 0 ? `${numberLabel(percent)}%` : "不到 0.01%";
}

export function chatMessagesBytes(messages: readonly RequestMessage[]) {
  let cachedImages = 0;
  const content = messages.map(({ role, content }) => {
    if (Array.isArray(content)) {
      for (const part of content) {
        if (
          part.type === "image_url" &&
          part.image_url?.url.includes(CACHE_URL_PREFIX)
        ) {
          cachedImages++;
        }
      }
    }
    return { role, content };
  });
  // Leave room for model, streaming and reasoning options, including the search route.
  return (
    new Blob([JSON.stringify({ messages: content })]).size +
    cachedImages * INLINE_IMAGE_LIMIT +
    512
  );
}
