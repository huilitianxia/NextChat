import styles from "./home.module.scss";
import {
  DragDropContext,
  Droppable,
  Draggable,
  OnDragEndResponder,
} from "@hello-pangea/dnd";

import { useChatStore, DEFAULT_TOPIC } from "../store";
import type { ChatSession } from "../store/chat";
import { usePendingDraft } from "../utils/chat-draft";
import { conversationOrder, historyMove } from "../utils/conversation-order";
import { conversationTitle } from "../utils/conversation-title";
import { currentIdentity, identityChanging } from "../utils/identity-storage";

import Locale from "../locales";
import { useLocation, useNavigate } from "react-router-dom";
import { Path } from "../constant";
import { StudyIcon } from "./study-icon";
import { useRef, useEffect, useState, type ReactNode } from "react";
import { showConfirm, showToast } from "./ui-lib";
import { useTitlePress } from "./mobile-gestures";
import { ChatListDialog, type ChatListTarget } from "./chat-list-dialog";
import { useMobileScreen } from "../utils";
import clsx from "clsx";

function shortTime(timestamp: number) {
  const date = new Date(timestamp);
  const today = new Date();
  if (date.toDateString() === today.toDateString())
    return [date.getHours(), date.getMinutes()]
      .map((v) => String(v).padStart(2, "0"))
      .join(":");
  return (
    (today.getFullYear() === date.getFullYear()
      ? ""
      : date.getFullYear() + "/") +
    (date.getMonth() + 1) +
    "/" +
    date.getDate()
  );
}

function MobileTitle(props: {
  title: string;
  selected: boolean;
  open: () => void;
  rename: () => void;
  children: ReactNode;
}) {
  const handlers = useTitlePress(props.open, props.rename);
  return (
    <button
      type="button"
      className={styles.chatOpen}
      aria-current={props.selected || undefined}
      aria-label={props.title}
      {...handlers}
    >
      {props.children}
    </button>
  );
}

export function ChatItem(props: {
  onClick: () => void;
  onDelete: (pending: boolean) => void;
  session: ChatSession;
  onPin: () => void;
  revealPin: React.MutableRefObject<string | undefined>;
  onAction: (mode: ChatListTarget["mode"], pending?: boolean) => void;
  mobile: boolean;
  title: string;
  count: number;
  time: number;
  selected: boolean;
  id: string;
  index: number;
  narrow?: boolean;
}) {
  const draggableRef = useRef<HTMLDivElement | null>(null);
  const pending = usePendingDraft(props.session);
  const pinned = props.session.pinned === true;
  const pinLabel = pinned ? "取消置顶" : "置顶对话";
  const { revealPin, id } = props;
  useEffect(() => {
    if (revealPin.current !== id) return;
    revealPin.current = undefined;
    draggableRef.current?.scrollIntoView({ block: "nearest" });
  }, [pinned, id, revealPin]);
  useEffect(() => {
    if (props.selected && draggableRef.current) {
      draggableRef.current?.scrollIntoView({
        block: "center",
      });
    }
  }, [props.selected]);

  const { pathname: currentPath } = useLocation();
  const label = (
    <>
      {pinned && (
        <span className={styles.pinMark} title="已置顶" aria-label="已置顶">
          <StudyIcon name="pin" />
        </span>
      )}
      <span className={styles["chat-item-title"]}>
        {!props.count && props.selected && props.title === DEFAULT_TOPIC
          ? "当前对话"
          : props.title}
      </span>
      {pending && (!props.selected || props.mobile) ? (
        <span className={styles.draftMark} title="有未发送的文字或附件">
          草稿
        </span>
      ) : (
        props.count > 0 && (
          <time className={styles["chat-item-date"]}>
            {shortTime(props.time)}
          </time>
        )
      )}
    </>
  );
  return (
    <Draggable draggableId={`${props.id}`} index={props.index}>
      {(provided) => (
        <div
          className={clsx(styles["chat-item"], {
            [styles["chat-item-selected"]]:
              props.selected &&
              (currentPath === Path.Chat || currentPath === Path.Home),
          })}
          onClick={props.mobile ? undefined : props.onClick}
          ref={(ele) => {
            draggableRef.current = ele;
            provided.innerRef(ele);
          }}
          {...provided.draggableProps}
          {...(props.mobile ? {} : provided.dragHandleProps)}
          data-pinned={pinned || undefined}
          data-has-draft={pending || undefined}
          aria-label={props.mobile ? undefined : props.title}
          title={`${props.title}\n${Locale.ChatItem.ChatItemCount(
            props.count,
          )}\n${new Date(props.time).toLocaleString()}`}
        >
          {props.mobile ? (
            <>
              <span
                {...provided.dragHandleProps}
                className={styles.chatGrip}
                aria-label={`拖动排序 ${props.title}`}
                title="按住拖动排序"
              >
                <StudyIcon name="grip" />
              </span>
              <MobileTitle
                title={props.title}
                selected={props.selected}
                open={props.onClick}
                rename={() => props.onAction("rename")}
              >
                {label}
              </MobileTitle>
              <button
                type="button"
                className={styles.chatMore}
                aria-label={`对话操作 ${props.title}`}
                aria-haspopup="dialog"
                title="重命名、置顶或删除对话"
                onClick={() => props.onAction("menu", pending)}
              >
                <StudyIcon name="more" />
              </button>
            </>
          ) : props.narrow ? (
            <div className={styles["chat-item-narrow"]}>
              {props.title !== DEFAULT_TOPIC && props.title.trim() ? (
                <strong>
                  {Array.from(props.title.trim()).slice(0, 2).join("")}
                </strong>
              ) : (
                <StudyIcon name="reply" />
              )}
              {props.count > 0 && (
                <small>{props.count > 99 ? "99+" : props.count}</small>
              )}
            </div>
          ) : (
            <>
              {label}
              <button
                type="button"
                aria-label={pinLabel + " " + props.title}
                aria-pressed={pinned}
                title={pinLabel}
                className={styles.chatPin}
                onClick={(event) => {
                  event.stopPropagation();
                  props.onPin();
                }}
              >
                <StudyIcon name="pin" />
              </button>
              <button
                type="button"
                aria-label={`重命名对话 ${props.title}`}
                title="重命名对话"
                className={styles.chatRename}
                onClick={(event) => {
                  event.stopPropagation();
                  props.onAction("rename");
                }}
              >
                <StudyIcon name="compose" />
              </button>
            </>
          )}

          {!props.mobile && (
            <button
              type="button"
              aria-label={`删除对话 ${props.title}`}
              className={styles["chat-item-delete"]}
              onClickCapture={(e) => {
                props.onDelete(pending);
                e.preventDefault();
                e.stopPropagation();
              }}
            >
              <StudyIcon name="trash" />
            </button>
          )}
        </div>
      )}
    </Draggable>
  );
}

export function ChatList(props: { narrow?: boolean }) {
  const [sessions, selectedIndex, selectSession, moveSession] = useChatStore(
    (state) => [
      state.sessions,
      state.currentSessionIndex,
      state.selectSession,
      state.moveSession,
    ],
  );
  const navigate = useNavigate();
  const isMobileScreen = useMobileScreen();
  const [target, setTarget] = useState<ChatListTarget>();
  const revealPin = useRef<string>();
  const owner = currentIdentity();
  const { key } = useLocation();
  useEffect(() => setTarget(undefined), [key, owner]);
  function togglePin(id: string) {
    if (identityChanging() || currentIdentity() !== owner) return;
    const store = useChatStore.getState();
    const row = store.sessions.find((s) => s.id === id);
    if (!row) return;
    const next = row.pinned !== true;
    revealPin.current = id;
    store.updateTargetSession(row, (live) => {
      live.pinned = next;
    });
  }
  async function remove(id: string, confirm: boolean, pending: boolean) {
    const prompt = pending
      ? "这段对话还有未发送的草稿，确定删除吗？"
      : Locale.Home.DeleteChat;
    if ((confirm || pending) && !(await showConfirm(prompt))) return;
    if (identityChanging() || currentIdentity() !== owner) return;
    const store = useChatStore.getState();
    const index = store.sessions.findIndex((s) => s.id === id);
    if (index >= 0) store.deleteSession(index);
  }

  const onDragEnd: OnDragEndResponder = (result) => {
    const { destination, source } = result;
    if (!destination) {
      return;
    }

    if (
      destination.droppableId === source.droppableId &&
      destination.index === source.index
    ) {
      return;
    }

    const move = historyMove(
      useChatStore.getState().sessions,
      result.draggableId,
      source.index,
      destination.index,
    );
    if (move === "boundary") {
      showToast("置顶和普通对话可分别排序");
    } else if (move) {
      moveSession(move.from, move.to);
    }
  };

  return (
    <>
      <DragDropContext onDragEnd={onDragEnd}>
        <Droppable droppableId="chat-list">
          {(provided) => (
            <div
              className={styles["chat-list"]}
              ref={provided.innerRef}
              {...provided.droppableProps}
            >
              {conversationOrder(sessions).map((i, visualIndex) => {
                const item = sessions[i];
                const title = conversationTitle(item, DEFAULT_TOPIC);
                return (
                  <ChatItem
                    session={item}
                    revealPin={revealPin}
                    title={title}
                    mobile={isMobileScreen}
                    time={item.lastUpdate}
                    count={item.messages.length}
                    key={item.id}
                    id={item.id}
                    index={visualIndex}
                    selected={i === selectedIndex}
                    onClick={() => {
                      navigate(Path.Chat);
                      selectSession(i);
                    }}
                    onPin={() => togglePin(item.id)}
                    onAction={(mode, pending) =>
                      setTarget({
                        id: item.id,
                        pending,
                        owner,
                        mode,
                        title,
                        topic: item.topic,
                      })
                    }
                    onDelete={(pending) =>
                      remove(item.id, !!props.narrow || !!item.pinned, pending)
                    }
                    narrow={props.narrow}
                  />
                );
              })}
              {provided.placeholder}
            </div>
          )}
        </Droppable>
      </DragDropContext>
      {target && target.owner === owner && (
        <ChatListDialog
          target={target}
          onClose={() => setTarget(undefined)}
          pinned={sessions.find((s) => s.id === target.id)?.pinned === true}
          onPin={() => togglePin(target.id)}
          onDelete={() => remove(target.id, true, !!target.pending)}
        />
      )}
    </>
  );
}
