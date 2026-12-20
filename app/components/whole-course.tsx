"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { openCampus } from "../utils/studio-bridge";

// The browser File is handed to the in-page reader only after a user click.
export function WholeCourseButton({
  file,
  onTransfer,
  library = false,
}: {
  file?: File;
  onTransfer: () => void;
  library?: boolean;
}) {
  const [phase, setPhase] = useState<"idle" | "waiting" | "failed">("idle");
  const pending = useRef<AbortController>();
  useLayoutEffect(() => {
    setPhase("idle");
    return () => {
      pending.current?.abort();
      pending.current = undefined;
    };
  }, [file]);
  if (
    !file ||
    (file.type !== "application/pdf" && !/\.(pdf|pptx)$/i.test(file.name))
  )
    return null;
  function open() {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setPhase("waiting");
    openCampus({
      page: "study",
      file,
      signal: controller.signal,
      onTransfer(accepted) {
        if (controller.signal.aborted || pending.current !== controller) return;
        pending.current = undefined;
        if (accepted) onTransfer();
        else setPhase("failed");
      },
    });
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
        aria-busy={phase === "waiting"}
        disabled={phase === "waiting"}
        style={{ color: "var(--primary)", fontWeight: 600 }}
        onClick={open}
      >
        {phase === "waiting"
          ? "正在打开课件研读…"
          : phase === "failed"
          ? "重试整份研读"
          : "整份课件在本机研读 →"}
      </button>
      <p style={{ margin: "8px 0 0", fontSize: 13 }} role="status">
        {phase === "failed"
          ? library
            ? "研读页暂时无法接收课件，请重试或改传文字版文件。"
            : "研读页暂时无法接收课件。文件和选页还在，可重试或按下方范围添加。"
          : phase === "waiting"
          ? library
            ? "文件还在本机。关闭资料库会取消本次打开。"
            : "文件还在本机。取消导入或改为按页添加会停止打开。"
          : "可读完整份课件、导出提纲或选一页提问。不会自动发送。"}
      </p>
    </div>
  );
}
