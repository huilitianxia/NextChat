"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getClientApi } from "../client/api";
import { useChatStore } from "../store";
import { isDalle3 } from "../utils";
import { currentIdentity } from "../utils/identity-storage";
import { hideCredentials, privacyReview } from "../utils/local-privacy";
import {
  startSessionRequest,
  type SessionRequest,
} from "../utils/request-usage";
import {
  readPartChanges,
  selectionMessages,
  type PartChange,
  type PartTarget,
} from "../utils/report-draft";
import RevisionDiff from "./revision-diff";
import styles from "./report-workspace.module.scss";

export default function PartAssistant({
  targets,
  sessionId,
  page,
  onApply,
  validate,
  onPending,
}: {
  targets: PartTarget[];
  sessionId: string;
  page?: number;
  onApply: (items: PartChange[]) => void;
  validate: (items: PartChange[]) => void;
  onPending?: (value: boolean) => void;
}) {
  const [instruction, setInstruction] = useState(""),
    [error, setError] = useState("");
  const [items, setItems] = useState<PartChange[]>([]),
    [checked, setChecked] = useState<Set<number>>(new Set());
  const [waiting, setWaiting] = useState(false);
  const owner = useRef(currentIdentity()).current;
  const call = useRef<{
    ticket: SessionRequest;
    controller?: AbortController;
  }>();
  const stop = useCallback(() => {
    const job = call.current;
    call.current = undefined;
    job?.ticket.release();
    job?.controller?.abort();
  }, []);
  useEffect(() => stop, [stop]);
  useEffect(() => {
    onPending?.(waiting || !!items.length || !!instruction.trim());
    return () => onPending?.(false);
  }, [waiting, items, instruction, onPending]);
  function reset() {
    stop();
    setWaiting(false);
    setError("");
    setItems([]);
    setChecked(new Set());
    setInstruction("");
  }
  const changes = useMemo(
    () =>
      items.map((e, i) => ({
        start: i,
        end: i + 1,
        before: e.before,
        after: e.after,
        page,
        contextBefore: (targets.find((t) => t.id === e.id)?.label ?? "") + "\n",
        contextAfter: "",
      })),
    [items, page, targets],
  );
  function submit() {
    if (!targets.length || !instruction.trim() || call.current) return;
    const safe = hideCredentials(instruction);
    if (safe !== instruction) {
      setInstruction(safe);
      setError(privacyReview);
      return;
    }
    const session = useChatStore.getState().currentSession();
    if (session.id !== sessionId || currentIdentity() !== owner) return;
    const config = session.mask.modelConfig;
    let job:
      | { ticket: SessionRequest; controller?: AbortController }
      | undefined;
    const current = () =>
      !!job &&
      job === call.current &&
      currentIdentity() === owner &&
      sessionId === useChatStore.getState().currentSession().id;
    function done() {
      if (call.current === job) call.current = undefined;
      job?.ticket.release();
      setWaiting(false);
    }
    function fail(e: unknown) {
      if (!current()) return;
      done();
      setError(e instanceof Error ? e.message : "未收到修改建议，已保留原稿。");
    }
    try {
      if (isDalle3(config.model)) throw new Error("请先切换到文本对话模型。");
      const messages = selectionMessages(targets, instruction.trim());
      if (messages.some((m) => hideCredentials(m.content) !== m.content))
        throw new Error("选中的内容可能含密钥，请先在本机处理。");
      const client = getClientApi(config.providerName);
      call.current = job = { ticket: startSessionRequest(owner, sessionId) };
      setError("");
      setWaiting(true);
      job.ticket.sent();
      void client.llm
        .chat({
          messages,
          config: { ...config, stream: true, webSearch: false },
          onController(c) {
            if (current()) job!.controller = c;
            else c.abort();
          },
          onError: fail,
          onFinish(raw) {
            if (!current()) return;
            try {
              const edits = readPartChanges(raw, targets);
              if (!edits.length)
                throw new Error("没有需要调整的内容，请换个要求试试。");
              validate(edits);
              setItems(edits);
              setChecked(new Set(edits.map((_, i) => i)));
              done();
            } catch (e) {
              fail(e);
            }
          },
        })
        .catch(fail);
    } catch (e) {
      if (job) fail(e);
      else setError((e as Error).message);
    }
  }
  return (
    <div className={styles.assistant}>
      {!items.length ? (
        <>
          <label>
            修改要求
            <textarea
              rows={3}
              value={instruction}
              disabled={waiting}
              maxLength={1500}
              aria-label="定向修改要求"
              onChange={(e) => setInstruction(e.target.value)}
              placeholder="例如：保留实测数据，把结论精简成两句话。"
            />
          </label>
          <small>
            仅发送选中的 {targets.length}{" "}
            处文字和要求，不发送原图。生成建议会调用一次模型。
          </small>
          <div className={styles.row}>
            <button
              type="button"
              className={styles.primary}
              disabled={waiting || !targets.length || !instruction.trim()}
              onClick={submit}
            >
              {waiting ? "正在生成建议…" : "生成修改建议"}
            </button>
            {(waiting || instruction) && (
              <button type="button" onClick={reset}>
                取消
              </button>
            )}
          </div>
        </>
      ) : (
        <>
          <RevisionDiff
            changes={changes}
            selected={checked}
            locked={false}
            onToggle={(n) =>
              setChecked((old) => {
                const copy = new Set(old);
                if (copy.has(n)) copy.delete(n);
                else copy.add(n);
                return copy;
              })
            }
          />
          <div className={styles.row}>
            <button
              type="button"
              disabled={!checked.size}
              className={styles.primary}
              onClick={() => {
                try {
                  const selected = items.filter((_, i) => checked.has(i));
                  validate(selected);
                  onApply(selected);
                  reset();
                } catch (e) {
                  setError((e as Error).message);
                }
              }}
            >
              应用已选修改{checked.size ? " (" + checked.size + ")" : ""}
            </button>
            <button type="button" onClick={reset}>
              放弃建议
            </button>
          </div>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
