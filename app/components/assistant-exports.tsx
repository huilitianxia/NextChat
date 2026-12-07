"use client";
import { useState } from "react";
import dynamic from "next/dynamic";
import { useWeChatDownload, WeChatDownloadHint } from "./wechat-download";
import {
  codeBlocks,
  hasTables,
  saveFile,
  wordBlob,
  excelBlob,
  codeZipBlob,
} from "../utils/doc-io";
import styles from "./campus.module.scss";
const ChemViewer = dynamic(() => import("./chem-viewer"), { ssr: false });
const SlidesPreview = dynamic(() => import("./slides-preview"), { ssr: false });
export default function AssistantExports({
  content,
  uploads,
}: {
  content: string;
  uploads?: ReadonlyMap<string, string>;
}) {
  const wx = useWeChatDownload();
  const [busy, setBusy] = useState(""),
    [error, setError] = useState("");
  async function download(kind: string) {
    if (kind === "docx") wx.onAttempt();
    setBusy(kind);
    setError("");
    try {
      const blob =
        kind === "docx"
          ? uploads
            ? await (
                await import("../utils/report-export")
              ).reportWordBlob(content, "NextChat 学习笔记", uploads)
            : await wordBlob(content)
          : kind === "xlsx"
          ? await excelBlob(content)
          : await codeZipBlob(content);
      const filename = `NextChat-${new Date()
        .toISOString()
        .slice(0, 10)}.${kind}`;
      if (kind === "docx") wx.onReady(blob, filename);
      await saveFile(blob, filename);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
    }
  }
  const tags = [
    ...content.matchAll(/<smiles>\s*([^<>\n]+)\s*<\/smiles>/gi),
  ].slice(0, 5);
  if (!content.trim()) return null;
  return (
    <>
      <SlidesPreview content={content} />
      {tags.map((tag, i) => (
        <ChemViewer key={i} code={tag[1]} />
      ))}
      <div className={styles.exportBar} aria-label="回复导出">
        <button disabled={!!busy} onClick={() => download("docx")}>
          导出本条回复为 Word
        </button>
        {hasTables(content) && (
          <button disabled={!!busy} onClick={() => download("xlsx")}>
            导出 Excel (.xlsx)
          </button>
        )}
        {codeBlocks(content).length >= 2 && (
          <button disabled={!!busy} onClick={() => download("zip")}>
            打包下载 (.zip)
          </button>
        )}
        {busy && <span role="status">正在导出…</span>}
      </div>
      {wx.show && <WeChatDownloadHint text={content} file={wx.file} />}
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
    </>
  );
}
