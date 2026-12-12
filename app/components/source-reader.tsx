"use client";
import { LocalPicture } from "./local-picture";
import { useEffect, useMemo, useRef, useState } from "react";
import { currentIdentity } from "../utils/identity-storage";
import type { TextAttachment } from "../utils/attachments";
import { saveFile } from "../utils/doc-io";
import { studyPrompt } from "../utils/study-prompt";
import { CampusDialog } from "./campus-dialog";
import { useWeChatDownload, WeChatDownloadHint } from "./wechat-download";
import styles from "./studio.module.scss";

export default function SourceReader({
  file,
  onClose,
  onPrompt,
  onDeck,
}: {
  file: TextAttachment;
  onClose: () => void;
  onPrompt: (prompt: string) => void;
  onDeck: () => void;
}) {
  const [query, setQuery] = useState(""),
    [index, setIndex] = useState(0),
    [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [owner] = useState(currentIdentity);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const wx = useWeChatDownload();
  const frame = useRef<HTMLDivElement>(null);
  const value = file.text;
  const notebook = /\.ipynb$/i.test(file.name);
  const captions = /\.(srt|vtt)$/i.test(file.name);
  const parts = useMemo(() => {
    const q = query.trim();
    if (!q) return [value];
    return value.split(
      new RegExp("(" + q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + ")", "gi"),
    );
  }, [query, value]);
  const count = (parts.length - 1) / 2;
  function locate(position: number) {
    if (!count) return;
    const next = (position + count) % count;
    setIndex(next);
  }
  useEffect(() => {
    const frameNode = frame.current;
    const hit = frameNode?.querySelector<HTMLElement>(
      'mark[data-active="true"]',
    );
    if (frameNode && hit)
      frameNode.scrollTop = hit.offsetTop - frameNode.clientHeight / 3;
  }, [index, query]);
  async function save(word = false) {
    if (saving) return;
    setSaving(true);
    setError("");
    wx.onAttempt();
    try {
      const blob = word
        ? await (
            await import("../utils/doc-io")
          ).wordBlob(value, file.name + " · 文字版")
        : new Blob(["\uFEFF", value], {
            type: "text/plain;charset=utf-8",
          });
      if (!mounted.current || owner !== currentIdentity()) return;
      const fileName =
        file.name.replace(/\.[^.]+$/, "").slice(0, 92) +
        (word ? "-重新排版.docx" : "-已选原文.txt");
      wx.onReady(blob, fileName);
      await saveFile(blob, fileName);
    } catch {
      setError("文本未能保存，仍可选中上方原文复制。");
    } finally {
      setSaving(false);
    }
  }
  return (
    <CampusDialog title="已选内容预览" onClose={onClose}>
      <div className={styles.reader}>
        <div>
          <h3>{file.name}</h3>
          <p className={styles.note}>
            {file.pageCount ? file.pageCount + " 页 · " : ""}
            {Array.from(value).length.toLocaleString()} 字符
            {file.imageUrls?.length
              ? " · " + file.imageUrls.length + " 张图片"
              : ""}{" "}
            · 仅在本机查看
          </p>
          {file.notice && <p className={styles.note}>{file.notice}</p>}
        </div>
        <div className={styles.find}>
          <input
            aria-label="在已选内容中查找"
            type="search"
            placeholder="查找词语或页码"
            value={query}
            maxLength={80}
            onChange={(e) => {
              setQuery(e.target.value);
              setIndex(0);
              if (frame.current) frame.current.scrollTop = 0;
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.nativeEvent.isComposing)
                locate(index + (e.shiftKey ? -1 : 1));
            }}
          />
          {query.trim() && (
            <>
              <span aria-live="polite">
                {count ? index + 1 + " / " + count : "无匹配"}
              </span>
              <button
                disabled={!count}
                onClick={() => locate(index - 1)}
                aria-label="上一处"
              >
                ↑
              </button>
              <button
                disabled={!count}
                onClick={() => locate(index + 1)}
                aria-label="下一处"
              >
                ↓
              </button>
            </>
          )}
        </div>
        <div
          className={styles.excerpt}
          tabIndex={0}
          ref={frame}
          aria-label="即将发送的文件内容"
        >
          {count > 250 ? (
            <>
              {parts.slice(0, index * 2 + 1).join("")}
              <mark data-active="true">{parts[index * 2 + 1]}</mark>
              {parts.slice(index * 2 + 2).join("")}
            </>
          ) : (
            parts.map((part, i) =>
              i % 2 ? (
                <mark data-active={(i - 1) / 2 === index} key={i}>
                  {part}
                </mark>
              ) : (
                part
              ),
            )
          )}
          {file.imageUrls?.map((src, i) => (
            <LocalPicture
              key={i}
              alt={"已选图片 " + (i + 1)}
              loading="lazy"
              src={src}
            />
          ))}
        </div>
        <div className={styles.footer}>
          <button type="button" disabled={saving} onClick={() => save(true)}>
            文字版 Word
          </button>
          <button type="button" disabled={saving} onClick={() => save()}>
            存为 TXT
          </button>
          <button type="button" onClick={onDeck}>
            做 PPT
          </button>
          <button
            type="button"
            onClick={() => onPrompt(studyPrompt(file.name))}
          >
            考点自测
          </button>
          <button
            className={styles.primary}
            type="button"
            onClick={() =>
              onPrompt(
                notebook
                  ? "请按单元编号阅读《" +
                      file.name +
                      "》。梳理输入、处理和输出，检查未定义变量、执行顺序和数据形状。只根据给出的源码与错误类型定位问题，没运行过的结果不要编造。"
                  : captions
                  ? "请把《" +
                    file.name +
                    "》整理成课后复习提纲。每个主题给出真实起止时间、一个关键概念和一道自测题，不要补写字幕没提到的知识点。"
                  : "请精读《" +
                    file.name +
                    "》的所选部分，先给 3 条核心结论，再按主题梳理依据、易错点与例题。只引用实际提供的页码，缺失之处说明不确定。",
              )
            }
          >
            {notebook ? "按单元排错" : captions ? "整理时间轴" : "整理重点"}
          </button>
        </div>
        <p className={styles.note}>
          {saving
            ? "正在整理所选文字…"
            : "Word 和 TXT 仅保存当前选中的文本，不保留原始图片、版式或未选页面。"}
        </p>
        {error && (
          <p role="alert" className={styles.error}>
            {error}
          </p>
        )}
        {wx.show && <WeChatDownloadHint text={value} file={wx.file} />}
      </div>
    </CampusDialog>
  );
}
