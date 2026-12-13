"use client";
import { useEffect, useRef, useState } from "react";
import { useWeChatDownload, WeChatDownloadHint } from "./wechat-download";
import { currentIdentity } from "../utils/identity-storage";
import { printReport } from "../utils/report-export";
import {
  makeReportFile,
  type DownloadFormat,
  type ReportFiles,
} from "../utils/report-files";
import { saveFile } from "../utils/doc-io";

export const downloadLabels = {
  docx: "下载 Word (.docx)",
  pdf: "下载 PDF (.pdf)",
  xlsx: "下载 Excel (.xlsx)",
  pptx: "下载 PPT (.pptx)",
  zip: "打包下载 (.zip)",
};

export function useReportDownload(
  source: ReportFiles,
  problem = "",
  article?: React.RefObject<HTMLElement>,
) {
  const wx = useWeChatDownload(),
    [error, setError] = useState(""),
    [busy, setBusy] = useState("");
  const request = useRef<symbol>();
  const { draft } = source;
  const breakKey = draft.breaks.join(",");
  useEffect(() => {
    request.current = undefined;
    setBusy("");
    setError("");
    wx.reset();
    return () => {
      request.current = undefined;
    };
    // A new revision must never retain a download link to an old file.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    draft.title,
    draft.body,
    draft.spacing,
    draft.targetPages,
    draft.statistics,
    breakKey,
    source.slides?.deck,
    source.slides?.theme,
  ]);
  async function download(type: DownloadFormat | "print") {
    if (request.current) return;
    setError("");
    wx.onAttempt();
    if (
      problem ||
      article?.current?.querySelector("[data-report-image-error]")
    ) {
      setError(problem || "图片未关联，请先核对原图。");
      return;
    }
    const token = Symbol(),
      owner = currentIdentity();
    request.current = token;
    const active = () =>
      request.current === token && currentIdentity() === owner;
    try {
      if (type === "print" && article?.current) {
        setBusy("正在准备打印…");
        await printReport(draft.title, article.current);
        return;
      }
      if (type === "print") return;
      setBusy("正在生成文件…");
      const { blob, name } = await makeReportFile(source, type, (label) => {
        if (!active()) throw new Error("已停止生成。");
        setBusy("正在生成 " + label + "…");
      });
      if (!active()) return;
      wx.onReady(blob, name);
      await saveFile(blob, name);
    } catch (e) {
      if (active())
        setError(e instanceof Error ? e.message : "文件导出失败，请重试。");
    } finally {
      if (active()) {
        request.current = undefined;
        setBusy("");
      }
    }
  }
  return {
    download,
    busy,
    feedback: (
      <>
        {busy && <span role="status">{busy}</span>}
        {error && <p role="alert">{error}</p>}
        {wx.show && (
          <WeChatDownloadHint
            text={draft.title + "\n\n" + draft.body}
            file={wx.file}
          />
        )}
      </>
    ),
    hasFeedback: !!(busy || error || wx.show),
  };
}
