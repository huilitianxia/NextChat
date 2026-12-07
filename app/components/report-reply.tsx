"use client";

import { useMemo, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkMath from "remark-math";
import remarkGfm from "remark-gfm";
import rehypeKatex from "rehype-katex";
import "katex/dist/katex.min.css";
import { Markdown } from "./markdown";
import { normalizeMarkdownMath } from "../utils/markdown-math";
import { printReport, reportWordBlob } from "../utils/report-export";
import { reportUploadMap } from "../utils/report-uploads";
import { renderedReportFigures } from "../utils/report-figures";
import { prepareReportBody, type ExportReport } from "../utils/report-protocol";
import type { ChatMessage } from "../store/chat";
import { useWeChatDownload, WeChatDownloadHint } from "./wechat-download";
import styles from "./report-reply.module.scss";

export default function ReportReply({
  report,
  messages,
  messageId,
  user,
  request,
  streaming,
}: {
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
  const wx = useWeChatDownload();
  const images = useMemo(
    () => reportUploadMap(messages, messageId),
    [messages, messageId],
  );
  const { body, problem } = useMemo(() => {
    let ids = (user?.uploadImageIds ?? []).map((id) => "upload://img_" + id);
    if (/(?:全部|所有).{0,10}(?:图|照片)/.test(request)) {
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
  }, [report, request, user, images, messages, messageId, streaming]);
  const printable = normalizeMarkdownMath(body);
  const complete = report.complete && !streaming;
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
            img: ({ src, alt }) => {
              const url = images.get(src ?? "");
              return url ? (
                <span className={styles.figure}>
                  <img src={url} alt={alt || "上传图片"} />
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
          {working && (
            <span role="status">
              {working === "pdf"
                ? "正在准备打印，可选择保存为 PDF…"
                : "正在生成 Word…"}
            </span>
          )}
        </div>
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
