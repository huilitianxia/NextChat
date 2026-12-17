"use client";
import { type ReactNode, useState, useMemo, useRef } from "react";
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
import { readableReply, studyName, studyTextFile } from "../utils/study-export";
import { detectSlides } from "../utils/slides";
import {
  readSlideReply,
  presentationKey,
  type DeckBinding,
} from "../utils/deck-schema";
import { StudyIcon } from "./study-icon";
import styles from "./reply-exports.module.scss";
const ChemViewer = dynamic(() => import("./chem-viewer"), { ssr: false });
const SlidesPreview = dynamic(() => import("./slides-preview"), { ssr: false });
import type { ReportDraft } from "../utils/report-draft";
const ReplyWorkspace = dynamic(() => import("./reply-workspace"), {
  ssr: false,
});
const AnswerPaper = dynamic(() => import("./answer-paper"), { ssr: false });
type Format = "docx" | "xlsx" | "zip" | "md" | "txt" | "pdf" | "slides";

export default function AssistantExports({
  content,
  uploads,
  draft,
  onSave,
  getImages,
  actions,
  sessionId,
  savedReport,
  onSaveReport,
}: DeckBinding & {
  sessionId?: string;
  savedReport?: ReportDraft;
  onSaveReport?: (draft?: ReportDraft) => void;
  actions?: ReactNode;
  content: string;
  uploads?: ReadonlyMap<string, string>;
}) {
  const wx = useWeChatDownload(),
    area = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(""),
    [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [paper, setPaper] = useState("");
  const [converted, setConverted] = useState("");
  const [copyText, setCopyText] = useState("");
  const key = useMemo(() => presentationKey(content), [content]);
  const saved = draft?.source === key ? draft : undefined;
  const deckOutput = useMemo(
    () =>
      !!readSlideReply(content)?.deck ||
      (/^\s*---\s*$/m.test(content) && !!detectSlides(content)),
    [content],
  );
  const codes = useMemo(() => codeBlocks(content), [content]);
  const hasSheet = useMemo(() => hasTables(content), [content]);
  const tags = [
    ...content.matchAll(/<smiles>\s*([^<>\n]+)\s*<\/smiles>/gi),
  ].slice(0, 5);
  async function download(kind: Format) {
    if (busy) return;
    if (!["pdf", "slides"].includes(kind)) wx.onAttempt();
    setBusy(kind);
    setError("");
    try {
      const readable = await readableReply(content, saved);
      if (kind === "pdf") {
        setPaper(readable);
        return;
      }
      if (kind === "slides") {
        const { linearSlideMath } = await import("../utils/deck-math");
        setConverted(await linearSlideMath(readable));
        setExpanded(false);
        requestAnimationFrame(
          () => area.current?.scrollIntoView({ block: "nearest" }),
        );
        return;
      }
      const title = studyName(readable);
      const blob =
        kind === "docx"
          ? uploads
            ? await (
                await import("../utils/report-export")
              ).reportWordBlob(readable, title, uploads)
            : await wordBlob(readable, title)
          : kind === "xlsx"
          ? await excelBlob(content)
          : kind === "zip"
          ? await codeZipBlob(content)
          : await studyTextFile(readable, kind === "txt");
      const filename = title + "." + kind;
      setCopyText(readable);
      wx.onReady(blob, filename);
      await saveFile(blob, filename);
    } catch (e) {
      setError(e instanceof Error ? e.message : "导出未完成，请稍后重试。");
    } finally {
      setBusy("");
    }
  }
  if (!content.trim()) return null;
  return (
    <div ref={area} className={styles.group} data-export-hide>
      {(converted || deckOutput || saved) && (
        <SlidesPreview
          key={key}
          content={converted || content}
          sourceId={key}
          convert={!!converted}
          uploads={uploads}
          draft={saved}
          getImages={getImages}
          onSave={onSave}
          onClose={() => setConverted("")}
        />
      )}
      {tags.map((tag, i) => (
        <ChemViewer key={i} code={tag[1]} />
      ))}
      <div className={styles.actionLine}>
        <div className={styles.toolbar} aria-label="回复导出">
          <button
            type="button"
            disabled={!!busy}
            aria-label="导出本条回复为 Word"
            onClick={() => download("docx")}
          >
            <StudyIcon name="document" />
            <span className={styles.wordLead}>导出本条回复为</span> Word
          </button>
          <button
            type="button"
            disabled={!!busy}
            onClick={() => download("pdf")}
          >
            PDF
          </button>
          <button
            type="button"
            disabled={!!busy}
            aria-expanded={expanded}
            aria-label="更多格式"
            onClick={() => setExpanded(!expanded)}
          >
            <span>
              <span className={styles.morePrefix}>更多</span>格式
            </span>
            <StudyIcon name="down" />
          </button>
        </div>
        {actions}
      </div>
      {editing && sessionId && onSaveReport && (
        <ReplyWorkspace
          content={content}
          uploads={uploads}
          sessionId={sessionId}
          draft={draft}
          onSave={onSave}
          saved={savedReport}
          onStore={onSaveReport}
          onClose={() => setEditing(false)}
        />
      )}
      {savedReport?.manual && (
        <div className={styles.formats}>
          <button type="button" onClick={() => setEditing(true)}>
            <StudyIcon name="document" />
            文件稿 · 继续修改与下载
          </button>
        </div>
      )}
      {expanded && (
        <div role="group" aria-label="更多文件格式" className={styles.formats}>
          {sessionId &&
            onSaveReport &&
            !savedReport?.manual &&
            !saved &&
            !deckOutput &&
            !converted && (
              <button
                type="button"
                disabled={!!busy}
                onClick={() => {
                  setExpanded(false);
                  setEditing(true);
                }}
              >
                <StudyIcon name="expand" />
                预览与修改
              </button>
            )}
          {!deckOutput && !converted && !saved && (
            <button
              type="button"
              disabled={!!busy}
              onClick={() => download("slides")}
            >
              <StudyIcon name="slides" />
              排成 PPT
            </button>
          )}
          <button
            type="button"
            disabled={!!busy}
            onClick={() => download("md")}
          >
            Markdown (.md)
          </button>
          <button
            type="button"
            disabled={!!busy}
            onClick={() => download("txt")}
          >
            纯文本 (.txt)
          </button>
          {hasSheet && (
            <button
              type="button"
              disabled={!!busy}
              onClick={() => download("xlsx")}
            >
              导出 Excel (.xlsx)
            </button>
          )}
          {codes.length >= 2 && (
            <button
              type="button"
              disabled={!!busy}
              onClick={() => download("zip")}
            >
              打包下载 (.zip)
            </button>
          )}
        </div>
      )}
      {busy && <span role="status">正在准备文件…</span>}
      {paper && (
        <AnswerPaper
          source={paper}
          images={uploads}
          onClose={() => setPaper("")}
        />
      )}
      {wx.show && (
        <WeChatDownloadHint text={copyText || content} file={wx.file} />
      )}
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
    </div>
  );
}
