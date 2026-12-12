"use client";
import { hideCredentials, privacyReview } from "../utils/local-privacy";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getClientApi } from "../client/api";
import { useChatStore } from "../store";
import { isDalle3 } from "../utils";
import { TextAttachment } from "../utils/attachments";
import {
  attachmentBudget,
  attachmentCharacterCount,
  attachmentSendIssue,
  DOCUMENT_SEND_PAGES,
} from "../utils/attachment-policy";
import {
  applyDocumentRevision,
  documentRevisionMessages,
  documentRevisionPages,
  documentRevisionScope,
  mergeDocumentChanges,
  officeRevisionRange,
  type AppliedDocumentRevision,
} from "../utils/document-revision";
import { editableWordSource } from "../utils/editable-word-source";
import { currentIdentity } from "../utils/identity-storage";
import { startSessionRequest } from "../utils/request-usage";
import { CampusDialog } from "./campus-dialog";
import RevisionDiff from "./revision-diff";
import { useWeChatDownload, WeChatDownloadHint } from "./wechat-download";
import campus from "./campus.module.scss";
import styles from "./document-revision.module.scss";

export default function DocumentRevision({
  attachment,
  sessionId,
  initialInstruction,
  onClose,
}: {
  attachment: TextAttachment;
  sessionId: string;
  initialInstruction: string;
  onClose: () => void;
}) {
  const [instruction, setInstruction] = useState(initialInstruction);
  const [revision, setRevision] = useState<AppliedDocumentRevision>();
  const [confirmed, setConfirmed] = useState(false);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [round, setRound] = useState(0);
  const [scopeMode, setScopeMode] = useState<"pages" | "prefix">(
    attachment.revision?.isPdf ? "pages" : "prefix",
  );
  const [scopeValue, setScopeValue] = useState(
    attachment.revision?.isPdf ? "1-1" : "10000",
  );
  const wx = useWeChatDownload();
  const [working, setWorking] = useState<"patch" | "docx" | "pdf" | null>(null);
  const [error, setError] = useState("");
  const [source, setSource] = useState(
    attachment.revision?.wordSource || attachment.revision?.presentationSource
      ? ""
      : attachment.revision?.text ?? attachment.text,
  );
  const officePageCount = !attachment.revision?.isPdf
    ? attachment.revision?.pageCount ?? attachment.pageCount ?? 0
    : 0;
  const [sourceError, setSourceError] = useState(
    attachment.revision?.unavailable ??
      (officePageCount > DOCUMENT_SEND_PAGES &&
      !attachment.revision?.selectedText
        ? `这份文档共 ${officePageCount} 页，超过单次 ${DOCUMENT_SEND_PAGES} 页。请另存为 PDF 后指定页码，或单独上传要修订的章节。`
        : ""),
  );
  const generation = useRef(0);
  const controller = useRef<AbortController>();
  const ticket = useRef<ReturnType<typeof startSessionRequest>>();
  const owner = useRef(currentIdentity()).current;
  const isPdf = !!attachment.revision?.isPdf;
  const [officeRange, setOfficeRange] =
    useState<ReturnType<typeof officeRevisionRange>>();
  const editableScope = officeRange
    ? source.slice(officeRange.start, officeRange.end)
    : source;
  const scopeIssue = useMemo(() => {
    if (!editableScope) return;
    try {
      return attachmentSendIssue([
        {
          text: editableScope,
          pageCount: isPdf
            ? documentRevisionPages(editableScope, true).length
            : officeRange?.pages ?? attachment.pageCount,
        },
      ]);
    } catch (reason) {
      return (reason as Error).message;
    }
  }, [editableScope, isPdf, officeRange, attachment.pageCount]);
  const invalidateRequest = useCallback(() => {
    generation.current++;
    controller.current?.abort();
    controller.current = undefined;
    ticket.current?.release();
    ticket.current = undefined;
  }, []);
  useEffect(() => {
    let alive = true;
    const metadata = attachment.revision;
    if (
      (metadata?.wordSource || metadata?.presentationSource) &&
      !sourceError
    ) {
      const verified = metadata.wordSource
        ? editableWordSource(metadata.wordSource)
        : import("../utils/presentation-attachment").then(
            ({ editablePresentationSource }) =>
              editablePresentationSource(
                metadata.presentationSource!,
                metadata.text ?? attachment.text,
              ),
          );
      verified
        .then((text) => {
          if (!alive) return;
          if (metadata.selectedText !== undefined) {
            setOfficeRange(
              officeRevisionRange(
                text,
                metadata.selectedText,
                metadata.selectedPages,
              ),
            );
          }
          setSource(text);
        })
        .catch((reason) => {
          if (alive)
            setSourceError(
              reason instanceof Error ? reason.message : "未能核对 Word 正文。",
            );
        });
    }
    return () => {
      alive = false;
      invalidateRequest();
    };
  }, [attachment, sessionId, invalidateRequest, sourceError]);

  const current = (request: number) =>
    generation.current === request &&
    owner === currentIdentity() &&
    sessionId === useChatStore.getState().currentSession().id;

  function cancel() {
    invalidateRequest();
    setWorking(null);
  }

  function generate() {
    if (
      !source.trim() ||
      !instruction.trim() ||
      working ||
      ticket.current ||
      sourceError
    )
      return;
    const safe = hideCredentials(instruction);
    if (safe !== instruction) {
      setInstruction(safe);
      setError(privacyReview);
      return;
    }
    if (hideCredentials(source) !== source) {
      setError("修订原文可能含有密钥，请在本机移除后重试。");
      return;
    }
    const request = ++generation.current;
    if (!current(request)) return;
    const session = useChatStore.getState().currentSession();
    const config = session.mask.modelConfig;
    setError("");
    setRevision(undefined);
    setConfirmed(false);
    function finish() {
      generation.current++;
      ticket.current?.release();
      ticket.current = undefined;
      controller.current = undefined;
      setWorking(null);
    }
    function fail(reason: unknown) {
      if (!current(request)) return;
      finish();
      setError(
        reason instanceof Error ? reason.message : "修改预览生成失败，请重试。",
      );
    }
    try {
      if (isDalle3(config.model))
        throw new Error("请选择文本对话模型后再生成修改预览。");
      const selection = documentRevisionScope(
        editableScope,
        isPdf,
        scopeIssue ? { mode: scopeMode, value: scopeValue } : undefined,
      );
      const scope = {
        text: selection.text,
        start: (officeRange?.start ?? 0) + selection.start,
      };
      const budget = attachmentBudget(config.model, session.contextWindow);
      if (attachmentCharacterCount(scope.text) > budget.limit)
        throw new Error(
          "完整正文超过当前模型的附件字符上限，请切换较大上下文后重试。",
        );
      const messages = documentRevisionMessages(scope.text, instruction, isPdf);
      const client = getClientApi(config.providerName);
      ticket.current = startSessionRequest(owner, sessionId);
      setWorking("patch");
      ticket.current.sent();
      void client.llm
        .chat({
          messages,
          config: { ...config, stream: true, webSearch: false },
          onController: (next) => {
            if (current(request)) controller.current = next;
            else next.abort();
          },
          onFinish: (raw) => {
            if (!current(request)) return;
            try {
              // Remove only the transport's leading reasoning envelope. Markup inside
              // quoted patch text is part of the source and must stay byte-for-byte intact.
              const answer = raw.replace(
                /^\s*<think>[\s\S]*?<\/think>\s*/i,
                "",
              );
              const proposal = applyDocumentRevision(
                source,
                answer,
                isPdf,
                scope,
              );
              setRevision(proposal);
              setSelected(new Set(proposal.changes.map((c) => c.start)));
              finish();
            } catch (reason) {
              fail(reason);
            }
          },
          onError: fail,
        })
        .catch(fail);
    } catch (reason) {
      fail(reason);
    }
  }

  function toggle(start: number) {
    setSelected((previous) => {
      const next = new Set(previous);
      if (next.has(start)) next.delete(start);
      else next.add(start);
      return next;
    });
  }

  function accept() {
    if (!revision || confirmed || !selected.size) return;
    try {
      const accepted = revision.changes.filter((change) =>
        selected.has(change.start),
      );
      const draft = mergeDocumentChanges(source, accepted, isPdf);
      if (officeRange)
        setOfficeRange({
          ...officeRange,
          end: officeRange.end + draft.length - source.length,
        });
      setSource(draft);
      setRound((n) => n + 1);
      setConfirmed(true);
      setError("");
    } catch (reason) {
      setError((reason as Error).message);
    }
  }

  function nextRound() {
    wx.reset();
    setRevision(undefined);
    setConfirmed(false);
    setInstruction("");
    setError("");
  }

  async function download(format: "docx" | "pdf") {
    if (!round || working || ticket.current || (revision && !confirmed)) return;
    const request = ++generation.current;
    if (!current(request)) return;
    wx.onAttempt();
    setWorking(format);
    setError("");
    try {
      const { downloadRevisedDocument } = await import(
        "../utils/revision-export"
      );
      if (current(request))
        await downloadRevisedDocument(
          attachment.name,
          source,
          format,
          isPdf,
          () => current(request),
          wx.onReady,
        );
    } catch (reason) {
      if (current(request))
        setError(
          reason instanceof Error ? reason.message : "文件导出失败，请重试。",
        );
    } finally {
      if (current(request)) setWorking(null);
    }
  }

  return (
    <CampusDialog
      title="修改并导出"
      onClose={() => {
        cancel();
        onClose();
      }}
    >
      <div className={styles.form}>
        <strong className={styles.filename}>{attachment.name}</strong>
        {sourceError ? (
          <p role="alert" className={campus.error}>
            {sourceError}
          </p>
        ) : (
          <>
            <p className={campus.muted}>
              按原文顺序保留正文和段落，下载时重新排版；原文件中的图片、复杂版式不会复制到新稿。
            </p>
            {officeRange && (
              <p className={campus.muted}>
                本轮只发送上传时选定的正文（{officeRange.pages}{" "}
                页）。导出保留全文。
              </p>
            )}
            {!confirmed && (
              <>
                {scopeIssue && (
                  <div className={styles.scope}>
                    <p>
                      {scopeIssue} 以下选区仅用于本轮请求，导出保留本地全文。
                    </p>
                    <label className={styles.field}>
                      修订范围
                      <select
                        value={scopeMode}
                        disabled={!!working}
                        onChange={(e) => {
                          const mode = e.target.value as "pages" | "prefix";
                          setScopeMode(mode);
                          setScopeValue(mode === "pages" ? "1-1" : "10000");
                          setRevision(undefined);
                        }}
                      >
                        {isPdf && <option value="pages">指定页码范围</option>}
                        <option value="prefix">仅截取前 N 字</option>
                      </select>
                    </label>
                    <label className={styles.field}>
                      {scopeMode === "pages" ? "页码范围" : "前 N 个字符"}
                      <input
                        value={scopeValue}
                        disabled={!!working}
                        onChange={(e) => {
                          setScopeValue(e.target.value);
                          setRevision(undefined);
                        }}
                      />
                    </label>
                  </div>
                )}
                <label className={styles.field}>
                  {round ? `第 ${round + 1} 轮修改要求` : "修改要求"}
                  <textarea
                    value={instruction}
                    disabled={!!working}
                    rows={3}
                    placeholder="例如：把第 1 页的“九点”改为“十点”"
                    onChange={(e) => {
                      setInstruction(e.target.value);
                      setRevision(undefined);
                      setConfirmed(false);
                      setError("");
                      wx.reset();
                    }}
                  />
                </label>
                <div className={campus.toolbar}>
                  <button
                    type="button"
                    disabled={!source || !instruction.trim() || !!working}
                    onClick={generate}
                  >
                    生成修改预览
                  </button>
                  {working === "patch" && (
                    <button type="button" onClick={cancel}>
                      取消生成
                    </button>
                  )}
                </div>
              </>
            )}
            {(!source || working) && (
              <p role="status" className={campus.muted}>
                {!source
                  ? "正在核对完整正文…"
                  : working === "patch"
                  ? "正在生成修改预览…"
                  : "正在导出完整修改稿…"}
              </p>
            )}
            {revision && (
              <>
                <RevisionDiff
                  changes={revision.changes}
                  selected={selected}
                  onToggle={toggle}
                  locked={confirmed}
                />
                {!confirmed && (
                  <div className={campus.toolbar}>
                    <button
                      type="button"
                      className={styles.confirm}
                      disabled={!selected.size}
                      onClick={accept}
                    >
                      确认修改
                    </button>
                    <small>
                      已选 {selected.size} / {revision.changes.length} 处
                    </small>
                  </div>
                )}
              </>
            )}
            {round > 0 && (!revision || confirmed) && (
              <>
                <small className={campus.muted}>第 {round} 轮已采纳稿</small>
                <div className={campus.toolbar}>
                  <button
                    type="button"
                    disabled={!!working}
                    onClick={() => void download("docx")}
                  >
                    下载完整 Word (.docx)
                  </button>
                  <button
                    type="button"
                    disabled={!!working}
                    onClick={() => void download("pdf")}
                  >
                    保存为 PDF
                  </button>
                  {confirmed && (
                    <button
                      type="button"
                      disabled={!!working}
                      onClick={nextRound}
                    >
                      继续修改
                    </button>
                  )}
                </div>
                <small className={campus.muted}>重新排版的 PDF</small>
                {wx.show && <WeChatDownloadHint text={source} file={wx.file} />}
              </>
            )}
            {error && (
              <p role="alert" className={campus.error}>
                {error}
              </p>
            )}
          </>
        )}
      </div>
    </CampusDialog>
  );
}
