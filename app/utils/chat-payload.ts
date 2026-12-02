import type { RequestMessage } from "../client/api";
import {
  chatMessagesBytes,
  documentUsageIssue,
  fileSizeLabel,
  savedAttachmentUsage,
} from "./attachment-policy";

type LocalMessage = RequestMessage & { attachmentPageCount?: number };

export const CHAT_HISTORY_BUDGET = 3.5 * 1024 * 1024;

function hasAttachment({ content }: RequestMessage) {
  if (typeof content === "string") return content.includes("[附件：");
  return content.some(
    (part) => part.type === "image_url" || part.text?.includes("[附件："),
  );
}

export function documentUsage(messages: LocalMessage[]) {
  let characters = 0,
    pages = 0;
  for (const message of messages) {
    if (message.role === "assistant") continue;
    const content =
      typeof message.content === "string"
        ? message.content
        : message.content.map((part) => part.text || "").join("\n");
    const usage = savedAttachmentUsage(content);
    characters += usage.characters;
    pages += message.attachmentPageCount ?? usage.pages;
  }
  return { characters, pages };
}

export function fitChatHistory(
  messages: LocalMessage[],
  limit = CHAT_HISTORY_BUDGET,
) {
  const turns: LocalMessage[][] = [];
  let turn: LocalMessage[] | undefined;
  for (const message of messages) {
    if (!turn || message.role !== "assistant") {
      turn = [];
      turns.push(turn);
    }
    turn.push(message);
  }

  const omitted = new Set<LocalMessage[]>();
  const usage = turns.map(documentUsage);
  const total = usage.reduce(
    (sum, u) => ({
      characters: sum.characters + u.characters,
      pages: sum.pages + u.pages,
    }),
    { characters: 0, pages: 0 },
  );
  const last = turns.at(-1);
  const draftIssue = last && documentUsageIssue(usage[usage.length - 1]);
  if (draftIssue)
    throw new Error(draftIssue + " 请重新添加原文档并选择页码或字符范围。");

  const discard = (i: number) => {
    omitted.add(turns[i]);
    total.characters -= usage[i].characters;
    total.pages -= usage[i].pages;
  };
  // First remove any legacy document turn that could never fit on its own.
  // This preserves a smaller usable document even when it precedes that turn.
  for (let i = 0; i < turns.length - 1; i++) {
    if (turns[i][0].role === "user" && documentUsageIssue(usage[i])) discard(i);
  }
  for (let i = 0; i < turns.length - 1 && documentUsageIssue(total); i++) {
    const group = turns[i],
      cost = usage[i];
    if (
      !omitted.has(group) &&
      group[0].role === "user" &&
      (cost.characters || cost.pages)
    )
      discard(i);
  }
  const remainingIssue = documentUsageIssue(total);
  if (remainingIssue)
    throw new Error(remainingIssue + " 请调整当前输入或置顶上下文。");
  if (omitted.size && !(total.characters || total.pages))
    throw new Error(
      "历史文档超过本次发送上限，无法带入本轮追问。请重新添加文档并选择页码或字符范围，也可以清除上下文后继续。",
    );

  const emptyEnvelope = chatMessagesBytes([]);
  let bytes = chatMessagesBytes(
    turns.filter((group) => !omitted.has(group)).flat(),
  );
  for (const group of turns.slice(0, -3)) {
    if (bytes <= limit) break;
    if (omitted.has(group)) continue;
    if (
      group.some(
        (m) =>
          (m.role !== "user" && m.role !== "assistant") || hasAttachment(m),
      )
    )
      continue;
    bytes -= chatMessagesBytes(group) - emptyEnvelope + 1;
    omitted.add(group);
  }

  const selected = turns.filter((group) => !omitted.has(group)).flat();
  const selectedBytes = chatMessagesBytes(selected);
  if (selectedBytes > limit) {
    throw new Error(
      "当前会话附件过大，建议开启新对话继续追问。" +
        "保留附件和最近对话后约 " +
        fileSizeLabel(selectedBytes) +
        "，单次目标上限 " +
        fileSizeLabel(limit) +
        "。草稿与附件已保留。",
    );
  }
  return {
    messages: selected.map(({ role, content }) => ({ role, content })),
    removed: omitted.size,
  };
}
