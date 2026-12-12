"use client";
import { useState } from "react";
import type { ImageRevision } from "../utils/campus-types";
import { saveFile } from "../utils/doc-io";
import { CampusDialog } from "./campus-dialog";
import { WeChatDownloadHint, useWeChatDownload } from "./wechat-download";
import styles from "./studio.module.scss";

export default function ImageComparison({
  revision,
  onEdit,
  onAttach,
}: {
  revision: ImageRevision;
  onEdit?: () => void;
  onAttach?: (src: string) => Promise<void>;
}) {
  const [position, setPosition] = useState(50),
    [error, setError] = useState(""),
    [open, setOpen] = useState(false),
    [busy, setBusy] = useState(false);
  const wx = useWeChatDownload();
  const edited = !!revision.before;
  const label = edited ? "修改后的图片" : "生成的图片";
  async function download() {
    if (busy) return;
    setError("");
    setBusy(true);
    wx.onAttempt();
    try {
      const res = await fetch(revision.after);
      if (!res.ok) throw new Error("未能下载图片。");
      const blob = await res.blob();
      if (!/^image\/(png|webp|jpeg)$/i.test(blob.type))
        throw new Error("无法读取图片格式。");
      const filename =
        (edited ? "精修图" : "配图") +
        "-" +
        new Date().toISOString().slice(0, 10) +
        "." +
        blob.type.split("/")[1];
      wx.onReady(blob, filename);
      await saveFile(blob, filename);
    } catch {
      setError("下载未能完成，请点开原图后长按或右键保存。");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className={styles.picture} aria-label={label}>
      <button
        type="button"
        className={styles.frame}
        onClick={() => setOpen(true)}
        aria-label={"放大查看" + label}
      >
        <img src={revision.after} alt={label} loading="lazy" />
        {edited && (
          <>
            <img
              src={revision.before}
              alt="修改前"
              loading="lazy"
              style={{ clipPath: "inset(0 " + (100 - position) + "% 0 0)" }}
            />
            <i style={{ left: position + "%" }} />
            <span>原图</span>
            <span>修改后</span>
          </>
        )}
      </button>
      {edited && (
        <input
          className={styles.compare}
          aria-label="原图与修改图比较"
          type="range"
          min="0"
          max="100"
          value={position}
          onChange={(e) => setPosition(Number(e.target.value))}
        />
      )}
      <div className={styles.pictureTools}>
        <button disabled={busy} onClick={download}>
          {edited ? "下载高清修改图" : "下载原图"}
        </button>
        {onEdit && <button onClick={onEdit}>继续微调</button>}
        {onAttach && (
          <button
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await onAttach(revision.after);
              } finally {
                setBusy(false);
              }
            }}
          >
            带图追问
          </button>
        )}
      </div>
      <small>{revision.model}</small>
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
      {wx.show && <WeChatDownloadHint text={revision.prompt} file={wx.file} />}
      {open && (
        <CampusDialog title={label} onClose={() => setOpen(false)}>
          <img className={styles.fullImage} alt={label} src={revision.after} />
          <div className={styles.pictureTools}>
            <button onClick={download} disabled={busy}>
              下载图片
            </button>
            <span>手机可长按图片保存</span>
          </div>
        </CampusDialog>
      )}
    </section>
  );
}
