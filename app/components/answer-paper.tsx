"use client";
import { LocalPicture } from "./local-picture";
import { useMemo, useRef } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import { normalizeMarkdownMath } from "../utils/markdown-math";
import { baseDraft } from "../utils/report-draft";
import { canonicalFigures } from "../utils/report-figures";
import { downloadLabels, useReportDownload } from "./report-download";
import { CampusDialog } from "./campus-dialog";
import styles from "./report-reply.module.scss";

export default function AnswerPaper({
  source,
  images,
  onClose,
}: {
  source: string;
  images?: ReadonlyMap<string, string>;
  onClose: () => void;
}) {
  const paper = useRef<HTMLElement>(null);
  const draft = useMemo(() => {
    const body = canonicalFigures(source.trim());
    const title = /^#\s+([^\n]{1,180})\n/.exec(body)?.[1] ?? "学习笔记";
    return baseDraft({ title, body }, body);
  }, [source]);
  const { busy, feedback, download } = useReportDownload(
    { draft, images: images ?? new Map() },
    "",
    paper,
  );
  return (
    <CampusDialog title="本条回复 · PDF 预览" onClose={onClose}>
      <div className={styles.printActions}>
        <button
          type="button"
          disabled={!!busy}
          aria-label={downloadLabels.pdf}
          onClick={() => void download("pdf")}
        >
          下载 PDF
        </button>
        <button
          type="button"
          className={styles.printFallback}
          disabled={!!busy}
          onClick={() => void download("print")}
        >
          打印 / 存为 PDF
        </button>
        <small>直接下载 A4 文档，或用系统打印调整版式。</small>
      </div>
      {feedback}
      <article
        className={"markdown-body " + styles.paper}
        aria-label="回复打印内容"
        ref={paper}
      >
        <ReactMarkdown
          remarkPlugins={[remarkMath, remarkGfm]}
          rehypePlugins={[rehypeKatex]}
          components={{
            img: ({ src, alt }) => {
              const url = images?.get(src ?? "");
              return url ? (
                <LocalPicture src={url} alt={alt || "上传图片"} />
              ) : (
                <span data-report-image-error="true">
                  未找到可打印的本地图片 · {alt || "请保留原图"}
                </span>
              );
            },
          }}
        >
          {normalizeMarkdownMath(source)}
        </ReactMarkdown>
      </article>
    </CampusDialog>
  );
}
