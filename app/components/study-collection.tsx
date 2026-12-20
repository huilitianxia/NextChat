"use client";
import { useMemo, useState, useEffect, useRef } from "react";
import { useChatStore } from "../store";
import {
  findMessages,
  findWork,
  KINDS,
  savedWork,
  type CollectedItem,
  type StudyKind,
} from "../utils/study-collection";
import { CampusDialog } from "./campus-dialog";
import { StudioSymbol } from "./studio-symbol";
import { StudyIcon } from "./study-icon";
import styles from "./collection.module.scss";

export default function StudyCollection({
  onClose,
  onOpen,
  unsent,
  fullText = false,
}: {
  fullText?: boolean;
  onClose: () => void;
  onOpen: (item: CollectedItem) => void;
  unsent: boolean;
}) {
  const sessions = useChatStore((s) => s.sessions);
  const current = useChatStore((s) => s.sessions[s.currentSessionIndex]?.id);

  const [filter, setFilter] = useState<StudyKind | "全部">(
      fullText ? "全文" : "全部",
    ),
    [query, setQuery] = useState(""),
    [wrong, setWrong] = useState(false);
  const [count, setCount] = useState(24);
  const search = filter === "全文";
  const [term, setTerm] = useState("");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!fullText) return;
    const f = window.setTimeout(
      () => input.current?.focus({ preventScroll: true }),
      100,
    );
    return () => window.clearTimeout(f);
  }, [fullText]);
  useEffect(() => {
    if (!search || !query.trim()) {
      setTerm("");
      return;
    }
    const timer = window.setTimeout(() => setTerm(query), 140);
    return () => window.clearTimeout(timer);
  }, [query, search]);
  const items = useMemo(
    () => (search ? [] : savedWork(sessions)),
    [sessions, search],
  );
  const searchQuery = search ? term : query;
  const matches = useMemo(
    () =>
      search
        ? findMessages(sessions, searchQuery, count)
        : findWork(items, filter, searchQuery, wrong),
    [sessions, search, items, filter, searchQuery, count, wrong],
  );
  return (
    <CampusDialog title={search ? "搜索对话" : "学习成果"} onClose={onClose}>
      <div className={styles.collection}>
        <p>从当前身份在这台设备上的对话里查找，点开回到原消息。</p>
        <input
          ref={input}
          type="search"
          aria-label={search ? "搜索全部对话" : "查找学习成果"}
          placeholder={
            search ? "搜索提问、回答、文件正文" : "搜索标题、文件名或对话"
          }
          maxLength={100}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setCount(24);
          }}
        />
        <div className={styles.filter} role="group" aria-label="成果分类">
          {(["全部", "全文", ...KINDS] as const).map((kind) => (
            <button
              type="button"
              key={kind}
              aria-pressed={filter === kind}
              onClick={() => {
                setCount(24);
                setFilter(kind);
                setWrong(false);
              }}
            >
              {kind}
            </button>
          ))}
        </div>
        <div className={styles.count}>
          <span aria-live="polite">
            {search && term !== query && query.trim()
              ? "查找中…"
              : search && matches.length > count
              ? count + "+ 条"
              : matches.length + (search ? " 条" : " 项")}
          </span>
          {(filter === "全部" || filter === "自测") &&
            items.some((x) => x.wrong) && (
              <button
                type="button"
                aria-pressed={wrong}
                onClick={() => setWrong(!wrong)}
              >
                {wrong ? "查看全部" : "只看有错题的自测"}
              </button>
            )}
        </div>
        {unsent && (
          <p role="status">输入框还有待发送的附件，处理完就能打开其他会话。</p>
        )}
        {!matches.length ? (
          <section className={styles.empty}>
            <StudioSymbol kind="files" />
            <h3>
              {search
                ? "没有匹配的消息"
                : items.length
                ? "还没找到匹配的记录"
                : "尚未收集到学习成果"}
            </h3>
            <p>
              {search || items.length
                ? "换一个关键词，或查看全部分类。"
                : "试着让模型做一份演示稿，或上传一份课件。之后就能从这里找到它。"}
            </p>
          </section>
        ) : (
          <div className={styles.list}>
            {matches.slice(0, count).map((item) => (
              <button
                type="button"
                key={item.sessionId + "." + item.messageId + "." + item.kind}
                disabled={
                  (unsent && item.sessionId !== current) ||
                  !!(search && query.trim() && term !== query)
                }
                onClick={() => onOpen(item)}
              >
                <span className={styles.pictogram} data-kind={item.kind}>
                  <StudyIcon
                    name={
                      item.kind === "全文"
                        ? "find"
                        : item.kind === "自测"
                        ? "notebook"
                        : item.kind === "图片"
                        ? "art"
                        : item.kind === "演示稿"
                        ? "slides"
                        : item.kind === "图表"
                        ? "tools"
                        : item.kind === "资料"
                        ? "attach"
                        : "document"
                    }
                  />
                </span>
                <span className={styles.detail}>
                  <small>
                    {search ? "对话" : item.kind}　{item.date.split(" ")[0]}
                  </small>
                  <strong>
                    {search ? (
                      <Excerpt text={item.title} term={term} />
                    ) : (
                      item.title
                    )}
                  </strong>
                  <span>
                    {search ? (
                      <Excerpt text={item.detail} term={term} />
                    ) : (
                      item.detail
                    )}
                  </span>
                </span>
                <span aria-hidden="true" className={styles.arrow}>
                  ›
                </span>
              </button>
            ))}
          </div>
        )}
        {matches.length > count && (
          <button
            className={styles.next}
            onClick={() => setCount((n) => n + 24)}
          >
            再显示 24 项
          </button>
        )}
      </div>
    </CampusDialog>
  );
}
function Excerpt({ text, term }: { text: string; term: string }) {
  const keys = term.trim().split(/\s+/).filter(Boolean).slice(0, 12);
  if (!keys.length) return <>{text}</>;
  const pattern = new RegExp(
    "(" +
      keys.map((s) => s.replace(/[.*+?^{}$()|[\]\\]/g, "\\$&")).join("|") +
      ")",
    "gi",
  );
  return (
    <>
      {text
        .split(pattern)
        .map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : part))}
    </>
  );
}
