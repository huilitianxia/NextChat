"use client";
import { useState } from "react";
import { useChatStore } from "../store/chat";
import {
  useChatSync,
  refreshChats,
  pauseSync,
  clearRemote,
} from "../store/chat-sync";
import { currentIdentity } from "../utils/identity-storage";
import { conversationTitle } from "../utils/conversation-title";
import { hasRetry } from "../utils/chat-retry";
import styles from "./chat-handoff.module.scss";

export default function ChatSyncPanel({
  onContinue,
}: {
  onContinue: () => void;
}) {
  const { pref, owner, busy, message, error, cloud } = useChatSync();
  const { sessions } = useChatStore();
  const [checked, setChecked] = useState<string[]>([]);
  const [future, setFuture] = useState<boolean | undefined>();
  const [confirm, setConfirm] = useState<string | null>(null);
  const enabled = pref?.enabled;
  const latest = enabled
    ? sessions
        .filter((s) => s.syncMark?.group === pref?.group && s.messages.length)
        .sort((a, b) => b.lastUpdate - a.lastUpdate)[0]
    : undefined;
  const follow = future ?? pref?.follow ?? true;
  if (!owner || currentIdentity() !== owner)
    return (
      <p role="status">同步组件还没就绪。请稍后重试，也可以先用手动续聊。</p>
    );

  const options = sessions.filter(
    (s) =>
      (!pref || s.syncMark?.group !== pref.group) &&
      s.messages.some(
        (m) =>
          !m.streaming &&
          !m.isError &&
          (m.role === "user" || m.role === "assistant"),
      ),
  );
  const ids = options.map((s) => s.id);
  const include = checked.filter((id) => ids.includes(id));
  const remoteIds = new Set(
    sessions
      .filter((s) => s.syncMark?.group === pref?.group)
      .map((s) => s.syncMark?.remote),
  );
  const missing = cloud?.some((c) => !remoteIds.has(c.id));
  const generating = sessions.some(
    (s) => hasRetry(s) || s.messages.some((m) => m.streaming),
  );
  const save = async () => {
    await refreshChats({ enable: !enabled, include, follow });
    if (!useChatSync.getState().error && currentIdentity() === owner) {
      setChecked([]);
      setFuture(undefined);
    }
  };
  return (
    <>
      <div className={styles.intro}>
        <div>
          <strong>
            {enabled
              ? "此设备已开启同步"
              : pref
              ? "此设备已暂停同步"
              : "让手机和电脑接着聊"}
          </strong>
          <p>
            用同一访问密码在两台设备上各开启一次。等原设备显示「已同步」就可以关机。回到工作台会检查新消息。
          </p>
        </div>
      </div>
      <div className={styles.options}>
        <label className={styles.choice}>
          <input
            type="checkbox"
            checked={follow}
            disabled={busy}
            onChange={(e) => setFuture(e.target.checked)}
          />
          自动同步以后新开的对话
        </label>
        {options.length > 0 && (
          <details>
            <summary>
              加入本机已有的对话{" "}
              <span>
                {include.length} / {options.length}
              </span>
            </summary>
            <button
              type="button"
              className={styles.link}
              disabled={busy}
              onClick={() =>
                setChecked(include.length === ids.length ? [] : ids)
              }
            >
              {include.length === ids.length ? "取消全选" : "全选已有对话"}
            </button>
            <div className={styles.choices}>
              {options.map((s) => (
                <label className={styles.choice} key={s.id}>
                  <input
                    type="checkbox"
                    checked={include.includes(s.id)}
                    disabled={busy}
                    onChange={(e) =>
                      setChecked(
                        e.target.checked
                          ? [...include, s.id]
                          : include.filter((id) => id !== s.id),
                      )
                    }
                  />
                  <span>
                    {conversationTitle(s)} · {s.messages.length} 条
                  </span>
                </label>
              ))}
            </div>
          </details>
        )}
        <small>
          {pref
            ? "已加入的对话会继续同步，未勾选的旧记录留在本机。"
            : "默认不传本机旧记录。开启后会把云端对话下载到这台设备。"}
        </small>
      </div>
      <small>
        只同步加密后的问答文字，含回答中引用的内容。图片、原附件和草稿留在本机。知道该访问密码的人也能接收，请只在自己的设备上开启。
      </small>
      {message && (
        <p
          className={error ? styles.error : styles.notice}
          role={error ? "alert" : "status"}
        >
          {message}
        </p>
      )}
      {latest && !error && (
        <button
          type="button"
          className={styles.recent}
          disabled={busy}
          onClick={() => {
            const chat = useChatStore.getState();
            const index = chat.sessions.findIndex((s) => s.id === latest.id);
            if (index >= 0 && owner === currentIdentity()) {
              chat.selectSession(index);
              onContinue();
            }
          }}
        >
          <small>接着上次聊</small>
          <span>{conversationTitle(latest)}</span>
          <span aria-hidden="true">→</span>
        </button>
      )}
      <button
        type="button"
        disabled={busy || generating}
        className={styles.primary}
        onClick={() => void save()}
      >
        {generating
          ? "等回答结束后再同步"
          : busy
          ? "请稍候…"
          : !enabled
          ? pref
            ? "恢复本机同步"
            : "在此设备开启同步"
          : include.length || future !== undefined
          ? "保存并同步"
          : "立即同步"}
      </button>
      {enabled && (
        <>
          {cloud && cloud.length > 0 && (
            <details className={styles.options}>
              <summary>
                管理云端记录 <span>{cloud.length} 段</span>
              </summary>
              <p>
                从侧栏删除只影响本机。这里移除的记录会停止同步，已经下载的本机副本保留。
              </p>
              {missing && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void refreshChats({ restore: true })}
                >
                  补回本机缺少的对话
                </button>
              )}
              <div className={styles.choices}>
                {cloud.map((c) => (
                  <div className={styles.cloudRow} key={c.id}>
                    <span>{c.topic}</span>
                    <button
                      type="button"
                      className={styles.link}
                      disabled={busy}
                      onClick={() => setConfirm(c.id)}
                    >
                      移除
                    </button>
                  </div>
                ))}
              </div>
              <button
                type="button"
                className={styles.link}
                disabled={busy}
                onClick={() => setConfirm("*")}
              >
                清空云端记录
              </button>
              {confirm && (
                <section role="alert" className={styles.preview}>
                  <strong>
                    {confirm === "*"
                      ? "清空该身份的全部云端记录并暂停同步？"
                      : "从云端移除「" +
                        cloud.find((c) => c.id === confirm)?.topic +
                        "」？"}
                  </strong>
                  <p>已下载的本机记录会保留，云端操作无法撤销。</p>
                  <div className={styles.actions}>
                    <button type="button" onClick={() => setConfirm(null)}>
                      取消
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      className={styles.error}
                      onClick={() => {
                        if (confirm === "*") void clearRemote();
                        else void refreshChats({ remove: [confirm] });
                        setConfirm(null);
                      }}
                    >
                      {confirm === "*" ? "确认清空云端" : "确认移除"}
                    </button>
                  </div>
                </section>
              )}
            </details>
          )}
          <button type="button" className={styles.link} onClick={pauseSync}>
            暂停此设备同步
          </button>
        </>
      )}
    </>
  );
}
