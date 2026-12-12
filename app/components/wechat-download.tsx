"use client";

import { useEffect, useRef, useState } from "react";
import styles from "./campus.module.scss";

export function isWeChatBrowser(userAgent: string) {
  return /MicroMessenger/i.test(userAgent);
}

type DownloadLink = { url: string; name: string; payload?: File };

export function shareableFile(blob: Blob, name: string) {
  if (
    typeof navigator === "undefined" ||
    typeof navigator.share !== "function" ||
    typeof navigator.canShare !== "function"
  )
    return;
  if (
    !/Android|iPhone|iPod|iPad|Mobile|MicroMessenger/i.test(
      navigator.userAgent,
    ) &&
    navigator.maxTouchPoints < 2
  )
    return;
  try {
    const payload = new File(
      [blob],
      name.replace(/[\\/:*?"<>|\x00-\x1f]/g, "_"),
      { type: blob.type },
    );
    if (navigator.canShare({ files: [payload] })) return payload;
  } catch {
    /* Files aren't supported in every webview. */
  }
}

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
    const payload = shareableFile(blob, name);
    if (isWeChatBrowser(navigator.userAgent) || payload) {
      setFile({ url: URL.createObjectURL(blob), name, payload });
      setShow(true);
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
  const [shareError, setShareError] = useState("");
  const isWechat =
    typeof navigator !== "undefined" && isWeChatBrowser(navigator.userAgent);
  useEffect(() => {
    setShareError("");
    setStatus("idle");
  }, [file?.url, text]);
  async function share() {
    if (!file?.payload) return;
    setShareError("");
    try {
      await navigator.share({ files: [file.payload] });
    } catch (e) {
      if ((e as Error).name !== "AbortError")
        setShareError("此处无法唤起系统分享，请点再次保存文件。");
    }
  }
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
    <aside
      className={styles.downloadHint}
      aria-label={isWechat ? "微信下载帮助" : "文件保存选项"}
    >
      {isWechat && (
        <p>
          微信内置浏览器可能拦截下载。若未保存，请点右上角「···」，选择「在浏览器中打开」。
        </p>
      )}
      {shareError && <p role="status">{shareError}</p>}
      <div className={styles.toolbar}>
        {file?.payload && (
          <button type="button" onClick={share}>
            系统分享 / 存到文件
          </button>
        )}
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
