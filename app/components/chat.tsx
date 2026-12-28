import { checkAbort } from "../utils/check-abort";
import { conversationTitle } from "../utils/conversation-title";
import {
  BACKUP_HINT,
  detectTransferFile,
  handoffInput,
  isBackupText,
} from "../utils/handoff-entry";
import { REFERENCE_MISSING } from "../utils/chat-references";
import {
  captureTurn,
  readingLocation,
  rememberReading,
  pageStart,
  revealTurn,
  type TurnLocation,
} from "../utils/chat-navigation";
import {
  browserOffline,
  OFFLINE_HINT,
  hasRetry,
  retryPreview,
  retryTarget,
} from "../utils/chat-retry";
import { timelinePatch } from "../utils/conversation-edit";
import { ContextMeter } from "./context-meter";
import {
  hideCredentials,
  privacyReview,
  reviewAttachment,
} from "../utils/local-privacy";
import { reuseAnswer } from "../utils/study-export";
import { needsReportRetry, readExportReport } from "../utils/report-protocol";
import { reportUploadMap } from "../utils/report-uploads";
import { LONG_CONTEXT_TOKENS } from "../utils/context-meter";
import { CampusDialog } from "./campus-dialog";
import juniorStyles from "./junior.module.scss";
import { lazyModal } from "./lazy-modal";
import {
  splitReasoning,
  isReasoningModel,
  EFFORT_LABELS,
} from "../utils/reasoning";
import { useWorkspacePreferences } from "../store/workspace-preferences";
import { useDebouncedCallback } from "use-debounce";
import React, {
  Fragment,
  RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";

import BrainIcon from "../icons/brain.svg";
import { DEFAULT_CONFIG } from "../store/config";
import { modelLabel } from "../utils/model-label";
import LoadingButtonIcon from "../icons/loading.svg";
import DeleteIcon from "../icons/clear.svg";
import ConfirmIcon from "../icons/confirm.svg";
import CloseIcon from "../icons/close.svg";

import BottomIcon from "../icons/bottom.svg";
import StopIcon from "../icons/pause.svg";
import {
  ChatMessage,
  createMessage,
  DEFAULT_TOPIC,
  SubmitKey,
  useAccessStore,
  useAppConfig,
  useChatStore,
} from "../store";

import {
  autoGrowTextArea,
  copyToClipboard,
  getMessageImages,
  getMessageTextContent,
  isVisionModel,
  useMobileScreen,
  selectOrCopy,
} from "../utils";

import {
  AttachmentImportDialog,
  ScanImportDialog,
  AttachmentImportChoice,
} from "./attachment-import-dialog";
import { QuizTracker } from "./quiz-tracker";
import { applyGradeRecord } from "../utils/quiz-progress";
import { WelcomeCard } from "./welcome-card";
import { TideMark, type HomeAction } from "./studio-symbol";
import { fileRequest } from "../utils/file-request";
import { readReportDraft, type ReportDraft } from "../utils/report-draft";
import {
  readSlideReply,
  reportFromDeck,
  type PresentationDraft,
} from "../utils/deck-schema";
import { suggestsArt, pictureRequest } from "../utils/studio-intent";
import type { ImageRevision } from "../utils/campus-types";
import { StudyIcon } from "./study-icon";
import { studyPrompt } from "../utils/study-prompt";
import { useCampusUI } from "../store/campus";
import { matchingAttachment } from "../utils/text-hit";
import type { SearchVisit, StudyLocation } from "../utils/study-collection";
import { useFinale } from "../store/finale";
import { clipToVault, useCapstone } from "../store/capstone";
import { matchSlash } from "../utils/slash-commands";
import {
  ATTACHMENT_ACCEPT,
  MAX_DOCUMENTS,
  MAX_FILES,
  MAX_IMAGES,
  ScanOptions,
  ScannedPdfError,
  AttachmentFileSizeError,
  AttachmentTextLimitError,
  DocumentAttachment,
  PdfPageRange,
  TextAttachment,
  attachmentKind,
  readDocumentAttachment,
  importWordExcerpt,
  messageWithAttachments,
  pdfPageLabel,
  validateAttachmentText,
} from "../utils/attachments";
import {
  AttachmentBudget,
  attachmentBudget,
  attachmentCharacterCount,
  attachmentCharacters,
  attachmentLimitLabel,
  attachmentOverflowLabel,
  attachmentSendIssue,
  savedAttachmentIssue,
  attachmentPrefixPercent,
  attachmentPages,
  documentSendLimit,
  DOCUMENT_SEND_PAGES,
  characterPrefix,
  fileSizeLabel,
  numberLabel,
} from "../utils/attachment-policy";
import { prepareImageAttachment } from "../utils/image-attachment";

import {
  chatFeature,
  ChatFeatures,
  FeatureNotice,
  PlainMessage,
} from "./chat-features";

import { ChatControllerPool } from "../client/controller";
import { ensurePromptCatalog, Prompt, usePromptStore } from "../store/prompt";
import Locale from "../locales";

import { IconButton } from "./button";
import styles from "./chat.module.scss";
import mobileStyles from "./mobile-chat.module.scss";
import { useSwipe } from "./mobile-gestures";
import { MobileThinking } from "./mobile-thinking";
import { IosInstallHint } from "./ios-install-hint";

import {
  Modal,
  Selector,
  Toast,
  showConfirm,
  showPrompt,
  showToast,
} from "./ui-lib";
import { useNavigate } from "react-router-dom";
import {
  CHAT_PAGE_SIZE,
  DEFAULT_TTS_ENGINE,
  ModelProvider,
  Path,
  REQUEST_TIMEOUT_MS,
  ServiceProvider,
} from "../constant";
import { Avatar, MaskAvatar } from "./emoji";
import { ChatCommandPrefix, useChatCommand, useCommand } from "../command";
import { prettyObject } from "../utils/format";
import { getClientConfig } from "../config/client";
import { useAllModels } from "../utils/hooks";
import { ClientApi, MultimodalContent } from "../client/api";
import { createTTSPlayer } from "../utils/audio";
import { lazyWithRetry } from "../utils/lazy-with-retry";
import clsx from "clsx";
import campusStyles from "./campus.module.scss";
import { assertSafePrompt } from "../utils/security-guard";
import { currentIdentity, identityStorageKey } from "../utils/identity-storage";
import { useChatDraft } from "../utils/chat-draft";
import { useReadReplies } from "../utils/reply-activity";
import { appendQuote } from "../utils/quoted-passage";
import { composerDraft } from "../utils/composer-draft";
import {
  CampusLauncher,
  CampusInvite,
  CampusContextBar,
  useCampusWorkspace,
} from "./campus-workspace";
import {
  openCampus,
  openStudio,
  useStudioBridge,
} from "../utils/studio-bridge";
import { isAudioFile, AUDIO_ACCEPT } from "../utils/audio-transcription";
import { WORKFLOWS } from "../config/workflow-templates";
const ReferenceLibrary = lazyModal(
  () => import("./reference-library"),
  "本会话资料库",
);
const AudioTranscriber = lazyModal(
  () => import("./audio-transcriber"),
  "音频转文字",
);
const PaperDesk = lazyModal(() => import("./paper-desk"), "整理 PDF");
const StudyCollection = lazyModal(
  () => import("./study-collection"),
  "学习成果",
);
const ImageStudio = lazyModal(() => import("./image-studio"), "画图改图");
const SlidePlanner = lazyModal(() => import("./slide-planner"), "做 PPT");
const LectureCheck = chatFeature("课件自测", () => import("./lecture-check"));
const SourceReader = lazyModal(() => import("./source-reader"), "已选内容预览");
const ImageAnnotator = lazyModal(
  () => import("./image-annotator"),
  "图片精修画布",
);
const PhotoCapture = lazyModal(() => import("./photo-capture"), "拍照识题");
const HandoffPreview = lazyModal(() => import("./chat-handoff"), "跨设备续聊");
const QuotePicker = lazyModal(() => import("./quote-picker"), "引用追问");
const PhotoViewer = lazyModal(() => import("./photo-viewer"), "图片预览");
type PreviewGroup = { items: string[]; initial: number };

function MessagePhoto({
  items,
  initial,
  onOpen,
}: PreviewGroup & { onOpen: (state: PreviewGroup) => void }) {
  const open = () => onOpen({ items, initial });
  // Preserve the original in-place image in exported answers. Uploaded
  // data URLs and private cache links must never go through an image proxy.
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className={
        items.length === 1
          ? styles["chat-message-item-image"]
          : styles["chat-message-item-image-multi"]
      }
      src={items[initial]}
      alt={`第 ${initial + 1} 张图片`}
      role="button"
      aria-haspopup="dialog"
      aria-label={`查看第 ${initial + 1} 张图片，共 ${items.length} 张`}
      title="查看大图"
      tabIndex={0}
      onClick={open}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          event.stopPropagation();
          if (!event.repeat) open();
        }
      }}
    />
  );
}
const DocumentRevision = lazyModal(
  () => import("./document-revision"),
  "修改并导出",
);
const ImageComparison = chatFeature(
  "图片对比",
  () => import("./image-comparison"),
);
const ReportReply = chatFeature(
  "报告排版",
  () => import("./report-reply"),
  ({ report }) => (
    <PlainMessage
      content={[report.note, report.title, report.body]
        .filter(Boolean)
        .join("\n\n")}
    />
  ),
);
const AssistantExports = chatFeature(
  "导出",
  () => import("./assistant-exports"),
);
const SourceCitations = chatFeature("来源", () => import("./source-citations"));

const ExportMessageModal = lazyModal(
  async () => ({ default: (await import("./exporter")).ExportMessageModal }),
  "导出对话",
);
const RealtimeChat = lazyModal(
  async () => ({ default: (await import("./realtime-chat")).RealtimeChat }),
  "实时语音",
);
const loadSpeechText = lazyWithRetry(() => import("markdown-to-txt"));
const loadEdgeVoice = lazyWithRetry(() => import("../utils/ms_edge_tts"));

const Markdown = chatFeature(
  "排版",
  async () => ({ default: (await import("./markdown")).Markdown }),
  PlainMessage,
);

export const SessionConfigModel = lazyModal(
  async () => ({
    default: (await import("./conversation-dialogs")).SessionConfigModel,
  }),
  "会话设置",
);
export const EditMessageModal = lazyModal(
  async () => ({
    default: (await import("./conversation-dialogs")).EditMessageModal,
  }),
  "编辑会话",
);

function PromptToast(props: {
  showToast?: boolean;
  showModal?: boolean;
  setShowModal: (_: boolean) => void;
}) {
  const chatStore = useChatStore();
  const session = chatStore.currentSession();
  const context = session.mask.context;

  return (
    <div className={styles["prompt-toast"]} key="prompt-toast">
      {props.showToast && context.length > 0 && (
        <div
          className={clsx(styles["prompt-toast-inner"], "clickable")}
          role="button"
          onClick={() => props.setShowModal(true)}
        >
          <BrainIcon />
          <span className={styles["prompt-toast-content"]}>
            {Locale.Context.Toast(context.length)}
          </span>
        </div>
      )}
      {props.showModal && (
        <SessionConfigModel onClose={() => props.setShowModal(false)} />
      )}
    </div>
  );
}

function subscribeConnectivity(update: () => void) {
  window.addEventListener("online", update);
  window.addEventListener("offline", update);
  return () => {
    window.removeEventListener("online", update);
    window.removeEventListener("offline", update);
  };
}

function useSubmitHandler() {
  const config = useAppConfig();
  const submitKey = config.submitKey;
  const isComposing = useRef(false);

  useEffect(() => {
    const onCompositionStart = () => {
      isComposing.current = true;
    };
    const onCompositionEnd = () => {
      isComposing.current = false;
    };

    window.addEventListener("compositionstart", onCompositionStart);
    window.addEventListener("compositionend", onCompositionEnd);

    return () => {
      window.removeEventListener("compositionstart", onCompositionStart);
      window.removeEventListener("compositionend", onCompositionEnd);
    };
  }, []);

  const shouldSubmit = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // Fix Chinese input method "Enter" on Safari
    if (e.keyCode == 229) return false;
    if (e.key !== "Enter") return false;
    if (e.key === "Enter" && (e.nativeEvent.isComposing || isComposing.current))
      return false;
    return (
      (config.submitKey === SubmitKey.AltEnter && e.altKey) ||
      (config.submitKey === SubmitKey.CtrlEnter && e.ctrlKey) ||
      (config.submitKey === SubmitKey.ShiftEnter && e.shiftKey) ||
      (config.submitKey === SubmitKey.MetaEnter && e.metaKey) ||
      (config.submitKey === SubmitKey.Enter &&
        !e.altKey &&
        !e.ctrlKey &&
        !e.shiftKey &&
        !e.metaKey)
    );
  };

  return {
    submitKey,
    shouldSubmit,
  };
}

export type RenderPrompt = Pick<Prompt, "title" | "content">;

export function PromptHints(props: {
  prompts: RenderPrompt[];
  onPromptSelect: (prompt: RenderPrompt) => void;
  onDismiss: () => void;
  input: RefObject<HTMLTextAreaElement>;
}) {
  const noPrompts = props.prompts.length === 0;
  const [selectIndex, setSelectIndex] = useState(0);
  const selectedRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setSelectIndex(0);
  }, [props.prompts.length]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        noPrompts ||
        e.target !== props.input.current ||
        e.defaultPrevented ||
        e.isComposing ||
        e.keyCode === 229 ||
        e.metaKey ||
        e.altKey ||
        e.ctrlKey ||
        e.shiftKey
      ) {
        return;
      }
      // arrow up / down to select prompt
      const changeIndex = (delta: number) => {
        e.stopPropagation();
        e.preventDefault();
        const nextIndex = Math.max(
          0,
          Math.min(props.prompts.length - 1, selectIndex + delta),
        );
        setSelectIndex(nextIndex);
        selectedRef.current?.scrollIntoView({
          block: "center",
        });
      };

      if (e.key === "ArrowUp") {
        changeIndex(1);
      } else if (e.key === "ArrowDown") {
        changeIndex(-1);
      } else if (e.key === "Escape") {
        e.preventDefault();
        props.onDismiss();
      } else if (e.key === "Enter") {
        const selectedPrompt = props.prompts.at(selectIndex);
        if (selectedPrompt) {
          e.preventDefault();
          props.onPromptSelect(selectedPrompt);
        }
      }
    };

    if (noPrompts) return;
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [props, noPrompts, selectIndex]);

  if (noPrompts) return null;
  return (
    <div className={styles["prompt-hints"]}>
      {props.prompts.map((prompt, i) => (
        <div
          ref={i === selectIndex ? selectedRef : null}
          className={clsx(styles["prompt-hint"], {
            [styles["prompt-hint-selected"]]: i === selectIndex,
          })}
          key={prompt.title + i.toString()}
          onClick={() => props.onPromptSelect(prompt)}
          onMouseEnter={() => setSelectIndex(i)}
        >
          <div className={styles["hint-title"]}>{prompt.title}</div>
          <div className={styles["hint-content"]}>{prompt.content}</div>
        </div>
      ))}
    </div>
  );
}

function ClearContextDivider() {
  const chatStore = useChatStore();
  const session = chatStore.currentSession();

  return (
    <div
      className={styles["clear-context"]}
      onClick={() =>
        chatStore.updateTargetSession(
          session,
          (session) => (session.clearContextIndex = undefined),
        )
      }
    >
      <div className={styles["clear-context-tips"]}>{Locale.Context.Clear}</div>
      <div className={styles["clear-context-revert-btn"]}>
        {Locale.Context.Revert}
      </div>
    </div>
  );
}

export function ChatAction(props: {
  text: string;
  icon: JSX.Element;
  onClick: () => void;
}) {
  const iconRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState({
    full: 16,
    icon: 16,
  });

  function updateWidth() {
    if (!iconRef.current || !textRef.current) return;
    const getWidth = (dom: HTMLDivElement) => dom.getBoundingClientRect().width;
    const textWidth = getWidth(textRef.current);
    const iconWidth = getWidth(iconRef.current);
    setWidth({
      full: textWidth + iconWidth,
      icon: iconWidth,
    });
  }

  return (
    <div
      className={clsx(styles["chat-input-action"], "clickable")}
      onClick={() => {
        props.onClick();
        setTimeout(updateWidth, 1);
      }}
      onMouseEnter={updateWidth}
      onTouchStart={updateWidth}
      style={
        {
          "--icon-width": `${width.icon}px`,
          "--full-width": `${width.full}px`,
        } as React.CSSProperties
      }
    >
      <div ref={iconRef} className={styles["icon"]}>
        {props.icon}
      </div>
      <div className={styles["text"]} ref={textRef}>
        {props.text}
      </div>
    </div>
  );
}

function useScrollToBottom(
  scrollRef: RefObject<HTMLDivElement>,
  messages: ChatMessage[],
  mobile: boolean,
) {
  const autoScroll = useRef(true);
  const lastTurn = messages.at(-1)?.id;
  const pinnedTop = useRef<number>();
  const pinnedHeight = useRef(0);
  const animation = useRef<number>();
  const pauseMotion = useCallback(() => {
    if (animation.current !== undefined)
      cancelAnimationFrame(animation.current);
    animation.current = undefined;
  }, []);
  useEffect(() => pauseMotion, [pauseMotion, mobile]);
  const touch = useRef<number>();
  const setAutoScroll = useCallback(
    (pinned: boolean) => {
      autoScroll.current = pinned;
      if (!pinned) {
        pinnedTop.current = undefined;
        pauseMotion();
      }
    },
    [pauseMotion],
  );
  const jumpLatest = useCallback(() => {
    const list = scrollRef.current;
    if (!autoScroll.current || !list) return;
    list.scrollTop = list.scrollHeight;
    pinnedTop.current = list.scrollTop;
    pinnedHeight.current = list.scrollHeight;
  }, [scrollRef]);
  const pinLatest = useCallback(() => {
    const list = scrollRef.current;
    if (!autoScroll.current || !list) return;
    if (
      !mobile ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      jumpLatest();
      return;
    }
    // One animation follows a moving target. Native smooth scroll restarts
    // on every token and can keep fighting a finger long after the user left.
    if (animation.current !== undefined || !list.clientHeight) return;
    let lastFrame = performance.now();
    const advance = (time: number) => {
      animation.current = undefined;
      if (
        !autoScroll.current ||
        list !== scrollRef.current ||
        !list.clientHeight
      )
        return;
      const distance = list.scrollHeight - list.clientHeight - list.scrollTop;
      const dt = Math.min(72, Math.max(5, time - lastFrame));
      lastFrame = time;
      const amount = 1 - Math.exp(-dt / 45);
      list.scrollTop += distance <= 3 ? distance : Math.ceil(distance * amount);
      pinnedHeight.current = list.scrollHeight;
      pinnedTop.current = list.scrollTop;
      if (distance > 3) animation.current = requestAnimationFrame(advance);
    };
    animation.current = requestAnimationFrame(advance);
  }, [scrollRef, mobile, jumpLatest]);
  const scrollDomToBottom = useCallback(() => {
    if (!messages.length) return;
    setAutoScroll(true);
    requestAnimationFrame(pinLatest);
  }, [messages.length, pinLatest, setAutoScroll]);

  useEffect(() => {
    if (messages.length && autoScroll.current) scrollDomToBottom();
  }, [messages, scrollDomToBottom]);

  useEffect(() => {
    const list = scrollRef.current;
    // Only conversations follow the bottom. The welcome screen is a tool list.
    if (!lastTurn) {
      autoScroll.current = true;
      if (list) list.scrollTop = 0;
      return;
    }
    if (!list || typeof ResizeObserver === "undefined") return;
    // WebKit may resolve fonts and late answer controls in the same delivery.
    // Defer scroll measurements until layout has settled.
    let queued: number | undefined;
    const observer = new ResizeObserver(() => {
      if (queued !== undefined) return;
      queued = requestAnimationFrame(() => {
        queued = undefined;
        pinLatest();
      });
    });
    observer.observe(list);
    // Equations, tables and export controls can load after the final stream event.
    const last = document.getElementById(`turn-${lastTurn}`);
    if (last && list.contains(last)) observer.observe(last);
    return () => {
      observer.disconnect();
      if (queued !== undefined) cancelAnimationFrame(queued);
    };
  }, [lastTurn, pinLatest, scrollRef]);

  return {
    autoScroll,
    jumpLatest,
    setAutoScroll,
    scrollDomToBottom,
    pinnedTop,
    pinnedHeight,
    touch,
  };
}

type TextRange = Pick<
  HTMLTextAreaElement,
  "selectionStart" | "selectionEnd" | "selectionDirection"
>;
function draftRange(input: HTMLTextAreaElement): TextRange {
  const { selectionStart, selectionEnd, selectionDirection } = input;
  return { selectionStart, selectionEnd, selectionDirection };
}
function restoreRange(input: HTMLTextAreaElement, range?: TextRange) {
  if (!range) return;
  input.setSelectionRange(
    range.selectionStart,
    range.selectionEnd,
    range.selectionDirection,
  );
}

function DraftEditor({
  value,
  change,
  canPreview,
  original,
  onClose,
}: {
  value: string;
  change: (text: string) => void;
  canPreview: boolean;
  original: RefObject<HTMLTextAreaElement>;
  onClose: () => void;
}) {
  const [preview, setPreview] = useState(false);
  const editor = useRef<HTMLTextAreaElement>(null);
  const range = useRef<TextRange>();
  const restore = useRef(true);
  function remember() {
    if (!preview && editor.current) range.current = draftRange(editor.current);
  }
  function finish() {
    remember();
    const target = original.current;
    onClose();
    requestAnimationFrame(() => {
      if (target?.isConnected && original.current === target) {
        target.focus({ preventScroll: true });
        restoreRange(target, range.current);
      }
    });
  }
  function togglePreview() {
    remember();
    setPreview(!preview);
    if (preview) {
      restore.current = true;
      requestAnimationFrame(
        () => editor.current?.focus({ preventScroll: true }),
      );
    }
  }
  return (
    <CampusDialog title="展开输入" onClose={finish}>
      <div className={styles.largeDraft}>
        <textarea
          ref={editor}
          data-initial-focus
          aria-label="完整草稿"
          value={value}
          hidden={preview}
          onFocus={(event) => {
            if (!restore.current) return;
            restore.current = false;
            if (!range.current && original.current)
              range.current = draftRange(original.current);
            restoreRange(event.currentTarget, range.current);
          }}
          onChange={(event) => change(event.currentTarget.value)}
          placeholder="在这里编辑问题或粘贴长段内容…"
        />
        {preview && (
          <section className={styles.draftPreview} aria-label="草稿预览">
            <Markdown content={value} fontSize={16} defaultShow />
          </section>
        )}
        <footer>
          <span>{Array.from(value).length.toLocaleString()} 字符</span>
          {canPreview && (
            <button
              type="button"
              aria-pressed={preview}
              disabled={!value.trim()}
              onClick={togglePreview}
            >
              {preview ? "继续编辑" : "预览排版"}
            </button>
          )}
          <button type="button" onClick={finish}>
            完成
          </button>
        </footer>
      </div>
    </CampusDialog>
  );
}

function ConversationModel({ compact = false }: { compact?: boolean }) {
  const chatStore = useChatStore();
  const session = chatStore.currentSession();

  const allModels = useAllModels();
  const models = useMemo(
    () =>
      allModels
        .filter(
          (model) =>
            model.available &&
            model.provider?.providerName === ServiceProvider.OpenAI,
        )
        .sort((a, b) => Number(!!b.isDefault) - Number(!!a.isDefault)),
    [allModels],
  );
  const currentModel = session.mask.modelConfig.model;
  const effort = useWorkspacePreferences((state) => state.effort);
  const [showModelSelector, setShowModelSelector] = useState(false);
  const label = modelLabel(
    currentModel,
    models.find((m) => m.name === currentModel)?.displayName,
  );
  const reasoning = isReasoningModel(currentModel);
  const handheld = useMobileScreen();
  const changeModel = (model: string) => {
    chatStore.updateTargetSession(session, (target) => {
      target.mask.modelConfig.model = model;
      target.mask.modelConfig.providerName = ServiceProvider.OpenAI;
      target.mask.syncGlobalConfig = false;
    });
  };
  if (!compact)
    return (
      <div className={styles.modelControl}>
        <button
          type="button"
          aria-label="切换模型"
          aria-haspopup="dialog"
          aria-expanded={showModelSelector}
          title={label}
          onClick={() => setShowModelSelector(true)}
        >
          <span>{label}</span>
          <StudyIcon name="down" />
        </button>
        {reasoning && <ReasoningEffortControl />}
        {showModelSelector && (
          <Selector
            title="切换模型"
            defaultSelectedValue={currentModel}
            items={models.map((m) => ({
              title: m.displayName || m.name,
              value: m.name,
            }))}
            onClose={() => setShowModelSelector(false)}
            onSelection={(selected) => {
              if (selected.length) changeModel(selected[0]);
            }}
          />
        )}
      </div>
    );
  return (
    <>
      <button
        type="button"
        aria-label={
          "模型与推理档位，" +
          label +
          (reasoning ? " · " + EFFORT_LABELS[effort] : "")
        }
        aria-expanded={showModelSelector}
        aria-haspopup="dialog"
        className={mobileStyles.modelPicker}
        onClick={() => setShowModelSelector(true)}
      >
        <span>{label}</span>
        {reasoning && <span>{EFFORT_LABELS[effort]}</span>}
        <StudyIcon name="down" />
      </button>
      {showModelSelector && (
        <CampusDialog
          title="模型与推理档位"
          sheet
          onClose={() => setShowModelSelector(false)}
        >
          {reasoning && (
            <div className={mobileStyles.sheetEffort}>
              <span>
                思考强度 · {handheld ? EFFORT_LABELS[effort] : effort}
              </span>
              <ReasoningEffortControl />
            </div>
          )}
          <div
            className={mobileStyles.sheetGrid}
            role="group"
            aria-label="可用模型"
          >
            {models.map((model) => (
              <button
                key={model.name}
                type="button"
                aria-pressed={currentModel === model.name}
                onClick={() => changeModel(model.name)}
              >
                {currentModel === model.name && <TideMark size={20} />}
                {modelLabel(model.name, model.displayName)}
              </button>
            ))}
          </div>
        </CampusDialog>
      )}
    </>
  );
}

export function ChatActions(props: {
  compact: boolean;
  mobile?: boolean;
  uploadImage: () => void;
  openCamera: () => void;
  openTools: () => void;
  toolsOpen: boolean;
  uploading: boolean;
  pythonSimulation?: boolean;
}) {
  const chatStore = useChatStore();
  const session = chatStore.currentSession();
  const currentModel = session.mask.modelConfig.model;

  const activeTools = [
    session.webSearch && "联网已开启",
    props.pythonSimulation && "Python 仿真已开启",
  ]
    .filter(Boolean)
    .join("，");
  const moreTools = (
    <button
      type="button"
      aria-label="+ 更多工具"
      title={activeTools || "更多工具"}
      className={mobileStyles.moreTools}
      aria-expanded={props.toolsOpen}
      aria-haspopup="dialog"
      onClick={props.openTools}
    >
      <StudyIcon name="add" />
      <span>更多工具</span>
      {activeTools && (
        <span
          className={mobileStyles.searchDot}
          role="img"
          aria-label={activeTools}
        />
      )}
    </button>
  );

  if (props.compact) {
    return (
      <>
        <div
          className={mobileStyles.coreActions}
          role="group"
          aria-label="快捷工具"
        >
          <button
            type="button"
            aria-label="拍照识题"
            title="拍照识题"
            onClick={props.openCamera}
            disabled={props.uploading}
          >
            <StudyIcon name="camera" />
            <span className={mobileStyles.toolText}>拍照识题</span>
          </button>
          <button
            type="button"
            onClick={props.uploadImage}
            disabled={props.uploading}
            aria-label="添加图片、PDF、Word 或文本文件"
            title="添加文件或图片"
          >
            {props.uploading ? (
              <LoadingButtonIcon />
            ) : (
              <StudyIcon name="attach" />
            )}
            <span className={mobileStyles.toolText}>
              {props.uploading ? "读取中" : "文件"}
            </span>
          </button>
          {!props.mobile && <ConversationModel compact />}
          {moreTools}
        </div>
      </>
    );
  }

  return (
    <div className={styles["chat-input-actions"]}>
      <IconButton
        icon={
          props.uploading ? <LoadingButtonIcon /> : <StudyIcon name="attach" />
        }
        text={props.uploading ? "正在读取…" : "添加文件"}
        aria="添加图片、PDF、Word 或文本文件"
        title={`图片、PDF、Word、PPTX、Excel、文本及代码最多 100 MB。DXF、DWG 最多 32 MB。${attachmentLimitLabel(
          attachmentBudget(currentModel, session.contextWindow),
        )}`}
        onClick={props.uploadImage}
        disabled={props.uploading}
      />
      {moreTools}
      {ChatControllerPool.hasPending() && (
        <IconButton
          icon={<StopIcon />}
          text="停止生成"
          onClick={() => ChatControllerPool.stopAll()}
        />
      )}
    </div>
  );
}

export function DeleteImageButton(props: {
  deleteImage: () => void;
  disabled?: boolean;
  label?: string;
}) {
  return (
    <button
      type="button"
      aria-label={props.label ?? "移除图片"}
      title={props.label ?? "移除图片"}
      disabled={props.disabled}
      className={styles["delete-image"]}
      onClick={props.deleteImage}
    >
      <DeleteIcon />
    </button>
  );
}

export function ShortcutKeyModal(props: { onClose: () => void }) {
  const isMac = navigator.platform.toUpperCase().indexOf("MAC") >= 0;
  const shortcuts = [
    {
      title: Locale.Chat.ShortcutKey.newChat,
      keys: isMac ? ["⌘", "Shift", "O"] : ["Ctrl", "Shift", "O"],
    },
    { title: Locale.Chat.ShortcutKey.focusInput, keys: ["Shift", "Esc"] },
    {
      title: Locale.Chat.ShortcutKey.copyLastCode,
      keys: isMac ? ["⌘", "Shift", ";"] : ["Ctrl", "Shift", ";"],
    },
    {
      title: Locale.Chat.ShortcutKey.copyLastMessage,
      keys: isMac ? ["⌘", "Shift", "C"] : ["Ctrl", "Shift", "C"],
    },
    {
      title: Locale.Chat.ShortcutKey.showShortcutKey,
      keys: isMac ? ["⌘", "/"] : ["Ctrl", "/"],
    },
    {
      title: Locale.Chat.ShortcutKey.clearContext,
      keys: isMac
        ? ["⌘", "Shift", "backspace"]
        : ["Ctrl", "Shift", "backspace"],
    },
  ];
  return (
    <div className="modal-mask">
      <Modal
        title={Locale.Chat.ShortcutKey.Title}
        onClose={props.onClose}
        actions={[
          <IconButton
            type="primary"
            text={Locale.UI.Confirm}
            icon={<ConfirmIcon />}
            key="ok"
            onClick={() => {
              props.onClose();
            }}
          />,
        ]}
      >
        <div className={styles["shortcut-key-container"]}>
          <div className={styles["shortcut-key-grid"]}>
            {shortcuts.map((shortcut, index) => (
              <div key={index} className={styles["shortcut-key-item"]}>
                <div className={styles["shortcut-key-title"]}>
                  {shortcut.title}
                </div>
                <div className={styles["shortcut-key-keys"]}>
                  {shortcut.keys.map((key, i) => (
                    <div key={i} className={styles["shortcut-key"]}>
                      <span>{key}</span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </Modal>
    </div>
  );
}

const ReasoningEffortControl = chatFeature(
  "思考深度",
  () => import("./reasoning-effort"),
);
const ReasoningCapsule = chatFeature(
  "思考过程",
  () => import("./reasoning-capsule"),
);
const SelectionActions = chatFeature(
  "选文操作",
  () => import("./selection-actions"),
);
const WorkspaceTheme = lazyModal<{ onClose: () => void }>(
  () => import("./workspace-theme"),
  "外观设置",
);
const MessageActions = chatFeature(
  "消息操作",
  () => import("./message-actions"),
);
const TocRail = chatFeature("章节大纲", () => import("./toc-rail"));
const ContextCompactor = chatFeature(
  "浓缩前文",
  () => import("./context-compactor"),
);
const VoiceDictation = chatFeature("语音", () => import("./voice-dictation"));
const SlashAutocomplete = chatFeature("快捷指令", async () => ({
  default: (await import("./prompt-macros")).SlashAutocomplete,
}));

function _Chat() {
  type RenderMessage = ChatMessage & { preview?: boolean };

  const chatStore = useChatStore();
  const session = chatStore.currentSession();
  const [libraryOpen, setLibraryOpen] = useState(false),
    [audioOpen, setAudioOpen] = useState(false),
    [audioFile, setAudioFile] = useState<File>(),
    [editImage, setEditImage] = useState("");
  const pendingImageEdit = useCampusUI((state) => state.pendingImageEdit);
  useEffect(() => {
    setEditImage("");
  }, [session.id]);
  useEffect(() => {
    if (!pendingImageEdit) return;
    if (
      pendingImageEdit.owner === currentIdentity() &&
      pendingImageEdit.sessionId === session.id
    )
      setEditImage(pendingImageEdit.src);
    useCampusUI.getState().clearImageEdit();
  }, [pendingImageEdit, session.id]);
  const draft = composerDraft(session);
  const files = useSyncExternalStore(draft.subscribe, draft.read);
  const {
    images: attachImages,
    documents,
    sources: imageSources,
    originals: originalImages,
  } = files;
  const [editSelection, setEditSelection] = useState(0);
  const config = useAppConfig();
  const fontSize =
    config.fontSize === DEFAULT_CONFIG.fontSize ? 16 : config.fontSize;
  const fontFamily = config.fontFamily;

  const [showExport, setShowExport] = useState(false);

  const inputRef = useRef<HTMLTextAreaElement>(null);
  const [userInput, setUserInput] = useChatDraft(session);
  const [handoff, setHandoff] = useState<File | string>();
  useStudioBridge(session.id, setUserInput);
  const {
    active: withTools,
    sheet,
    conversationVisible,
  } = useCampusWorkspace();
  useReadReplies(session, conversationVisible);
  const sheetSwipe = useSwipe("y", (down) =>
    down ? sheet?.dismiss() : sheet?.resize(true),
  );
  const originals = useMemo(() => {
    let previous = "";
    const result = new Map<string, string>();
    for (const message of session.messages) {
      if (message.role === "user") previous = getMessageTextContent(message);
      else result.set(message.id, previous);
    }
    return result;
  }, [session.messages]);
  const [collectionOpen, setCollectionOpen] = useState<
    false | "collection" | "history"
  >(false);
  const [historyQuery, setHistoryQuery] = useState("");
  const [searchVisit, setSearchVisit] = useState<SearchVisit>();
  const [commandKey, setCommandKey] = useState("Ctrl");
  useEffect(() => {
    if (navigator.platform?.toUpperCase().includes("MAC")) setCommandKey("⌘");
  }, []);
  const readerOwner = currentIdentity();
  const bookmark = identityStorageKey(
    "chat-reading-" + session.id,
    readerOwner,
  );
  const [locate, setLocate] = useState<TurnLocation | undefined>(() =>
    readingLocation(bookmark, session.id),
  );
  const pendingCommand = useCampusUI((state) => state.command);
  const launchHome = useRef(launch);
  launchHome.current = launch;
  useEffect(() => {
    if (!pendingCommand) return;
    if (pendingCommand.owner === currentIdentity()) {
      if (pendingCommand.kind === "draft") {
        setUserInput(pendingCommand.text);
        requestAnimationFrame(() => inputRef.current?.focus());
      }
      if (pendingCommand.kind === "append") {
        setUserInput((input) =>
          input.trim()
            ? input + pendingCommand.text
            : pendingCommand.text.replace(/^\n+/, ""),
        );
        requestAnimationFrame(() => inputRef.current?.focus());
      }
      if (
        pendingCommand.kind === "collection" ||
        pendingCommand.kind === "history"
      ) {
        setHistoryQuery(
          pendingCommand.kind === "history" ? pendingCommand.query || "" : "",
        );
        setSearchVisit(undefined);
        setCollectionOpen(pendingCommand.kind);
      }
      if (pendingCommand.kind === "launch")
        launchHome.current(pendingCommand.action);
      if (pendingCommand.kind === "locate") {
        if (session.id !== pendingCommand.target.sessionId) return;
        setSearchVisit(pendingCommand.visit);
        setLocate({
          ...pendingCommand.target,
          needle: pendingCommand.visit?.query,
        });
      }
      if (pendingCommand.kind === "library") setLibraryOpen(true);
      if (pendingCommand.kind === "encoder") openCampus({ page: "encoder" });
    }
    useCampusUI.getState().clearCommand();
  }, [pendingCommand, setUserInput, session.id]);
  const [isLoading, setIsLoading] = useState(false);
  const [pythonSimulation, setPythonSimulation] = useState(false);
  const { submitKey, shouldSubmit } = useSubmitHandler();
  const scrollRef = useRef<HTMLDivElement>(null);
  const isMobileScreen = useMobileScreen();
  const {
    autoScroll,
    jumpLatest,
    setAutoScroll,
    scrollDomToBottom,
    pinnedTop,
    pinnedHeight,
    touch,
  } = useScrollToBottom(scrollRef, session.messages, isMobileScreen);
  const [hitBottom, setHitBottom] = useState(true);
  // The PDF and diagram panes can also leave a phone-sized chat on desktop.
  const [narrowPane, setNarrowPane] = useState(false);
  useEffect(() => {
    // The empty desktop chat shares its grid with the still-mounted composer.
    const pane = scrollRef.current?.parentElement;
    if (
      isMobileScreen ||
      withTools ||
      !pane ||
      typeof ResizeObserver === "undefined"
    )
      return;
    let frame = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() =>
        setNarrowPane(pane.clientWidth < 778),
      );
    });
    observer.observe(pane);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [session.id, isMobileScreen, withTools]);
  const compactTools = isMobileScreen || narrowPane || withTools;
  const [mobilePanel, setMobilePanel] = useState<
    "tools" | "header" | "theme" | "outline" | null
  >(null);
  const [messageMenu, setMessageMenu] = useState<string>();
  const [previewPhotos, setPreviewPhotos] = useState<PreviewGroup>();
  const [quoteSource, setQuoteSource] = useState<{
    id: string;
    text: string;
  }>();
  const [cameraOpen, setCameraOpen] = useState(false);
  const [attachmentsOpen, setAttachmentsOpen] = useState(false);
  const [studio, setStudio] = useState<
    "slides" | "image" | "paper" | "draft" | null
  >(null);
  const [artDraft, setArtDraft] = useState<{ text: string; src?: string }>();
  const [previewId, setPreviewId] = useState<string>();
  const navigate = useNavigate();
  const [uploading, setUploading] = useState(false);
  const [revisionId, setRevisionId] = useState<string>();
  const revisionDocument = documents.find((doc) => doc.id === revisionId);
  const previewDocument = documents.find((doc) => doc.id === previewId);
  const [dragging, setDragging] = useState(false);
  const [attachmentError, setAttachmentError] = useState("");
  const offline = useSyncExternalStore(
    subscribeConnectivity,
    browserOffline,
    () => false,
  );
  useEffect(() => {
    if (!offline)
      setAttachmentError((old) => (old === OFFLINE_HINT ? "" : old));
  }, [offline]);
  const [attachmentToast, setAttachmentToast] = useState("");
  const attachmentToastTimer = useRef<number>();
  const [importDialog, setImportDialog] = useState<{
    sourceFile?: File;
    fileName: string;
    overflow: AttachmentTextLimitError;
    budget: AttachmentBudget;
    alreadyAttached: number;
  } | null>(null);
  const [scanFile, setScanFile] = useState<{
    sourceFile: File;
    fileName: string;
    scan: ScanOptions;
  }>();
  const scanChoice = useRef<((range: PdfPageRange | false) => void) | null>(
    null,
  );
  const [copiedMessage, setCopiedMessage] = useState<string | null>(null);
  const copyTimer = useRef<number>();
  useEffect(() => () => window.clearTimeout(copyTimer.current), []);
  const dragDepth = useRef(0);
  const uploadInProgress = useRef(false);
  const uploadController = useRef<AbortController | null>(null);
  const importChoice = useRef<
    ((choice: AttachmentImportChoice) => void) | null
  >(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      uploadController.current?.abort();
      importChoice.current?.(null);
      importChoice.current = null;
      scanChoice.current?.(false);
      scanChoice.current = null;
      window.clearTimeout(attachmentToastTimer.current);
    };
  }, []);

  // prompt hints
  const [promptHints, setPromptHints] = useState<RenderPrompt[]>([]);
  const hintRequest = useRef(0);
  const onSearch = useDebouncedCallback(
    async (text: string, request: number) => {
      const current = () =>
        hintRequest.current === request &&
        currentIdentity() === readerOwner &&
        inputRef.current?.value === "/" + text;
      if (!current()) return;
      const showMatches = () =>
        setPromptHints(usePromptStore.getState().search(text));
      showMatches();
      if ((await ensurePromptCatalog()) && current()) showMatches();
    },
    100,
    { leading: true, trailing: true },
  );

  // auto grow input
  const [inputRows, setInputRows] = useState(1);
  const measure = useDebouncedCallback(
    () => {
      const rows = inputRef.current ? autoGrowTextArea(inputRef.current) : 1;
      setInputRows(Math.min(20, rows));
    },
    100,
    {
      leading: true,
      trailing: true,
    },
  );

  useEffect(() => {
    measure();
  }, [measure, userInput, fontSize, fontFamily, isMobileScreen]);
  useEffect(() => {
    const input = inputRef.current;
    if (!input || typeof ResizeObserver === "undefined") return;
    let lastWidth = 0;
    let frame = 0;
    const observer = new ResizeObserver(([entry]) => {
      const width = entry.contentRect.width;
      if (width !== lastWidth && width > 0) {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => measure());
      }
      lastWidth = width;
    });
    observer.observe(input);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      measure.cancel();
    };
  }, [measure]);

  // chat commands shortcuts
  const chatCommands = useChatCommand({
    new: () => chatStore.newSession(),
    newm: () => navigate(Path.NewChat),
    prev: () => chatStore.nextSession(-1),
    next: () => chatStore.nextSession(1),
    clear: () =>
      chatStore.updateTargetSession(
        session,
        (session) => (session.clearContextIndex = session.messages.length),
      ),
    fork: () => chatStore.forkSession(),
    del: async () => {
      const owner = currentIdentity();
      if (!(await showConfirm(Locale.Home.DeleteChat))) return;
      const store = useChatStore.getState();
      if (currentIdentity() === owner && store.currentSession() === session)
        store.deleteSession(store.currentSessionIndex);
    },
  });

  // only search prompts when user input is short
  const SEARCH_TEXT_LIMIT = 30;
  const onInput = (text: string) => {
    const request = ++hintRequest.current;
    setUserInput(text);
    if (!text.startsWith("/") || text.trim().length >= SEARCH_TEXT_LIMIT)
      onSearch.cancel();
    if (matchSlash(text, useFinale.getState().macros).length) {
      onSearch.cancel();
      setPromptHints([]);
      return;
    }
    const n = text.trim().length;

    // clear search results
    if (n === 0) {
      setPromptHints([]);
    } else if (text.match(ChatCommandPrefix)) {
      setPromptHints(chatCommands.search(text));
    } else if (
      text.startsWith("/") &&
      !config.disablePromptHint &&
      n < SEARCH_TEXT_LIMIT
    ) {
      onSearch(text.slice(1), request);
    } else {
      setPromptHints((hints) => (hints.length ? [] : hints));
    }
  };

  const preparing = useRef(false);
  const lastTemplate = useRef("");
  const [lastQuote, setLastQuote] = useState<ReturnType<typeof appendQuote>>();
  useEffect(() => {
    if (lastQuote && !userInput.startsWith(lastQuote.next))
      setLastQuote(undefined);
  }, [lastQuote, userInput]);
  const insertQuote = (text: string) => {
    const insertion = appendQuote(userInput, text);
    if (!insertion) return showToast("请选择一段较短的文字再试。");
    lastTemplate.current = "";
    onInput(insertion.next);
    setQuoteSource(undefined);
    setLastQuote(insertion);
    const field = inputRef.current;
    requestAnimationFrame(() => {
      if (!field?.isConnected || field.value !== insertion.next) return;
      field.focus({ preventScroll: true });
      field.setSelectionRange(field.value.length, field.value.length);
      field.scrollTop = field.scrollHeight;
    });
  };
  const insertTemplate = (prompt: string) => {
    // Switching an untouched suggestion must not discard a student's own draft.
    const draft =
      lastTemplate.current && userInput.endsWith(lastTemplate.current)
        ? userInput.slice(0, -lastTemplate.current.length)
        : userInput;
    const prefix = draft.trim() ? draft.trimEnd() + "\n\n" : "";
    lastTemplate.current = prompt;
    onInput(prefix + prompt);
    inputRef.current?.focus();
  };
  function reportAttachmentError(message: string) {
    setAttachmentError(message);
    setAttachmentToast(message);
    window.clearTimeout(attachmentToastTimer.current);
    attachmentToastTimer.current = window.setTimeout(
      () => setAttachmentToast(""),
      6500,
    );
  }

  const doSubmit = (userInput: string) => {
    if (uploadInProgress.current || preparing.current) return;
    if (userInput.trim() === "" && !attachImages.length && !documents.length)
      return;
    if (isBackupText(userInput)) return reportAttachmentError(BACKUP_HINT);
    const packet = handoffInput(userInput);
    if (packet) {
      setHandoff(packet);
      setUserInput("");
      return;
    }
    const redacted = hideCredentials(userInput);
    if (redacted !== userInput) {
      setUserInput(redacted);
      reportAttachmentError(privacyReview);
      return;
    }
    const issue = attachmentSendIssue(documents);
    if (issue) return reportAttachmentError(issue);
    if (attachImages.length && !isVisionModel(session.mask.modelConfig.model)) {
      reportAttachmentError(
        "当前模型不支持图片，请切换支持视觉的模型，或移除图片后发送。",
      );
      return;
    }
    const budget = attachmentBudget(
      session.mask.modelConfig.model,
      session.contextWindow,
    );
    const documentCharacters = attachmentCharacters(documents);
    if (documentCharacters > budget.limit) {
      reportAttachmentError(
        `${attachmentOverflowLabel(documentCharacters, budget)}请分次发送。`,
      );
      return;
    }
    const matchCommand = chatCommands.match(userInput);
    if (matchCommand.matched) {
      setUserInput("");
      setPromptHints([]);
      matchCommand.invoke();
      return;
    }
    if (browserOffline()) return;
    try {
      assertSafePrompt(messageWithAttachments(userInput, documents));
    } catch (e) {
      setAttachmentError((e as Error).message);
      return;
    }
    setIsLoading(true);
    preparing.current = true;
    const sentOwner = currentIdentity(),
      sentSession = session.id;
    chatStore
      .onUserInput(
        messageWithAttachments(userInput, documents),
        attachImages,
        undefined,
        pythonSimulation,
        undefined,
        documents.length ? attachmentPages(documents) : undefined,
      )
      .then(() => {
        draft.sent(files);
        setUserInput((draft) => (draft === userInput ? "" : draft));
      })
      .catch((e) => {
        if (
          sentOwner !== currentIdentity() ||
          useChatStore.getState().currentSession().id !== sentSession
        )
          return;
        reportAttachmentError((e as Error).message);
      })
      .finally(() => {
        preparing.current = false;
        setIsLoading(false);
      });
    setAttachmentError("");
    chatStore.setLastInput(userInput);
    setSearchVisit(undefined);
    setPromptHints([]);
    if (!isMobileScreen) inputRef.current?.focus();
    scrollToBottom();
  };

  const onPromptSelect = (prompt: RenderPrompt) => {
    hintRequest.current++;
    onSearch.cancel();
    setPromptHints([]);
    const command = chatCommands.match(prompt.content);
    if (ChatCommandPrefix.test(userInput) && command.matched) {
      setUserInput("");
      command.invoke();
    } else {
      setUserInput(prompt.content);
      inputRef.current?.focus();
    }
  };

  // stop response
  const onUserStop = (messageId: string) => {
    ChatControllerPool.stop(session.id, messageId);
  };

  useEffect(() => {
    chatStore.updateTargetSession(session, (session) => {
      const stopTiming = Date.now() - REQUEST_TIMEOUT_MS;
      session.messages.forEach((m) => {
        const request =
          ChatControllerPool.controllers[
            ChatControllerPool.key(session.id, m.id)
          ];
        if (request && !request.signal.aborted) return;

        // Check for stale messages restored without an active request.
        if (
          !m.replyNotice &&
          (m.isError || new Date(m.date).getTime() < stopTiming)
        ) {
          if (m.streaming) {
            m.streaming = false;
          }

          if (m.content.length === 0) {
            m.isError = true;
            m.content = prettyObject({
              error: true,
              message: "empty response",
            });
          }
        }
      });

      // A new default should not move a conversation already in progress to a different model.
      if (session.mask.syncGlobalConfig) {
        const { model, providerName } = session.mask.modelConfig;
        session.mask.modelConfig = {
          ...config.modelConfig,
          ...(session.messages.length && model ? { model, providerName } : {}),
        };
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session]);

  const pictureIntent =
    !documents.length && !pythonSimulation && !isLoading
      ? pictureRequest(userInput, attachImages.length)
      : undefined;
  function enterPicture() {
    if (uploadInProgress.current || preparing.current || isLoading) return;
    const redacted = hideCredentials(userInput);
    if (redacted !== userInput) {
      setUserInput(redacted);
      reportAttachmentError(privacyReview);
      return;
    }
    const src = pictureIntent === "edit" ? attachImages[0] : undefined;
    setArtDraft({ text: userInput, src });
    if (src) setEditImage(src);
    else setStudio("image");
  }
  function submitDraft() {
    if (pictureIntent) enterPicture();
    else doSubmit(userInput);
  }
  function closeArt() {
    setEditImage("");
    setStudio(null);
    setArtDraft(undefined);
  }
  function chatInstead() {
    if (!artDraft) return;
    closeArt();
    doSubmit(artDraft.text);
  }

  // check if should send message
  const onInputKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // if ArrowUp and no userInput, fill with last input
    if (
      e.key === "ArrowUp" &&
      userInput.length <= 0 &&
      !(e.metaKey || e.altKey || e.ctrlKey)
    ) {
      setUserInput(chatStore.lastInput ?? "");
      e.preventDefault();
      return;
    }
    if (shouldSubmit(e) && promptHints.length === 0) {
      submitDraft();
      e.preventDefault();
    }
  };
  const messageForReuse = useCallback(
    (message: ChatMessage) => {
      const text = getMessageTextContent(message);
      return message.role === "assistant"
        ? reuseAnswer(
            text,
            originals.get(message.id)?.split("[附件：", 1)[0] ?? "",
            message.presentationDraft,
            readReportDraft(message.reportDraft),
          )
        : text;
    },
    [originals],
  );
  const onRightClick = (e: any, message: ChatMessage) => {
    // copy to clipboard
    if (selectOrCopy(e.currentTarget, messageForReuse(message))) {
      if (userInput.length === 0) {
        setUserInput(messageForReuse(message));
      }

      e.preventDefault();
    }
  };

  const deleteMessage = (msgId?: string) => {
    chatStore.updateTargetSession(session, (session) => {
      if (!msgId || !session.messages.some((m) => m.id === msgId)) return;
      Object.assign(
        session,
        timelinePatch(
          session,
          session.messages.filter((m) => m.id !== msgId),
        ),
      );
    });
  };

  const editMessage = async (message: ChatMessage) => {
    setMessageMenu(undefined);
    const owner = currentIdentity();
    const original = getMessageTextContent(message);
    const newMessage = await showPrompt(Locale.Chat.Actions.Edit, original, 10);
    if (
      newMessage === null ||
      newMessage === original ||
      owner !== currentIdentity()
    )
      return;
    let newContent: string | MultimodalContent[] = newMessage;
    const images = getMessageImages(message);
    if (images.length > 0) {
      newContent = [{ type: "text", text: newMessage }];
      for (let i = 0; i < images.length; i++) {
        newContent.push({
          type: "image_url",
          image_url: {
            url: images[i],
          },
        });
      }
    }
    chatStore.updateTargetSession(session, (session) => {
      const m = session.mask.context
        .concat(session.messages)
        .find((m) => m.id === message.id);
      if (m) {
        if (m.streaming || getMessageTextContent(m) !== original) {
          showToast("原消息已更新，未覆盖最新内容。");
          return;
        }
        if (session.messages.includes(m)) {
          Object.assign(
            session,
            timelinePatch(
              session,
              session.messages.map((current) =>
                current === m ? { ...m, content: newContent } : current,
              ),
            ),
          );
        } else m.content = newContent;
      }
    });
  };

  const onDelete = async (msgId: string) => {
    setMessageMenu(undefined);
    const owner = currentIdentity();
    if ((await showConfirm("删除这条消息？")) && owner === currentIdentity())
      deleteMessage(msgId);
  };

  const onResend = (message: ChatMessage) => {
    if (browserOffline())
      return showToast("当前离线。原回复已保留，联网后请重试。");
    const target = retryTarget(session.messages, message.id);
    if (!target)
      return showToast("找不到对应的完整问题，请复制需要的内容重新提问。");
    const { question: userMessage, answer: botMessage } = target;
    const textContent = getMessageTextContent(userMessage);
    const images = getMessageImages(userMessage);
    const issue = savedAttachmentIssue(textContent);
    if (issue)
      return reportAttachmentError(issue + " 请重新添加原附件并选择范围。");
    setIsLoading(true);
    chatStore
      .onUserInput(
        textContent,
        images,
        undefined,
        pythonSimulation,
        botMessage ? [userMessage.id, botMessage.id] : [userMessage.id],
        userMessage.attachmentPageCount,
      )
      .catch((error: Error) => reportAttachmentError(error.message))
      .finally(() => setIsLoading(false));
    if (!isMobileScreen) inputRef.current?.focus();
  };

  const onPinMessage = (message: ChatMessage) => {
    chatStore.updateTargetSession(session, (session) =>
      session.mask.context.push(message),
    );

    showToast(Locale.Chat.Actions.PinToastContent, {
      text: Locale.Chat.Actions.PinToastAction,
      onClick: () => {
        setShowPromptModal(true);
      },
    });
  };

  const accessStore = useAccessStore();
  const [speechStatus, setSpeechStatus] = useState(false);
  const speech = useRef<ReturnType<typeof createTTSPlayer> | null>(null);
  useEffect(
    () => () => {
      const player = speech.current;
      speech.current = null;
      player?.stop();
    },
    [],
  );

  async function openaiSpeech(text: string) {
    if (speech.current) {
      const player = speech.current;
      speech.current = null;
      player.stop();
      setSpeechStatus(false);
      return;
    }
    const player = createTTSPlayer();
    speech.current = player;
    setSpeechStatus(true);
    const finish = () => {
      if (speech.current !== player) return;
      speech.current = null;
      player.stop();
      setSpeechStatus(false);
    };
    try {
      // Initialise audio inside the tap. The optional voices and Markdown
      // converter should never delay the composer or a normal voice input.
      player.init();
      const config = useAppConfig.getState();
      let audioBuffer: ArrayBuffer;
      const [{ markdownToTxt }, edge] = await Promise.all([
        loadSpeechText(),
        config.ttsConfig.engine !== DEFAULT_TTS_ENGINE
          ? loadEdgeVoice()
          : undefined,
      ]);
      if (speech.current !== player) return;
      const textContent = markdownToTxt(text);
      if (edge) {
        const edgeVoiceName = accessStore.edgeVoiceName();
        const tts = new edge.MsEdgeTTS();
        await tts.setMetadata(
          edgeVoiceName,
          edge.OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3,
        );
        if (speech.current !== player) return;
        audioBuffer = await tts.toArrayBuffer(textContent);
      } else {
        const api = new ClientApi(ModelProvider.GPT);
        audioBuffer = await api.llm.speech({
          model: config.ttsConfig.model,
          input: textContent,
          voice: config.ttsConfig.voice,
          speed: config.ttsConfig.speed,
        });
      }
      if (speech.current === player) await player.play(audioBuffer, finish);
    } catch {
      if (speech.current !== player) return;
      finish();
      showToast("暂时无法朗读，请检查网络和语音设置后重试。");
    }
  }

  const context: RenderMessage[] = useMemo(() => {
    return session.mask.hideContext ? [] : session.mask.context.slice();
  }, [session.mask.context, session.mask.hideContext]);

  // preview messages
  const savedTurns = session.messages;
  const displayedTurns = useMemo(
    () => (hasRetry(session) ? retryPreview(session) : savedTurns),
    [session, savedTurns],
  );
  const requestByReply = useMemo(() => {
    const result = new Map<string, ChatMessage>();
    let user: ChatMessage | undefined;
    for (const msg of displayedTurns) {
      if (msg.role === "user") user = msg;
      if (msg.role === "assistant" && user) result.set(msg.id, user);
    }
    return result;
  }, [displayedTurns]);
  const renderMessages = useMemo(() => {
    return context.concat(displayedTurns as RenderMessage[]).concat(
      isLoading
        ? [
            {
              ...createMessage({
                role: "assistant",
                content: "……",
              }),
              preview: true,
            },
          ]
        : [],
    );
  }, [context, isLoading, displayedTurns]);
  // A draft is previewed only on request. It must never participate in the
  // transcript, pagination or the empty chat's welcome grid.
  const showWelcome = renderMessages.length === 0;

  const [requestedIndex, setMsgRenderIndex] = useState(
    Math.max(0, renderMessages.length - CHAT_PAGE_SIZE),
  );
  const msgRenderIndex = pageStart(
    requestedIndex,
    renderMessages.length,
    CHAT_PAGE_SIZE,
  );
  const tocNavigationUntil = useRef(0);
  const restoreTurn = useRef<ReturnType<typeof captureTurn>>();

  const messages = useMemo(() => {
    const endRenderIndex = Math.min(
      msgRenderIndex + 3 * CHAT_PAGE_SIZE,
      renderMessages.length,
    );
    return renderMessages.slice(msgRenderIndex, endRenderIndex);
  }, [msgRenderIndex, renderMessages]);
  const latestVisible =
    msgRenderIndex + messages.length >= renderMessages.length;

  useLayoutEffect(() => {
    const list = scrollRef.current;
    if (!list || readerOwner === "locked") return;
    const save = () => {
      if (currentIdentity() === readerOwner)
        rememberReading(bookmark, list, autoScroll.current);
    };
    window.addEventListener("pagehide", save);
    return () => {
      window.removeEventListener("pagehide", save);
      save();
    };
  }, [bookmark, readerOwner, autoScroll]);
  const previousPage = useRef(msgRenderIndex);
  useLayoutEffect(() => {
    if (previousPage.current === msgRenderIndex) return;
    previousPage.current = msgRenderIndex;
    const restore = restoreTurn.current;
    restoreTurn.current = undefined;
    if (restore) restore();
    // WebKit can emit a scroll from the discarded window before the next
    // animation frame. Position a newly mounted end page before it paints.
    else if (latestVisible && !locate) jumpLatest();
  }, [msgRenderIndex, jumpLatest, latestVisible, locate]);

  // A long conversation may outgrow its last three rendered pages. When
  // following new messages, advance the window before pinning its scrollbar.
  useLayoutEffect(() => {
    if (!latestVisible && autoScroll.current && !locate) {
      setMsgRenderIndex(Math.max(0, renderMessages.length - CHAT_PAGE_SIZE));
      scrollDomToBottom();
    }
  }, [
    autoScroll,
    latestVisible,
    locate,
    renderMessages.length,
    scrollDomToBottom,
  ]);

  function cancelLocate() {
    tocNavigationUntil.current = 0;
    if (locate) setLocate(undefined);
  }

  const onChatBodyScroll = (e: HTMLElement) => {
    if (session.messages.length === 0) return;
    const bottomHeight = e.scrollTop + e.clientHeight;
    const edgeThreshold = e.clientHeight;

    const isTouchTopEdge = e.scrollTop <= edgeThreshold;
    const isTouchBottomEdge = bottomHeight >= e.scrollHeight - edgeThreshold;
    const isHitBottom =
      latestVisible &&
      bottomHeight >= e.scrollHeight - (isMobileScreen ? 4 : 10);

    // A pending scroll event may arrive after the export bar changes the height.
    // Keep following our own position, but respect a real scroll away from it.
    // WebKit may shift the viewport by a few lines (or reset it entirely)
    // when final Markdown and the export bar change the content height.
    // Touch, wheel and keyboard input already clear the programmatic pin.
    if (
      isMobileScreen &&
      !isHitBottom &&
      pinnedTop.current !== undefined &&
      Math.abs(e.scrollHeight - pinnedHeight.current) > 2
    ) {
      scrollDomToBottom();
      return;
    }
    if (!isHitBottom && pinnedTop.current === e.scrollTop) {
      if (!isMobileScreen) scrollDomToBottom();
      return;
    }
    setHitBottom(isHitBottom);
    if (Date.now() < tocNavigationUntil.current) return;
    setAutoScroll(isHitBottom);

    if (isTouchTopEdge && !isTouchBottomEdge && msgRenderIndex > 0) {
      restoreTurn.current = captureTurn(e);
      setMsgRenderIndex(Math.max(0, msgRenderIndex - CHAT_PAGE_SIZE));
    } else if (isTouchBottomEdge && !latestVisible) {
      restoreTurn.current = captureTurn(e);
      setMsgRenderIndex(msgRenderIndex + CHAT_PAGE_SIZE);
    }
  };

  function scrollToBottom() {
    cancelLocate();
    restoreTurn.current = undefined;
    setHitBottom(true);
    if (!latestVisible)
      setMsgRenderIndex(Math.max(0, renderMessages.length - CHAT_PAGE_SIZE));
    scrollDomToBottom();
  }

  // Resolve after the session switch and the virtualised message window both finish.
  useLayoutEffect(() => {
    if (!locate || locate.sessionId !== session.id) return;
    const idx = renderMessages.findIndex(
      (item) => item.id === locate.messageId,
    );
    if (idx < 0) {
      setLocate(undefined);
      if (locate.offset === undefined)
        showToast("在当前对话中找不到这条记录。");
      return;
    }
    const list = scrollRef.current;
    if (!list) return;
    setAutoScroll(false);
    restoreTurn.current = undefined;
    tocNavigationUntil.current = Date.now() + 1500;
    const start = Math.max(0, idx - CHAT_PAGE_SIZE);
    if (msgRenderIndex !== start) {
      setMsgRenderIndex(start);
      return;
    }
    const match = renderMessages[idx];
    const fileIndex =
      locate.needle && match.role === "user"
        ? matchingAttachment(getMessageTextContent(match), locate.needle)
        : undefined;
    const stop = revealTurn(
      list,
      { ...locate, fileIndex },
      () => Date.now() < tocNavigationUntil.current,
    );
    setHitBottom(
      latestVisible &&
        list.scrollTop + list.clientHeight >= list.scrollHeight - 4,
    );
    const timeout = setTimeout(
      () => setLocate(undefined),
      locate.needle ? 7500 : 2000,
    );
    return () => {
      clearTimeout(timeout);
      stop?.();
    };
    // The marker is a one-off navigation, not a subscription to streaming tokens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locate, session.id, msgRenderIndex]);

  // clear context index = context length + index in messages
  const clearContextIndex =
    (session.clearContextIndex ?? -1) >= 0
      ? session.clearContextIndex! + context.length - msgRenderIndex
      : -1;

  const [showPromptModal, setShowPromptModal] = useState(false);

  const clientConfig = useMemo(() => getClientConfig(), []);

  // The lazy chat pane may mount after a student has started typing in a tool.
  const autoFocus = !isMobileScreen && !withTools && !locate;
  const showMaxIcon = !isMobileScreen && !clientConfig?.isApp;

  useCommand({
    fill: setUserInput,
    submit: (text) => {
      doSubmit(text);
    },
  });

  // edit / insert message modal
  const [isEditingMessage, setIsEditingMessage] = useState(false);

  useEffect(() => {
    if (session.initialPrompt)
      chatStore.updateTargetSession(session, (s) => {
        delete s.initialPrompt;
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function finishImportChoice(choice: AttachmentImportChoice) {
    const resolve = importChoice.current;
    importChoice.current = null;
    setImportDialog(null);
    resolve?.(choice);
  }

  function finishScanChoice(convert: PdfPageRange | false) {
    const resolve = scanChoice.current;
    scanChoice.current = null;
    setScanFile(undefined);
    resolve?.(convert);
  }

  async function importDocument(
    file: File,
    budget: AttachmentBudget,
    alreadyAttached: number,
    alreadyPages: number,
    maxImages: number,
    signal: AbortSignal,
  ): Promise<DocumentAttachment | undefined> {
    const maxCharacters = Math.max(
      0,
      documentSendLimit(budget) - alreadyAttached,
    );
    const maxPages = Math.max(0, DOCUMENT_SEND_PAGES - alreadyPages);
    if (!maxCharacters || (!maxPages && attachmentKind(file) === "pdf"))
      throw new Error(
        `本次已选 ${numberLabel(
          alreadyAttached,
        )} 字符、${alreadyPages} 页。单次最多 30,000 字符、25 页，请移除部分附件后重试。`,
      );
    let revisionText: string | undefined;
    let revisionPages: number | undefined;
    let pdfRange: PdfPageRange | undefined;
    for (;;) {
      try {
        const result = await readDocumentAttachment(file, {
          supportsVision: isVisionModel(budget.model),
          maxImages,
          maxCharacters,
          pdfRange,
          signal,
          maxPages,
          maxRevisionCharacters: budget.limit,
          chooseWordForms: true,
          onScannedPdf: (scan) =>
            new Promise<PdfPageRange | false>((resolve) => {
              scanChoice.current = resolve;
              setScanFile({ sourceFile: file, fileName: file.name, scan });
            }),
        });
        if (pdfRange && ["docx", "pptx"].includes(attachmentKind(file)))
          result.selectedText = result.text;
        if (revisionText !== undefined) {
          result.revisionText = revisionText;
          result.revisionUnavailable = undefined;
          result.notice = `${
            result.notice ?? ""
          } 完整原文已保留在本机，可按范围修改并导出全文。`;
        }
        return result;
      } catch (error) {
        if (error instanceof ScannedPdfError) return;
        if (!(error instanceof AttachmentTextLimitError)) throw error;
        const overflow = error;
        revisionText ??= error.revisionText;
        revisionPages ??= error.revisionPages;
        checkAbort(signal);
        if (!error.word && !error.pdf && !error.prefix.trim()) {
          throw new Error(
            attachmentOverflowLabel(
              error.characterCount,
              budget,
              alreadyAttached,
            ),
          );
        }
        const choice = await new Promise<AttachmentImportChoice>((resolve) => {
          importChoice.current = resolve;
          setImportDialog({
            sourceFile: ["pdf", "pptx"].includes(attachmentKind(file))
              ? file
              : undefined,
            fileName: file.name,
            overflow,
            budget,
            alreadyAttached,
          });
        });
        checkAbort(signal);
        if (!choice) return;
        if ("wordText" in choice)
          return importWordExcerpt(error, choice.wordText);
        if ("characters" in choice) {
          const text = validateAttachmentText(
            characterPrefix(error.prefix, choice.characters),
          );
          const kept = attachmentCharacterCount(text);
          const portion = error.pdf?.range
            ? `${pdfPageLabel(error.pdf.range)}的`
            : "";
          return {
            text,
            images: [],
            pageCount:
              error.pdf?.pageStarts?.filter((offset) => offset < kept).length ??
              revisionPages,
            revisionText,
            revisionPages,
            selectedText: text,
            revisionUnavailable:
              revisionText === undefined
                ? "此附件只载入了原文前部。请改传完整章节后再修改并导出。"
                : undefined,
            notice: `已载入${portion}前 ${attachmentPrefixPercent(
              kept,
              error.characterCount,
            )} 内容（${numberLabel(kept)} / ${numberLabel(
              error.characterCount,
            )} 字符）。${
              revisionText !== undefined
                ? "完整原文已保留在本机，可按范围修改并导出全文。"
                : ""
            }`,
          };
        }
        pdfRange = choice;
      }
    }
  }

  async function addFiles(
    files: File[],
    preparedImages?: ReadonlyMap<File, string>,
  ) {
    if (!files.length || uploadInProgress.current || preparing.current) return;
    const controller = new AbortController();
    uploadController.current = controller;
    const owner = currentIdentity();
    const currentSession = () => useChatStore.getState().currentSession();
    const active = () =>
      mounted.current &&
      owner === currentIdentity() &&
      currentSession().id === session.id;
    const currentBudget = () => {
      const state = currentSession();
      return attachmentBudget(
        state.mask.modelConfig.model,
        state.contextWindow,
      );
    };
    uploadInProgress.current = true;
    draft.touched = true;
    setUploading(true);
    setAttachmentError("");
    const nextImages = [...attachImages];
    const nextOriginals = new Map(originalImages);
    const nextImageSources = [...imageSources];
    const nextDocuments = [...documents];
    const errors: string[] = [];
    let nextAudio: File | undefined;
    try {
      const selected = files.slice(0, MAX_FILES);
      const transfer = (
        await Promise.all(selected.map(detectTransferFile))
      ).find(Boolean);
      if (!active() || controller.signal.aborted) return;
      if (transfer) {
        if (files.length > 1)
          return reportAttachmentError(
            "请单独选择一个续聊文件或漫游包，其他文件稍后再添加。",
          );
        if (transfer === "vault") return reportAttachmentError(BACKUP_HINT);
        setHandoff(selected[0]);
        return;
      }
      for (const file of selected) {
        if (!active()) return;
        try {
          if (isAudioFile(file)) {
            nextAudio = file;
            continue;
          }
          const budget = currentBudget();
          const kind = attachmentKind(file);
          if (kind === "image") {
            if (!isVisionModel(budget.model)) {
              throw new Error("当前模型不支持图片，请先切换支持视觉的模型。");
            }
            if (nextImages.length >= MAX_IMAGES)
              throw new Error(
                `每条消息最多添加 ${MAX_IMAGES} 张图片（含 PDF 页面）。`,
              );
            const imageUrl =
              preparedImages?.get(file) ??
              (await prepareImageAttachment(file, controller.signal));
            if (!active()) return;
            if (!isVisionModel(currentBudget().model)) {
              throw new Error("当前模型不支持图片，请先切换支持视觉的模型。");
            }
            nextImages.push(imageUrl);
            if (
              /^image\/(?:jpeg|png|webp)$/i.test(file.type) &&
              file.size <= 10 * 1024 * 1024
            )
              nextOriginals.set(imageUrl, file);
            nextImageSources.push(null);
          } else {
            if (nextDocuments.length >= MAX_DOCUMENTS)
              throw new Error(`每条消息最多添加 ${MAX_DOCUMENTS} 份文档。`);
            const alreadyAttached = attachmentCharacters(nextDocuments);
            const data = await importDocument(
              file,
              budget,
              alreadyAttached,
              attachmentPages(nextDocuments),
              MAX_IMAGES - nextImages.length,
              controller.signal,
            );
            if (!active()) return;
            if (!data) continue;
            const imported = reviewAttachment(data);
            const protectedSource = imported !== data;
            const { text, images, imagePageNumbers, notice } = imported;
            const latestBudget = currentBudget();
            const count = attachmentCharacterCount(text);
            if (alreadyAttached + count > latestBudget.limit) {
              throw new Error(
                attachmentOverflowLabel(count, latestBudget, alreadyAttached),
              );
            }
            if (images.length && !isVisionModel(latestBudget.model)) {
              throw new Error("当前模型不支持图片，请先切换支持视觉的模型。");
            }
            // Append the complete PDF result only after both budgets pass. Its page
            // images are already sized JPEG data URLs and must not be compressed again.
            const id = crypto.randomUUID();
            nextDocuments.push({
              id,
              name: hideCredentials(
                imported.wordExcerpt
                  ? file.name.replace(/\.docx?$/i, "") + "-文字摘录.txt"
                  : file.name,
              ),
              text,
              pageCount: imported.pageCount,
              revision: {
                isPdf: kind === "pdf",
                pageCount: imported.revisionPages,
                text: imported.revisionText,
                selectedText: imported.selectedText,
                selectedPages: imported.selectedText
                  ? imported.pageCount
                  : undefined,
                ...(!protectedSource && kind === "pptx"
                  ? { presentationSource: file }
                  : {}),
                ...(!protectedSource && !imported.wordExcerpt && kind === "docx"
                  ? { wordSource: file }
                  : {}),
                unavailable:
                  imported.revisionUnavailable ??
                  (/\.(?:ipynb|srt|vtt)$/i.test(file.name)
                    ? "已转换为阅读稿，请在预览中保存整理后的文字。"
                    : imported.wordExcerpt ||
                      ["pdf", "docx", "text", "pptx"].includes(kind)
                    ? undefined
                    : "此格式支持问答。请将需要修改的正文另存为 DOCX、文本或文字版 PDF 后再添加。"),
              },
              ...(!protectedSource && /\.(csv|xlsx)$/i.test(file.name)
                ? { labFile: file }
                : {}),
              ...(!protectedSource && kind === "cad" ? { cadFile: file } : {}),
              imageUrls: images.length ? images : undefined,
              notice,
            });
            nextImages.push(...images);
            nextImageSources.push(
              ...images.map((_, index) => ({
                documentId: id,
                page: imagePageNumbers?.[index] ?? index + 1,
              })),
            );
          }
        } catch (error) {
          if (!active()) return;
          if (error instanceof AttachmentFileSizeError) {
            errors.push(`${file.name}：${error.message}`);
            continue;
          }
          errors.push(
            `${file.name}（${fileSizeLabel(file.size)}）${
              error instanceof Error ? error.message : "读取失败，请重试。"
            }`,
          );
        }
      }
      if (files.length > MAX_FILES)
        errors.push(`一次最多添加 ${MAX_FILES} 个文件，多余文件未添加。`);
      if (active()) {
        draft.update({
          images: nextImages,
          documents: nextDocuments,
          sources: nextImageSources,
          originals: nextOriginals,
        });
        if (nextAudio) {
          setAudioFile(nextAudio);
          setAudioOpen(true);
        }
        if (errors.length) reportAttachmentError(errors.join("\n"));
      }
    } finally {
      uploadController.current = null;
      uploadInProgress.current = false;
      if (mounted.current) setUploading(false);
    }
  }

  function removeDocument(document: TextAttachment) {
    if (uploadInProgress.current || preparing.current) return;
    // Remove only this document's remaining occurrences, including identical pages.
    const remaining = new Map<string, number>();
    document.imageUrls?.forEach((url) =>
      remaining.set(url, (remaining.get(url) ?? 0) + 1),
    );
    const keptSources: typeof imageSources = [];
    const keptImages = attachImages.filter((image, index) => {
      const source = imageSources[index] ?? null;
      const count = remaining.get(image) ?? 0;
      if (source?.documentId === document.id && count > 0) {
        remaining.set(image, count - 1);
        return false;
      }
      keptSources.push(source);
      return true;
    });
    draft.update({
      ...files,
      sources: keptSources,
      images: keptImages,
      documents: documents.filter((item) => item.id !== document.id),
    });
  }

  function removeImage(index: number) {
    if (uploadInProgress.current || preparing.current) return;
    const source = imageSources[index];
    const removed = attachImages[index];
    const originals = new Map(originalImages);
    if (
      removed &&
      !attachImages.some((value, i) => i !== index && value === removed)
    ) {
      originals.delete(removed);
    }
    const pageIndex = imageSources
      .slice(0, index)
      .filter((item) => item?.documentId === source?.documentId).length;
    const sources = imageSources.filter((_, i) => i !== index);
    let nextDocuments = documents;
    if (source) {
      const pages = sources
        .filter((item) => item?.documentId === source.documentId)
        .map((item) => item!.page);
      const isCad = documents.some(
        (item) => item.id === source.documentId && item.cadFile,
      );
      const adjustment = isCad
        ? "手动调整：已移除图纸预览，仅附 CAD 文字摘要。"
        : pages.length
        ? `手动调整：现在仅附第 ${pages.join(
            "、",
          )} 页的图片，其他页面图片已移除。`
        : "手动调整：全部页面图片已移除，现在仅附文件说明与已提取文字。";
      nextDocuments = documents.map((item) =>
        item.id === source.documentId
          ? {
              ...item,
              imageUrls: item.imageUrls?.filter((_, i) => i !== pageIndex),
              notice: [
                isCad
                  ? "原图仍可在本机查看。"
                  : item.notice?.split("\n手动调整：")[0],
                adjustment,
              ]
                .filter(Boolean)
                .join("\n"),
              text:
                item.text.replace(/\n\n\[页面调整\][\s\S]*$/, "") +
                `\n\n[页面调整]\n${adjustment}`,
            }
          : item,
      );
    }
    draft.update({
      images: attachImages.filter((_, i) => i !== index),
      originals,
      sources,
      documents: nextDocuments,
    });
  }

  function handlePaste(event: React.ClipboardEvent<HTMLTextAreaElement>) {
    const files = Array.from(event.clipboardData.files);
    if (files.length) {
      event.preventDefault();
      void addFiles(files);
      return;
    }
    const text = event.clipboardData.getData("text/plain");
    if (isBackupText(text)) {
      event.preventDefault();
      return reportAttachmentError(BACKUP_HINT);
    }
    const packet = handoffInput(text);
    if (packet) {
      event.preventDefault();
      setHandoff(packet);
    }
  }

  function uploadImage() {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = `${ATTACHMENT_ACCEPT},${AUDIO_ACCEPT}`;
    input.multiple = true;
    input.onchange = () => void addFiles(Array.from(input.files ?? []));
    input.click();
  }

  // 快捷键 shortcut keys
  const [showShortcutKeyModal, setShowShortcutKeyModal] = useState(false);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      // 打开新聊天 command + shift + o
      if (
        (event.metaKey || event.ctrlKey) &&
        event.shiftKey &&
        event.key.toLowerCase() === "o"
      ) {
        event.preventDefault();
        setTimeout(() => {
          chatStore.startBlankChat();
          navigate(Path.Chat);
        }, 10);
      }
      // 聚焦聊天输入 shift + esc
      else if (event.shiftKey && event.key.toLowerCase() === "escape") {
        event.preventDefault();
        inputRef.current?.focus();
      }
      // 复制最后一个代码块 command + shift + ;
      else if (
        (event.metaKey || event.ctrlKey) &&
        event.shiftKey &&
        event.code === "Semicolon"
      ) {
        event.preventDefault();
        const copyCodeButton =
          document.querySelectorAll<HTMLElement>(".copy-code-button");
        if (copyCodeButton.length > 0) {
          copyCodeButton[copyCodeButton.length - 1].click();
        }
      }
      // 复制最后一个回复 command + shift + c
      else if (
        (event.metaKey || event.ctrlKey) &&
        event.shiftKey &&
        event.key.toLowerCase() === "c"
      ) {
        event.preventDefault();
        const lastNonUserMessage = messages
          .filter((message) => message.role !== "user")
          .pop();
        if (lastNonUserMessage) {
          const lastMessageContent = messageForReuse(lastNonUserMessage);
          if (lastMessageContent) copyToClipboard(lastMessageContent);
        }
      }
      // 展示快捷键 command + /
      else if ((event.metaKey || event.ctrlKey) && event.key === "/") {
        event.preventDefault();
        setShowShortcutKeyModal(true);
      }
      // 清除上下文 command + shift + backspace
      else if (
        (event.metaKey || event.ctrlKey) &&
        event.shiftKey &&
        event.key.toLowerCase() === "backspace"
      ) {
        event.preventDefault();
        chatStore.updateTargetSession(session, (session) => {
          if (session.clearContextIndex === session.messages.length) {
            session.clearContextIndex = undefined;
          } else {
            session.clearContextIndex = session.messages.length;
            session.memoryPrompt = ""; // will clear memory
          }
        });
      }
    };

    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [messages, chatStore, navigate, session, messageForReuse]);

  const [showChatSidePanel, setShowChatSidePanel] = useState(false);

  const stopMessage = displayedTurns
    .filter((message) => message.streaming)
    .at(-1);
  const toggleSearch = () =>
    chatStore.updateTargetSession(session, (s) => {
      s.webSearch = !s.webSearch;
    });
  const pythonToggle = (
    <button
      type="button"
      aria-label="Python 仿真画图"
      aria-pressed={pythonSimulation}
      title="开启后将调用云端 Python 沙盒画图，响应略慢"
      onClick={() => setPythonSimulation((enabled) => !enabled)}
    >
      <StudyIcon name="code" />
      Python 仿真画图{pythonSimulation ? " · 开" : ""}
    </button>
  );
  const insertDictation = (text: string) =>
    setUserInput(
      (input) => input + (input && !/\s$/.test(input) ? " " : "") + text,
    );
  const openNewChat = () => {
    chatStore.startBlankChat();
    navigate(Path.Chat);
  };
  async function editSelectedImage() {
    const source =
      attachImages[Math.min(editSelection, attachImages.length - 1)];
    const original = originalImages.get(source);
    if (!original) {
      setEditImage(source);
      return;
    }
    const owner = currentIdentity();
    try {
      const data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error("原图读取失败"));
        reader.readAsDataURL(original);
      });
      if (owner === currentIdentity() && mounted.current) setEditImage(data);
    } catch (error) {
      reportAttachmentError((error as Error).message);
    }
  }
  function launch(action: HomeAction) {
    setMobilePanel(null);
    if (action === "photo") setCameraOpen(true);
    else if (action === "files") uploadImage();
    else setStudio(action);
  }
  function acceptArt(revision: ImageRevision) {
    if (
      !mounted.current ||
      useChatStore.getState().currentSession().id !== session.id
    )
      return;
    chatStore.updateTargetSession(session, (s) => {
      if (!s.messages.length && (!s.topic || s.topic === DEFAULT_TOPIC))
        s.topic = Array.from(revision.prompt.trim()).slice(0, 22).join("");
      s.messages = s.messages.concat(
        createMessage({ role: "user", content: revision.prompt }),
        createMessage({
          role: "assistant",
          content: revision.before
            ? "修改完成，拖动滑块查看前后区别。"
            : "配图已生成。",
          model: revision.model,
          imageRevision: revision,
        }),
      );
      s.lastUpdate = Date.now();
    });
    if (
      artDraft &&
      userInput === artDraft.text &&
      (artDraft.src ? revision.before === artDraft.src : !revision.before)
    ) {
      setUserInput("");
      if (
        artDraft.src &&
        attachImages.length === 1 &&
        attachImages[0] === artDraft.src
      )
        removeImage(0);
    } else if (!revision.before && userInput.trim() === revision.prompt)
      setUserInput("");
    setAutoScroll(true);
    requestAnimationFrame(() => scrollToBottom());
  }
  const imageEditTools = attachImages.length > 0 && (
    <>
      {attachImages.length > 1 && (
        <select
          aria-label="选择精修图片"
          value={Math.min(editSelection, attachImages.length - 1)}
          onChange={(event) => setEditSelection(Number(event.target.value))}
        >
          {attachImages.map((_, i) => (
            <option value={i} key={i}>
              图片 {i + 1}
            </option>
          ))}
        </select>
      )}
      <button
        type="button"
        onClick={() => {
          setMobilePanel(null);
          void editSelectedImage();
        }}
      >
        图片精修模式
      </button>
    </>
  );
  const outlineButton = session.messages.length > 0 && (
    <button
      type="button"
      aria-label="章节大纲"
      title="章节大纲"
      onClick={() => setMobilePanel("outline")}
    >
      <StudyIcon name="outline" />
      章节大纲
    </button>
  );
  const sessionOptions = (
    <button
      type="button"
      aria-label="更多会话操作"
      aria-expanded={mobilePanel === "header"}
      aria-haspopup="dialog"
      onClick={() => setMobilePanel("header")}
    >
      <StudyIcon name="more" />
    </button>
  );
  const contextMeter = (
    <ContextMeter
      session={session}
      content={messageWithAttachments(userInput, documents)}
      images={attachImages}
      revision={libraryOpen}
      embedded
    />
  );

  function openResult(item: StudyLocation, visit?: SearchVisit) {
    if (uploadInProgress.current && item.sessionId !== session.id)
      return showToast("附件处理完成后再切换对话。");
    const state = useChatStore.getState();
    const index = state.sessions.findIndex((s) => s.id === item.sessionId);
    if (
      index < 0 ||
      !state.sessions[index].messages.some((m) => m.id === item.messageId)
    ) {
      showToast("这条消息已不存在，请重新搜索。");
      return;
    }
    const { sessionId, messageId, kind } = item;
    const target = { sessionId, messageId, kind };
    setCollectionOpen(false);
    if (item.sessionId === session.id) {
      setSearchVisit(visit);
      setLocate({ ...target, needle: visit?.query });
    } else {
      state.selectSession(index);
      useCampusUI.getState().dispatch({ kind: "locate", target, visit });
    }
  }
  function moveResult(delta: number) {
    if (!searchVisit) return;
    const cursor = searchVisit.cursor + delta;
    const item = searchVisit.positions[cursor];
    if (item) openResult(item, { ...searchVisit, cursor });
  }

  return (
    <>
      <div
        className={styles.chat}
        key={session.id}
        data-home={showWelcome && !withTools}
        data-companion={withTools}
      >
        {collectionOpen && (
          <StudyCollection
            fullText={collectionOpen === "history"}
            initialQuery={collectionOpen === "history" ? historyQuery : ""}
            resume={collectionOpen === "history" ? searchVisit : undefined}
            onClose={() => setCollectionOpen(false)}
            uploading={uploading}
            onOpen={openResult}
          />
        )}
        {studio === "paper" && (
          <PaperDesk
            onClose={() => setStudio(null)}
            onAttach={(file) => void addFiles([file])}
          />
        )}
        {studio === "draft" && (
          <DraftEditor
            original={inputRef}
            value={userInput}
            change={onInput}
            canPreview={config.sendPreviewBubble}
            onClose={() => setStudio(null)}
          />
        )}
        {studio === "image" && (
          <ImageStudio
            sessionId={session.id}
            seed={artDraft?.text ?? (suggestsArt(userInput) ? userInput : "")}
            images={attachImages}
            onChat={artDraft ? chatInstead : undefined}
            onClose={closeArt}
            onComplete={acceptArt}
            onEdit={(src) => {
              setStudio(null);
              setEditImage(src);
            }}
          />
        )}
        {studio === "slides" && (
          <SlidePlanner
            files={documents.map((doc) => doc.name)}
            seed={userInput}
            onClose={() => setStudio(null)}
            onPrepare={(prompt) => {
              setStudio(null);
              insertTemplate(prompt);
            }}
            onAttach={uploadImage}
          />
        )}
        {previewDocument && (
          <SourceReader
            file={previewDocument}
            onClose={() => setPreviewId(undefined)}
            onPrompt={(prompt) => {
              setPreviewId(undefined);
              insertTemplate(prompt);
            }}
            onDeck={() => {
              setPreviewId(undefined);
              setStudio("slides");
            }}
          />
        )}
        {cameraOpen && (
          <PhotoCapture
            limit={Math.max(0, MAX_IMAGES - attachImages.length)}
            onClose={() => setCameraOpen(false)}
            onConfirm={(files, preparedImages, prompt) => {
              setCameraOpen(false);
              if (prompt) insertTemplate(prompt);
              void addFiles(files, preparedImages);
            }}
          />
        )}
        {mobilePanel === "header" && (
          <CampusDialog
            title="会话操作"
            compact
            sheet={isMobileScreen}
            onClose={() => setMobilePanel(null)}
          >
            <div className={mobileStyles.sheetGrid}>
              {outlineButton}
              {!isMobileScreen && (
                <button
                  type="button"
                  onClick={() => {
                    setMobilePanel(null);
                    window.dispatchEvent(new Event("campus:commands"));
                  }}
                >
                  <StudyIcon name="find" />
                  快捷命令
                </button>
              )}
              {showMaxIcon && (
                <button
                  type="button"
                  aria-pressed={config.tightBorder}
                  onClick={() => {
                    setMobilePanel(null);
                    config.update((current) => {
                      current.tightBorder = !current.tightBorder;
                    });
                  }}
                >
                  <StudyIcon name="expand" />
                  {config.tightBorder ? "标准阅读宽度" : "加宽阅读区"}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setMobilePanel(null);
                  setCollectionOpen("collection");
                }}
              >
                <StudyIcon name="library" />
                学习成果
              </button>
              {accessStore.identityVerified && accessStore.accessCode && (
                <button
                  type="button"
                  onClick={() => {
                    setMobilePanel(null);
                    setHandoff("");
                  }}
                >
                  <StudyIcon name="devices" />
                  跨设备续聊
                </button>
              )}
              <button type="button" onClick={() => setMobilePanel("theme")}>
                外观
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobilePanel(null);
                  setLibraryOpen(true);
                }}
              >
                本会话资料库
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobilePanel(null);
                  useFinale.getState().toggleZen();
                }}
              >
                专注阅读
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobilePanel(null);
                  setIsEditingMessage(true);
                }}
              >
                编辑会话
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobilePanel(null);
                  showToast(Locale.Chat.Actions.RefreshToast);
                  chatStore.summarizeSession(true, session);
                }}
              >
                {Locale.Chat.Actions.RefreshTitle}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobilePanel(null);
                  setShowExport(true);
                }}
              >
                {Locale.Chat.Actions.Export}
              </button>
            </div>
          </CampusDialog>
        )}
        {mobilePanel === "theme" && (
          <WorkspaceTheme onClose={() => setMobilePanel(null)} />
        )}
        {mobilePanel === "tools" && (
          <CampusDialog
            title="更多工具"
            compact
            sheet={isMobileScreen}
            onClose={() => setMobilePanel(null)}
          >
            <div className={mobileStyles.sheetGrid}>
              <button
                type="button"
                onClick={() => {
                  setMobilePanel(null);
                  window.dispatchEvent(new Event("campus:commands"));
                }}
              >
                <StudyIcon name="find" />
                查找工具
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobilePanel(null);
                  setHistoryQuery("");
                  setSearchVisit(undefined);
                  setCollectionOpen("history");
                }}
              >
                <StudyIcon name="reply" />
                搜索对话
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobilePanel(null);
                  openCampus({ page: "home" });
                }}
              >
                <StudyIcon name="workbench" />
                校园工作台
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobilePanel(null);
                  openCampus({ page: "models" });
                }}
              >
                <StudyIcon name="box" />
                课件与模型
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobilePanel(null);
                  openStudio();
                }}
              >
                <StudyIcon name="notebook" />
                专业工作室
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobilePanel(null);
                  openCampus({ page: "study" });
                }}
              >
                <StudyIcon name="library" />
                整份课件研读
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobilePanel(null);
                  openCampus({ page: "model" });
                }}
              >
                <StudyIcon name="tools" />
                犀牛模型台
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobilePanel(null);
                  useFinale.getState().open("equations");
                }}
              >
                <StudyIcon name="formula" />
                公式草稿本
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobilePanel(null);
                  setAudioOpen(true);
                }}
              >
                <StudyIcon name="audio" />
                音频转文字
              </button>
              <button
                type="button"
                aria-pressed={session.webSearch === true}
                onClick={toggleSearch}
              >
                <StudyIcon name="search" />
                联网检索{session.webSearch ? " · 开" : ""}
              </button>
              {pythonToggle}
              <button type="button" onClick={() => launch("slides")}>
                <StudyIcon name="slides" />做 PPT
              </button>
              <button type="button" onClick={() => launch("image")}>
                <StudyIcon name="art" />
                画图改图
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobilePanel(null);
                  setStudio("paper");
                }}
              >
                <StudyIcon name="combine" />
                整理 PDF
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobilePanel(null);
                  setStudio("draft");
                }}
              >
                <StudyIcon name="expand" />
                展开输入
              </button>
              {imageEditTools}
              <button
                type="button"
                onClick={() => {
                  setMobilePanel(null);
                  useFinale.getState().open("toolbox");
                }}
              >
                <StudyIcon name="tools" />
                专业百宝箱
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobilePanel(null);
                  useFinale.getState().open("vault");
                }}
              >
                <StudyIcon name="notebook" />
                知识手账
              </button>
            </div>
            <div className={mobileStyles.sheetContext}>
              {contextMeter}
              {isMobileScreen && (
                <button
                  type="button"
                  aria-label="更多会话操作"
                  onClick={() => setMobilePanel("header")}
                >
                  <StudyIcon name="more" />
                  会话操作
                </button>
              )}
              {compactTools && <ContextCompactor session={session} />}
            </div>
          </CampusDialog>
        )}
        {mobilePanel === "outline" && (
          <CampusDialog
            title="章节大纲"
            sheet={isMobileScreen}
            onClose={() => setMobilePanel(null)}
          >
            <TocRail
              messages={session.messages}
              onNavigate={(id, heading) => {
                setMobilePanel(null);
                setLocate({
                  sessionId: session.id,
                  messageId: id,
                  kind: "全文",
                  heading,
                });
              }}
            />
          </CampusDialog>
        )}
        <SelectionActions onPrompt={insertTemplate} onQuote={insertQuote} />
        {previewPhotos && (
          <PhotoViewer
            {...previewPhotos}
            onClose={() => setPreviewPhotos(undefined)}
          />
        )}
        {quoteSource && (
          <QuotePicker
            content={quoteSource.text}
            onClose={() => setQuoteSource(undefined)}
            onPick={(text) => {
              if (!session.messages.some((m) => m.id === quoteSource.id)) {
                setQuoteSource(undefined);
                return showToast("原回复已移除，草稿保持不变。");
              }
              insertQuote(text);
            }}
          />
        )}
        {libraryOpen && (
          <ReferenceLibrary
            key={session.id}
            sessionId={session.id}
            onClose={() => setLibraryOpen(false)}
            onQuote={(source) => {
              const quoted =
                source.label + "\n" + source.text.replace(/^/gm, "> ");
              setUserInput(
                (current) =>
                  (current.trim() ? current.trimEnd() + "\n\n" : "") +
                  quoted +
                  "\n\n",
              );
              setLibraryOpen(false);
              requestAnimationFrame(
                () => inputRef.current?.focus({ preventScroll: true }),
              );
            }}
          />
        )}
        {audioOpen && (
          <AudioTranscriber
            file={audioFile}
            onClose={() => {
              setAudioOpen(false);
              setAudioFile(undefined);
            }}
            onInsert={(text) => {
              setUserInput((current) =>
                current.trim() ? current.trimEnd() + "\n\n" + text : text,
              );
              inputRef.current?.focus();
            }}
          />
        )}
        {editImage && (
          <ImageAnnotator
            sessionId={session.id}
            src={editImage}
            seed={artDraft?.src === editImage ? artDraft.text : ""}
            onChat={artDraft ? chatInstead : undefined}
            onClose={closeArt}
            onComplete={acceptArt}
          />
        )}
        {isMobileScreen && !withTools && <IosInstallHint />}
        <div
          className={clsx("window-header", styles["campus-chat-header"])}
          data-zen-hide
          data-tauri-drag-region
          data-phone-header={
            isMobileScreen ? (withTools ? "sheet" : "chat") : undefined
          }
          {...(sheet ? sheetSwipe : {})}
        >
          {isMobileScreen ? (
            <>
              <div className={mobileStyles.headerActions}>
                {sheet ? (
                  <button
                    type="button"
                    aria-label="收起对话"
                    onClick={sheet.dismiss}
                  >
                    <StudyIcon name="down" />
                  </button>
                ) : (
                  <button
                    type="button"
                    aria-label="打开会话侧边栏"
                    onClick={() => navigate(Path.Home)}
                  >
                    <StudyIcon name="menu" />
                  </button>
                )}
              </div>
              <ConversationModel compact />
              <div className={mobileStyles.phoneActions}>
                {sheet ? (
                  <button
                    type="button"
                    aria-label={sheet.full ? "还原半屏" : "展开全屏"}
                    aria-expanded={sheet.full}
                    onClick={() => sheet.resize(!sheet.full)}
                  >
                    <StudyIcon name={sheet.full ? "shrink" : "expand"} />
                  </button>
                ) : (
                  <>
                    <CampusLauncher place="header" />
                    <button
                      type="button"
                      aria-label="新建对话"
                      onClick={openNewChat}
                    >
                      <StudyIcon name="compose" />
                    </button>
                  </>
                )}
              </div>
            </>
          ) : (
            <>
              <CampusLauncher place="header" />
              {!compactTools && <ConversationModel />}
              {withTools && (
                <span className={styles.companionTitle}>
                  <StudyIcon name="reply" />
                  对话
                </span>
              )}
              <div
                className={clsx(
                  "window-header-title",
                  styles["chat-body-title"],
                )}
              >
                <button
                  type="button"
                  aria-label="编辑会话标题和消息"
                  className={clsx(
                    "window-header-main-title",
                    styles["chat-body-main-title"],
                  )}
                  onClickCapture={() => setIsEditingMessage(true)}
                >
                  {session.messages.length === 0 &&
                  (!session.topic || session.topic === DEFAULT_TOPIC)
                    ? compactTools
                      ? "新对话"
                      : null
                    : conversationTitle(session, DEFAULT_TOPIC)}
                </button>
              </div>
              <div
                className={clsx(styles.headerRail, mobileStyles.headerActions)}
              >
                <div className={styles["header-tools"]}>
                  {outlineButton}
                  <button
                    type="button"
                    aria-label="本会话资料库"
                    title="本会话资料库"
                    onClick={() => setLibraryOpen(true)}
                  >
                    <StudyIcon name="library" />
                    资料库
                  </button>
                  <button
                    type="button"
                    aria-label="快捷命令"
                    title="快捷命令"
                    onClick={() =>
                      window.dispatchEvent(new Event("campus:commands"))
                    }
                  >
                    <StudyIcon name="find" />
                    <kbd>{commandKey} K</kbd>
                  </button>
                </div>
                {sessionOptions}
              </div>
            </>
          )}
          <PromptToast
            showToast={!hitBottom}
            showModal={showPromptModal}
            setShowModal={setShowPromptModal}
          />
        </div>
        {searchVisit && (
          <nav className={styles.searchVisit} aria-label="搜索结果导航">
            <button
              type="button"
              onClick={() => setCollectionOpen("history")}
              aria-label="返回搜索结果"
            >
              <StudyIcon name="back" />
              返回搜索
            </button>
            <span title={searchVisit.query}>{searchVisit.query}</span>
            <small aria-live="polite">
              {searchVisit.cursor + 1} / {searchVisit.positions.length}
              {searchVisit.hasMore ? "+" : ""}
            </small>
            <button
              type="button"
              aria-label="上一条搜索结果"
              title="上一条"
              disabled={searchVisit.cursor === 0}
              onClick={() => moveResult(-1)}
            >
              <StudyIcon name="down" />
            </button>
            <button
              type="button"
              aria-label="下一条搜索结果"
              title="下一条"
              disabled={searchVisit.cursor + 1 === searchVisit.positions.length}
              onClick={() => moveResult(1)}
            >
              <StudyIcon name="down" />
            </button>
            <button
              type="button"
              aria-label="关闭搜索导航"
              title="关闭搜索导航"
              onClick={() => {
                setSearchVisit(undefined);
                cancelLocate();
              }}
            >
              <StudyIcon name="close" />
            </button>
          </nav>
        )}
        <div className={styles["chat-main"]}>
          <div className={styles["chat-body-container"]}>
            <div
              className={clsx(styles["chat-body"], {
                [styles["chat-body-empty"]]: showWelcome && !withTools,
              })}
              ref={scrollRef}
              onScroll={(e) => onChatBodyScroll(e.currentTarget)}
              onMouseDown={(e) => {
                cancelLocate();
                inputRef.current?.blur();
                if ((e.target as HTMLElement).closest("summary"))
                  setAutoScroll(false);
              }}
              onTouchStart={(event) => {
                cancelLocate();
                inputRef.current?.blur();
                if (!isMobileScreen) setAutoScroll(false);
                else touch.current = event.touches[0]?.clientY;
              }}
              onTouchMove={(event) => {
                const y = event.touches[0]?.clientY;
                if (
                  !isMobileScreen ||
                  y === undefined ||
                  touch.current === undefined
                )
                  return;
                if (
                  y > touch.current + 2 &&
                  event.currentTarget.scrollHeight >
                    event.currentTarget.clientHeight + 4
                ) {
                  setAutoScroll(false);
                  setHitBottom(false);
                }
                touch.current = y;
              }}
              onKeyDownCapture={(event) => {
                cancelLocate();
                if (
                  isMobileScreen &&
                  ["PageUp", "Home", "ArrowUp"].includes(event.key)
                )
                  setAutoScroll(false);
              }}
              onWheel={(e) => {
                cancelLocate();
                if (isMobileScreen && e.deltaY < 0) setAutoScroll(false);
              }}
            >
              {showWelcome && withTools && <CampusInvite />}
              {showWelcome && !withTools && (
                <WelcomeCard
                  compact
                  onAction={launch}
                  onWorkflowSelect={(id, prompt, image) => {
                    chatStore.updateTargetSession(session, (s) => {
                      s.workflowId = id;
                    });
                    if (image) setEditImage(image);
                    else insertTemplate(prompt);
                  }}
                  onPromptSelect={insertTemplate}
                />
              )}
              {messages
                // TODO
                // .filter((m) => !m.isMcpResponse)
                .map((message, i) => {
                  const isUser = message.role === "user";
                  const images = getMessageImages(message);
                  const reasoned = isUser
                    ? null
                    : splitReasoning(getMessageTextContent(message));
                  const isContext = msgRenderIndex + i < context.length;
                  const parent = requestByReply.get(message.id);
                  const request = parent
                    ? getMessageTextContent(parent).split("[附件：", 1)[0]
                    : "";
                  const slideReply =
                    reasoned && !message.isError
                      ? readSlideReply(reasoned.answer, !!message.streaming)
                      : undefined;
                  const savePresentation = (draft?: PresentationDraft) => {
                    const active = useChatStore.getState();
                    if (active.currentSession().id !== session.id) return;
                    active.updateTargetSession(session, (current) => {
                      current.messages = current.messages.map((entry) =>
                        entry.id === message.id
                          ? { ...entry, presentationDraft: draft }
                          : entry,
                      );
                    });
                  };
                  const saveReport = (draft?: ReportDraft) => {
                    const active = useChatStore.getState();
                    if (active.currentSession().id !== session.id) return;
                    setAutoScroll(false);
                    active.updateTargetSession(session, (current) => {
                      current.messages = current.messages.map((entry) =>
                        entry.id === message.id
                          ? { ...entry, reportDraft: draft }
                          : entry,
                      );
                    });
                  };
                  const mixedDeck =
                    slideReply?.deck && fileRequest(request).mixed
                      ? slideReply.deck
                      : undefined;
                  const report =
                    reasoned && !message.isError && (!slideReply || mixedDeck)
                      ? readExportReport(reasoned.answer, request) ??
                        (mixedDeck
                          ? {
                              title: mixedDeck.title,
                              body: reportFromDeck(mixedDeck),
                              note: "",
                              complete: true,
                            }
                          : undefined)
                      : undefined;
                  const reportRetry =
                    !slideReply &&
                    !report &&
                    !message.streaming &&
                    !message.isError &&
                    reasoned &&
                    needsReportRetry(reasoned.answer, request);
                  const inlineUploads =
                    !report && reasoned?.answer.includes("upload://img_")
                      ? reportUploadMap(session.messages, message.id)
                      : undefined;
                  const showActions =
                    !message.preview &&
                    (message.content.length > 0 || message.replyNotice) &&
                    !isContext;
                  const showTyping = message.preview || message.streaming;

                  const exportContent = reasoned?.answer ?? "";
                  const withExports =
                    !isUser &&
                    !message.preview &&
                    !report &&
                    !message.imageRevision &&
                    !reportRetry &&
                    !message.streaming &&
                    !message.isError &&
                    !!exportContent.trim();
                  const messageControls = (
                    <div className={styles["message-footer"]} data-export-hide>
                      {showActions && !message.streaming && (
                        <>
                          {!isUser && getMessageTextContent(message) && (
                            <button
                              type="button"
                              aria-label="复制回复"
                              title={
                                copiedMessage === message.id
                                  ? "已复制"
                                  : "复制回复"
                              }
                              data-copied={copiedMessage === message.id}
                              onClick={async () => {
                                if (
                                  (await copyToClipboard(
                                    messageForReuse(message),
                                  )) &&
                                  mounted.current
                                ) {
                                  setCopiedMessage(message.id);
                                  window.clearTimeout(copyTimer.current);
                                  copyTimer.current = window.setTimeout(
                                    () => setCopiedMessage(null),
                                    1800,
                                  );
                                }
                              }}
                            >
                              <StudyIcon
                                name={
                                  copiedMessage === message.id
                                    ? "check"
                                    : "copy"
                                }
                              />
                              <span>
                                {copiedMessage === message.id
                                  ? "已复制"
                                  : "复制回复"}
                              </span>
                            </button>
                          )}
                          {message.isError && !isUser && (
                            <button
                              type="button"
                              onClick={() => onResend(message)}
                            >
                              重新生成
                            </button>
                          )}
                          <button
                            type="button"
                            title={isUser ? "提问操作" : "更多回复操作"}
                            aria-haspopup="dialog"
                            aria-label={isUser ? "提问操作" : "更多回复操作"}
                            onClick={() => setMessageMenu(message.id)}
                          >
                            <StudyIcon name="more" />
                            <span>更多</span>
                          </button>
                        </>
                      )}
                      <span className={styles["chat-message-action-date"]}>
                        {isContext
                          ? Locale.Chat.IsContext
                          : message.date.toLocaleString()}
                      </span>
                    </div>
                  );
                  const shouldShowClearContextDivider =
                    i === clearContextIndex - 1;

                  return (
                    <Fragment key={message.id}>
                      <div
                        id={`turn-${message.id}`}
                        data-answer={
                          (!isUser && (withExports || showTyping)) || undefined
                        }
                        className={
                          isUser
                            ? styles["chat-message-user"]
                            : styles["chat-message"]
                        }
                      >
                        <div className={styles["chat-message-container"]}>
                          {(!isUser ||
                            config.avatar !== DEFAULT_CONFIG.avatar ||
                            message.streaming) && (
                            <div className={styles["chat-message-header"]}>
                              <div className={styles["chat-message-avatar"]}>
                                {isUser ? (
                                  <Avatar avatar={config.avatar} />
                                ) : (
                                  <>
                                    {["system"].includes(message.role) ? (
                                      <Avatar avatar="2699-fe0f" />
                                    ) : session.mask.avatar === "gpt-bot" &&
                                      message.model?.startsWith("gpt-") ? (
                                      <span className={styles.replyBrand}>
                                        <TideMark />
                                      </span>
                                    ) : (
                                      <MaskAvatar
                                        avatar={session.mask.avatar}
                                        model={
                                          message.model ||
                                          session.mask.modelConfig.model
                                        }
                                      />
                                    )}
                                  </>
                                )}
                              </div>
                              {!isUser && (
                                <div className={styles["chat-model-name"]}>
                                  {message.model
                                    ? modelLabel(message.model)
                                    : "NextChat"}
                                </div>
                              )}
                              {showActions && withExports && (
                                <button
                                  type="button"
                                  className={styles.storeReply}
                                  aria-label="把这条回复放进知识手账"
                                  title="在工作台里编辑并保存这条回复"
                                  onClick={() =>
                                    void clipToVault({
                                      content: messageForReuse(message),
                                      sessionId: session.id,
                                      messageId: message.id,
                                    })
                                  }
                                >
                                  <StudyIcon name="notebook" />
                                  记到手账
                                </button>
                              )}
                              {showActions &&
                                message.streaming &&
                                !isMobileScreen && (
                                  <ChatAction
                                    text={Locale.Chat.Actions.Stop}
                                    icon={<StopIcon />}
                                    onClick={() => onUserStop(message.id ?? i)}
                                  />
                                )}
                            </div>
                          )}
                          {!isUser && !message?.tools?.length && showTyping && (
                            <div className={styles["chat-message-status"]}>
                              {message.content.length
                                ? "正在生成…"
                                : "正在思考…"}
                            </div>
                          )}
                          {/*@ts-ignore*/}
                          {message?.tools?.length > 0 && (
                            <div className={styles["chat-message-tools"]}>
                              {message?.tools?.map((tool) => (
                                <div
                                  key={tool.id}
                                  title={tool?.errorMsg}
                                  className={styles["chat-message-tool"]}
                                >
                                  {tool.isError === false ? (
                                    <ConfirmIcon />
                                  ) : tool.isError === true ? (
                                    <CloseIcon />
                                  ) : (
                                    <LoadingButtonIcon />
                                  )}
                                  <span>{tool?.function?.name}</span>
                                </div>
                              ))}
                            </div>
                          )}
                          <div
                            className={styles["chat-message-item"]}
                            data-assistant-message={
                              !isUser ? message.id : undefined
                            }
                          >
                            {!isUser &&
                              message.reasoningFallback &&
                              !message.isError && (
                                <p
                                  className={campusStyles.notice}
                                  role="status"
                                >
                                  当前接口不支持所选强度，本条回复已切换为深度（high）。
                                </p>
                              )}
                            {reasoned &&
                              (reasoned.reasoning || reasoned.thinking) &&
                              (isMobileScreen ? (
                                <MobileThinking
                                  text={reasoned.reasoning}
                                  thinking={
                                    !!message.streaming && reasoned.thinking
                                  }
                                  startedAt={message.reasoningStartedAt}
                                  durationMs={message.reasoningDurationMs}
                                />
                              ) : (
                                <ReasoningCapsule
                                  text={reasoned.reasoning}
                                  thinking={
                                    !!message.streaming && reasoned.thinking
                                  }
                                  startedAt={message.reasoningStartedAt}
                                  durationMs={message.reasoningDurationMs}
                                  effort={message.reasoningEffort}
                                  model={message.model}
                                />
                              ))}
                            {report ? (
                              <ReportReply
                                report={report}
                                sessionId={session.id}
                                initialDeck={mixedDeck}
                                savedReport={message.reportDraft}
                                onSaveReport={saveReport}
                                draft={message.presentationDraft}
                                onSave={savePresentation}
                                messages={session.messages}
                                messageId={message.id}
                                user={parent}
                                request={request}
                                streaming={message.streaming}
                              />
                            ) : slideReply ? (
                              <>
                                {slideReply.note && (
                                  <Markdown content={slideReply.note} />
                                )}
                                {slideReply.loading && (
                                  <div
                                    className={styles.guideProgress}
                                    role="status"
                                  >
                                    <StudyIcon name="slides" />
                                    正在整理幻灯片和讲稿…
                                  </div>
                                )}
                              </>
                            ) : reportRetry ? (
                              <div>
                                <p>
                                  这次回复没有返回正文。可用原图重新生成，或在上一条已有内容的回复中选择「更多格式」里的「预览与修改」。
                                </p>
                                <button
                                  type="button"
                                  onClick={() => onResend(message)}
                                >
                                  重新生成报告
                                </button>
                              </div>
                            ) : (
                              <QuizTracker.Provider
                                value={
                                  !isUser && !message.preview
                                    ? {
                                        records: message.quizRecords,
                                        prepare: insertTemplate,
                                        record: (key, graded) => {
                                          const current =
                                            useChatStore.getState();
                                          if (
                                            current.currentSession().id !==
                                            session.id
                                          )
                                            return;
                                          setAutoScroll(false);
                                          current.updateTargetSession(
                                            session,
                                            (target) => {
                                              target.messages =
                                                target.messages.map((m) =>
                                                  m.id === message.id
                                                    ? {
                                                        ...m,
                                                        quizRecords:
                                                          applyGradeRecord(
                                                            m.quizRecords,
                                                            key,
                                                            graded,
                                                          ),
                                                      }
                                                    : m,
                                                );
                                            },
                                          );
                                        },
                                      }
                                    : null
                                }
                              >
                                <Markdown
                                  foldAttachments={isUser && !message.preview}
                                  uploads={inlineUploads}
                                  streaming={message.streaming}
                                  content={
                                    reasoned
                                      ? reasoned.answer
                                      : getMessageTextContent(message)
                                  }
                                  loading={
                                    (message.preview || message.streaming) &&
                                    message.content.length === 0 &&
                                    !isUser
                                  }
                                  //   onContextMenu={(e) => onRightClick(e, message)} // hard to use
                                  onDoubleClickCapture={(event) => {
                                    if (
                                      !isMobileScreen ||
                                      userInput.trim() ||
                                      window.getSelection()?.isCollapsed ===
                                        false ||
                                      message.streaming
                                    )
                                      return;
                                    if (
                                      (event.target as HTMLElement).closest(
                                        "button,a,input,summary,select,textarea,table,pre,[role=button]",
                                      )
                                    )
                                      return;
                                    setUserInput(messageForReuse(message));
                                  }}
                                  fontSize={isMobileScreen ? 15.5 : fontSize}
                                  fontFamily={fontFamily}
                                  parentRef={scrollRef}
                                  defaultShow={i >= messages.length - 6}
                                />
                              </QuizTracker.Provider>
                            )}
                            {!isUser &&
                              message.streaming &&
                              !!(
                                reasoned?.answer ||
                                (!reasoned && message.content.length)
                              ) && (
                                <span
                                  className={mobileStyles.cursor}
                                  aria-hidden="true"
                                />
                              )}
                            {message.replyNotice && (
                              <div
                                className={styles["attachment-notice"]}
                                role="status"
                                data-export-hide
                              >
                                {message.replyNotice}
                              </div>
                            )}
                            {!!message.omittedHistoryTurns && (
                              <div className={styles["attachment-notice"]}>
                                本次请求省略了 {message.omittedHistoryTurns}{" "}
                                轮较早的对话及其附件，完整记录仍可查看。
                              </div>
                            )}
                            {!isUser && !message.preview && (
                              <>
                                {!!(
                                  message.sources?.length ||
                                  message.webSources?.length
                                ) && (
                                  <SourceCitations
                                    sessionId={session.id}
                                    sources={message.sources}
                                    links={message.webSources}
                                  />
                                )}
                                {message.libraryUnavailable &&
                                  !message.isError && (
                                    <p
                                      role="status"
                                      className={campusStyles.notice}
                                    >
                                      {REFERENCE_MISSING}
                                    </p>
                                  )}
                                {message.searchNotice && (
                                  <p className={campusStyles.notice}>
                                    {message.searchNotice}
                                  </p>
                                )}
                                {!message.streaming &&
                                  !message.isError &&
                                  !slideReply &&
                                  reasoned?.answer &&
                                  originals
                                    .get(message.id)
                                    ?.includes("[附件：") &&
                                  /第\s*\d|\bp(?:age)?\./i.test(
                                    reasoned.answer,
                                  ) && (
                                    <LectureCheck
                                      source={originals.get(message.id)!}
                                      answer={reasoned.answer}
                                      prepare={insertTemplate}
                                    />
                                  )}
                                {message.imageRevision && (
                                  <ImageComparison
                                    revision={message.imageRevision}
                                    onAttach={async (src) => {
                                      try {
                                        if (
                                          !/^data:image\/(?:png|jpeg|webp);base64,/i.test(
                                            src,
                                          )
                                        )
                                          throw new Error(
                                            "请先保存这张外部图片，再从文件上传。",
                                          );
                                        const owner = currentIdentity();
                                        const asset = await (
                                          await fetch(src)
                                        ).blob();
                                        if (
                                          owner !== currentIdentity() ||
                                          useChatStore
                                            .getState()
                                            .currentSession().id !== session.id
                                        )
                                          return;
                                        await addFiles([
                                          new File(
                                            [asset],
                                            "配图-" +
                                              message.id.slice(0, 7) +
                                              "." +
                                              asset.type.split("/")[1],
                                            { type: asset.type },
                                          ),
                                        ]);
                                      } catch (error) {
                                        reportAttachmentError(
                                          (error as Error).message,
                                        );
                                      }
                                    }}
                                    onEdit={() =>
                                      setEditImage(message.imageRevision!.after)
                                    }
                                  />
                                )}
                                {withExports && (
                                  <AssistantExports
                                    actions={messageControls}
                                    sessionId={session.id}
                                    savedReport={message.reportDraft}
                                    onSaveReport={saveReport}
                                    draft={message.presentationDraft}
                                    onSave={savePresentation}
                                    getImages={() =>
                                      reportUploadMap(
                                        session.messages,
                                        message.id,
                                      )
                                    }
                                    uploads={inlineUploads}
                                    content={exportContent}
                                  />
                                )}
                              </>
                            )}
                            {images.length === 1 ? (
                              <MessagePhoto
                                items={images}
                                initial={0}
                                onOpen={setPreviewPhotos}
                              />
                            ) : (
                              images.length > 1 && (
                                <div
                                  className={styles["chat-message-item-images"]}
                                  style={
                                    {
                                      "--image-count": images.length,
                                      "--small-columns": Math.min(
                                        4,
                                        images.length,
                                      ),
                                    } as React.CSSProperties
                                  }
                                >
                                  {images.map((_, index) => (
                                    <MessagePhoto
                                      key={index}
                                      items={images}
                                      initial={index}
                                      onOpen={setPreviewPhotos}
                                    />
                                  ))}
                                </div>
                              )
                            )}
                          </div>
                          {message?.audio_url && (
                            <div className={styles["chat-message-audio"]}>
                              <audio src={message.audio_url} controls />
                            </div>
                          )}

                          {!withExports && messageControls}
                          {messageMenu && messageMenu === message.id && (
                            <CampusDialog
                              compact
                              title={isUser ? "提问操作" : "回复操作"}
                              sheet={isMobileScreen}
                              onClose={() => setMessageMenu(undefined)}
                            >
                              <div className={mobileStyles.sheetGrid}>
                                <button
                                  type="button"
                                  onClick={() => editMessage(message)}
                                >
                                  编辑消息
                                </button>
                                <button
                                  type="button"
                                  disabled={isLoading}
                                  onClick={() => {
                                    setMessageMenu(undefined);
                                    onResend(message);
                                  }}
                                >
                                  {isUser ? "重新发送" : "重新生成"}
                                </button>
                                {!isUser &&
                                  !message.streaming &&
                                  !message.isError &&
                                  messageForReuse(message).trim() && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setMessageMenu(undefined);
                                        setQuoteSource({
                                          id: message.id,
                                          text: messageForReuse(message),
                                        });
                                      }}
                                    >
                                      引用追问
                                    </button>
                                  )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setMessageMenu(undefined);
                                    onPinMessage(message);
                                  }}
                                >
                                  固定为上下文
                                </button>
                                {isUser && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setMessageMenu(undefined);
                                      copyToClipboard(messageForReuse(message));
                                    }}
                                  >
                                    复制提问
                                  </button>
                                )}
                                {config.ttsConfig.enable && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setMessageMenu(undefined);
                                      openaiSpeech(messageForReuse(message));
                                    }}
                                  >
                                    {speechStatus
                                      ? Locale.Chat.Actions.StopSpeech
                                      : Locale.Chat.Actions.Speech}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => onDelete(message.id)}
                                >
                                  删除消息
                                </button>
                              </div>
                              {!message.isError && (
                                <MessageActions
                                  messageId={message.id}
                                  content={messageForReuse(message)}
                                  onPrepare={insertTemplate}
                                  original={originals.get(message.id)}
                                  assistant={!isUser}
                                  onClose={() => setMessageMenu(undefined)}
                                />
                              )}
                            </CampusDialog>
                          )}
                        </div>
                      </div>
                      {shouldShowClearContextDivider && <ClearContextDivider />}
                    </Fragment>
                  );
                })}
            </div>
            {!hitBottom && session.messages.length > 0 && (
              <button
                type="button"
                className={mobileStyles.jumpBottom}
                onClick={scrollToBottom}
                aria-label="回到底部"
                title="回到底部"
              >
                <BottomIcon />
              </button>
            )}
            <div
              className={clsx(styles["chat-input-panel"], {
                [styles["drop-active"]]: dragging,
              })}
              data-attachments-open={attachmentsOpen}
              data-zen-hide
              onDragEnter={(event) => {
                if (!event.dataTransfer.types.includes("Files")) return;
                event.preventDefault();
                dragDepth.current++;
                setDragging(true);
              }}
              onDragOver={(event) => {
                if (event.dataTransfer.types.includes("Files")) {
                  event.preventDefault();
                  event.dataTransfer.dropEffect = "copy";
                }
              }}
              onDragLeave={(event) => {
                event.preventDefault();
                dragDepth.current = Math.max(0, dragDepth.current - 1);
                if (dragDepth.current === 0) setDragging(false);
              }}
              onDrop={(event) => {
                if (!event.dataTransfer.types.includes("Files")) return;
                event.preventDefault();
                dragDepth.current = 0;
                setDragging(false);
                void addFiles(Array.from(event.dataTransfer.files));
              }}
            >
              <CampusContextBar />
              <FeatureNotice />
              {lastQuote && userInput.startsWith(lastQuote.next) && (
                <div className={styles.quoteStatus} data-export-hide>
                  <StudyIcon name="check" />
                  <span role="status">引用已加入草稿</span>
                  <button
                    type="button"
                    onClick={() => {
                      const prior = lastQuote.undo(userInput);
                      setLastQuote(undefined);
                      if (prior !== undefined) onInput(prior);
                      inputRef.current?.focus({ preventScroll: true });
                    }}
                  >
                    撤回引用
                  </button>
                  <button
                    type="button"
                    aria-label="隐藏引用提示"
                    onClick={() => setLastQuote(undefined)}
                  >
                    <StudyIcon name="close" />
                  </button>
                </div>
              )}
              {dragging && (
                <div className={styles["drop-overlay"]} role="status">
                  松开可添加图片、文档、DXF、DWG、表格或代码文件
                </div>
              )}
              {offline && (
                <div className={styles["attachment-notice"]} role="status">
                  {OFFLINE_HINT}
                </div>
              )}
              {attachmentError &&
                (!offline || attachmentError !== OFFLINE_HINT) && (
                  <div className={styles["attachment-error"]} role="alert">
                    {attachmentError}
                  </div>
                )}
              {(pictureIntent ||
                (suggestsArt(userInput) &&
                  !attachImages.length &&
                  !documents.length &&
                  !pythonSimulation &&
                  !isLoading)) && (
                <button
                  type="button"
                  className={styles.artSuggestion}
                  onClick={enterPicture}
                >
                  <StudyIcon name="art" />
                  {pictureIntent === "edit"
                    ? "按描述修改这张图"
                    : "用这段描述生成图片"}{" "}
                  <span>
                    {pictureIntent === "edit" ? "圈选区域" : "选择画幅"}
                  </span>
                </button>
              )}
              {!!(documents.length || attachImages.length) && (
                <button
                  type="button"
                  className={styles.attachmentSummary}
                  aria-expanded={attachmentsOpen}
                  onClick={() => {
                    inputRef.current?.blur();
                    setAttachmentsOpen(!attachmentsOpen);
                  }}
                >
                  <StudyIcon name="attach" />
                  {[
                    documents.length > 0 && documents.length + " 份文档",
                    attachImages.length > 0 && attachImages.length + " 张图片",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                  <StudyIcon name="down" />
                </button>
              )}
              {documents.some((document) => document.notice) && (
                <div className={styles["attachment-notice"]} role="status">
                  {documents
                    .filter((document) => document.notice)
                    .map((document) => (
                      <div key={document.id}>
                        <strong>{document.name}</strong>：{document.notice}
                      </div>
                    ))}
                </div>
              )}
              {documents.length > 0 && (
                <div
                  className={styles["document-attachments"]}
                  aria-label="待发送文档"
                >
                  {documents.map((document) => (
                    <div key={document.id} className={styles["document-chip"]}>
                      <button
                        type="button"
                        className={styles["document-name"]}
                        aria-label={"预览 " + document.name}
                        title={"查看已选内容 · " + document.name}
                        onClick={() => setPreviewId(document.id)}
                      >
                        <StudyIcon name="document" />
                        <span>{document.name}</span>
                        <small>预览</small>
                      </button>
                      <button
                        type="button"
                        className={styles["document-remove"]}
                        aria-label={`移除 ${document.name}`}
                        disabled={uploading}
                        onClick={() => removeDocument(document)}
                      >
                        <StudyIcon name="close" />
                      </button>
                      <button
                        type="button"
                        className={styles["document-action"]}
                        onClick={() => {
                          setUserInput((draft) =>
                            draft.trim() ? draft : `关于《${document.name}》，`,
                          );
                          inputRef.current?.focus();
                        }}
                      >
                        {document.cadFile ? "问这张图" : "问这份文档"}
                      </button>
                      {document.cadFile ? (
                        <button
                          type="button"
                          className={styles["document-lab"]}
                          onClick={() =>
                            openCampus({ page: "cad", file: document.cadFile })
                          }
                        >
                          查看图层
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            className={styles["document-action"]}
                            onClick={() => {
                              const prompt = studyPrompt(document.name);
                              setUserInput((draft) =>
                                draft.includes(prompt)
                                  ? draft
                                  : [draft.trim(), prompt]
                                      .filter(Boolean)
                                      .join("\n\n"),
                              );
                              inputRef.current?.focus();
                            }}
                          >
                            生成考点自测
                          </button>
                          <button
                            type="button"
                            className={styles["document-action"]}
                            onClick={() => setRevisionId(document.id)}
                          >
                            修改并导出
                          </button>
                        </>
                      )}
                      {document.labFile && (
                        <button
                          type="button"
                          className={styles["document-lab"]}
                          onClick={() =>
                            useCapstone.setState({ file: document.labFile! })
                          }
                        >
                          数据预览与拟合
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
              {!compactTools && (
                <ContextCompactor key={session.id} session={session} />
              )}
              <SlashAutocomplete
                input={userInput}
                onSelect={(text) => {
                  setUserInput(text);
                  setPromptHints([]);
                  inputRef.current?.focus();
                }}
              />
              <PromptHints
                prompts={promptHints}
                onPromptSelect={onPromptSelect}
                onDismiss={() => {
                  hintRequest.current++;
                  onSearch.cancel();
                  setPromptHints([]);
                }}
                input={inputRef}
              />

              {(session.lastRequestTokens ?? 0) >= LONG_CONTEXT_TOKENS &&
                session.messages.length > (session.clearContextIndex ?? 0) && (
                  <button
                    className={styles["document-action"]}
                    type="button"
                    onClick={() => setMobilePanel("tools")}
                  >
                    对话较长 · 查看用量与轻量续聊
                  </button>
                )}
              {session.workflowId && (
                <div className={juniorStyles.specialist}>
                  <span>
                    专攻 ·
                    {
                      WORKFLOWS.find((flow) => flow.id === session.workflowId)
                        ?.title
                    }
                  </span>
                  <button
                    type="button"
                    aria-label="解除专攻锁定"
                    onClick={() =>
                      chatStore.updateTargetSession(session, (s) => {
                        s.workflowId = undefined;
                      })
                    }
                  >
                    ×
                  </button>
                </div>
              )}
              <div
                className={clsx(styles["chat-input-panel-inner"], {
                  [styles["mobile-input"]]: isMobileScreen,
                })}
              >
                <textarea
                  id="chat-input"
                  ref={inputRef}
                  className={styles["chat-input"]}
                  placeholder={
                    withTools
                      ? "问问这一步，或添加资料…"
                      : isMobileScreen
                      ? "输入问题，或添加资料…"
                      : "输入问题，或将课件、图片拖到这里"
                  }
                  aria-label="消息输入框"
                  onInput={(e) => onInput(e.currentTarget.value)}
                  value={userInput}
                  onKeyDown={onInputKeyDown}
                  onFocus={() => {
                    setAttachmentsOpen(false);
                    if (!isMobileScreen && !showWelcome) scrollToBottom();
                  }}
                  onClick={
                    isMobileScreen || !session.messages.length
                      ? undefined
                      : scrollToBottom
                  }
                  onPaste={handlePaste}
                  rows={isMobileScreen ? inputRows : Math.max(2, inputRows)}
                  autoFocus={autoFocus}
                  style={{
                    fontSize: isMobileScreen ? 16 : fontSize,
                    fontFamily: config.fontFamily,
                  }}
                />
                {inputRows >= (isMobileScreen ? 4 : 5) && (
                  <button
                    className={styles.expandText}
                    type="button"
                    aria-label="展开编辑草稿"
                    onClick={() => setStudio("draft")}
                  >
                    <StudyIcon name="expand" />
                  </button>
                )}
                {attachImages.length != 0 && (
                  <div
                    className={styles["attach-images"]}
                    tabIndex={0}
                    role="group"
                    aria-label={`待发送图片，共 ${attachImages.length} 张；可左右滚动查看`}
                  >
                    {attachImages.map((image, index) => {
                      const source = imageSources[index];
                      const document =
                        source &&
                        documents.find((item) => item.id === source.documentId);
                      const imageLabel = document?.cadFile
                        ? "图纸预览"
                        : source
                        ? `第 ${source.page} 页`
                        : String(index + 1);
                      const description = document
                        ? `${document.name}，${imageLabel}`
                        : `第 ${index + 1} 张图片`;
                      return (
                        <div
                          key={index}
                          className={styles["attach-image"]}
                          style={{ backgroundImage: `url("${image}")` }}
                          title={description}
                        >
                          <button
                            type="button"
                            className={styles.previewPhoto}
                            aria-label={`预览${description}`}
                            aria-haspopup="dialog"
                            onClick={() =>
                              setPreviewPhotos({
                                items: attachImages,
                                initial: index,
                              })
                            }
                          />
                          <span className={styles["attach-image-label"]}>
                            {imageLabel}
                          </span>
                          <div className={styles["attach-image-mask"]}>
                            <DeleteImageButton
                              disabled={uploading}
                              label={`移除${description}`}
                              deleteImage={() => removeImage(index)}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
                <div className={styles.composerBar}>
                  <div className={styles["composer-tools"]}>
                    <ChatActions
                      compact={compactTools}
                      mobile={isMobileScreen}
                      uploadImage={uploadImage}
                      openCamera={() => setCameraOpen(true)}
                      openTools={() => setMobilePanel("tools")}
                      toolsOpen={mobilePanel === "tools"}
                      uploading={uploading}
                      pythonSimulation={pythonSimulation}
                    />
                    {!compactTools && (
                      <div
                        className={clsx(
                          campusStyles.toolbar,
                          styles["composer-campus-tools"],
                        )}
                      >
                        <button
                          type="button"
                          aria-pressed={session.webSearch === true}
                          onClick={toggleSearch}
                        >
                          <StudyIcon name="search" />
                          联网检索{session.webSearch ? " · 开" : ""}
                        </button>
                      </div>
                    )}
                  </div>
                  <VoiceDictation compact onInsert={insertDictation} />
                  <IconButton
                    icon={
                      compactTools && stopMessage ? (
                        <StopIcon />
                      ) : (
                        <StudyIcon name="send" />
                      )
                    }
                    title={
                      compactTools && stopMessage
                        ? "停止生成"
                        : Locale.Chat.Send
                    }
                    className={styles["chat-input-send"]}
                    onClick={() => {
                      if (compactTools && stopMessage)
                        ChatControllerPool.stop(session.id, stopMessage.id);
                      else submitDraft();
                    }}
                    disabled={
                      !(compactTools && stopMessage) && (uploading || isLoading)
                    }
                    aria={compactTools && stopMessage ? "停止生成" : "发送消息"}
                  />
                </div>
              </div>
            </div>
          </div>
          <div
            className={clsx(styles["chat-side-panel"], {
              [styles["mobile"]]: isMobileScreen,
              [styles["chat-side-panel-show"]]: showChatSidePanel,
            })}
          >
            {showChatSidePanel && (
              <RealtimeChat
                onClose={() => {
                  setShowChatSidePanel(false);
                }}
                onStartVoice={async () => {
                  console.log("start voice");
                }}
              />
            )}
          </div>
        </div>
      </div>
      {handoff !== undefined && (
        <HandoffPreview
          token={handoff}
          onClose={() => setHandoff(undefined)}
          onContinue={() => {
            setHandoff(undefined);
            navigate(Path.Chat, { replace: true });
          }}
        />
      )}
      {showExport && (
        <ExportMessageModal onClose={() => setShowExport(false)} />
      )}

      {isEditingMessage && (
        <EditMessageModal
          onClose={() => {
            setIsEditingMessage(false);
          }}
        />
      )}

      {showShortcutKeyModal && (
        <ShortcutKeyModal onClose={() => setShowShortcutKeyModal(false)} />
      )}
      {revisionDocument && (
        <DocumentRevision
          key={revisionDocument.id}
          attachment={revisionDocument}
          sessionId={session.id}
          initialInstruction={userInput}
          onClose={() => setRevisionId(undefined)}
        />
      )}
      {scanFile && (
        <ScanImportDialog {...scanFile} onChoice={finishScanChoice} />
      )}
      {importDialog && (
        <AttachmentImportDialog
          {...importDialog}
          onChoice={finishImportChoice}
        />
      )}
      {attachmentToast &&
        createPortal(
          <div className={styles["attachment-toast"]} aria-hidden="true">
            <Toast content={attachmentToast} />
          </div>,
          document.body,
        )}
    </>
  );
}

export function Chat() {
  const chatStore = useChatStore();
  const session = chatStore.currentSession();
  return (
    <ChatFeatures key={session.id}>
      <_Chat />
    </ChatFeatures>
  );
}
