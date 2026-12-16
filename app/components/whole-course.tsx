"use client";

import { useEffect, useRef, useState } from "react";

// Only a one-use random channel name is present in the URL fragment. The File
// remains a browser object, never a form body, a local-storage entry or a URL.
export function WholeCourseButton({
  file,
  onTransfer,
}: {
  file?: File;
  onTransfer: () => void;
}) {
  const [notice, setNotice] = useState("");
  const active = useRef<(() => void) | null>(null);
  useEffect(() => () => active.current?.(), [file]);
  if (!file || (file.type !== "application/pdf" && !/\.pdf$/i.test(file.name)))
    return null;
  const current = file;
  function open() {
    const page = "/campus-lab/study/index.html";
    const fallback = "新页未收到文件时，可在课件研读里重新选择。";
    active.current?.();
    let channel: BroadcastChannel;
    let code: string;
    try {
      code = Array.from(crypto.getRandomValues(new Uint8Array(16)))
        .map((n) => n.toString(16).padStart(2, "0"))
        .join("");
      channel = new BroadcastChannel("campus.whole." + code);
    } catch {
      setNotice(fallback);
      window.open(page, "_blank", "noopener,noreferrer");
      return;
    }
    let posted = false;
    const stop = () => {
      window.clearTimeout(timer);
      channel.onmessage = null;
      channel.close();
      active.current = null;
    };
    const timer = window.setTimeout(() => {
      stop();
      setNotice("请允许打开新标签页。" + fallback);
    }, 45000);
    active.current = stop;
    channel.onmessage = (e) => {
      if (e.origin !== location.origin || active.current !== stop) return;
      if (e.data === "ready" && !posted) {
        posted = true;
        try {
          channel.postMessage({ kind: "course-pdf", file: current });
        } catch {
          stop();
          setNotice(fallback);
        }
      } else if (e.data === "received" && posted) {
        stop();
        onTransfer();
      }
    };
    setNotice("正在新标签页里打开课件。未弹出时请允许本站打开新窗口。");
    window.open(page + "#inbox=" + code, "_blank", "noopener,noreferrer");
  }
  return (
    <div
      style={{
        padding: 14,
        marginBlock: 14,
        background: "var(--second)",
        borderRadius: 12,
      }}
    >
      <button
        type="button"
        style={{ color: "var(--primary)", fontWeight: 600 }}
        onClick={open}
      >
        整份课件在本机研读 ↗
      </button>
      <p style={{ margin: "8px 0 0", fontSize: 13 }} role="status">
        {notice ||
          "自动提取文字和识别扫描页，可导出提纲和分批材料。不会发送到对话。"}
      </p>
    </div>
  );
}
