"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { useAccessStore, useChatStore } from "../store";
import { copyToClipboard } from "../utils";
import { currentIdentity, identityChanging } from "../utils/identity-storage";
import {
  encodeHandoff,
  decodeHandoff,
  FILE_LIMIT,
  QR_LIMIT,
  handoffUrl,
} from "../utils/chat-handoff";
import {
  transferPlan,
  transcriptFor,
  type Transcript,
} from "../utils/chat-transcript";
import { CampusDialog } from "./campus-dialog";
import { StudyIcon } from "./study-icon";
import { conversationTitle } from "../utils/conversation-title";
import { hasRetry } from "../utils/chat-retry";
import { lazyModal } from "./lazy-modal";
import { isWeChatBrowser, shareableFile } from "./wechat-download";
import styles from "./chat-handoff.module.scss";

const SyncPanel = lazyModal(() => import("./chat-sync-panel"), "自动同步");

type Props = {
  token: string | File;
  onClose: () => void;
  onContinue: () => void;
};

// Fractional module widths introduce uneven stripes in dense codes on
// laptop screens. Keep every dark/light module an integer physical pixel count.
function DeviceCode({ value }: { value: string }) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const container = box.current;
    const svg = container?.querySelector("svg");
    if (!container || !svg) return;
    const fit = () => {
      const size = svg.viewBox.baseVal.width;
      const scale = window.devicePixelRatio || 1;
      const max = Math.min(436, container.clientWidth);
      if (!size || max < size / scale) return;
      const width = (Math.floor((max * scale) / size) * size) / scale;
      svg.style.width = width + "px";
      svg.style.height = width + "px";
    };
    fit();
    const watch =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(fit) : null;
    watch?.observe(container);
    window.addEventListener("resize", fit);
    return () => {
      watch?.disconnect();
      window.removeEventListener("resize", fit);
    };
  }, [value]);
  return (
    <div className={styles.qr} ref={box}>
      <QRCodeSVG
        value={value}
        size={320}
        level="M"
        marginSize={4}
        title="用另一台设备扫码接收对话"
        fgColor="#102924"
      />
      <strong>用手机相机扫码，打开后确认接收</strong>
    </div>
  );
}

export default function ChatHandoff({ token, onClose, onContinue }: Props) {
  // A streaming turn updates the existing session in place.
  const { sessions } = useChatStore();
  const identity = useAccessStore((s) => s.friendProfile?.identityId);
  const canSync = useAccessStore((s) => s.canSync);
  const [automatic, setAutomatic] = useState(!token && canSync);
  const ready = useAccessStore(
    (s) => s.identityVerified && Boolean(s.accessCode),
  );
  const available = sessions.filter((s) => s.messages.length > 0);
  const [id, setId] = useState(() => {
    const current = useChatStore.getState().currentSession();
    return current?.messages.length ? current.id : available[0]?.id ?? "";
  });
  const [receiving, setReceiving] = useState(
    Boolean(token) || !available.length,
  );
  const [incoming, setIncoming] = useState<Transcript | null>(null);
  const [packet, setPacket] = useState<{ token: string; url: string } | null>(
    null,
  );
  const [pasted, setPasted] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const operation = useRef({ sequence: 0 }).current;
  const active = available.find((s) => s.id === id) ?? available[0];
  const plan = incoming && transferPlan(sessions, incoming);
  const streaming =
    active && (hasRetry(active) || active.messages.some((m) => m.streaming));

  function credentials() {
    const access = useAccessStore.getState();
    if (
      !identity ||
      identityChanging() ||
      currentIdentity() !== identity ||
      access.friendProfile?.identityId !== identity ||
      !access.identityVerified
    )
      throw new Error("访问身份已改变，请重新打开续聊。");
    return { owner: identity, code: access.accessCode };
  }
  function clear() {
    operation.sequence++;
    setPacket(null);
    setIncoming(null);
    setBusy(false);
    setError("");
    setNotice("");
    setPasted("");
  }
  async function run<T>(job: () => Promise<T>, finish: (data: T) => void) {
    const revision = ++operation.sequence;
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const value = await job();
      if (revision !== operation.sequence) return;
      credentials();
      finish(value);
    } catch (err) {
      if (revision === operation.sequence)
        setError(err instanceof Error ? err.message : "操作未完成，请重试。");
    } finally {
      if (revision === operation.sequence) setBusy(false);
    }
  }
  function receive(input: File | string) {
    setIncoming(null);
    void run(async () => {
      if (typeof input !== "string" && input.size > FILE_LIMIT)
        throw new Error("文件太大，请选择「续聊」导出的加密文件。");
      const content =
        typeof input === "string" ? input.trim() : (await input.text()).trim();
      const marker = content.indexOf("#/continue=");
      return decodeHandoff(
        marker < 0 ? content : content.slice(marker + "#/continue=".length),
        credentials(),
      );
    }, setIncoming);
  }
  useEffect(() => {
    if (token && ready) receive(token);
    return () => {
      operation.sequence++;
    };
    // Authenticate this link once for the mounted identity. No auto-import.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, ready, identity]);

  function generate() {
    if (!active || streaming || busy) return;
    void run(async () => {
      const transcript = transcriptFor(active);
      if (!transcript) throw new Error("这段对话暂时没有可传送的文字。");
      const sealed = await encodeHandoff(transcript, credentials());
      return { token: sealed, url: handoffUrl(window.location.href, sealed) };
    }, setPacket);
  }
  function open() {
    if (!incoming) return;
    try {
      credentials();
      useChatStore.getState().acceptTranscript(incoming);
      onContinue();
    } catch {
      setError("对话暂时无法写入，请先检查本机存储。");
    }
  }
  const filename =
    "校园工作台-续聊-" +
    new Date().toISOString().slice(0, 10) +
    ".campus-chat.txt";
  const file = useMemo(
    () =>
      packet ? new Blob([packet.token], { type: "text/plain" }) : undefined,
    [packet],
  );
  const shareFile = useMemo(
    () => file && shareableFile(file, filename),
    [file, filename],
  );
  function share() {
    if (!shareFile || busy) return;
    void run(
      async () => {
        credentials();
        try {
          await navigator.share({ files: [shareFile] });
          return true;
        } catch (err) {
          if ((err as Error)?.name === "AbortError") return false;
          throw new Error("未能打开系统分享，请下载加密文件后发给自己。");
        }
      },
      (shared) => {
        if (shared)
          setNotice("在另一台设备的问答框添加刚才的文件，核对后接收。");
      },
    );
  }
  const qr =
    packet && packet.url && packet.url.length <= QR_LIMIT ? packet.url : "";
  return (
    <CampusDialog title="跨设备续聊" onClose={onClose} compact>
      <div className={styles.panel}>
        {canSync && !packet && !incoming && (
          <div className={styles.tabs} role="group" aria-label="跨设备方式">
            <button
              type="button"
              aria-pressed={automatic}
              onClick={() => {
                clear();
                setAutomatic(true);
              }}
            >
              自动同步
            </button>
            <button
              type="button"
              aria-pressed={!automatic}
              onClick={() => {
                clear();
                setAutomatic(false);
              }}
            >
              手动续聊
            </button>
          </div>
        )}
        {canSync && automatic && ready ? (
          <SyncPanel onContinue={onContinue} />
        ) : (
          <>
            {!packet && !incoming && (
              <div className={styles.intro}>
                <StudyIcon name="devices" />
                <div>
                  <strong>在手机和电脑之间接着聊</strong>
                  <p>
                    两台设备用同一访问密码。每次只传一段对话，后续修改不会自动更新。
                    <a
                      href="/continue.html"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      查看续聊指南
                    </a>
                  </p>
                </div>
              </div>
            )}
            {!ready ? (
              <p role="alert">请先用个人访问密码登录，再打开续聊。</p>
            ) : (
              <>
                {!packet && !incoming && (
                  <div
                    className={styles.tabs}
                    role="group"
                    aria-label="续聊方式"
                  >
                    {[false, true].map((recv) => (
                      <button
                        key={String(recv)}
                        type="button"
                        aria-pressed={receiving === recv}
                        onClick={() => {
                          if (recv !== receiving) {
                            clear();
                            setReceiving(recv);
                          }
                        }}
                      >
                        {recv ? "在这里接收" : "传到另一台设备"}
                      </button>
                    ))}
                  </div>
                )}
                {!receiving && (
                  <>
                    {available.length ? (
                      <>
                        {!packet && (
                          <label>
                            选择要继续的对话
                            <select
                              value={active?.id ?? ""}
                              disabled={busy}
                              onChange={(e) => {
                                clear();
                                setId(e.target.value);
                              }}
                            >
                              {available.map((s) => {
                                return (
                                  <option key={s.id} value={s.id}>
                                    {conversationTitle(s)} · {s.messages.length}{" "}
                                    条
                                  </option>
                                );
                              })}
                            </select>
                          </label>
                        )}
                        {!packet && (
                          <>
                            <p>
                              只传已完成的问答文字。附件、图片、草稿和工具文件留在原设备。回复中引用的原文也会随文字传送。
                            </p>
                            <button
                              type="button"
                              className={styles.primary}
                              disabled={busy || !active || streaming}
                              onClick={generate}
                            >
                              {busy
                                ? "正在本机加密…"
                                : streaming
                                ? "等回答结束后再传送"
                                : "生成续聊码"}
                            </button>
                          </>
                        )}
                        {packet && file && (
                          <>
                            {qr ? (
                              <DeviceCode value={qr} />
                            ) : (
                              <p>
                                {packet.url
                                  ? "内容较长，请把续聊链接发给自己，也可以用加密文件。"
                                  : "这段对话较长，请使用下方的加密文件，文字不会被截断。"}
                              </p>
                            )}
                            <div className={styles.actions}>
                              {packet.url && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  className={styles.primary}
                                  onClick={() =>
                                    void run(
                                      () => copyToClipboard(packet.url),
                                      (ok) =>
                                        ok
                                          ? setNotice(
                                              "链接已复制，发给自己后用浏览器打开。",
                                            )
                                          : setError(
                                              "复制失败，请下载加密文件。",
                                            ),
                                    )
                                  }
                                >
                                  复制续聊链接
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={busy}
                                className={
                                  !packet.url ? styles.primary : undefined
                                }
                                onClick={() =>
                                  void run(
                                    async () => {
                                      const { saveFile } = await import(
                                        "../utils/doc-io"
                                      );
                                      credentials();
                                      await saveFile(file, filename);
                                    },
                                    () =>
                                      setNotice(
                                        "已请求保存。在另一台设备的问答框添加文件，就能预览并接收。",
                                      ),
                                  )
                                }
                              >
                                下载加密文件
                              </button>
                            </div>
                            {shareFile && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={share}
                              >
                                用系统分享加密文件
                              </button>
                            )}
                            {isWeChatBrowser(navigator.userAgent) && (
                              <small>
                                微信内无法保存时，请从右上角菜单在浏览器打开工作台。原对话需在创建它的浏览器中传送。
                              </small>
                            )}
                            <small>
                              只发给自己。知道访问密码的人拿到链接或文件就能读取对话。
                            </small>
                            <button
                              type="button"
                              className={styles.link}
                              onClick={clear}
                            >
                              重新选择
                            </button>
                          </>
                        )}
                      </>
                    ) : (
                      <p>这台设备还没有对话。可以从另一台设备传一段过来。</p>
                    )}
                  </>
                )}
                {receiving &&
                  (incoming && plan ? (
                    <>
                      <section className={styles.preview}>
                        <strong>{conversationTitle(incoming)}</strong>
                        <small>
                          {incoming.messages.length} 条消息 · 仅文字
                        </small>
                        <p>{incoming.messages[0].content.slice(0, 168)}</p>
                      </section>
                      {incoming.messages.some((m) =>
                        /〔(?:附件|图片|媒体)保留在原设备〕/.test(m.content),
                      ) && (
                        <small>
                          这段对话用过文件或图片。续聊只传文字，需要看原件时请在这台设备重新添加。
                        </small>
                      )}
                      <p>
                        {plan.kind === "append"
                          ? "会接上 " +
                            (incoming.messages.length - plan.start) +
                            " 条新消息，本机已有的附件会保留。"
                          : plan.kind === "copy"
                          ? "两台设备的对话有不同内容，将另存一份，保留本机原文。"
                          : plan.kind === "open"
                          ? "本机已有这段对话，将直接打开，不会重复导入。"
                          : "确认后会加入本机历史，不会自动发消息。"}
                      </p>
                      <button
                        type="button"
                        className={styles.primary}
                        onClick={open}
                      >
                        {plan.kind === "open" ? "打开已有对话" : "接收并继续聊"}
                      </button>
                    </>
                  ) : busy ? (
                    <p role="status">正在本机解密…</p>
                  ) : (
                    <>
                      <p>
                        在原设备点「续聊」生成链接或文件。除了在这里接收，也可以直接在问答框粘贴链接或添加加密文件。
                      </p>
                      <label className={styles.file}>
                        <StudyIcon name="attach" />
                        选择续聊文件
                        <input
                          type="file"
                          accept=".txt,text/plain"
                          aria-label="选择续聊文件"
                          onChange={(e) => {
                            const file = e.currentTarget.files?.[0];
                            e.currentTarget.value = "";
                            if (file) receive(file);
                          }}
                        />
                      </label>
                      <label>
                        或粘贴续聊链接
                        <textarea
                          rows={2}
                          maxLength={6200}
                          placeholder="粘贴另一台设备生成的链接"
                          value={pasted}
                          autoComplete="off"
                          spellCheck={false}
                          onChange={(e) => setPasted(e.target.value)}
                        />
                      </label>
                      <button
                        type="button"
                        disabled={!pasted.trim()}
                        onClick={() => receive(pasted)}
                      >
                        解密并预览
                      </button>
                    </>
                  ))}
              </>
            )}
            {error && (
              <p role="alert" className={styles.error}>
                {error}
              </p>
            )}
            {notice && (
              <p role="status" className={styles.notice}>
                {notice}
              </p>
            )}
          </>
        )}
      </div>
    </CampusDialog>
  );
}
