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
  type SearchVisit,
  type MessageFilters,
} from "../utils/study-collection";
import { CampusDialog } from "./campus-dialog";
import { StudioSymbol } from "./studio-symbol";
import { StudyIcon } from "./study-icon";
import { Excerpt } from "./search-excerpt";
import styles from "./collection.module.scss";

const icons = {
  全文: "find",
  自测: "notebook",
  图片: "art",
  演示稿: "slides",
  图表: "tools",
  资料: "attach",
  报告: "document",
} as const;
const scopeNames = { all: "全部对话", current: "当前对话", pinned: "已置顶" };
const sourceNames = {
  any: "全部内容",
  user: "仅提问",
  assistant: "仅回复",
  files: "含附件",
};

export default function StudyCollection({
  onClose,
  onOpen,
  uploading,
  fullText = false,
  initialQuery = "",
  resume,
}: {
  fullText?: boolean;
  initialQuery?: string;
  resume?: SearchVisit;
  onClose: () => void;
  onOpen: (item: CollectedItem, visit?: SearchVisit) => void;
  uploading: boolean;
}) {
  const sessions = useChatStore((s) => s.sessions);
  const current = useChatStore((s) => s.sessions[s.currentSessionIndex]?.id);
  const [filter, setFilter] = useState<StudyKind | "全部">(
    fullText ? "全文" : "全部",
  );
  const [query, setQuery] = useState(resume?.query ?? initialQuery);
  const [term, setTerm] = useState(query);
  const [wrong, setWrong] = useState(false);
  const [count, setCount] = useState(resume?.count ?? 24);
  const [scope, setScope] = useState<MessageFilters["scope"]>(
    resume?.scope ?? "all",
  );
  const [source, setSource] = useState<MessageFilters["source"]>(
    resume?.source ?? "any",
  );
  const [anchor, setAnchor] = useState(resume?.positions[resume.cursor]);
  const search = filter === "全文";
  const input = useRef<HTMLInputElement>(null);
  const results = useRef<HTMLDivElement>(null);
  const pending = search && !!query.trim() && query !== term;
  const searchQuery = search && query.trim() ? term : query;
  useEffect(() => {
    if (!pending) return;
    const timer = window.setTimeout(() => setTerm(query), 140);
    return () => window.clearTimeout(timer);
  }, [pending, query]);
  const items = useMemo(
    () => (search ? [] : savedWork(sessions)),
    [sessions, search],
  );
  const matches = useMemo(
    () =>
      search
        ? findMessages(sessions, searchQuery, count, {
            scope,
            source,
            currentId: current,
          })
        : findWork(items, filter, searchQuery, wrong),
    [
      sessions,
      search,
      items,
      filter,
      searchQuery,
      count,
      wrong,
      source,
      scope,
      current,
    ],
  );
  const page = matches.slice(0, count);
  const filtered = scope !== "all" || source !== "any";
  function resetPage() {
    setCount(24);
    setAnchor(undefined);
    if (results.current) results.current.scrollTop = 0;
  }
  function changeView(kind: StudyKind | "全部") {
    setFilter(kind);
    setWrong(false);
    setTerm(query);
    resetPage();
    if (kind === "全文") input.current?.focus({ preventScroll: true });
  }
  function visit(item: CollectedItem, cursor: number) {
    if (pending || (uploading && item.sessionId !== current)) return;
    onOpen(
      item,
      search && (query.trim() || filtered)
        ? {
            query,
            count,
            scope,
            source,
            cursor,
            hasMore: matches.length > count,
            positions: page.map(({ sessionId, messageId, kind }) => ({
              sessionId,
              messageId,
              kind,
            })),
          }
        : undefined,
    );
  }
  const totalLabel = pending
    ? "查找中…"
    : search && matches.length > count
    ? count + "+ 条"
    : matches.length + (search ? " 条" : " 项");
  return (
    <CampusDialog title={search ? "搜索对话" : "学习成果"} onClose={onClose}>
      <div className={styles.collection} data-search={search || undefined}>
        {!search && <p>从本机当前身份的对话中查找，点开可回到原消息。</p>}
        <div className={styles.queryRow}>
          <input
            ref={input}
            type="search"
            autoComplete="off"
            data-initial-focus={(search && !anchor) || undefined}
            aria-label={search ? "搜索全部对话" : "查找学习成果"}
            placeholder={
              search ? "搜标题、提问、回复或文件…" : "搜索标题、文件名或对话"
            }
            enterKeyHint="search"
            maxLength={100}
            value={query}
            onChange={(e) => {
              setQuery(e.currentTarget.value);
              resetPage();
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing || e.keyCode === 229) return;
              if (e.key === "Enter") {
                e.preventDefault();
                setTerm(query);
                input.current?.blur();
              } else if (e.key === "ArrowDown" && !pending) {
                e.preventDefault();
                results.current
                  ?.querySelector<HTMLButtonElement>("button:enabled")
                  ?.focus();
              }
            }}
          />
          {search && (
            <button
              type="button"
              className={styles.toShelf}
              onClick={() => changeView("全部")}
              aria-label="打开学习成果"
              title="打开学习成果"
            >
              <StudyIcon name="library" />
              <span>学习成果</span>
            </button>
          )}
        </div>
        {search ? (
          <div className={styles.facets}>
            <select
              aria-label="搜索范围"
              value={scope}
              onChange={(e) => {
                setScope(e.target.value as MessageFilters["scope"]);
                resetPage();
              }}
            >
              {Object.entries(scopeNames).map(([key, label]) => (
                <option value={key} key={key}>
                  {label}
                </option>
              ))}
            </select>
            <select
              aria-label="消息类型"
              value={source}
              onChange={(e) => {
                setSource(e.target.value as MessageFilters["source"]);
                resetPage();
              }}
            >
              {Object.entries(sourceNames).map(([key, label]) => (
                <option value={key} key={key}>
                  {label}
                </option>
              ))}
            </select>
            <span aria-live="polite">{totalLabel}</span>
          </div>
        ) : (
          <>
            <div className={styles.filter} role="group" aria-label="成果分类">
              {(["全部", "全文", ...KINDS] as const).map((kind) => (
                <button
                  type="button"
                  key={kind}
                  aria-pressed={filter === kind}
                  onClick={() => changeView(kind)}
                >
                  {kind}
                </button>
              ))}
            </div>
            <div className={styles.count}>
              <span aria-live="polite">{totalLabel}</span>
              {(filter === "全部" || filter === "自测") &&
                items.some((x) => x.wrong) && (
                  <button
                    type="button"
                    aria-pressed={wrong}
                    onClick={() => {
                      setWrong(!wrong);
                      resetPage();
                    }}
                  >
                    {wrong ? "查看全部" : "只看有错题的自测"}
                  </button>
                )}
            </div>
          </>
        )}
        {uploading && (
          <p role="status">正在处理附件，完成后可以打开其他对话。</p>
        )}
        <div className={styles.results} ref={results} aria-busy={pending}>
          {!matches.length ? (
            <section className={styles.empty}>
              <StudioSymbol kind="files" />
              <h3>
                {pending
                  ? "查找中…"
                  : search
                  ? "没有匹配的消息"
                  : items.length
                  ? "还没找到匹配的记录"
                  : "尚未收集到学习成果"}
              </h3>
              {search && filtered ? (
                <button
                  type="button"
                  className={styles.next}
                  onClick={() => {
                    setScope("all");
                    setSource("any");
                    resetPage();
                  }}
                >
                  在全部对话中查找
                </button>
              ) : (
                <p>
                  {search || items.length
                    ? "换一个关键词，或查看全部分类。"
                    : "试着让模型做一份演示稿，或上传一份课件。之后就能从这里找到它。"}
                </p>
              )}
            </section>
          ) : (
            <div className={styles.list}>
              {page.map((item, i) => {
                const restore =
                  anchor?.sessionId === item.sessionId &&
                  anchor.messageId === item.messageId;
                return (
                  <button
                    type="button"
                    key={
                      item.sessionId + "." + item.messageId + "." + item.kind
                    }
                    data-initial-focus={restore || undefined}
                    onFocus={
                      restore
                        ? (e) =>
                            e.currentTarget.scrollIntoView({ block: "nearest" })
                        : undefined
                    }
                    disabled={
                      (uploading && item.sessionId !== current) || pending
                    }
                    onClick={() => visit(item, i)}
                  >
                    <span className={styles.pictogram} data-kind={item.kind}>
                      <StudyIcon name={icons[item.kind]} />
                    </span>
                    <span className={styles.detail}>
                      <small>
                        {search
                          ? item.sessionId === current
                            ? "当前对话"
                            : "对话"
                          : item.kind}
                        　{item.date.split(" ")[0]}
                      </small>
                      <strong>
                        <Excerpt text={item.title} term={searchQuery} />
                      </strong>
                      <span>
                        <Excerpt text={item.detail} term={searchQuery} />
                      </span>
                    </span>
                    <span aria-hidden="true" className={styles.arrow}>
                      ›
                    </span>
                  </button>
                );
              })}
            </div>
          )}
          {matches.length > count && (
            <button
              type="button"
              className={styles.next}
              disabled={pending}
              onClick={() => setCount((n) => n + 24)}
            >
              再显示 24 项
            </button>
          )}
        </div>
      </div>
    </CampusDialog>
  );
}
