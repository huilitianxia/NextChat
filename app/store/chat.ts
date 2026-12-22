import { useWorkspacePreferences } from "./workspace-preferences";
import { ReasoningEffort, splitReasoning } from "../utils/reasoning";
import { getMessageTextContent, isDalle3, trimTopic } from "../utils";

import { nanoid } from "nanoid";
import type {
  ChatOptions,
  ClientApi,
  MultimodalContent,
  RequestMessage,
} from "../client/api";
import { getClientApi } from "../client/api";
import { ChatControllerPool } from "../client/controller";
import { replyActivity } from "../utils/reply-activity";
import {
  CHAT_INTERRUPTED_MESSAGE,
  ChatReplyError,
  EMPTY_REPLY,
  INVALID_REPLY,
  GATEWAY_TIMEOUT_MESSAGE,
  isChatNetworkInterruption,
  isGatewayTimeout,
} from "../utils/chat-stream-protocol";
import { showToast } from "../components/ui-lib";
import {
  DEFAULT_INPUT_TEMPLATE,
  DEFAULT_MODELS,
  DEFAULT_SYSTEM_TEMPLATE,
  GEMINI_SUMMARIZE_MODEL,
  DEEPSEEK_SUMMARIZE_MODEL,
  KnowledgeCutOffDate,
  ServiceProvider,
  StoreKey,
  SUMMARIZE_MODEL,
} from "../constant";
import Locale, { getLang } from "../locales";
import { createPersistStore } from "../utils/store";
import { estimateTokenLength } from "../utils/token";
import { applyInputTemplate } from "../utils/input-template";
import { prepareReferences } from "../utils/chat-references";
import { readTabRecord, saveTabRecord } from "../utils/tab-storage";
import { ModelConfig, ModelType, useAppConfig } from "./config";
import { useAccessStore } from "./access";
import { collectModelsWithDefaultModel } from "../utils/model";
import { createEmptyMask, Mask } from "./mask";
import type {
  SourceChunk,
  WebSource,
  ImageRevision,
} from "../utils/campus-types";
import { assertSafePrompt } from "../utils/security-guard";
import { fitChatHistory } from "../utils/chat-payload";
import { prepareReportUploads } from "../utils/report-uploads";
import { guardChatRequest, type SessionRequest } from "../utils/request-usage";
import {
  attachmentReferencesOnly,
  characterPrefix,
} from "../utils/attachment-policy";
import { ENGINEERING_PLOT_PROMPT } from "../utils/engineering-prompt";
import { interactiveQuizGuide } from "../utils/study-prompt";
import { DECK_GUIDANCE, wantsDeck } from "../utils/studio-intent";
import { fileRequest, fileGuidance } from "../utils/file-request";
import { REPORT_PROMPT } from "../utils/report-protocol";
import {
  currentIdentity,
  identityChanging,
  identityStorageKey,
  registerIdentityStore,
} from "../utils/identity-storage";
import { composerDraft, resetComposerDrafts } from "../utils/composer-draft";
import { nextConversation, reusableBlank } from "../utils/conversation-order";
import {
  REOPENED_REPLY,
  CHAT_STORAGE_VERSION,
  followCommittedTurns,
} from "../utils/concurrent-history";
import {
  beginRetry,
  finishRetry,
  hasRetry,
  retryTarget,
  retryHistory,
  browserOffline,
  OFFLINE_HINT,
} from "../utils/chat-retry";
import { transferPlan, type Transcript } from "../utils/chat-transcript";
import {
  firstTurnSyncMark,
  type SyncMark,
} from "../utils/chat-sync-preference";
import {
  protectLocalRecord,
  reportStorageError,
} from "../utils/indexedDB-storage";
import { workflowInstruction } from "../config/workflow-templates";
import {
  activeSummary,
  compactionPlan,
  ContextSummary,
} from "../utils/context-compaction";
import {
  contextWindow,
  ContextWindow,
  composeRequest,
  estimateContext,
  tokenGauge,
} from "../utils/context-meter";

export type ChatMessageTool = {
  id: string;
  index?: number;
  type?: string;
  function?: {
    name: string;
    arguments?: string;
  };
  content?: string;
  isError?: boolean;
  errorMsg?: string;
};

export type ChatMessage = RequestMessage & {
  uploadImageIds?: number[];
  reportUploadIds?: number[];
  omittedHistoryTurns?: number;
  attachmentPageCount?: number;
  reasoningEffort?: ReasoningEffort;
  reasoningFallback?: boolean;
  reasoningStartedAt?: number;
  reasoningDurationMs?: number;
  sources?: SourceChunk[];
  webSources?: WebSource[];
  searchNotice?: string;
  libraryUnavailable?: boolean;
  imageRevision?: ImageRevision;
  quizRecords?: import("../utils/quiz-progress").QuizRecords;
  reportDraft?: import("../utils/report-draft").ReportDraft;
  presentationDraft?: import("../utils/deck-schema").PresentationDraft;
  date: string;
  streaming?: boolean;
  replyNotice?: string;
  isError?: boolean;
  id: string;
  model?: ModelType;
  tools?: ChatMessageTool[];
  audio_url?: string;
  isMcpResponse?: boolean;
};

export function createMessage(override: Partial<ChatMessage>): ChatMessage {
  return {
    id: nanoid(),
    date: new Date().toLocaleString(),
    role: "user",
    content: "",
    ...override,
  };
}

export interface ChatStat {
  tokenCount: number;
  wordCount: number;
  charCount: number;
}

export interface ChatSession {
  pinned?: boolean;
  syncMark?: SyncMark;
  handoffOf?: string;
  lastUploadNumber?: number;
  lastRequestTokens?: number;
  contextWindow?: ContextWindow;
  autoCompact?: boolean;
  contextSummary?: ContextSummary;
  workflowId?: string;
  webSearch?: boolean;
  initialPrompt?: string;
  id: string;
  topic: string;

  memoryPrompt: string;
  messages: ChatMessage[];
  stat: ChatStat;
  lastUpdate: number;
  lastSummarizeIndex: number;
  clearContextIndex?: number;

  mask: Mask;
}

export const DEFAULT_TOPIC = Locale.Store.DefaultTopic;
export const BOT_HELLO: ChatMessage = createMessage({
  role: "assistant",
  content: Locale.Store.BotHello,
});

export function createEmptySession(): ChatSession {
  return {
    id: nanoid(),
    topic: DEFAULT_TOPIC,
    memoryPrompt: "",
    messages: [],
    stat: {
      tokenCount: 0,
      wordCount: 0,
      charCount: 0,
    },
    lastUpdate: Date.now(),
    lastSummarizeIndex: 0,

    mask: createEmptyMask(),
  };
}

function getSummarizeModel(
  currentModel: string,
  providerName: string,
): string[] {
  // if it is using gpt-* models, force to use 4o-mini to summarize
  if (currentModel.startsWith("gpt") || currentModel.startsWith("chatgpt")) {
    const configStore = useAppConfig.getState();
    const accessStore = useAccessStore.getState();
    const allModel = collectModelsWithDefaultModel(
      configStore.models,
      [configStore.customModels, accessStore.customModels].join(","),
      accessStore.defaultModel,
    );
    const summarizeModel = allModel.find(
      (m) => m.name === SUMMARIZE_MODEL && m.available,
    );
    if (summarizeModel) {
      return [
        summarizeModel.name,
        summarizeModel.provider?.providerName as string,
      ];
    }
  }
  if (currentModel.startsWith("gemini")) {
    return [GEMINI_SUMMARIZE_MODEL, ServiceProvider.Google];
  } else if (currentModel.startsWith("deepseek-")) {
    return [DEEPSEEK_SUMMARIZE_MODEL, ServiceProvider.DeepSeek];
  }

  return [currentModel, providerName];
}

function countMessages(msgs: ChatMessage[]) {
  return msgs.reduce(
    (pre, cur) => pre + estimateTokenLength(getMessageTextContent(cur)),
    0,
  );
}

export function fillTemplateWith(input: string, modelConfig: ModelConfig) {
  const template = modelConfig.template ?? DEFAULT_INPUT_TEMPLATE;
  if (template === "{{input}}") return input;
  const model = modelConfig.model;
  const info = DEFAULT_MODELS.find((m) => m.name === model);
  return applyInputTemplate(template, {
    ServiceProvider: info?.provider.providerName ?? "OpenAI",
    cutoff: KnowledgeCutOffDate[model] ?? KnowledgeCutOffDate.default,
    model,
    time: new Date().toString(),
    lang: getLang(),
    input,
  });
}

async function getMcpSystemPrompt(_accessCode: string): Promise<string> {
  return "";
}

const DEFAULT_CHAT_STATE = {
  sessions: [createEmptySession()],
  currentSessionIndex: 0,
  lastInput: "",
};
const SESSION_INDEX_KEY = "chat-session-index";

// A restored message can say it is streaming even though its request died
// with the previous page. Never restart a paid request without a user action.
function recoverInterruptedSession(session: ChatSession) {
  if (!session.messages?.some((message) => message.streaming)) return session;
  const messages = session.messages.slice();
  for (const [i, message] of messages.entries()) {
    if (!message.streaming) continue;
    const request =
      ChatControllerPool.controllers[
        ChatControllerPool.key(session.id, message.id)
      ];
    if (request && !request.signal.aborted) continue;
    messages[i] = {
      ...message,
      streaming: false,
      isError: true,
      replyNotice: REOPENED_REPLY,
    };
    // As with a transport failure, keep the interrupted turn out of the
    // next prompt. Its original question and partial answer remain visible.
    if (message.role === "assistant" && messages[i - 1]?.role === "user") {
      messages[i - 1] = { ...messages[i - 1], isError: true };
    }
  }
  return { ...session, messages };
}

let historyGeneration = 0;

// A legacy conversation can be missing its display/model settings. Rebuild
// those defaults without discarding other conversations or their messages.
function restoreSessions(saved: ChatSession[], fallback: ChatSession[]) {
  const usable: ChatSession[] = [];
  const seen = new Set<string>();
  let damaged = !Array.isArray(saved);
  function validMessage(m: ChatMessage) {
    return (
      !!m &&
      typeof m.role === "string" &&
      (typeof m.content === "string" ||
        (Array.isArray(m.content) &&
          m.content.every(
            (part) =>
              !!part &&
              (part.type === "text"
                ? typeof part.text === "string"
                : part.type === "image_url" &&
                  typeof part.image_url?.url === "string"),
          )))
    );
  }
  for (const item of Array.isArray(saved) ? saved : []) {
    if (!item || !Array.isArray(item.messages)) {
      damaged = true;
      continue;
    }
    let session = item;
    if (!item.messages.every(validMessage)) {
      damaged = true;
      session = { ...session, messages: item.messages.filter(validMessage) };
    }
    if (
      !item.mask?.modelConfig?.model ||
      !Array.isArray(item.mask?.context) ||
      !item.mask.context.every(validMessage) ||
      !item.stat ||
      typeof item.topic !== "string" ||
      !item.id ||
      typeof item.id !== "string" ||
      seen.has(item.id)
    ) {
      const initial = createEmptySession();
      const context = Array.isArray(item.mask?.context)
        ? item.mask.context.filter(validMessage)
        : [];
      if (item.mask?.context && context.length !== item.mask.context.length)
        damaged = true;
      session = {
        ...initial,
        ...session,
        id:
          typeof item.id === "string" && item.id && !seen.has(item.id)
            ? item.id
            : initial.id,
        topic: typeof item.topic === "string" ? item.topic : initial.topic,
        stat: { ...initial.stat, ...item.stat },
        mask: {
          ...initial.mask,
          ...item.mask,
          context,
          modelConfig: item.mask?.modelConfig?.model
            ? { ...initial.mask.modelConfig, ...item.mask.modelConfig }
            : initial.mask.modelConfig,
        },
      };
    }
    seen.add(session.id);
    usable.push(recoverInterruptedSession(session));
  }
  // Never save a partial recovery over the original source.
  if (damaged) protectLocalRecord(identityStorageKey(StoreKey.Chat));
  return usable.length ? usable : fallback;
}

function invalidateHistoryActions() {
  historyGeneration++;
  resetComposerDrafts();
}
registerIdentityStore(async () => invalidateHistoryActions());

export const useChatStore = createPersistStore(
  DEFAULT_CHAT_STATE,
  (set, _get) => {
    function get() {
      return {
        ..._get(),
        ...methods,
      };
    }

    const methods = {
      followOtherTab(owner: string, raw: string) {
        if (
          !get()._hasHydrated ||
          identityChanging() ||
          currentIdentity() !== owner ||
          !useAccessStore.getState().identityVerified
        )
          return;
        const record = JSON.parse(raw);
        if (
          record?.version !== CHAT_STORAGE_VERSION ||
          !record.state?._hasHydrated ||
          !Array.isArray(record.state.sessions)
        )
          return;
        const sessions = record.state.sessions as ChatSession[];
        // Skip incomplete legacy snapshots. Only normal startup recovery may
        // repair data, and it must keep a damaged record protected.
        if (
          sessions.some(
            (row) =>
              !row?.id ||
              !row.mask?.modelConfig?.model ||
              !Array.isArray(row.messages) ||
              !row.stat ||
              !Array.isArray(row.mask.context),
          )
        )
          return;
        const next = followCommittedTurns(
          get().sessions,
          restoreSessions(sessions, []),
          hasRetry,
        );
        if (next) methods.applySyncedChats(next);
      },
      applySyncedChats(sessions: ChatSession[]) {
        const activeId = get().currentSession().id;
        // The composer keys pending files and conversions by session object.
        // Keep that stable for local rows while publishing a new list.
        const local = new Map(get().sessions.map((s) => [s.id, s]));
        set({
          sessions: sessions.map((updated) => {
            const previous = local.get(updated.id);
            return previous && previous !== updated
              ? Object.assign(previous, updated)
              : updated;
          }),
          currentSessionIndex: Math.max(
            0,
            sessions.findIndex((s) => s.id === activeId),
          ),
        });
      },
      acceptTranscript(incoming: Transcript) {
        const sessions = get().sessions.slice();
        const plan = transferPlan(sessions, incoming);
        if (plan.kind === "open" || plan.kind === "append") {
          const index = sessions.findIndex((s) => s.id === plan.id);
          if (index < 0) return;
          if (plan.kind === "append") {
            const current = sessions[index];
            Object.assign(current, {
              messages: current.messages.concat(
                incoming.messages.slice(plan.start),
              ),
              lastUpdate: Math.max(current.lastUpdate, incoming.lastUpdate),
            });
          }
          set({ sessions, currentSessionIndex: index });
          return;
        }
        const fresh = createEmptySession();
        const session: ChatSession = {
          ...fresh,
          ...incoming,
          ...(plan.kind === "copy"
            ? {
                id: fresh.id,
                handoffOf: incoming.id,
                topic: incoming.topic + "（续聊副本）",
              }
            : {}),
        };
        set({ sessions: [session, ...sessions], currentSessionIndex: 0 });
      },

      forkSession() {
        // 获取当前会话
        const currentSession = get().currentSession();
        if (!currentSession) return;

        const newSession = createEmptySession();

        newSession.topic = currentSession.topic;
        newSession.lastUploadNumber = currentSession.lastUploadNumber;
        // 深拷贝消息
        newSession.messages = currentSession.messages.map((msg) => ({
          ...msg,
          id: nanoid(), // 生成新的消息 ID
        }));
        newSession.mask = {
          ...currentSession.mask,
          modelConfig: {
            ...currentSession.mask.modelConfig,
          },
        };

        set((state) => ({
          currentSessionIndex: 0,
          sessions: [newSession, ...state.sessions],
        }));
      },

      clearSessions() {
        invalidateHistoryActions();
        set(() => ({
          sessions: [createEmptySession()],
          currentSessionIndex: 0,
        }));
      },

      selectSession(index: number) {
        set({
          currentSessionIndex: index,
        });
      },

      moveSession(from: number, to: number) {
        set((state) => {
          const { sessions, currentSessionIndex: oldIndex } = state;

          // move the session
          const newSessions = [...sessions];
          const session = newSessions[from];
          newSessions.splice(from, 1);
          newSessions.splice(to, 0, session);

          // modify current session id
          let newIndex = oldIndex === from ? to : oldIndex;
          if (oldIndex > from && oldIndex <= to) {
            newIndex -= 1;
          } else if (oldIndex < from && oldIndex >= to) {
            newIndex += 1;
          }

          return {
            currentSessionIndex: newIndex,
            sessions: newSessions,
          };
        });
      },

      newSession(mask?: Mask) {
        const session = createEmptySession();

        if (mask) {
          const config = useAppConfig.getState();
          const globalModelConfig = config.modelConfig;

          session.mask = {
            ...mask,
            modelConfig: {
              ...globalModelConfig,
              ...mask.modelConfig,
            },
          };
          session.topic = mask.name;
        }

        set((state) => ({
          currentSessionIndex: 0,
          sessions: [session].concat(state.sessions),
        }));
      },

      // Repeated presses on the blank starter should not fill the sidebar
      // with placeholders. Imports, forks and named workflows still always
      // create a distinct session through newSession().
      startBlankChat() {
        const current = get().currentSession();
        const draft = composerDraft(current);
        if (
          !draft.touched &&
          reusableBlank(current, DEFAULT_TOPIC, draft.pending())
        )
          return;
        get().newSession();
      },

      nextSession(delta: number) {
        const { sessions, currentSessionIndex } = get();
        get().selectSession(
          nextConversation(sessions, currentSessionIndex, delta),
        );
      },

      deleteSession(index: number) {
        const deletedSession = get().sessions[index];

        if (!deletedSession) return;

        const sessions = get().sessions.slice();
        sessions.splice(index, 1);

        const currentIndex = get().currentSessionIndex;
        let nextIndex = Math.min(
          currentIndex - Number(index < currentIndex),
          sessions.length - 1,
        );

        const previous = sessions[index - 1];
        const next = sessions[index];
        const placeholder = sessions.length ? null : createEmptySession();
        if (placeholder) {
          nextIndex = 0;
          sessions.push(placeholder);
        }
        const generation = historyGeneration;
        const owner = currentIdentity();
        let undone = false;

        set(() => ({
          currentSessionIndex: nextIndex,
          sessions,
        }));

        showToast(
          Locale.Home.DeleteToast,
          {
            text: Locale.Home.Revert,
            onClick() {
              if (
                undone ||
                generation !== historyGeneration ||
                owner !== currentIdentity() ||
                identityChanging()
              )
                return;
              undone = true;
              const current = get().currentSession();
              const list = get().sessions;
              if (list.some((s) => s.id === deletedSession.id)) return;
              // Restore just this row. The student may have started another
              // conversation, reordered the list, or made a second deletion.
              const removePlaceholder =
                placeholder &&
                !placeholder.messages.length &&
                !placeholder.workflowId &&
                placeholder.topic === DEFAULT_TOPIC &&
                !placeholder.pinned &&
                !composerDraft(placeholder).touched;
              const restored = list.filter(
                (s) => !removePlaceholder || s !== placeholder,
              );
              const right = next ? restored.indexOf(next) : -1;
              const left = previous ? restored.indexOf(previous) : -1;
              const at =
                right >= 0
                  ? right
                  : left >= 0
                  ? left + 1
                  : placeholder
                  ? restored.length
                  : Math.min(index, restored.length);
              restored.splice(at, 0, deletedSession);
              const reselect =
                currentIndex === index &&
                current === sessions[nextIndex] &&
                list === sessions &&
                (!placeholder || removePlaceholder);
              set({
                sessions: restored,
                currentSessionIndex:
                  reselect || !restored.includes(current)
                    ? at
                    : restored.indexOf(current),
              });
            },
          },
          5000,
        );
      },

      currentSession() {
        let index = get().currentSessionIndex;
        const sessions = get().sessions;

        if (index < 0 || index >= sessions.length) {
          index = Math.min(sessions.length - 1, Math.max(0, index));
          set(() => ({ currentSessionIndex: index }));
        }

        const session = sessions[index];

        return session;
      },

      onNewMessage(message: ChatMessage, targetSession: ChatSession) {
        get().updateTargetSession(targetSession, (session) => {
          session.messages = session.messages.concat();
          session.lastUpdate = Date.now();
        });

        get().updateStat(message, targetSession);

        get().checkMcpJson(message);

        get().summarizeSession(false, targetSession);
      },

      async onUserInput(
        ticket: SessionRequest,
        content: string,
        attachImages?: string[],
        isMcpResponse?: boolean,
        pythonSimulation: boolean = false,
        replaceIds?: string[],
        attachmentPageCount?: number,
      ) {
        assertSafePrompt(content);
        if (browserOffline()) throw new Error(OFFLINE_HINT);
        const owner = currentIdentity();
        const session = get().currentSession();
        const retry =
          replaceIds && retryTarget(session.messages, replaceIds[0]);
        if (replaceIds && (!retry || retry.answer?.id !== replaceIds[1]))
          throw new Error("找不到原问题，未修改对话。");
        const modelConfig = session.mask.modelConfig;
        const sendSimulation = pythonSimulation
          ? (await import("../client/python-chat")).requestPythonChat
          : undefined;
        const {
          sources,
          context: rag,
          unavailable: libraryUnavailable,
        } = await prepareReferences(session.id, content);
        if (
          owner !== currentIdentity() ||
          get().currentSession().id !== session.id
        )
          throw new Error("身份已切换，请重新发送。");

        // MCP Response no need to fill template
        let mContent: string | MultimodalContent[] = isMcpResponse
          ? content
          : fillTemplateWith(content, modelConfig);

        if (!isMcpResponse && attachImages && attachImages.length > 0) {
          mContent = [
            ...(mContent ? [{ type: "text" as const, text: mContent }] : []),
            ...attachImages.map((url) => ({
              type: "image_url" as const,
              image_url: { url },
            })),
          ];
        }

        const userMessage: ChatMessage = retry
          ? { ...retry.question, isError: false }
          : createMessage({
              role: "user",
              content: mContent,
              attachmentPageCount,
              isMcpResponse,
            });
        const uploads = prepareReportUploads(
          session.messages,
          userMessage,
          session.lastUploadNumber,
          replaceIds,
        );
        const requestUserMessage = uploads.label(userMessage);

        const botMessage: ChatMessage = createMessage({
          role: "assistant",
          streaming: true,
          model: modelConfig.model,
          sources,
          libraryUnavailable,
          reasoningEffort: useWorkspacePreferences.getState().effort,
        });

        // get recent messages
        const systemSupplement =
          !isMcpResponse && !isDalle3(modelConfig.model)
            ? !pythonSimulation &&
              wantsDeck(content) &&
              !fileRequest(content).mixed
              ? DECK_GUIDANCE
              : [
                  pythonSimulation ? "" : ENGINEERING_PLOT_PROMPT,
                  REPORT_PROMPT,
                  fileGuidance(content),
                  interactiveQuizGuide(content),
                  content.includes("[附件：") &&
                  /^\[第 \d+ (?:页|张幻灯片)\]\r?$/m.test(content)
                    ? "讨论课件时，关键结论后用第 N 页注明所依据的实际页码，多份资料还要注明文件名。仅采用本次可见的原始分页标记。未找到依据时直说，推断与原文分开。"
                    : "",
                ]
                  .filter(Boolean)
                  .join("\n")
            : "";
        const history = async () =>
          (
            await get().getMessagesWithMemory(
              retry ? retryHistory(session, retry) : session,
              systemSupplement,
            )
          ).map(uploads.label);
        let recentMessages = await history();
        if (
          owner !== currentIdentity() ||
          get().currentSession().id !== session.id
        )
          throw new Error("身份已切换，请重新发送。");
        const specialist = workflowInstruction(session.workflowId);
        let gauge = tokenGauge(
          estimateContext(recentMessages, requestUserMessage, specialist, rag)
            .total,
          contextWindow(session.contextWindow),
        );
        if (!retry && session.autoCompact && gauge.shouldCompact) {
          let canCompact = false;
          try {
            compactionPlan(session);
            canCompact = true;
          } catch {
            /* no older complete turns */
          }
          if (canCompact) {
            const { semanticCompaction } = await import(
              "../utils/context-runtime"
            );
            await semanticCompaction(session.id, true);
            recentMessages = await history();
            gauge = tokenGauge(
              estimateContext(
                recentMessages,
                requestUserMessage,
                specialist,
                rag,
              ).total,
              contextWindow(session.contextWindow),
            );
          }
        }
        if (
          owner !== currentIdentity() ||
          get().currentSession().id !== session.id
        )
          throw new Error("会话已切换，请重新发送。");
        const { messages: sendMessages, removed } = fitChatHistory(
          composeRequest(recentMessages, requestUserMessage, specialist, rag),
        );
        if (removed) {
          botMessage.omittedHistoryTurns = removed;
          gauge = tokenGauge(
            estimateContext(sendMessages.slice(0, -1), requestUserMessage)
              .total,
            contextWindow(session.contextWindow),
          );
        }
        if (gauge.exceeded)
          throw new Error(
            `估算上下文为 ${gauge.total.toLocaleString(
              "zh-CN",
            )} token，当前窗口上限为 ${gauge.limit.toLocaleString(
              "zh-CN",
            )} token。请先浓缩历史、移除附件或新建会话。草稿与附件已保留。`,
          );
        if (browserOffline()) throw new Error(OFFLINE_HINT);
        const messageIndex = session.messages.length + 1;

        // save user's and bot's message
        get().updateTargetSession(session, (session) => {
          const savedUserMessage = uploads.record({ ...userMessage });
          // An old/imported chat is never implicitly selected just because
          // the student asks a follow-up after enabling new-chat sync.
          if (
            !session.messages.length &&
            !session.syncMark &&
            useAccessStore.getState().canSync
          ) {
            const mark = firstTurnSyncMark(owner, session.id);
            if (mark) session.syncMark = mark;
          }
          botMessage.reportUploadIds = uploads.visibleIds(sendMessages);
          if (retry) beginRetry(session, retry, botMessage);
          session.lastUploadNumber = uploads.lastNumber;
          if (!retry) session.lastRequestTokens = gauge.total;
          session.messages = session.messages.map(uploads.record);
          if (!retry) session.messages.push(savedUserMessage, botMessage);
        });

        const finishActivity = replyActivity(session).start(botMessage.id);
        let requestController: AbortController | undefined;
        const submittedAt = Date.now();
        let settled = false;
        const endTurn = (notice?: string, reply?: string) => {
          if (settled) return;
          settled = true;
          ticket.release();
          ChatControllerPool.remove(session.id, botMessage.id);
          if (owner !== currentIdentity()) return finishActivity("discard");
          botMessage.streaming = false;
          if (
            botMessage.reasoningStartedAt &&
            botMessage.reasoningDurationMs === undefined
          ) {
            botMessage.reasoningDurationMs =
              Date.now() - botMessage.reasoningStartedAt;
          }
          if (reply) botMessage.content = reply;
          botMessage.date = new Date().toLocaleString();
          if (retry) {
            let replaced = false;
            get().updateTargetSession(session, (live) => {
              replaced = finishRetry(live, botMessage, notice);
              if (replaced) live.lastRequestTokens = gauge.total;
              // Also invalidate the preview after an edit during generation.
              live.messages = live.messages.slice();
            });
            if (!replaced) {
              finishActivity(
                notice ? "interrupted" : "discard",
                retry.answer?.id,
              );
              if (!notice) showToast("原消息已改变，未覆盖新内容。");
              return;
            }
          }
          if (!notice) {
            get().onNewMessage(botMessage, session);
            finishActivity("ready");
            return;
          }
          // Failed turns can be retried, but are neither exported as successful
          // answers nor sent to the model again as part of future context.
          botMessage.isError = true;
          botMessage.replyNotice = notice;
          get().updateTargetSession(session, (target) => {
            const question = target.messages.find(
              (m) => m.id === userMessage.id,
            );
            if (question) question.isError = true;
            target.messages = target.messages.concat();
          });
          finishActivity("interrupted");
        };
        const stopped = "已停止生成。需要时可点击「重新生成」。";
        const chatOptions: ChatOptions = {
          messages: sendMessages,
          config: {
            ...modelConfig,
            stream: true,
            webSearch: session.webSearch === true,
            reasoningEffort: botMessage.reasoningEffort,
          },
          onEffort(effort, fallback) {
            if (owner !== currentIdentity()) return;
            botMessage.reasoningEffort = effort;
            botMessage.reasoningFallback = fallback;
          },
          onSources(sources) {
            if (owner !== currentIdentity()) return;
            botMessage.webSources = sources;
            get().updateTargetSession(session, (s) => {
              s.messages = s.messages.concat();
            });
          },
          onSearchNotice(notice) {
            if (owner !== currentIdentity()) return;
            botMessage.searchNotice = notice;
            get().updateTargetSession(session, (s) => {
              s.messages = s.messages.concat();
            });
          },
          onUpdate(message) {
            if (settled || owner !== currentIdentity()) return;
            botMessage.streaming = true;
            if (message) {
              botMessage.content = message;
              const reasoning = splitReasoning(message);
              if (reasoning.reasoning && !botMessage.reasoningStartedAt)
                botMessage.reasoningStartedAt = submittedAt;
              if (
                !reasoning.thinking &&
                botMessage.reasoningStartedAt &&
                botMessage.reasoningDurationMs === undefined
              )
                botMessage.reasoningDurationMs =
                  Date.now() - botMessage.reasoningStartedAt;
            }
            get().updateTargetSession(session, (session) => {
              session.messages = session.messages.concat();
            });
          },
          onFinish(message) {
            const notice = requestController?.signal.aborted
              ? stopped
              : message && splitReasoning(message).answer
              ? undefined
              : EMPTY_REPLY;
            endTurn(notice, message);
          },
          onBeforeTool(tool: ChatMessageTool) {
            (botMessage.tools = botMessage?.tools || []).push(tool);
            get().updateTargetSession(session, (session) => {
              session.messages = session.messages.concat();
            });
          },
          onAfterTool(tool: ChatMessageTool) {
            botMessage?.tools?.forEach((t, i, tools) => {
              if (tool.id == t.id) {
                tools[i] = { ...tool };
              }
            });
            get().updateTargetSession(session, (session) => {
              session.messages = session.messages.concat();
            });
          },
          onError(error) {
            if (requestController?.signal.aborted) return endTurn(stopped);
            if (
              error.message === GATEWAY_TIMEOUT_MESSAGE ||
              isGatewayTimeout(undefined, error.message)
            )
              return endTurn(GATEWAY_TIMEOUT_MESSAGE);
            if (
              error.message === CHAT_INTERRUPTED_MESSAGE ||
              isChatNetworkInterruption(error)
            )
              return endTurn(CHAT_INTERRUPTED_MESSAGE);
            if (
              error instanceof ChatReplyError ||
              pythonSimulation ||
              (session.webSearch && error.message.startsWith("联网"))
            )
              return endTurn(error.message);
            endTurn(INVALID_REPLY);
          },
          onController(controller) {
            requestController = controller;
            if (controller.signal.aborted) ticket.release();
            else
              controller.signal.addEventListener("abort", ticket.release, {
                once: true,
              });
            // collect controller for stop/retry
            ChatControllerPool.addController(
              session.id,
              botMessage.id ?? messageIndex,
              controller,
            );
          },
        };
        ticket.sent();
        const failDispatch = (error: unknown) =>
          chatOptions.onError?.(
            error instanceof Error ? error : new Error(INVALID_REPLY),
          );
        try {
          const transfer = sendSimulation
            ? sendSimulation(chatOptions)
            : getClientApi(modelConfig.providerName).llm.chat(chatOptions);
          void transfer.catch(failDispatch);
        } catch (error) {
          failDispatch(error);
        }
      },

      getMemoryPrompt() {
        const session = get().currentSession();

        if (session.memoryPrompt.length) {
          return {
            role: "system",
            content: Locale.Store.Prompt.History(session.memoryPrompt),
            date: "",
          } as ChatMessage;
        }
      },

      async getMessagesWithMemory(target?: ChatSession, systemSupplement = "") {
        const session = target || get().currentSession();
        const modelConfig = session.mask.modelConfig;
        const clearContextIndex = session.clearContextIndex ?? 0;
        const messages = session.messages.slice();
        const totalMessageCount = session.messages.length;

        // in-context prompts
        const contextPrompts = session.mask.context.slice();

        // system prompts, to get close to OpenAI Web ChatGPT
        const shouldInjectSystemPrompts =
          modelConfig.enableInjectSystemPrompts &&
          (session.mask.modelConfig.model.startsWith("gpt-") ||
            session.mask.modelConfig.model.startsWith("chatgpt-"));

        const mcpEnabled = false;
        const mcpSystemPrompt = mcpEnabled
          ? await getMcpSystemPrompt(useAccessStore.getState().accessCode)
          : "";

        var systemPrompts: ChatMessage[] = [];

        if (shouldInjectSystemPrompts) {
          systemPrompts = [
            createMessage({
              role: "system",
              content:
                fillTemplateWith("", {
                  ...modelConfig,
                  template: DEFAULT_SYSTEM_TEMPLATE,
                }) + mcpSystemPrompt,
            }),
          ];
        } else if (mcpEnabled) {
          systemPrompts = [
            createMessage({
              role: "system",
              content: mcpSystemPrompt,
            }),
          ];
        }

        if (systemSupplement) {
          const existing = systemPrompts[0];
          if (existing) {
            existing.content = existing.content + "\n\n" + systemSupplement;
          } else {
            systemPrompts = [
              createMessage({ role: "system", content: systemSupplement }),
            ];
          }
        }

        if (shouldInjectSystemPrompts || mcpEnabled) {
          console.log(
            "[Global System Prompt] ",
            systemPrompts.at(0)?.content ?? "empty",
          );
        }
        const compacted = activeSummary(session);
        const memoryText =
          compacted?.summary.text ||
          (clearContextIndex === 0 ? session.memoryPrompt : "");
        const start = compacted ? compacted.through + 1 : clearContextIndex;
        const recentMessages = [
          ...systemPrompts,
          ...(memoryText
            ? [
                createMessage({
                  role: "system",
                  content: Locale.Store.Prompt.History(memoryText),
                }),
              ]
            : []),
          ...contextPrompts,
          ...messages.slice(start).filter((m) => !m.isError),
        ];

        return recentMessages;
      },

      updateMessage(
        sessionIndex: number,
        messageIndex: number,
        updater: (message?: ChatMessage) => void,
      ) {
        const sessions = get().sessions;
        const session = sessions.at(sessionIndex);
        const messages = session?.messages;
        updater(messages?.at(messageIndex));
        set(() => ({ sessions }));
      },

      resetSession(session: ChatSession) {
        get().updateTargetSession(session, (session) => {
          session.messages = [];
          session.memoryPrompt = "";
        });
      },

      summarizeSession(
        refreshTitle: boolean = false,
        targetSession: ChatSession,
      ) {
        const owner = currentIdentity();
        const config = useAppConfig.getState();
        const session = targetSession;
        const modelConfig = session.mask.modelConfig;
        // skip summarize when using dalle3?
        if (isDalle3(modelConfig.model)) {
          return;
        }

        // if not config compressModel, then using getSummarizeModel
        const [model, providerName] = modelConfig.compressModel
          ? [modelConfig.compressModel, modelConfig.compressProviderName]
          : getSummarizeModel(
              session.mask.modelConfig.model,
              session.mask.modelConfig.providerName,
            );
        const api: ClientApi = getClientApi(providerName as ServiceProvider);

        // remove error messages if any
        const messages = session.messages;

        // should summarize topic after chating more than 50 words
        const SUMMARIZE_MIN_LEN = 50;
        const originalTitle = session.topic;
        const lastQuestion = messages.at(-1)?.id;
        if (
          (config.enableAutoGenerateTitle &&
            session.topic === DEFAULT_TOPIC &&
            countMessages(messages) >= SUMMARIZE_MIN_LEN) ||
          refreshTitle
        ) {
          const startIndex = Math.max(
            0,
            messages.length - modelConfig.historyMessageCount,
          );
          const topicMessages = messages
            .slice(
              startIndex < messages.length ? startIndex : messages.length - 1,
              messages.length,
            )
            .slice(-8)
            .map(
              ({ role, content }): RequestMessage => ({
                role,
                content: characterPrefix(
                  attachmentReferencesOnly(
                    getMessageTextContent({ role, content }),
                  ),
                  600,
                ),
              }),
            )
            .concat(
              createMessage({
                role: "user",
                content: Locale.Store.Prompt.Topic,
              }),
            );
          api.llm.chat({
            messages: topicMessages,
            config: {
              model,
              stream: false,
              providerName,
              // Never spend the student's deep-reasoning budget on the sidebar title.
              reasoningEffort: "low",
            },
            onFinish(message, responseRes) {
              if (owner !== currentIdentity()) return;
              if (responseRes?.status === 200) {
                const nextTitle = trimTopic(message.trim());
                if (!nextTitle) return;
                get().updateTargetSession(session, (current) => {
                  // A slow title request must not replace a student's rename
                  // or the result of a later turn on either device.
                  if (
                    current.topic === originalTitle &&
                    current.messages.at(-1)?.id === lastQuestion
                  ) {
                    current.topic = nextTitle;
                  }
                });
              }
            },
          });
        }
        // History compression is explicit, or opt-in at 75% before sending.
        // The legacy hidden 1k-token summarizer is superseded by semanticCompaction.
      },

      updateStat(message: ChatMessage, session: ChatSession) {
        get().updateTargetSession(session, (session) => {
          session.stat.charCount += message.content.length;
          // TODO: should update chat count and word count
        });
      },
      updateTargetSession(
        targetSession: ChatSession,
        updater: (session: ChatSession) => void,
      ) {
        const sessions = get().sessions;
        const index = sessions.findIndex((s) => s.id === targetSession.id);
        if (index < 0) return;
        updater(sessions[index]);
        set(() => ({ sessions }));
      },
      async clearAllData() {
        const { clearIdentityData } = await import("../utils/identity-data");
        await clearIdentityData();
        useAccessStore.getState().clearIdentity();
        location.reload();
      },
      setLastInput(lastInput: string) {
        set({
          lastInput,
        });
      },

      // The shared Serverless app never executes tools from model output.
      checkMcpJson(_message: ChatMessage) {},
    };

    async function prepareTurn(
      ...args: Parameters<typeof methods.onUserInput>
    ) {
      const clear = replyActivity(methods.currentSession()).prepare();
      try {
        await methods.onUserInput(...args);
      } finally {
        clear();
      }
    }
    return {
      ...methods,
      onUserInput: guardChatRequest(
        () => methods.currentSession().id,
        prepareTurn,
      ),
    };
  },
  {
    name: StoreKey.Chat,
    version: CHAT_STORAGE_VERSION,
    merge(persistedState, state) {
      const merged = { ...state, ...(persistedState as Partial<typeof state>) };
      merged.sessions = restoreSessions(merged.sessions, state.sessions);
      if (typeof merged.lastInput !== "string") merged.lastInput = "";
      if (
        !Number.isInteger(merged.currentSessionIndex) ||
        merged.currentSessionIndex < 0 ||
        merged.currentSessionIndex >= merged.sessions.length
      )
        merged.currentSessionIndex = 0;
      try {
        const key = identityStorageKey(SESSION_INDEX_KEY);
        const activeId = readTabRecord(key) ?? window.localStorage.getItem(key);
        const index = merged.sessions.findIndex(
          (session) => session.id === activeId,
        );
        if (index >= 0) merged.currentSessionIndex = index;
        const selected = merged.sessions[merged.currentSessionIndex]?.id;
        if (selected && currentIdentity() !== "locked")
          saveTabRecord(key, selected);
      } catch {
        // Older saves retain the selected index in the database.
      }
      return merged;
    },
    migrate(persistedState, version) {
      const state = persistedState as any;
      const newState = JSON.parse(
        JSON.stringify(state),
      ) as typeof DEFAULT_CHAT_STATE;

      if (version < 2) {
        newState.sessions = [];

        const oldSessions = state.sessions;
        for (const oldSession of oldSessions) {
          const newSession = createEmptySession();
          newSession.topic = oldSession.topic;
          newSession.messages = [...oldSession.messages];
          newSession.mask.modelConfig.sendMemory = true;
          newSession.mask.modelConfig.historyMessageCount = 4;
          newSession.mask.modelConfig.compressMessageLengthThreshold = 1000;
          newState.sessions.push(newSession);
        }
      }

      if (version < 3) {
        // migrate id to nanoid
        newState.sessions.forEach((s) => {
          s.id = nanoid();
          s.messages.forEach((m) => (m.id = nanoid()));
        });
      }

      // Enable `enableInjectSystemPrompts` attribute for old sessions.
      // Resolve issue of old sessions not automatically enabling.
      if (version < 3.1) {
        newState.sessions.forEach((s) => {
          if (
            // Exclude those already set by user
            !s.mask.modelConfig.hasOwnProperty("enableInjectSystemPrompts")
          ) {
            // Because users may have changed this configuration,
            // the user's current configuration is used instead of the default
            const config = useAppConfig.getState();
            s.mask.modelConfig.enableInjectSystemPrompts =
              config.modelConfig.enableInjectSystemPrompts;
          }
        });
      }

      // add default summarize model for every session
      if (version < 3.2) {
        newState.sessions.forEach((s) => {
          const config = useAppConfig.getState();
          s.mask.modelConfig.compressModel = config.modelConfig.compressModel;
          s.mask.modelConfig.compressProviderName =
            config.modelConfig.compressProviderName;
        });
      }
      // revert default summarize model for every session
      if (version < 3.3) {
        newState.sessions.forEach((s) => {
          const config = useAppConfig.getState();
          s.mask.modelConfig.compressModel = "";
          s.mask.modelConfig.compressProviderName = "";
        });
      }

      return newState as any;
    },
  },
);

useChatStore.subscribe((state, previous) => {
  if (
    !state._hasHydrated ||
    identityChanging() ||
    currentIdentity() === "locked"
  )
    return;
  const active = state.sessions[state.currentSessionIndex]?.id;
  if (!active) return;
  if (active === previous.sessions[previous.currentSessionIndex]?.id) return;
  saveTabRecord(identityStorageKey(SESSION_INDEX_KEY), active);
  try {
    window.localStorage.setItem(identityStorageKey(SESSION_INDEX_KEY), active);
  } catch (error) {
    reportStorageError(error);
  }
});
