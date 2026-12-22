"use client";
import { useMemo, useRef, useState } from "react";
import { CampusDialog } from "./campus-dialog";
import { StudyIcon } from "./study-icon";
import { Excerpt } from "./search-excerpt";
import { MAX_QUOTE, passages } from "../utils/quoted-passage";
import styles from "./quote-picker.module.scss";

const PAGE = 40;
export default function QuotePicker({
  content,
  onPick,
  onClose,
}: {
  content: string;
  onPick: (text: string) => void;
  onClose: () => void;
}) {
  const parts = useMemo(() => passages(content), [content]);
  const [chosen, setChosen] = useState(
    () => new Set<number>(parts.length === 1 ? [0] : []),
  );
  const [query, setQuery] = useState("");
  const [selectedOnly, setSelectedOnly] = useState(false);
  const [limit, setLimit] = useState(PAGE);
  const list = useRef<HTMLDivElement>(null);
  const excerpt = Array.from(chosen)
    .sort((a, b) => a - b)
    .map((i) => parts[i])
    .join("\n\n");
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean).slice(0, 12);
  const filtered = parts
    .map((_, i) => i)
    .filter((i) =>
      selectedOnly
        ? chosen.has(i)
        : terms.every((term) => parts[i].toLowerCase().includes(term)),
    );
  const over = excerpt.length > MAX_QUOTE;
  function resetList() {
    setLimit(PAGE);
    list.current?.scrollTo({ top: 0 });
  }
  function toggle(index: number) {
    const next = new Set(chosen);
    if (next.has(index)) next.delete(index);
    else next.add(index);
    setChosen(next);
    if (!next.size) setSelectedOnly(false);
  }
  return (
    <CampusDialog title="选择要引用的段落" compact onClose={onClose}>
      <section className={styles.picker}>
        {parts.length > 1 && (
          <div className={styles.search}>
            <StudyIcon name="find" />
            <input
              type="search"
              maxLength={100}
              value={query}
              aria-label="搜索回复段落"
              placeholder="在这条回复中搜索"
              onChange={(e) => {
                resetList();
                setSelectedOnly(false);
                setQuery(e.target.value);
              }}
            />
            <button
              type="button"
              aria-pressed={selectedOnly}
              disabled={!chosen.size}
              onClick={() => {
                setSelectedOnly(!selectedOnly);
                setQuery("");
                resetList();
              }}
            >
              {selectedOnly ? "所有段落" : "只看已选"}
            </button>
          </div>
        )}
        <div
          ref={list}
          className={styles.list}
          role="group"
          aria-label="回复段落"
        >
          {filtered.slice(0, limit).map((i) => (
            <button
              type="button"
              className={styles.part}
              aria-pressed={chosen.has(i)}
              key={i}
              onClick={() => toggle(i)}
            >
              <span>{i + 1}</span>
              <span>
                <Excerpt text={parts[i]} term={query} />
              </span>
              <i aria-hidden="true">
                {chosen.has(i) && <StudyIcon name="check" />}
              </i>
            </button>
          ))}
          {filtered.length > limit && (
            <button
              type="button"
              className={styles.more}
              onClick={() => setLimit((n) => n + PAGE)}
            >
              显示更多段落
            </button>
          )}
          {!filtered.length && <p>没有匹配的段落，试试更短的关键词。</p>}
        </div>
        <footer>
          <div role="status">
            {over ? (
              <strong>已超过 {MAX_QUOTE} 字，请少选几段。</strong>
            ) : (
              <>
                <b>
                  已选 {chosen.size} 段
                  {excerpt && " · " + excerpt.length + " 字"}
                </b>
                <small>按原文顺序添加，确认后再发送。</small>
              </>
            )}
          </div>
          <button
            type="button"
            disabled={!chosen.size || over}
            onClick={() => onPick(excerpt)}
          >
            加入草稿
          </button>
        </footer>
      </section>
    </CampusDialog>
  );
}
