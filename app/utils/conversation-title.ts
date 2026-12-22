import type { ChatMessage } from "../store/chat";
import { hideCredentials } from "./local-privacy";

// Display only. Do not overwrite the saved title, trigger an extra model
// request, or add the question to the title of a public share or export.
type TopicSource = {
  topic: string;
  messages: Pick<ChatMessage, "content" | "role">[];
};
export function isDefaultTitle(title: string, fallback: string) {
  return (
    !title || title === fallback || title === "新的聊天" || title === "New Chat"
  );
}

export function conversationTitle(chat: TopicSource, fallback = "新的聊天") {
  const title = chat.topic?.trim();
  if (!isDefaultTitle(title, fallback)) return title;
  const first = chat.messages.find((m) => m.role === "user");
  if (!first) return title || fallback;
  const raw =
    typeof first.content === "string"
      ? first.content
      : first.content.find((part) => part.type === "text")?.text ?? "";
  const prefix = raw.slice(0, 2048);
  const file = /(?:^|\n)\[附件：/.exec(prefix);
  const main = file ? prefix.slice(0, file.index) : prefix;
  const text = hideCredentials(main)
    .replace(
      /(?:data:[^\s,]*;base64,[A-Za-z0-9+/=]+|blob:https?:\/\/[^\s)]+|https?:\/\/\S+)/gi,
      "链接",
    )
    .replace(/^[\s#>*-]+/, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!text)
    return file
      ? "文件问答"
      : Array.isArray(first.content) &&
        first.content.some((m) => m.type === "image_url")
      ? "图片问答"
      : title || fallback;
  const chars = Array.from(text);
  return chars.length > 46 ? chars.slice(0, 45).join("") + "…" : text;
}
