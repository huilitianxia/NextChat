"use client";
import type { ChatMessage } from "../store/chat";
import { getMessageTextContent } from "../utils";
import { visibleHeadings } from "../utils/chat-navigation";
import { hideCredentials } from "../utils/local-privacy";
import styles from "./finale.module.scss";
export default function TocRail({
  messages,
  onNavigate,
}: {
  messages: ChatMessage[];
  onNavigate: (id: string, heading: number) => void;
}) {
  const entries = messages.flatMap((message) => {
    if (message.isError || !["assistant", "user"].includes(message.role))
      return [];
    const text = getMessageTextContent(message);
    if (message.role === "user")
      return [
        {
          id: message.id,
          title:
            hideCredentials(text.slice(0, 240))
              .replace(/\s+/g, " ")
              .trim()
              .slice(0, 65) || "图片 / 附件提问",
          heading: -1,
        },
      ];
    return visibleHeadings(text).map((title, index) => ({
      id: message.id,
      title,
      heading: index,
    }));
  });
  if (!entries.length) return <p>暂无可跳转的提问或章节。</p>;
  return (
    <nav className={styles.toc} aria-label="对话章节">
      {entries.map((entry, i) => (
        <button
          key={entry.id + "-" + i}
          title={entry.title}
          onClick={() => {
            onNavigate(entry.id, entry.heading);
          }}
        >
          {entry.heading < 0 ? "问 · " : "§ "}
          {entry.title}
        </button>
      ))}
    </nav>
  );
}
