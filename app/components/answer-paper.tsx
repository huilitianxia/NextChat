"use client";
import { LocalPicture } from "./local-picture";
import { useState, useRef } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import { normalizeMarkdownMath } from "../utils/markdown-math";
import { printReport } from "../utils/report-export";
import { studyName } from "../utils/study-export";
import { CampusDialog } from "./campus-dialog";
import { WeChatDownloadHint, useWeChatDownload } from "./wechat-download";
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
  const title = studyName(source);
  const paper = useRef<HTMLElement>(null);
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const wx = useWeChatDownload();
  async function save() {
    if (!paper.current || busy) return;
    setBusy(true);
    setError("");
    wx.onAttempt();
    try {
      await printReport(title, paper.current);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <CampusDialog title="本条回复 · PDF 预览" onClose={onClose}>
      <div className={styles.printActions}>
        <button type="button" disabled={busy} onClick={save}>
          {busy ? "正在整理排版…" : "打印 / 存为 PDF"}
        </button>
        <small>在系统打印窗口选择“另存为 PDF”</small>
      </div>
      {error && <p role="alert">{error}</p>}
      {wx.show && <WeChatDownloadHint text={source} />}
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
