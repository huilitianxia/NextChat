"use client";

import { useEffect, useRef, useState } from "react";
import styles from "./campus.module.scss";

export function isWeChatBrowser(userAgent: string) {
  return /MicroMessenger/i.test(userAgent);
}

type DownloadLink = { url: string; name: string };

export function useWeChatDownload() {
  const [show, setShow] = useState(false);
  const [file, setFile] = useState<DownloadLink>();
  useEffect(
    () => () => {
      if (file) URL.revokeObjectURL(file.url);
    },
    [file],
  );
  function reset() {
    setShow(false);
    setFile(undefined);
  }
  function onAttempt() {
    setShow(isWeChatBrowser(navigator.userAgent));
    setFile(undefined);
  }
  function onReady(blob: Blob, name: string) {
    if (isWeChatBrowser(navigator.userAgent)) {
      setFile({ url: URL.createObjectURL(blob), name });
    }
  }
  return { show, file, onAttempt, onReady, reset };
}

export function WeChatDownloadHint({
  text,
  file,
}: {
  text: string;
  file?: DownloadLink;
}) {
  const [status, setStatus] = useState<"idle" | "copied" | "manual">("idle");
  const field = useRef<HTMLTextAreaElement>(null);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setStatus("copied");
    } catch {
      // Some embedded browsers only allow copying a visible selection.
      setStatus("manual");
      requestAnimationFrame(() => {
        field.current?.focus();
        field.current?.select();
        try {
          if (document.execCommand("copy")) setStatus("copied");
        } catch {
          /* The selection remains available for a long press. */
        }
      });
    }
  }
  return (
    <aside className={styles.downloadHint} aria-label="微信下载帮助">
      <p>
        微信内置浏览器可能拦截下载。若未保存，请点右上角「···」，选择「在浏览器中打开」。
      </p>
      <div className={styles.toolbar}>
        {file && (
          <a href={file.url} download={file.name}>
            再次保存文件
          </a>
        )}
        <button type="button" onClick={copy}>
          复制纯文本
        </button>
        <span role="status">
          {status === "copied"
            ? "已复制纯文本"
            : status === "manual"
            ? "请长按下方正文，全选并复制。"
            : ""}
        </span>
      </div>
      {status === "manual" && (
        <textarea
          aria-label="可手动复制的完整正文"
          ref={field}
          readOnly
          value={text}
        />
      )}
    </aside>
  );
}
