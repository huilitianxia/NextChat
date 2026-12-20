import DeleteIcon from "../icons/delete.svg";

import styles from "./home.module.scss";
import {
  DragDropContext,
  Droppable,
  Draggable,
  OnDragEndResponder,
} from "@hello-pangea/dnd";

import { useChatStore, DEFAULT_TOPIC } from "../store";
import { conversationTitle } from "../utils/conversation-title";
import { currentIdentity } from "../utils/identity-storage";

import Locale from "../locales";
import { useLocation, useNavigate } from "react-router-dom";
import { Path } from "../constant";
import { StudyIcon } from "./study-icon";
import { useRef, useEffect } from "react";
import { showConfirm } from "./ui-lib";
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

export function ChatItem(props: {
  onClick?: () => void;
  onDelete?: () => void;
  title: string;
  count: number;
  time: number;
  selected: boolean;
  id: string;
  index: number;
  narrow?: boolean;
}) {
  const draggableRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (props.selected && draggableRef.current) {
      draggableRef.current?.scrollIntoView({
        block: "center",
      });
    }
  }, [props.selected]);

  const { pathname: currentPath } = useLocation();
  return (
    <Draggable draggableId={`${props.id}`} index={props.index}>
      {(provided) => (
        <div
          className={clsx(styles["chat-item"], {
            [styles["chat-item-selected"]]:
              props.selected &&
              (currentPath === Path.Chat || currentPath === Path.Home),
          })}
          onClick={props.onClick}
          ref={(ele) => {
            draggableRef.current = ele;
            provided.innerRef(ele);
          }}
          {...provided.draggableProps}
          {...provided.dragHandleProps}
          aria-label={props.title}
          title={`${props.title}\n${Locale.ChatItem.ChatItemCount(
            props.count,
          )}\n${new Date(props.time).toLocaleString()}`}
        >
          {props.narrow ? (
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
              <div className={styles["chat-item-title"]}>
                {!props.count && props.selected && props.title === DEFAULT_TOPIC
                  ? "当前对话"
                  : props.title}
              </div>
              {props.count > 0 && (
                <time className={styles["chat-item-date"]}>
                  {shortTime(props.time)}
                </time>
              )}
            </>
          )}

          <button
            type="button"
            aria-label={`删除对话 ${props.title}`}
            className={styles["chat-item-delete"]}
            onClickCapture={(e) => {
              props.onDelete?.();
              e.preventDefault();
              e.stopPropagation();
            }}
          >
            <DeleteIcon />
          </button>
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

    moveSession(source.index, destination.index);
  };

  return (
    <DragDropContext onDragEnd={onDragEnd}>
      <Droppable droppableId="chat-list">
        {(provided) => (
          <div
            className={styles["chat-list"]}
            ref={provided.innerRef}
            {...provided.droppableProps}
          >
            {sessions.map((item, i) => (
              <ChatItem
                title={conversationTitle(item, DEFAULT_TOPIC)}
                time={item.lastUpdate}
                count={item.messages.length}
                key={item.id}
                id={item.id}
                index={i}
                selected={i === selectedIndex}
                onClick={() => {
                  navigate(Path.Chat);
                  selectSession(i);
                }}
                onDelete={async () => {
                  const owner = currentIdentity();
                  if (
                    (!props.narrow && !isMobileScreen) ||
                    (await showConfirm(Locale.Home.DeleteChat))
                  ) {
                    if (currentIdentity() !== owner) return;
                    const store = useChatStore.getState();
                    const liveIndex = store.sessions.findIndex(
                      (s) => s.id === item.id,
                    );
                    if (liveIndex >= 0) store.deleteSession(liveIndex);
                  }
                }}
                narrow={props.narrow}
              />
            ))}
            {provided.placeholder}
          </div>
        )}
      </Droppable>
    </DragDropContext>
  );
}
