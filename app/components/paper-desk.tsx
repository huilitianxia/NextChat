"use client";
import { LocalPicture } from "./local-picture";
import { useEffect, useMemo, useRef, useState } from "react";
import { CampusDialog } from "./campus-dialog";
import { StudyIcon } from "./study-icon";
import { useWeChatDownload, WeChatDownloadHint } from "./wechat-download";
import {
  MAX_LOCAL_FILES,
  MAX_LOCAL_BYTES,
  assemblePaper,
  inspectPaperQueue,
  readPaperPart,
  reorder,
  type PaperPart,
} from "../utils/paper-tools";
import { saveFile } from "../utils/doc-io";
import styles from "./studio.module.scss";

export default function PaperDesk({
  onClose,
  onAttach,
}: {
  onClose: () => void;
  onAttach: (file: File) => void;
}) {
  const [parts, setParts] = useState<PaperPart[]>([]);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(""),
    [error, setError] = useState("");
  const [result, setResult] = useState<File>();
  const [dropped, setDropped] = useState(false);
  const signal = useRef(new AbortController()),
    picker = useRef<HTMLInputElement>(null);
  const wx = useWeChatDownload();
  const checked = useMemo(() => {
    try {
      return { total: inspectPaperQueue(parts).count };
    } catch (e) {
      return { error: (e as Error).message };
    }
  }, [parts]);
  const [confirmClose, setConfirmClose] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    signal.current = controller;
    return () => controller.abort();
  }, []);
  function change(next: PaperPart[]) {
    setParts(next);
    setResult(undefined);
    setError("");
    setConfirmClose(false);
    wx.reset();
  }
  async function add(files: File[]) {
    if (busy || !files.length) return;
    if (
      parts.length + files.length > MAX_LOCAL_FILES ||
      [...files, ...parts.map((p) => p.file)].reduce((n, f) => n + f.size, 0) >
        MAX_LOCAL_BYTES
    ) {
      setError("单次最多 20 份文件、合计 100 MB。现有顺序没有改动。");
      return;
    }
    const next = parts.slice(),
      issues: string[] = [];
    setError("");
    try {
      for (const [i, file] of files.entries()) {
        setBusy("正在读取 " + (i + 1) + " / " + files.length);
        try {
          next.push(
            await readPaperPart(
              file,
              crypto.randomUUID(),
              signal.current.signal,
            ),
          );
        } catch (err) {
          if (signal.current.signal.aborted) return;
          issues.push((err as Error).message);
        }
      }
      if (signal.current.signal.aborted) return;
      change(next);
      if (issues.length)
        setError("有 " + issues.length + " 项未加入。" + issues.join(" "));
      if (!name.trim() && next.length)
        setName(
          next[0].file.name.replace(/\.[^.]+$/, "").slice(0, 60) + "-整理版",
        );
    } finally {
      setBusy("");
    }
  }
  async function build() {
    if (busy || !checked.total) return;
    setError("");
    setBusy("准备页面…");
    wx.reset();
    setConfirmClose(false);
    try {
      const label = (
        name
          .replace(/[\\/:*?"<>|\x00-\x1f]/g, "_")
          .trim()
          .replace(/\.pdf$/i, "") || "课程材料"
      ).slice(0, 80);
      const blob = await assemblePaper(
        parts,
        label,
        signal.current.signal,
        (n, total) => setBusy("正在合并 " + n + " / " + total + " 页"),
      );
      const file = new File([blob], label + ".pdf", {
        type: "application/pdf",
      });
      setResult(file);
    } catch (err) {
      if (!signal.current.signal.aborted) setError((err as Error).message);
    } finally {
      setBusy("");
    }
  }
  function close() {
    if (parts.length && !confirmClose && !result) {
      setConfirmClose(true);
      return;
    }
    onClose();
  }
  return (
    <CampusDialog title="整理 PDF" onClose={close}>
      <div className={styles.form}>
        {confirmClose && (
          <div className={styles.footer}>
            <button onClick={() => setConfirmClose(false)}>继续整理</button>
            <button onClick={onClose}>放弃本次排列</button>
          </div>
        )}
        <div className={styles.intro}>
          <StudyIcon name="document" />
          <div>
            <h3>作业照片与讲义合并</h3>
            <p>
              在本机选页、排序、旋转，不调用模型。仅用于普通资料，数字签名和交互表单不会保留。
            </p>
          </div>
        </div>
        <button
          type="button"
          className={styles.drop}
          data-drop={dropped}
          disabled={!!busy}
          onClick={() => picker.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setDropped(true);
          }}
          onDragLeave={() => setDropped(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDropped(false);
            void add(Array.from(e.dataTransfer.files));
          }}
        >
          <StudyIcon name="add" />
          添加照片或 PDF
        </button>
        <input
          ref={picker}
          hidden
          type="file"
          multiple
          accept="application/pdf,.pdf,image/jpeg,image/png,image/webp"
          onChange={(e) => {
            void add(Array.from(e.target.files || []));
            e.target.value = "";
          }}
        />
        {!parts.length && (
          <p className={styles.note}>
            一次可选 20 份文件，合计 100 MB 以内。图片等比放入 A4 纸，PDF
            保留原页面尺寸。
          </p>
        )}
        {parts.map((part, i) => (
          <section
            key={part.id}
            aria-label={"材料 " + (i + 1)}
            className={styles.paperRow}
          >
            <div className={styles.paperThumb}>
              {part.thumbnail ? (
                <LocalPicture
                  alt={"照片 " + (i + 1)}
                  src={part.thumbnail}
                  style={{ transform: "rotate(" + part.turns * 90 + "deg)" }}
                />
              ) : (
                <StudyIcon name="document" />
              )}
            </div>
            <div className={styles.paperDetail}>
              <strong>
                {i + 1}. {part.file.name}
              </strong>
              <span>
                {part.pages} 页
                {part.turns ? " · 顺时针 " + 90 * part.turns + "°" : ""}
              </span>
              {part.kind === "pdf" && (
                <input
                  type="text"
                  aria-label={"第 " + (i + 1) + " 份材料页码"}
                  disabled={!!busy}
                  maxLength={320}
                  value={part.range}
                  onChange={(e) =>
                    change(
                      parts.map((p) =>
                        part === p ? { ...p, range: e.target.value } : p,
                      ),
                    )
                  }
                  placeholder="全部页，或填 1, 3-5"
                />
              )}
            </div>
            <div className={styles.paperMove}>
              <button
                disabled={!!busy || i === 0}
                onClick={() => change(reorder(parts, i, -1))}
              >
                上移
              </button>
              <button
                disabled={!!busy || i === parts.length - 1}
                onClick={() => change(reorder(parts, i, 1))}
              >
                下移
              </button>
              <button
                disabled={!!busy}
                onClick={() =>
                  change(
                    parts.map((p) =>
                      p === part ? { ...part, turns: (p.turns + 1) % 4 } : p,
                    ),
                  )
                }
              >
                旋转 90°
              </button>
              <button
                disabled={!!busy}
                onClick={() => change(parts.filter((p) => p !== part))}
              >
                移除
              </button>
            </div>
          </section>
        ))}
        {!!parts.length && (
          <label className={styles.field}>
            文件名
            <input
              value={name}
              disabled={!!busy}
              maxLength={80}
              onChange={(e) => {
                setName(e.target.value);
                setResult(undefined);
                wx.reset();
              }}
            />
          </label>
        )}
        {error && (
          <p role="alert" className={styles.error}>
            {error}
          </p>
        )}
        {parts.length > 0 && checked.error && (
          <p role="alert" className={styles.error}>
            {checked.error}
          </p>
        )}
        {busy ? (
          <p role="status" className={styles.working}>
            {busy}
          </p>
        ) : (
          checked.total && (
            <div className={styles.stickyTools}>
              {!result ? (
                <button className={styles.primary} onClick={build}>
                  生成 PDF · 共 {checked.total} 页
                </button>
              ) : (
                <>
                  <p role="status">
                    已整理 {checked.total} 页 ·{" "}
                    {(result.size / 1024 / 1024).toFixed(2)} MB
                  </p>
                  <div className={styles.footer}>
                    <button
                      onClick={() => {
                        onClose();
                        onAttach(result);
                      }}
                    >
                      加入当前对话
                    </button>
                    <button
                      className={styles.primary}
                      onClick={async () => {
                        try {
                          wx.onAttempt();
                          wx.onReady(result, result.name);
                          await saveFile(result, result.name);
                        } catch {
                          setError("未能下载，请在系统浏览器中重试。");
                        }
                      }}
                    >
                      下载 PDF
                    </button>
                  </div>
                </>
              )}
            </div>
          )
        )}
        {wx.show && (
          <WeChatDownloadHint
            text={parts.map((p) => p.file.name).join("\n")}
            file={wx.file}
          />
        )}
      </div>
    </CampusDialog>
  );
}
