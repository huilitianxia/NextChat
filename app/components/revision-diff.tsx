"use client";
import { useMemo, useState } from "react";
import {
  compareRevision,
  revisionPair,
  type DiffPart,
} from "../utils/diff-helper";
import type { DocumentChange } from "../utils/document-revision";
import styles from "./finale.module.scss";
import revisionStyles from "./document-revision.module.scss";
import { similarityMetrics } from "../utils/similarity-meter";
type MessageDiffProps = { prompt: string; answer: string };

function DiffLayout({
  split,
  setSplit,
}: {
  split: boolean;
  setSplit: (value: boolean) => void;
}) {
  return (
    <>
      <button
        type="button"
        aria-pressed={!split}
        onClick={() => setSplit(false)}
      >
        合并
      </button>
      <button type="button" aria-pressed={split} onClick={() => setSplit(true)}>
        左右对照
      </button>
      <small>红色删除 · 绿色新增</small>
    </>
  );
}

function DiffView({ parts, split }: { parts: DiffPart[]; split: boolean }) {
  const render = (value: DiffPart, i: number) =>
    value.added ? (
      <ins key={i}>{value.value}</ins>
    ) : value.removed ? (
      <del key={i}>{value.value}</del>
    ) : (
      <span key={i}>{value.value}</span>
    );
  return (
    <div
      className={`${styles.diff} ${split ? styles.split : ""}`}
      aria-label="修订差异"
    >
      {split ? (
        <>
          <div>
            <strong>原文</strong>
            <br />
            {parts.filter((p) => !p.added).map(render)}
          </div>
          <div>
            <strong>修订稿</strong>
            <br />
            {parts.filter((p) => !p.removed).map(render)}
          </div>
        </>
      ) : (
        parts.map(render)
      )}
    </div>
  );
}

type DocumentDiffProps = {
  changes: DocumentChange[];
  selected: ReadonlySet<number>;
  onToggle: (start: number) => void;
  locked: boolean;
};

function DocumentDiff({
  changes,
  selected,
  onToggle,
  locked,
}: DocumentDiffProps) {
  const [split, setSplit] = useState(false);
  // Compare only the verified replacement regions. Long untouched chapters do
  // not need a global diff or similarity score to preview an edit.
  const rows = useMemo(
    () =>
      changes.map((change) => {
        let parts: DiffPart[];
        try {
          parts = compareRevision(change.before, change.after);
        } catch {
          // Both literal excerpts are known even if a detailed diff exceeds its budget.
          parts = [
            { value: change.before, removed: true },
            { value: change.after, added: true },
          ];
        }
        return [
          { value: change.contextBefore },
          ...parts,
          { value: change.contextAfter },
        ];
      }),
    [changes],
  );
  return (
    <section data-export-hide aria-label="文档修改预览">
      <div className={styles.toolbar}>
        <strong>修改预览 · {changes.length} 处</strong>
        <DiffLayout split={split} setSplit={setSplit} />
      </div>
      {changes.map((change, i) => (
        <div key={change.start}>
          <label className={revisionStyles.choice}>
            <input
              type="checkbox"
              aria-label={`采纳第 ${i + 1} 处修改`}
              checked={selected.has(change.start)}
              disabled={locked}
              onChange={() => onToggle(change.start)}
            />
            采纳修改 {i + 1}
            {change.page ? ` · 第 ${change.page} 页` : ""}
            {change.normalized && <small>已核对排版差异</small>}
          </label>
          <DiffView parts={rows[i]} split={split} />
        </div>
      ))}
    </section>
  );
}

export default function RevisionDiff(
  props: MessageDiffProps | DocumentDiffProps,
) {
  if ("changes" in props) return <DocumentDiff {...props} />;
  return <MessageDiff {...props} />;
}

function MessageDiff({ prompt, answer }: MessageDiffProps) {
  const [open, setOpen] = useState(false),
    [split, setSplit] = useState(false),
    [n, setN] = useState(3);
  const result = useMemo(() => {
    if (!open) return null;
    try {
      const pair = revisionPair(prompt, answer);
      return {
        parts: compareRevision(pair.before, pair.after, pair.code),
        metrics: similarityMetrics(pair.before, pair.after, n),
        error: "",
      };
    } catch (e) {
      return { parts: [], metrics: null, error: (e as Error).message };
    }
  }, [open, prompt, answer, n]);
  if (!prompt.trim() || !answer.trim()) return null;
  return (
    <section data-export-hide>
      <div className={styles.toolbar}>
        <button aria-expanded={open} onClick={() => setOpen(!open)}>
          对照原文差异
        </button>
        {open && <DiffLayout split={split} setSplit={setSplit} />}
      </div>
      {open && result?.metrics && (
        <div className={styles.output} aria-label="本地重合度自检">
          <label>
            N-gram 大小{" "}
            <select value={n} onChange={(e) => setN(Number(e.target.value))}>
              {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
                <option key={i}>{i}</option>
              ))}
            </select>
          </label>
          <p>
            原文：{result.metrics.original.characters} 净字符 /{" "}
            {result.metrics.original.words} 词元 · 修订稿：
            {result.metrics.revised.characters} 净字符 /{" "}
            {result.metrics.revised.words} 词元
          </p>
          <strong>
            Jaccard 重合度：
            {result.metrics.similarity === null
              ? "无可比较文本"
              : result.metrics.similarity.toFixed(2) + "%"}
          </strong>
          <p>
            去除 Markdown、代码块和 LaTeX
            标记；字符数不含空白，中文逐字、英文按词计数。短于 N
            时按整段比较；词面重合不代表抄袭判定。
          </p>
        </div>
      )}
      {open &&
        result &&
        (result.error ? (
          <p role="alert" className={styles.error}>
            {result.error}
          </p>
        ) : (
          <DiffView parts={result.parts} split={split} />
        ))}
    </section>
  );
}
