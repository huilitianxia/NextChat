"use client";

import { LocalPicture } from "./local-picture";
import { useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import type { DeckBinding } from "../utils/deck-schema";
import ReactMarkdown from "react-markdown";
import remarkMath from "remark-math";
import remarkGfm from "remark-gfm";
import rehypeKatex from "rehype-katex";
import "katex/dist/katex.min.css";
import { Markdown } from "./markdown";
import MarkdownTable from "./markdown-table";
import { presentationKey } from "../utils/deck-schema";
import { normalizeMarkdownMath } from "../utils/markdown-math";
import { printReport, reportWordBlob } from "../utils/report-export";
import { reportUploadMap } from "../utils/report-uploads";
import { renderedReportFigures } from "../utils/report-figures";
import { prepareReportBody, type ExportReport } from "../utils/report-protocol";
import type { ChatMessage } from "../store/chat";
import { useWeChatDownload, WeChatDownloadHint } from "./wechat-download";
import styles from "./report-reply.module.scss";

const SlidesPreview = dynamic(() => import("./slides-preview"), { ssr: false });
export default function ReportReply({
  draft,
  onSave,
  report,
  messages,
  messageId,
  user,
  request,
  streaming,
}: DeckBinding & {
  report: ExportReport;
  messages: ChatMessage[];
  messageId: string;
  user?: ChatMessage;
  request: string;
  streaming?: boolean;
}) {
  const preview = useRef<HTMLElement>(null);
  const [working, setWorking] = useState<"word" | "pdf" | null>(null);
  const [error, setError] = useState("");
  const [deckOpen, setDeckOpen] = useState<boolean>();
  // The current photo set may sit below unrelated pictures in the same chat.
  const currentOnly =
    !!user?.uploadImageIds?.length &&
    /(?:本次|这一批|这次|这一轮|本轮|刚刚).{0,12}(?:图片|相片|照片|截图|题图)/.test(
      request,
    ) &&
    !/(?:连同|包括|以及|加上).{0,8}(?:之前|上次|前面|历史)/.test(request);
  const wx = useWeChatDownload();
  const images = useMemo(() => {
    const visible = reportUploadMap(messages, messageId);
    if (!currentOnly) return visible;
    const allowed = new Set(
      user?.uploadImageIds?.map((id) => "upload://img_" + id),
    );
    return new Map([...visible].filter(([key]) => allowed.has(key)));
  }, [messages, messageId, user?.uploadImageIds, currentOnly]);
  const { body, problem } = useMemo(() => {
    let ids = (user?.uploadImageIds ?? []).map((id) => "upload://img_" + id);
    if (!currentOnly && /(?:全部|所有).{0,10}(?:图|照片)/.test(request)) {
      const batch = messages.find((m) => m.id === messageId)?.reportUploadIds;
      ids = batch
        ? [...batch].sort((a, b) => a - b).map((n) => "upload://img_" + n)
        : [...images.keys()];
    } else if (
      !ids.length &&
      user &&
      /(?:之前|前面|上面|刚才|上传的|全部|所有).{0,10}(?:图|照片)/.test(request)
    ) {
      const turn = messages.findIndex((m) => m.id === user.id);
      for (let i = turn - 1; i >= 0; i--) {
        const batch = messages[i].uploadImageIds;
        if (batch?.length) {
          ids.push(...batch.map((n) => "upload://img_" + n));
          break;
        }
      }
    }
    return prepareReportBody(
      streaming ? { ...report, complete: false } : report,
      request,
      ids,
      renderedReportFigures,
    );
  }, [
    report,
    request,
    user,
    images,
    messages,
    messageId,
    streaming,
    currentOnly,
  ]);
  const printable = normalizeMarkdownMath(body);
  const complete = report.complete && !streaming;
  const key = useMemo(() => presentationKey(body), [body]);
  const showSlides = deckOpen ?? draft?.source === key;
  async function download(format: "word" | "pdf") {
    if (working || !complete || !preview.current) return;
    setError("");
    wx.onAttempt();
    if (problem || preview.current.querySelector("[data-report-image-error]")) {
      setError(
        problem || "报告中有图片未关联到原图，请核对上传图片编号后重新生成。",
      );
      return;
    }
    setWorking(format);
    try {
      if (format === "pdf") await printReport(report.title, preview.current);
      else {
        const blob = await reportWordBlob(body, report.title, images);
        const filename =
          (report.title
            .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_")
            .slice(0, 96) || "报告") + ".docx";
        wx.onReady(blob, filename);
        const { saveFile } = await import("../utils/doc-io");
        await saveFile(blob, filename);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "导出失败，请重试。");
    } finally {
      setWorking(null);
    }
  }
  return (
    <>
      {report.note && <Markdown content={report.note} />}
      <article
        ref={preview}
        className={"markdown-body " + styles.paper}
        aria-label="报告预览"
      >
        {body.split("\n", 1)[0]?.replace(/^# /, "") !== report.title && (
          <h1>{report.title}</h1>
        )}
        <ReactMarkdown
          remarkPlugins={[remarkMath, remarkGfm]}
          rehypePlugins={[rehypeKatex]}
          components={{
            table: complete ? MarkdownTable : undefined,
            img: ({ src, alt }) => {
              const url = images.get(src ?? "");
              return url ? (
                <span className={styles.figure}>
                  <LocalPicture src={url} alt={alt || "上传图片"} />
                  {alt && <span>{alt}</span>}
                </span>
              ) : (
                <span data-report-image-error="true">
                  图片未关联 · {alt || src || "未知图片"}
                </span>
              );
            },
          }}
        >
          {printable}
        </ReactMarkdown>
      </article>
      {!streaming && (!report.complete || !body.trim() || problem) && (
        <p role="alert">{problem || "报告正文不完整，请重新生成后导出。"}</p>
      )}
      {complete && body.trim() && (
        <div className={styles.actions} aria-label="报告导出">
          <button
            type="button"
            disabled={!!working}
            onClick={() => void download("word")}
          >
            下载 Word (.docx)
          </button>
          <button
            type="button"
            disabled={!!working}
            onClick={() => void download("pdf")}
          >
            导出 PDF (.pdf)
          </button>
          <button
            type="button"
            disabled={!!problem}
            aria-expanded={showSlides}
            onClick={() => setDeckOpen(!showSlides)}
          >
            {showSlides
              ? "收起答辩 PPT"
              : draft?.source === key
              ? "查看答辩 PPT"
              : "排成答辩 PPT"}
          </button>
          {working && (
            <span role="status">
              {working === "pdf"
                ? "正在准备打印，可选择保存为 PDF…"
                : "正在生成 Word…"}
            </span>
          )}
        </div>
      )}
      {complete && body.trim() && !problem && showSlides && (
        <SlidesPreview
          key={key}
          content={body}
          title={report.title}
          uploads={images}
          convert
          draft={draft}
          onSave={onSave}
          onClose={() => setDeckOpen(false)}
        />
      )}
      {error && <p role="alert">{error}</p>}
      {wx.show && (
        <WeChatDownloadHint
          text={report.title + "\n\n" + body}
          file={wx.file}
        />
      )}
    </>
  );
}
