"use client";

import {
  createContext,
  useContext,
  useCallback,
  useEffect,
  useRef,
  useState,
  useId,
  type RefObject,
  type ReactNode,
} from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Path } from "../constant";
import { useMobileScreen } from "../utils";
import { useSwipe } from "./mobile-gestures";
import { useChatStore } from "../store";
import type { ChatSession } from "../store/chat";
import { useReplyActivity } from "../utils/reply-activity";
import { usePendingDraft } from "../utils/chat-draft";
import {
  clearRecentTools,
  findTool,
  rememberTool,
} from "../utils/tool-history";
import { useFinale } from "../store/finale";
import { useCampusUI } from "../store/campus";
import {
  campusLink,
  campusTitles,
  campusUrl,
  draftRequest,
  openCampus,
  openRequest,
  isUtility,
  utilityFromSearch,
  type CampusPage,
  type CampusRequest,
} from "../utils/studio-bridge";
import {
  ToolFrame,
  live,
  citeLabel,
  type Intent,
  type Slot,
} from "./campus-tool-frame";
import { currentIdentity } from "../utils/identity-storage";
import { CampusSkyline } from "./campus-skyline";
import { CampusUtility } from "./campus-utilities";
import { StudyIcon } from "./study-icon";
import { showConfirm, showToast } from "./ui-lib";
import styles from "./campus-workspace.module.scss";

const tabs = [
  ["home", "总览", "tools"],
  ["studio", "专业练习", "notebook"],
  ["study", "课件研读", "library"],
  ["models", "课件与模型", "box"],
  ["toolbox", "常用工具", "combine"],
] as const;
const Bench = createContext<{
  active: boolean;
  conversationVisible: boolean;
  last?: CampusPage;
  sheet?: {
    full: boolean;
    dismiss: () => void;
    resize: (full: boolean) => void;
  };
  ask: () => void;
  end: () => void;
}>({
  active: false,
  conversationVisible: true,
  ask: () => {},
  end: () => {},
});
export const useCampusWorkspace = () => useContext(Bench);

function AskDock({
  session,
  trigger,
  opened,
  show,
}: {
  session: ChatSession;
  trigger: RefObject<HTMLButtonElement>;
  opened: boolean;
  show: (focus: boolean) => void;
}) {
  const activity = useReplyActivity(session);
  const pending = usePendingDraft(session);
  const hint = useId();
  const state = activity?.state ?? (pending ? "draft" : "idle");
  const text = {
    preparing: "正在准备提问，点击查看",
    writing: "正在生成回答，点击查看",
    ready: "回答已完成，点击查看",
    interrupted: "回答未完成，查看详情",
    draft: "有未发送的草稿，继续编辑",
    idle: "带着当前课件或结果提问…",
  }[state];
  return (
    <button
      type="button"
      ref={trigger}
      aria-label="边做边问"
      aria-describedby={hint}
      aria-expanded={opened}
      aria-haspopup="dialog"
      data-reply-state={state}
      onClick={() => {
        // Opening a reply is a reading gesture. Reserve the keyboard for a
        // deliberate tap to start or continue composing a question.
        show(!activity);
        if (
          activity &&
          (activity.state === "ready" || activity.state === "interrupted") &&
          session.messages.some((m) => m.id === activity.id)
        ) {
          useCampusUI.getState().dispatch({
            kind: "locate",
            target: {
              sessionId: session.id,
              messageId: activity.id,
              kind: "全文",
            },
          });
        }
      }}
    >
      <StudyIcon
        name={
          state === "ready" ? "check" : state === "draft" ? "compose" : "reply"
        }
      />
      <span id={hint} aria-live="polite">
        {text}
      </span>
      <StudyIcon name="down" />
    </button>
  );
}

function LayoutToggle({
  session,
  expanded,
  toggle,
}: {
  session: ChatSession;
  expanded: boolean;
  toggle: () => void;
}) {
  const activity = useReplyActivity(session);
  const alt =
    expanded && activity
      ? {
          preparing: "准备提问",
          writing: "正在回答",
          ready: "查看回复",
          interrupted: "查看中断",
        }[activity.state]
      : undefined;
  const label = expanded ? "显示对话" : "展开工具";
  return (
    <button
      type="button"
      className={styles.toggle}
      aria-label={label}
      title={alt ? label + " · " + alt : label}
      data-reply-state={expanded ? activity?.state : undefined}
      onClick={toggle}
    >
      <StudyIcon name={expanded ? "reply" : "expand"} />
      {alt || label}
    </button>
  );
}

export function CampusWorkspace({
  children,
  className,
  drawer,
}: {
  children: ReactNode;
  className: string;
  drawer: boolean;
}) {
  const current = useChatStore(
    (state) => state.sessions[state.currentSessionIndex],
  );
  const session = current?.id;
  const owner = currentIdentity();
  const navigate = useNavigate();
  const location = useLocation();
  const [slots, setSlots] = useState<Slot[]>([]);
  const [last, setLast] = useState(new Map<string, CampusPage>());
  const [recent] = useState(() => new Map<string, string[]>());
  const [ticket, setTicket] = useState<{
    key: string;
    session: string;
    pushed: boolean;
  }>();
  const [intent, setIntent] = useState<Intent>();
  const pending = useRef<Intent>();
  const replaceIntent = useCallback((next?: Intent) => {
    const old = pending.current;
    pending.current = next;
    setIntent(next);
    old?.finish?.(false);
    if (!old?.signal?.aborted) old?.onTransfer?.(false);
  }, []);
  useEffect(() => {
    const signal = intent?.signal;
    if (!signal) return;
    const cancel = () => {
      if (pending.current === intent) replaceIntent();
    };
    if (signal.aborted) cancel();
    else signal.addEventListener("abort", cancel, { once: true });
    return () => signal.removeEventListener("abort", cancel);
  }, [intent, replaceIntent]);
  const [wide, setWide] = useState(
    () => window.matchMedia("(min-width: 1080px)").matches,
  );
  // Keep the original wide-screen split and the full tool on small laptops.
  // Both desktop widths can explicitly switch layouts.
  const [layoutChoice, setExpand] = useState<boolean>();
  const back = useRef<HTMLButtonElement>(null);
  const sequence = useRef(0);
  const pendingFocus = useRef(false);
  const selected = last.get(session);
  const fromLink = utilityFromSearch(location.search);
  const active = !!(
    selected &&
    ticket?.session === session &&
    ticket?.key === location.state?.campus
  );
  const mobile = useMobileScreen();
  const compact = mobile && active;
  const inSheet = active && !!location.state?.campusSheet;
  const expand = layoutChoice ?? (!wide && !inSheet);
  const split = !mobile && !expand;
  const sheetOpen = compact && inSheet;
  useEffect(() => {
    if (
      active &&
      current &&
      selected &&
      (isUtility(selected) || selected === "models")
    ) {
      rememberTool(current, selected);
    }
  }, [active, current, selected]);
  const [full, setFull] = useState(false);
  const panel = useRef<HTMLElement>(null);
  const dock = useRef<HTMLButtonElement>(null);
  const tabList = useRef<HTMLDivElement>(null);
  const openSheet = useCallback(
    (focus: boolean) => {
      if (!compact) return;
      pendingFocus.current = focus;
      if (!inSheet) {
        setFull(false);
        navigate(location.pathname + "?campus&ask", {
          state: { campus: ticket?.key, campusSheet: true },
        });
      } else if (focus)
        document.getElementById("chat-input")?.focus({ preventScroll: true });
    },
    [compact, inSheet, navigate, location.pathname, ticket],
  );
  const closeSheet = useCallback(() => {
    if (!inSheet) return;
    pendingFocus.current = false;
    const input = document.getElementById("chat-input");
    if (document.activeElement === input) input?.blur();
    navigate(-1);
  }, [inSheet, navigate]);
  const swipe = useSwipe("y", (down) => {
    if (!down) openSheet(false);
  });
  useEffect(() => {
    if (!compact) return;
    const strip = tabList.current;
    const current = strip?.querySelector<HTMLElement>("button[aria-current]");
    if (strip && current) {
      const rect = current.getBoundingClientRect(),
        parent = strip.getBoundingClientRect();
      if (rect.right > parent.right - 18)
        strip.scrollLeft += rect.right - parent.right + 22;
      if (rect.left < parent.left + 6)
        strip.scrollLeft -= parent.left - rect.left + 10;
    }
  }, [selected, compact]);
  useEffect(() => {
    const tools = panel.current;
    const trigger = dock.current;
    if (!sheetOpen || !tools) return;
    tools.inert = true;
    const onKey = (event: KeyboardEvent) => {
      if (
        event.key === "Escape" &&
        !event.defaultPrevented &&
        !document.querySelector("[data-campus-dialog]")
      ) {
        event.preventDefault();
        closeSheet();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      tools.inert = false;
      window.removeEventListener("keydown", onKey);
      trigger?.focus({ preventScroll: true });
    };
  }, [sheetOpen, closeSheet]);
  const pdf = useFinale((s) => !!s.pdf);
  const artifact = useCampusUI((s) => !!s.artifact);
  const zen = useFinale((s) => s.zen);
  const stale = useChatStore((s) =>
    slots.some((slot) => !s.sessions.some((it) => it.id === slot.session)),
  );
  useEffect(() => {
    if (!stale) return;
    const valid = new Set(useChatStore.getState().sessions.map((s) => s.id));
    recent.forEach((_, key) => {
      if (!valid.has(key)) recent.delete(key);
    });
    setSlots((all) => all.filter((s) => valid.has(s.session)));
    setLast((old) => new Map(Array.from(old).filter(([id]) => valid.has(id))));
  }, [stale, recent]);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1080px)");
    const resize = () => setWide(mq.matches);
    mq.addEventListener("change", resize);
    return () => mq.removeEventListener("change", resize);
  }, []);
  const hide = useCallback(() => {
    if (!active) return;
    if (ticket?.pushed && !drawer) navigate(inSheet ? -2 : -1);
    else navigate(Path.Chat, { replace: true });
  }, [active, drawer, navigate, ticket, inSheet]);
  useEffect(() => {
    if (active && (pdf || artifact || zen)) hide();
  }, [active, pdf, artifact, zen, hide]);
  useEffect(() => {
    if (active) {
      back.current?.focus({ preventScroll: true });
    } else if (ticket) {
      if (!pendingFocus.current)
        document
          .querySelector<HTMLElement>("[data-campus-launch=header]")
          ?.focus({ preventScroll: true });
      replaceIntent();
    }
  }, [active, ticket, replaceIntent]);
  useEffect(() => {
    if (!pendingFocus.current || (active && !split && !sheetOpen)) return;
    pendingFocus.current = false;
    const input = document.getElementById(
      "chat-input",
    ) as HTMLTextAreaElement | null;
    input?.focus({ preventScroll: true });
    input?.setSelectionRange(input.value.length, input.value.length);
  }, [active, split, intent, sheetOpen]);
  const show = useCallback(
    (request: Intent) => {
      if (!session || !live(session, owner)) return;
      if (request.ask && !request.page) {
        pendingFocus.current = true;
        setExpand(false);
        if (compact) openSheet(true);
        else if (!expand) {
          pendingFocus.current = false;
          requestAnimationFrame(() => {
            if (!live(session, owner)) return;
            const input = document.getElementById(
              "chat-input",
            ) as HTMLTextAreaElement | null;
            input?.focus({ preventScroll: true });
            input?.setSelectionRange(input.value.length, input.value.length);
          });
        }
        showToast("已加入当前草稿，确认后再发送。");
        return;
      }
      // Citation tools show their own confirmation in the live iframe.
      // Keep the picker in place until this session's reader accepts the
      // file. A network failure must not navigate behind a modal dialog.
      const transfer =
        request.page === "study" && !!request.file && !!request.onTransfer;
      if (sheetOpen && request.page && !transfer) closeSheet();
      const target = request.page || selected || "home";
      if (!Object.hasOwn(campusTitles, target)) return;
      // Both views share the portal. Filtering and scrolling survive a trip to chat.
      const page = target === "models" ? "home" : target;
      const topic =
        request.page === "models"
          ? "models"
          : request.page === "home"
          ? "start"
          : request.topic;
      const next = {
        ...request,
        page,
        topic,
        fromSession: transfer ? session : undefined,
      };
      if (
        request.topic &&
        !campusLink(
          new URL(
            campusUrl(page) + "#" + request.topic,
            window.location.origin,
          ),
          window.location.origin,
        )
      )
        return;
      if (!active && !transfer) {
        if (pdf) useFinale.setState({ pdf: null });
        if (artifact) useCampusUI.getState().closeArtifact();
        if (zen) useFinale.getState().toggleZen();
        const pushed =
          !drawer &&
          !fromLink &&
          (location.pathname === Path.Home || location.pathname === Path.Chat);
        const key = `${Date.now()}-${++sequence.current}`;
        setTicket({ key, session, pushed });
        // Use router state, never an account or session id in the URL.
        navigate((pushed ? location.pathname : Path.Chat) + "?campus", {
          replace: !pushed,
          state: { campus: key },
        });
        setExpand(undefined);
      }
      const matches = (slot: Slot) =>
        slot.session === session && slot.page === page;
      const exists = slots.some(matches);
      if (!exists)
        setSlots((list) =>
          list.some(matches)
            ? list
            : [...list, { page, session, initialTopic: topic }],
        );
      if (!transfer) setLast((map) => new Map(map).set(session, target));
      const needsCommand =
        request.file || request.practice || request.ask || (exists && topic);
      replaceIntent(needsCommand ? next : undefined);
    },
    [
      session,
      owner,
      selected,
      active,
      slots,
      navigate,
      drawer,
      location.pathname,
      compact,
      sheetOpen,
      openSheet,
      closeSheet,
      expand,
      pdf,
      artifact,
      zen,
      fromLink,
      replaceIntent,
    ],
  );
  useEffect(() => {
    if (fromLink && !active) show({ page: fromLink });
  }, [fromLink, active, show]);
  useEffect(() => {
    const listener = (e: Event) =>
      show((e as CustomEvent<CampusRequest>).detail || {});
    window.addEventListener(openRequest, listener);
    return () => window.removeEventListener(openRequest, listener);
  }, [show]);
  const finish = useCallback(
    (request: Intent, accepted: boolean) => {
      if (pending.current !== request) return;
      pending.current = undefined;
      setIntent(undefined);
      if (request.fromSession) {
        if (
          request.signal?.aborted ||
          request.fromSession !== session ||
          !live(session, owner)
        )
          return;
        if (accepted) show({ page: "study" });
        request.onTransfer?.(accepted);
        return;
      }
      request.finish?.(accepted);
      if (!accepted && request.file)
        showToast("文件还没载入。请先完成当前编辑，再回「课件与模型」打开。");
      else if (!accepted && request.practice)
        showToast("请先完成工作室里的编辑，再回课件重试。");
      else if (!accepted && request.ask)
        showToast("请先打开内容或完成当前编辑，再引用到对话。");
    },
    [show, session, owner],
  );
  const end = async () => {
    if (
      !(await showConfirm(
        "关闭这段对话里的所有工作台工具？未保存的进度会丢失。聊天记录和已经保存的笔记都会保留。",
      ))
    )
      return;
    if (!live(session, owner)) return;
    if (current) clearRecentTools(current);
    recent.delete(session);
    setSlots((list) => list.filter((slot) => slot.session !== session));
    setLast((map) => {
      const copy = new Map(map);
      copy.delete(session);
      return copy;
    });
    setTicket(undefined);
    replaceIntent();
  };
  const ask = () => selected && show({ page: selected, ask: true });
  const append = (text: string) => {
    if (!active || !live(session, owner) || !isUtility(selected)) return;
    const event = new CustomEvent(draftRequest, {
      cancelable: true,
      detail: { session, type: "draft", text },
    });
    if (!window.dispatchEvent(event)) show({ ask: true });
    else showToast("这次没有加入草稿，请检查提问长度或登录状态。");
  };
  return (
    <Bench.Provider
      value={{
        active,
        conversationVisible: !drawer && (!active || split || sheetOpen),
        last: selected,
        ask,
        end,
        sheet: sheetOpen
          ? { full, dismiss: closeSheet, resize: setFull }
          : undefined,
      }}
    >
      <div
        className={className}
        data-campus-layout={active ? (split ? "split" : "tool") : undefined}
        data-campus-chat={sheetOpen ? (full ? "full" : "half") : undefined}
      >
        {children}
        {sheetOpen && (
          <button
            tabIndex={-1}
            type="button"
            className={styles.shade}
            onClick={closeSheet}
            aria-label="收起对话回到工具"
          />
        )}
        {slots.length > 0 && (
          <section
            className={styles.panel}
            ref={panel}
            aria-label="校园工作台"
            hidden={!active}
          >
            <nav className={styles.bar} aria-label="工作台导航">
              <div
                className={styles.modes}
                role="group"
                aria-label="问答与工作台"
              >
                <button
                  type="button"
                  className={styles.back}
                  ref={back}
                  onClick={hide}
                  title="返回原对话，本页保留工具进度"
                >
                  <StudyIcon name="back" />
                  返回对话
                </button>
                <button
                  className={styles.chosen}
                  type="button"
                  aria-current="page"
                  onClick={() => show({ page: "home" })}
                  title="回到工作台总览"
                >
                  <StudyIcon name="workbench" />
                  工作台
                </button>
              </div>
              <div className={styles.tabs} ref={tabList}>
                {tabs.map(([key, label, icon]) => (
                  <button
                    key={key}
                    type="button"
                    aria-current={
                      selected === key ||
                      (key === "models" &&
                        (selected === "model" || selected === "cad")) ||
                      (key === "toolbox" && isUtility(selected))
                        ? "page"
                        : undefined
                    }
                    aria-label={label}
                    title={key === "toolbox" ? label : campusTitles[key]}
                    onClick={() =>
                      show({
                        page: key,
                        topic:
                          key === "studio" &&
                          !slots.some(
                            (s) => s.session === session && s.page === key,
                          )
                            ? "topics"
                            : undefined,
                      })
                    }
                  >
                    <StudyIcon name={icon} />
                    <span>
                      {key === "models" ? (
                        <>
                          <span className={styles.suffix}>课件与</span>模型
                        </>
                      ) : key === "toolbox" ? (
                        <>
                          <span className={styles.suffix}>常用</span>工具
                        </>
                      ) : (
                        <>
                          {label.slice(0, 2)}
                          <span className={styles.suffix}>
                            {label.slice(2)}
                          </span>
                        </>
                      )}
                    </span>
                  </button>
                ))}
              </div>
              <button
                type="button"
                aria-label="查找工作台工具"
                aria-haspopup="dialog"
                className={styles.toolSearch}
                onClick={findTool}
                title="查找工具（Ctrl K）"
              >
                <StudyIcon name="find" />
                <span>查找工具</span>
              </button>
              {!mobile && current && (
                <LayoutToggle
                  session={current}
                  expanded={expand}
                  toggle={() => setExpand(!expand)}
                />
              )}
              {!wide &&
                !mobile &&
                expand &&
                selected &&
                selected !== "studio" &&
                citeLabel[selected] && (
                  <button type="button" className={styles.cite} onClick={ask}>
                    <StudyIcon name="reply" />问 AI
                  </button>
                )}
            </nav>
            <div className={styles.stack}>
              {slots.map((slot) => {
                const visible =
                  active &&
                  slot.session === session &&
                  slot.page === (selected === "models" ? "home" : selected);
                if (isUtility(slot.page))
                  return (
                    <CampusUtility
                      key={slot.session + ":" + slot.page}
                      session={slot.session}
                      active={visible}
                      page={slot.page}
                      append={append}
                    />
                  );
                return (
                  <ToolFrame
                    key={slot.session + ":" + slot.page}
                    slot={slot}
                    recent={recent}
                    active={visible}
                    owner={owner}
                    intent={
                      intent?.fromSession
                        ? intent.fromSession === session &&
                          intent.fromSession === slot.session &&
                          intent.page === slot.page
                          ? intent
                          : undefined
                        : visible
                        ? intent
                        : undefined
                    }
                    dispatch={show}
                    done={finish}
                  />
                );
              })}
            </div>
            {compact && current && (
              <div className={styles.dock} {...swipe}>
                <AskDock
                  key={session}
                  session={current}
                  trigger={dock}
                  opened={sheetOpen}
                  show={openSheet}
                />
              </div>
            )}
          </section>
        )}
      </div>
    </Bench.Provider>
  );
}

export function CampusLauncher({
  place,
  compact = false,
}: {
  place: "header" | "sidebar";
  compact?: boolean;
}) {
  const { active, last } = useCampusWorkspace();
  if (active) return null;
  const resume = last && last !== "home" ? campusTitles[last] : "";
  if (place === "header")
    return (
      <div className={styles.modes} role="group" aria-label="问答与工作台">
        <span className={styles.chosen} aria-current="page">
          <StudyIcon name="reply" />
          问答
        </span>
        <button
          type="button"
          data-campus-launch="header"
          title={resume ? "继续" + resume : "打开校园工作台"}
          aria-label="校园工作台"
          onClick={() => openCampus()}
        >
          <StudyIcon name="workbench" />
          工作台
          {resume && <i aria-hidden="true" />}
        </button>
      </div>
    );
  return (
    <button
      type="button"
      data-campus-launch={place}
      className={styles.side}
      aria-label="校园工作台"
      title={
        resume ? "继续" + resume : "校园工作台 · 专业练习、课件与模型、常用工具"
      }
      onClick={() => openCampus()}
    >
      <StudyIcon name="workbench" />
      {!compact && (
        <>
          <span>校园工作台</span>
          {resume ? (
            <small>继续{resume}</small>
          ) : (
            <span className={styles.arrow} aria-hidden>
              ›
            </span>
          )}
        </>
      )}
    </button>
  );
}

export function CampusInvite() {
  const { last } = useCampusWorkspace();
  return (
    <div className={styles.invite}>
      <div className={styles.landmark}>
        <CampusSkyline />
      </div>
      <h2>边做边问</h2>
      <p>
        {last && citeLabel[last]
          ? `试试「${citeLabel[last]}」，把想讨论的内容放进草稿，检查后再发送。`
          : "可以直接提问，也可以打开课件、专业练习或模型，带着结果来讨论。"}
      </p>
    </div>
  );
}
export function CampusContextBar() {
  const { active, last, ask, end } = useCampusWorkspace();
  if (!last) return null;
  if (!active)
    return (
      <div className={styles.resume}>
        <button
          type="button"
          onClick={() => openCampus()}
          title="回到刚才的位置"
        >
          <StudyIcon name="workbench" />
          继续{campusTitles[last]} <span aria-hidden>→</span>
        </button>
        <small>进度保留在此页</small>
        <button
          type="button"
          title="关闭工具并释放本页的工作台进度"
          aria-label="结束本对话的工作台"
          onClick={end}
        >
          <StudyIcon name="close" />
        </button>
      </div>
    );
  if (!citeLabel[last]) return null;
  return (
    <div className={styles.contextBar}>
      <span>{campusTitles[last]}</span>
      <button type="button" onClick={ask} title="先预览内容，只添加到草稿">
        <StudyIcon name="add" />
        {citeLabel[last]}
      </button>
    </div>
  );
}
