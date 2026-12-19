"use client";
import { useEffect, useState } from "react";
import ReactMarkdown from "react-markdown";
import RemarkMath from "remark-math";
import RemarkGfm from "remark-gfm";
import RehypeKatex from "rehype-katex";
import "katex/dist/katex.min.css";
import { SharedMessage, decodeShareAsync } from "../utils/share-codec";
import { useAccessStore } from "../store/access";
import { useChatStore, createMessage } from "../store/chat";
import { currentIdentity } from "../utils/identity-storage";
import styles from "./finale.module.scss";
export default function SharedPreview({
  encoded,
  onReturn,
  onSignIn,
}: {
  encoded: string;
  onReturn: () => void;
  onSignIn: () => boolean;
}) {
  const access = useAccessStore(),
    [value, setValue] = useState<SharedMessage | null>(null),
    [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    setValue(null);
    setError("");
    void decodeShareAsync(encoded)
      .then((data) => {
        if (active) setValue(data);
      })
      .catch((e) => active && setError(e.message));
    return () => {
      active = false;
    };
  }, [encoded]);
  function importMessage() {
    if (!value) return;
    if (!access.identityVerified || currentIdentity() === "locked") {
      if (!onSignIn()) {
        setError("浏览器不允许暂存分享内容，请先登录后重新打开链接。");
      }
      return;
    }
    const store = useChatStore.getState();
    store.newSession();
    store.updateTargetSession(store.currentSession(), (session) => {
      session.topic = value.title + " · 分享导入";
      session.messages = [
        createMessage({ role: "assistant", content: value.content }),
      ];
      session.lastUpdate = Date.now();
    });
    onReturn();
  }
  return (
    <main className={styles.sharePage}>
      <article role="dialog" aria-modal="true" aria-label="只读分享预览">
        <small>Campus Workspace · 只读分享</small>
        <h1>{value?.title || "学习笔记"}</h1>
        {error ? (
          <p className={styles.error} role="alert">
            {error}
          </p>
        ) : !value ? (
          <p role="status">正在本地解码…</p>
        ) : (
          <div className="markdown-body">
            <ReactMarkdown
              skipHtml
              remarkPlugins={[RemarkMath, RemarkGfm]}
              rehypePlugins={[[RehypeKatex, { trust: false }]]}
              components={{
                img: ({ alt }) => (
                  <span>［图片：{alt || "未载入远程资源"}］</span>
                ),
                a: ({ href, children }) => (
                  <a
                    href={/^https?:\/\//i.test(href || "") ? href : undefined}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {children}
                  </a>
                ),
              }}
            >
              {value.content}
            </ReactMarkdown>
          </div>
        )}
        <div className={styles.toolbar}>
          <button disabled={!value} onClick={importMessage}>
            {access.identityVerified
              ? "导入到我的对话继续追问"
              : "登录后导入到我的对话"}
          </button>
          <button onClick={onReturn}>关闭分享预览</button>
        </div>
        <p className={styles.muted}>
          内容保存在链接片段中，由你的浏览器解码。导入后才写入当前用户的本地会话。
        </p>
      </article>
    </main>
  );
}
