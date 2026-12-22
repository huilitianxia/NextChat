import { useRef, useState } from "react";
import { DEFAULT_TOPIC, useChatStore } from "../store";
import { prepareTitleChange } from "../utils/conversation-edit";
import { isDefaultTitle } from "../utils/conversation-title";
import { currentIdentity, identityChanging } from "../utils/identity-storage";
import { CampusDialog } from "./campus-dialog";
import { StudyIcon } from "./study-icon";
import styles from "./home.module.scss";

export type ChatListTarget = {
  id: string;
  pending?: boolean;
  owner: string;
  mode: "menu" | "rename";
  title: string;
  topic: string;
};

export function ChatListDialog({
  target,
  onClose,
  onPin,
  pinned,
  onDelete,
}: {
  target: ChatListTarget;
  onClose: () => void;
  pinned: boolean;
  onPin: () => void;
  onDelete: () => void;
}) {
  const [mode, setMode] = useState(target.mode);
  const initial = isDefaultTitle(target.title, DEFAULT_TOPIC)
    ? ""
    : target.title;
  const [value, setValue] = useState(initial);
  const [error, setError] = useState("");
  const composing = useRef(false);
  const name = value.trim();
  const reserved = name && isDefaultTitle(name, DEFAULT_TOPIC);
  const disabled = !name || name === initial || !!reserved;

  function save() {
    if (disabled || composing.current) return;
    if (identityChanging() || currentIdentity() !== target.owner)
      return onClose();
    const store = useChatStore.getState();
    const live = store.sessions.find((row) => row.id === target.id);
    try {
      const change = prepareTitleChange(live, target, name);
      if (live && change.topic)
        store.updateTargetSession(live, (row) => Object.assign(row, change));
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "未能保存，请稍后重试。");
    }
  }

  if (mode === "menu") {
    return (
      <CampusDialog key="menu" sheet compact title="对话操作" onClose={onClose}>
        <div className={styles.chatActions}>
          <strong>{target.title}</strong>
          <button type="button" onClick={() => setMode("rename")}>
            <StudyIcon name="compose" />
            重命名
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onPin();
            }}
          >
            <StudyIcon name="pin" />
            {pinned ? "取消置顶" : "置顶对话"}
          </button>
          <button
            type="button"
            className={styles.danger}
            onClick={() => {
              onClose();
              onDelete();
            }}
          >
            <StudyIcon name="trash" />
            删除对话
          </button>
          <small>长按标题改名，拖动左侧六个点排序。置顶仅在本机生效。</small>
        </div>
      </CampusDialog>
    );
  }

  return (
    <CampusDialog key="rename" compact title="重命名对话" onClose={onClose}>
      <form
        className={styles.renameForm}
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        <input
          data-initial-focus
          type="text"
          aria-label="对话名称"
          autoComplete="off"
          enterKeyHint="done"
          placeholder="输入对话名称"
          value={value}
          onFocus={(event) => event.currentTarget.select()}
          onChange={(event) => setValue(event.currentTarget.value)}
          onCompositionStart={() => (composing.current = true)}
          onCompositionEnd={() => (composing.current = false)}
          onKeyDown={(event) => {
            if (
              event.key === "Enter" &&
              (composing.current ||
                event.nativeEvent.isComposing ||
                event.keyCode === 229)
            )
              event.preventDefault();
          }}
        />
        {(reserved || error) && (
          <p role="alert">{error || "这个名称用于自动命名，请换个名字。"}</p>
        )}
        <div>
          <button type="button" onClick={onClose}>
            取消
          </button>
          <button type="submit" disabled={disabled}>
            保存
          </button>
        </div>
      </form>
    </CampusDialog>
  );
}
