"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { getClientApi } from "../client/api";
import { useChatStore } from "../store";
import { isDalle3 } from "../utils";
import { TextAttachment } from "../utils/attachments";
import {
  attachmentBudget,
  attachmentCharacterCount,
} from "../utils/attachment-policy";
import {
  applyDocumentRevision,
  documentRevisionMessages,
  type AppliedDocumentRevision,
} from "../utils/document-revision";
import { editableWordSource } from "../utils/editable-word-source";
import { currentIdentity } from "../utils/identity-storage";
import { CampusDialog } from "./campus-dialog";
import RevisionDiff from "./revision-diff";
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
  const [working, setWorking] = useState<"patch" | "docx" | "pdf" | null>(null);
  const [error, setError] = useState("");
  const [source, setSource] = useState(
    attachment.revision?.wordSource
      ? ""
      : attachment.revision?.text ?? attachment.text,
  );
  const [sourceError, setSourceError] = useState(
    attachment.revision?.unavailable ?? "",
  );
  const generation = useRef(0);
  const controller = useRef<AbortController>();
  const owner = useRef(currentIdentity()).current;
  const isPdf = !!attachment.revision?.isPdf;
  const invalidateRequest = useCallback(() => {
    generation.current++;
    controller.current?.abort();
    controller.current = undefined;
  }, []);
  useEffect(() => {
    let alive = true;
    if (attachment.revision?.wordSource && !attachment.revision.unavailable) {
      editableWordSource(attachment.revision.wordSource)
        .then((text) => {
          if (alive) setSource(text);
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
  }, [attachment, invalidateRequest]);

  const current = (request: number) =>
    generation.current === request &&
    owner === currentIdentity() &&
    sessionId === useChatStore.getState().currentSession().id;

  function cancel() {
    invalidateRequest();
    setWorking(null);
  }

  function generate() {
    if (!source.trim() || !instruction.trim() || working || sourceError) return;
    const request = ++generation.current;
    if (!current(request)) return;
    const session = useChatStore.getState().currentSession();
    const config = session.mask.modelConfig;
    setError("");
    setRevision(undefined);
    setConfirmed(false);
    function finish() {
      generation.current++;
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
      const budget = attachmentBudget(config.model, session.contextWindow);
      if (attachmentCharacterCount(source) > budget.limit)
        throw new Error(
          "完整正文超过当前模型的附件字符上限，请切换较大上下文后重试。",
        );
      const messages = documentRevisionMessages(source, instruction, isPdf);
      setWorking("patch");
      void getClientApi(config.providerName)
        .llm.chat({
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
              setRevision(applyDocumentRevision(source, answer, isPdf));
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

  async function download(format: "docx" | "pdf") {
    if (!revision || !confirmed || working) return;
    const request = ++generation.current;
    if (!current(request)) return;
    setWorking(format);
    setError("");
    try {
      const { downloadRevisedDocument } = await import(
        "../utils/revision-export"
      );
      if (current(request))
        await downloadRevisedDocument(
          attachment.name,
          revision.text,
          format,
          isPdf,
          () => current(request),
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
            <label className={styles.field}>
              修改要求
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
                <RevisionDiff changes={revision.changes} />
                {confirmed ? (
                  <>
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
                    </div>
                    <small className={campus.muted}>重新排版的 PDF</small>
                  </>
                ) : (
                  <div className={campus.toolbar}>
                    <button
                      type="button"
                      className={styles.confirm}
                      onClick={() => setConfirmed(true)}
                    >
                      确认修改
                    </button>
                  </div>
                )}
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
