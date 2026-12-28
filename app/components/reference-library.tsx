"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { CampusDialog } from "./campus-dialog";
import { WholeCourseButton } from "./whole-course";
import { StudyIcon } from "./study-icon";
import { Excerpt } from "./search-excerpt";
import { currentIdentity, identityChanging } from "../utils/identity-storage";
import { ScannedPdfError } from "../utils/attachments";
import type { SourceChunk } from "../utils/campus-types";
import {
  addReferenceDocument,
  listReferenceDocuments,
  removeReferenceDocument,
  searchReferenceDocuments,
  ReferenceDocument,
} from "../utils/local-rag";
import styles from "./campus.module.scss";
import library from "./reference-library.module.scss";
function errorText(error: unknown) {
  return (
    (error instanceof Error && error.message) ||
    "资料暂时无法读写，请检查本机存储并重试。"
  );
}
export default function ReferenceLibrary({
  sessionId,
  onClose,
  onQuote,
}: {
  sessionId: string;
  onClose: () => void;
  onQuote: (source: SourceChunk) => void;
}) {
  const owner = useRef(currentIdentity()).current;
  const mounted = useRef(false);
  const loading = useRef(false);
  const [docs, setDocs] = useState<ReferenceDocument[]>([]),
    [busy, setBusy] = useState(false),
    [query, setQuery] = useState(""),
    [count, setCount] = useState(6),
    [failedFiles, setFailedFiles] = useState<File[]>([]),
    [error, setError] = useState("");
  const found = useMemo(
    () => searchReferenceDocuments(docs, query, count),
    [docs, query, count],
  );
  function active() {
    return (
      mounted.current && owner === currentIdentity() && !identityChanging()
    );
  }
  useEffect(() => {
    mounted.current = true;
    let initial = true;
    listReferenceDocuments(sessionId)
      .then((docs) => {
        if (
          initial &&
          mounted.current &&
          !loading.current &&
          owner === currentIdentity()
        )
          setDocs(docs);
      })
      .catch((e) => {
        if (initial && mounted.current) setError(errorText(e));
      });
    return () => {
      initial = false;
      mounted.current = false;
    };
  }, [sessionId, owner]);
  async function add(files: File[]) {
    if (!files.length || loading.current || !active()) return;
    loading.current = true;
    setBusy(true);
    setError("");
    setFailedFiles([]);
    setQuery("");
    const failures: string[] = [];
    const readable: File[] = [];
    for (const file of files) {
      if (!active()) return;
      try {
        await addReferenceDocument(sessionId, file);
      } catch (e) {
        const message =
          e instanceof ScannedPdfError
            ? "未找到足够的可检索文字。可在课件研读中识别扫描页。"
            : errorText(e);
        failures.push(`${file.name}：${message}`);
        if (
          /\.(?:pdf|pptx)$/i.test(file.name) &&
          (e instanceof ScannedPdfError || /100 页|60,000|25 MB/.test(message))
        )
          readable.push(file);
      }
    }
    if (!active()) return;
    try {
      const next = await listReferenceDocuments(sessionId);
      if (active()) setDocs(next);
    } catch (e) {
      failures.push(errorText(e));
    }
    if (!active()) return;
    setError(failures.join("\n"));
    setFailedFiles(readable);
    loading.current = false;
    setBusy(false);
  }
  return (
    <CampusDialog title="本会话资料库" onClose={onClose}>
      <p className={styles.muted}>
        在本机搜索不会发送资料。提问时，最多 4 段相关原文会随问题发给模型。
      </p>
      <label
        className={library.upload}
        aria-busy={busy}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          void add([...e.dataTransfer.files]);
        }}
      >
        <StudyIcon name="attach" />
        <strong>添加资料</strong>
        <span>也可拖入文件</span>
        <b>{docs.length} / 10</b>
        <input
          type="file"
          multiple
          disabled={busy}
          accept=".pdf,.pptx,.docx,.doc,.xlsx,.xls,.csv,.txt,.md,.dwg,.dxf"
          aria-label="添加资料库文件"
          onChange={(e) => {
            void add([...(e.target.files ?? [])]);
            e.target.value = "";
          }}
        />
      </label>
      <p className={styles.muted}>
        PDF、PPTX、Word、Excel、CSV、文本和 DXF / DWG 摘要。每份最多 25 MB、6
        万字符，PDF 最多 100 页。
      </p>
      {busy && <p role="status">正在本地解析与索引…</p>}
      {error && (
        <p
          role="alert"
          className={styles.error}
          style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}
        >
          {error}
        </p>
      )}
      {failedFiles.map((file, i) => (
        <div key={i} className={library.fallback}>
          {failedFiles.length > 1 && <strong>{file.name}</strong>}
          <WholeCourseButton file={file} onTransfer={onClose} library />
        </div>
      ))}
      {!!docs.length && (
        <section className={library.lookup} aria-label="资料库全文检索">
          <label className={styles.field}>
            查找原文
            <input
              type="search"
              aria-label="搜索本会话资料"
              maxLength={120}
              placeholder="输入词句、文件名或页码"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setCount(6);
              }}
            />
          </label>
          {query.trim() && (
            <>
              <p className={styles.muted} role="status">
                {found.length
                  ? "找到 " +
                    Math.min(count, found.length) +
                    (found.length > count ? "+" : "") +
                    " 个片段，点开查看原文。"
                  : "没有找到匹配内容，试试更短的词或文件名。"}
              </p>
              {found.slice(0, count).map(({ source, excerpt }) => (
                <details
                  key={source.id}
                  onToggle={(event) => {
                    const el = event.currentTarget;
                    if (!el.open) return;
                    const body = el.querySelector("p");
                    const hit = body?.querySelector("mark");
                    if (body && hit)
                      body.scrollTop +=
                        hit.getBoundingClientRect().top -
                        body.getBoundingClientRect().top -
                        24;
                  }}
                >
                  <summary>
                    <strong>
                      <Excerpt text={source.label} term={query} />
                    </strong>
                    <span>
                      <Excerpt text={excerpt} term={query} />
                    </span>
                  </summary>
                  <p>
                    <Excerpt text={source.text} term={query} />
                  </p>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      if (active()) onQuote(source);
                    }}
                  >
                    引用到输入框
                  </button>
                </details>
              ))}
              {found.length > count && (
                <button type="button" onClick={() => setCount((c) => c + 6)}>
                  显示更多片段
                </button>
              )}
            </>
          )}
        </section>
      )}
      <ul
        className={styles.documentList + " " + library.documents}
        aria-label="已添加的资料"
      >
        {docs.map((doc) => (
          <li key={doc.id}>
            <div>
              <strong>{doc.name}</strong>
              <div className={styles.muted}>
                {doc.characters.toLocaleString()} 字符 · {doc.chunks.length}{" "}
                个片段 ·{" "}
                {doc.locator === "page"
                  ? "页码定位"
                  : doc.locator === "slide"
                  ? "幻灯片定位"
                  : "段落定位"}
              </div>
              {doc.redacted && (
                <div className={styles.muted}>已隐藏疑似密钥或续聊密文。</div>
              )}
              {doc.notice && <div className={styles.muted}>{doc.notice}</div>}
            </div>
            <button
              type="button"
              aria-label={"移除 " + doc.name}
              disabled={busy}
              onClick={async () => {
                if (!active() || loading.current) return;
                loading.current = true;
                setBusy(true);
                try {
                  await removeReferenceDocument(sessionId, doc.id);
                  if (!active()) return;
                  const next = await listReferenceDocuments(sessionId);
                  if (active()) {
                    setDocs(next);
                    setError("");
                    setFailedFiles([]);
                  }
                } catch (e) {
                  if (active()) setError(errorText(e));
                } finally {
                  loading.current = false;
                  if (active()) setBusy(false);
                }
              }}
            >
              移除
            </button>
          </li>
        ))}
      </ul>
      {!docs.length && !busy && (
        <p className={styles.muted}>
          先添加一份讲义，再查找原文或返回问答提问。
        </p>
      )}
    </CampusDialog>
  );
}
