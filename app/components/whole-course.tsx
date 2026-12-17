"use client";

import { openCampus } from "../utils/studio-bridge";

// The browser File is handed to the in-page reader only after a user click.
export function WholeCourseButton({
  file,
  onTransfer,
}: {
  file?: File;
  onTransfer: () => void;
}) {
  if (
    !file ||
    (file.type !== "application/pdf" && !/\.(pdf|pptx)$/i.test(file.name))
  )
    return null;
  function open() {
    openCampus({ page: "study", file, onTransfer });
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
        整份课件在本机研读 →
      </button>
      <p style={{ margin: "8px 0 0", fontSize: 13 }} role="status">
        在校园工作台读完整份课件，可导出提纲，也能选一页提问。不会自动发送。
      </p>
    </div>
  );
}
