"use client";

import { LocalPicture } from "./local-picture";
import { useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import type { DeckBinding, CampusDeck } from "../utils/deck-schema";
import ReactMarkdown from "react-markdown";
import remarkMath from "remark-math";
import remarkGfm from "remark-gfm";
import rehypeKatex from "rehype-katex";
import "katex/dist/katex.min.css";
import { Markdown } from "./markdown";
import MarkdownTable from "./markdown-table";
import { normalizeMarkdownMath } from "../utils/markdown-math";
import { reportImageScope } from "../utils/report-uploads";
import {
  canonicalFigures,
  renderedReportFigures,
} from "../utils/report-figures";
import { prepareReportBody, type ExportReport } from "../utils/report-protocol";
import {
  baseDraft,
  readReportDraft,
  type ReportDraft,
} from "../utils/report-draft";
import { matchedSlides, pictureIssue, slideKey } from "../utils/report-files";
import { downloadLabels, useReportDownload } from "./report-download";
import type { ChatMessage } from "../store/chat";
import { StudyIcon } from "./study-icon";
import styles from "./report-reply.module.scss";

const SlidesPreview = dynamic(() => import("./report-slides-preview"), {
  ssr: false,
});
const ReportWorkspace = dynamic(() => import("./report-workspace"), {
  ssr: false,
  loading: () => <p role="status">正在打开文件预览…</p>,
});

export default function ReportReply({
  draft,
  onSave,
  report,
  messages,
  messageId,
  user,
  request,
  streaming,
  sessionId,
  savedReport,
  onSaveReport,
  initialDeck,
}: DeckBinding & {
  report: ExportReport;
  messages: ChatMessage[];
  messageId: string;
  user?: ChatMessage;
  request: string;
  streaming?: boolean;
  sessionId: string;
  savedReport?: ReportDraft;
  onSaveReport: (value?: ReportDraft) => void;
  initialDeck?: CampusDeck;
}) {
  const preview = useRef<HTMLElement>(null);
  const [editing, setEditing] = useState(false);
  const [deckOpen, setDeckOpen] = useState<boolean>();
  const complete = report.complete && !streaming;
  const scope = useMemo(
    () => reportImageScope(messages, messageId, user?.id, request, report.body),
    [messages, messageId, user?.id, request, report.body],
  );
  const { images } = scope;
  const prepared = useMemo(
    () =>
      prepareReportBody(
        { ...report, complete },
        request,
        scope.ids,
        renderedReportFigures,
      ),
    [report, complete, request, scope],
  );
  const original = useMemo(
    () =>
      baseDraft(
        { title: report.title, body: prepared.body },
        complete ? canonicalFigures(prepared.body) : prepared.body,
      ),
    [report.title, prepared.body, complete],
  );
  const saved = useMemo(() => readReportDraft(savedReport), [savedReport]);
  const current =
    complete && saved?.source === original.source ? saved : original;
  const { body, title } = current;
  const slides = useMemo(
    () =>
      matchedSlides(current, draft) ??
      (initialDeck &&
      current === original &&
      !prepared.problem &&
      renderedReportFigures(body).every((id) =>
        initialDeck.slides.some((s) => s.image === id),
      )
        ? {
            source: slideKey(current),
            theme: "academic" as const,
            deck: initialDeck,
          }
        : undefined),
    [draft, current, initialDeck, original, body, prepared.problem],
  );
  const problem =
    prepared.problem || (complete ? pictureIssue(current, images) : "");
  const source = { draft: current, images, slides };
  const { busy, download, feedback } = useReportDownload(
    source,
    problem,
    preview,
  );
  const printable = normalizeMarkdownMath(body);
  const ready = complete && !!body.trim();
  const showSlides = deckOpen ?? !!(draft && slides);
  const figures = complete ? renderedReportFigures(body).length : 0;
  return (
    <>
      {report.note && <Markdown content={report.note} />}
      {ready && (
        <div className={styles.intro}>
          <span className={styles.fileIcon}>
            <StudyIcon name="document" />
          </span>
          <div>
            <strong>{current === saved ? "已保存修改" : "报告已生成"}</strong>
            <small>
              {problem
                ? "请核对配图"
                : (figures
                    ? figures +
                      " 张图" +
                      (scope.inherited ? " · 含上轮图片" : "")
                    : "可逐页校对") + " · 4 种格式"}
            </small>
          </div>
          <button
            type="button"
            disabled={!!problem || !!busy}
            onClick={() => setEditing(true)}
            aria-label="预览与修改"
          >
            <StudyIcon name="expand" />
            预览与修改
          </button>
        </div>
      )}
      <article
        ref={preview}
        className={"markdown-body " + styles.paper}
        aria-label="报告预览"
      >
        <ReactMarkdown
          remarkPlugins={[remarkMath, remarkGfm]}
          rehypePlugins={[rehypeKatex]}
          components={{ p: "h1", img: () => null }}
        >
          {normalizeMarkdownMath(title)}
        </ReactMarkdown>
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
      {ready && (
        <>
          <div className={styles.delivery} aria-label="报告导出">
            <div className={styles.deliverHead}>
              <button
                type="button"
                disabled={!!problem || !!busy}
                onClick={() => setEditing(true)}
              >
                <StudyIcon name="expand" />
                逐页预览与修改
              </button>
              <button
                type="button"
                aria-label={downloadLabels.zip}
                disabled={!!busy}
                onClick={() => void download("zip")}
              >
                打包下载 ZIP
              </button>
            </div>
            <div className={styles.formatGrid}>
              {(["docx", "pdf", "xlsx", "pptx"] as const).map((kind, i) => (
                <button
                  type="button"
                  key={kind}
                  data-file={kind}
                  aria-label={downloadLabels[kind]}
                  disabled={!!busy}
                  onClick={() => void download(kind)}
                >
                  <b aria-hidden="true">{["W", "P", "X", "P"][i]}</b>
                  <span>{["Word", "PDF", "Excel", "PPT"][i]}</span>
                  <svg aria-hidden="true" viewBox="0 0 20 20">
                    <path d="M10 2v10m-4-4 4 4 4-4M3 13v3.5h14V13" />
                  </svg>
                </button>
              ))}
            </div>
            <div className={styles.secondary}>
              <button
                type="button"
                disabled={!!problem || !!busy}
                aria-expanded={showSlides}
                onClick={() => setDeckOpen(!showSlides)}
              >
                {showSlides
                  ? "收起答辩 PPT"
                  : slides
                  ? "查看答辩 PPT"
                  : "排成答辩 PPT"}
              </button>
              <button
                type="button"
                aria-label="导出 PDF (.pdf)"
                title="打印或另存为 PDF"
                disabled={!!busy}
                onClick={() => void download("print")}
              >
                打印 / 另存
              </button>
            </div>
            {feedback}
          </div>
          {!problem && showSlides && (
            <SlidesPreview
              key={slideKey(current)}
              draft={current}
              images={images}
              slides={slides}
              onSave={onSave}
              onClose={() => setDeckOpen(false)}
            />
          )}
          {editing && (
            <ReportWorkspace
              key={original.source}
              original={original}
              initial={source}
              sessionId={sessionId}
              onClose={() => setEditing(false)}
              onSave={(next, deck) => {
                onSaveReport(
                  JSON.stringify(next) === JSON.stringify(original)
                    ? undefined
                    : next,
                );
                if (deck !== slides) onSave?.(deck);
                setDeckOpen(false);
                setEditing(false);
              }}
            />
          )}
        </>
      )}
    </>
  );
}
