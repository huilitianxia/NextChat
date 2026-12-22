import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import clsx from "clsx";
import { Path } from "../constant";
import Locale from "../locales";
import { useChatStore, DEFAULT_TOPIC } from "../store";
import { useMaskStore } from "../store/mask";
import { currentIdentity } from "../utils/identity-storage";
import { conversationTitle } from "../utils/conversation-title";
import {
  captureConversation,
  prepareConversationEdit,
} from "../utils/conversation-edit";
import CopyIcon from "../icons/copy.svg";
import ResetIcon from "../icons/reload.svg";
import ConfirmIcon from "../icons/confirm.svg";
import CancelIcon from "../icons/cancel.svg";
import { IconButton } from "./button";
import { List, ListItem, Modal, showConfirm } from "./ui-lib";
import { ContextPrompts, MaskConfig } from "./mask";
import styles from "./chat.module.scss";

export function SessionConfigModel(props: { onClose: () => void }) {
  const chatStore = useChatStore();
  const session = chatStore.currentSession();
  const maskStore = useMaskStore();
  const navigate = useNavigate();

  return (
    <div className="modal-mask">
      <Modal
        title={Locale.Context.Edit}
        onClose={() => props.onClose()}
        actions={[
          <IconButton
            key="reset"
            icon={<ResetIcon />}
            bordered
            text={Locale.Chat.Config.Reset}
            onClick={async () => {
              if (await showConfirm(Locale.Memory.ResetConfirm)) {
                chatStore.updateTargetSession(
                  session,
                  (session) => (session.memoryPrompt = ""),
                );
              }
            }}
          />,
          <IconButton
            key="copy"
            icon={<CopyIcon />}
            bordered
            text={Locale.Chat.Config.SaveAs}
            onClick={() => {
              navigate(Path.Masks);
              setTimeout(() => {
                maskStore.create(session.mask);
              }, 500);
            }}
          />,
        ]}
      >
        <MaskConfig
          mask={session.mask}
          updateMask={(updater) => {
            const mask = { ...session.mask };
            updater(mask);
            chatStore.updateTargetSession(
              session,
              (session) => (session.mask = mask),
            );
          }}
          shouldSyncFromGlobal
          extraListItems={
            session.mask.modelConfig.sendMemory ? (
              <ListItem
                className="copyable"
                title={`${Locale.Memory.Title} (${session.lastSummarizeIndex} of ${session.messages.length})`}
                subTitle={session.memoryPrompt || Locale.Memory.EmptyContent}
              ></ListItem>
            ) : (
              <></>
            )
          }
        ></MaskConfig>
      </Modal>
    </div>
  );
}

export function EditMessageModal(props: { onClose: () => void }) {
  const chatStore = useChatStore();
  const session = chatStore.currentSession();
  const [before] = useState(() => captureConversation(session));
  const [owner] = useState(currentIdentity);
  const [messages, setMessages] = useState(before.messages);
  const [topic, setTopic] = useState(
    before.topic === DEFAULT_TOPIC ? "" : before.topic,
  );
  const [error, setError] = useState("");
  const sameChat = before.id === session.id && owner === currentIdentity();
  const { onClose } = props;
  useEffect(() => {
    if (!sameChat) onClose();
  }, [sameChat, onClose]);
  if (!sameChat) return null;
  function confirm() {
    const store = useChatStore.getState();
    if (owner !== currentIdentity()) return;
    try {
      const live = store.currentSession();
      const patch = prepareConversationEdit(live, before, {
        id: before.id,
        topic: topic.trim() || DEFAULT_TOPIC,
        messages,
      });
      if (Object.keys(patch).length)
        store.updateTargetSession(live, (s) => Object.assign(s, patch));
      props.onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "未能保存修改，请稍后重试。");
    }
  }

  return (
    <div className={clsx("modal-mask", styles["conversation-edit"])}>
      <Modal
        title={Locale.Chat.EditMessage.Title}
        onClose={props.onClose}
        footer={
          error && (
            <div className={styles["edit-error"]} role="alert">
              {error}
            </div>
          )
        }
        actions={[
          <IconButton
            text={Locale.UI.Cancel}
            icon={<CancelIcon />}
            key="cancel"
            aria={Locale.UI.Cancel}
            onClick={() => {
              props.onClose();
            }}
          />,
          <IconButton
            type="primary"
            text={Locale.UI.Confirm}
            icon={<ConfirmIcon />}
            key="ok"
            aria={Locale.UI.Confirm}
            onClick={confirm}
          />,
        ]}
      >
        <List>
          <ListItem
            title={Locale.Chat.EditMessage.Topic.Title}
            subTitle={Locale.Chat.EditMessage.Topic.SubTitle}
          >
            <input
              type="text"
              className={styles["edit-title"]}
              aria-label={Locale.Chat.EditMessage.Topic.Title}
              autoComplete="off"
              placeholder={conversationTitle(before, DEFAULT_TOPIC)}
              value={topic}
              onChange={(e) => setTopic(e.currentTarget.value)}
            ></input>
          </ListItem>
        </List>
        <ContextPrompts
          editingHistory
          context={messages}
          updateContext={(updater) => {
            const newMessages = messages.slice();
            updater(newMessages);
            setMessages(newMessages);
          }}
        />
      </Modal>
    </div>
  );
}
