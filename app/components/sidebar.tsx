import { useSwipe } from "./mobile-gestures";
import React, { Fragment, useEffect, useMemo, useRef } from "react";
import { CampusLauncher } from "./campus-workspace";

import styles from "./home.module.scss";

import { IconButton } from "./button";
import SettingsIcon from "../icons/settings.svg";
import { TideMark } from "./studio-symbol";
import { useCampusUI } from "../store/campus";
import { StudyIcon } from "./study-icon";
import { currentIdentity } from "../utils/identity-storage";
import DragIcon from "../icons/drag.svg";

import Locale from "../locales";

import { useAccessStore, useAppConfig, useChatStore } from "../store";

import {
  DEFAULT_SIDEBAR_WIDTH,
  MAX_SIDEBAR_WIDTH,
  MIN_SIDEBAR_WIDTH,
  NARROW_SIDEBAR_WIDTH,
  Path,
} from "../constant";

import { useNavigate } from "react-router-dom";
import { isIOS, useMobileScreen } from "../utils";
import { lazyPage } from "./page-recovery";
import { showConfirm } from "./ui-lib";
import clsx from "clsx";

const ChatList = lazyPage("对话记录", async () => ({
  default: (await import("./chat-list")).ChatList,
}));

export function useHotKey() {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey) {
        if (e.key === "ArrowUp") {
          useChatStore.getState().nextSession(-1);
        } else if (e.key === "ArrowDown") {
          useChatStore.getState().nextSession(1);
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}

export function useDragSideBar() {
  const limit = (x: number) => Math.min(MAX_SIDEBAR_WIDTH, x);

  const config = useAppConfig();
  const startX = useRef(0);
  const startDragWidth = useRef(config.sidebarWidth ?? DEFAULT_SIDEBAR_WIDTH);
  const lastUpdateTime = useRef(Date.now());

  const toggleSideBar = () => {
    config.update((config) => {
      if (config.sidebarWidth < MIN_SIDEBAR_WIDTH) {
        config.sidebarWidth = DEFAULT_SIDEBAR_WIDTH;
      } else {
        config.sidebarWidth = NARROW_SIDEBAR_WIDTH;
      }
    });
  };

  const onDragStart = (e: MouseEvent) => {
    // Remembers the initial width each time the mouse is pressed
    startX.current = e.clientX;
    startDragWidth.current = config.sidebarWidth;
    const dragStartTime = Date.now();

    const handleDragMove = (e: MouseEvent) => {
      if (Date.now() < lastUpdateTime.current + 20) {
        return;
      }
      lastUpdateTime.current = Date.now();
      const d = e.clientX - startX.current;
      const nextWidth = limit(startDragWidth.current + d);
      config.update((config) => {
        if (nextWidth < MIN_SIDEBAR_WIDTH) {
          config.sidebarWidth = NARROW_SIDEBAR_WIDTH;
        } else {
          config.sidebarWidth = nextWidth;
        }
      });
    };

    const handleDragEnd = () => {
      // In useRef the data is non-responsive, so `config.sidebarWidth` can't get the dynamic sidebarWidth
      window.removeEventListener("pointermove", handleDragMove);
      window.removeEventListener("pointerup", handleDragEnd);

      // if user click the drag icon, should toggle the sidebar
      const shouldFireClick = Date.now() - dragStartTime < 300;
      if (shouldFireClick) {
        toggleSideBar();
      }
    };

    window.addEventListener("pointermove", handleDragMove);
    window.addEventListener("pointerup", handleDragEnd);
  };

  const isMobileScreen = useMobileScreen();
  const shouldNarrow =
    !isMobileScreen && config.sidebarWidth < MIN_SIDEBAR_WIDTH;

  useEffect(() => {
    const barWidth = shouldNarrow
      ? NARROW_SIDEBAR_WIDTH
      : limit(config.sidebarWidth ?? DEFAULT_SIDEBAR_WIDTH);
    const sideBarWidth = isMobileScreen ? "100vw" : `${barWidth}px`;
    document.documentElement.style.setProperty("--sidebar-width", sideBarWidth);
  }, [config.sidebarWidth, isMobileScreen, shouldNarrow]);

  return {
    toggleSideBar,
    onDragStart,
    shouldNarrow,
  };
}

export function SideBarContainer(props: {
  children: React.ReactNode;
  onDragStart: (e: MouseEvent) => void;
  shouldNarrow: boolean;
  className?: string;
  onDismiss?: () => void;
}) {
  const isMobileScreen = useMobileScreen();
  const isIOSMobile = useMemo(
    () => isIOS() && isMobileScreen,
    [isMobileScreen],
  );
  const { children, className, onDragStart, shouldNarrow, onDismiss } = props;
  const panel = useRef<HTMLDivElement>(null);
  const open = !!onDismiss;
  const swipe = useSwipe("x", (right) => {
    if (!right) onDismiss?.();
  });
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    panel.current?.querySelector("button")?.focus({ preventScroll: true });
    return () => {
      if (previous?.isConnected && previous.tagName !== "TEXTAREA")
        previous.focus({ preventScroll: true });
    };
  }, [open]);
  return (
    <>
      {onDismiss && (
        <button
          type="button"
          tabIndex={-1}
          className={styles.drawerBackdrop}
          aria-label="收起会话侧边栏"
          onClick={onDismiss}
        />
      )}
      <div
        ref={panel}
        {...(open ? swipe : {})}
        role={open ? "dialog" : undefined}
        aria-modal={open || undefined}
        aria-label={open ? "会话侧边栏" : undefined}
        onKeyDown={(event) => {
          // Portalled tool sheets handle their own Escape key.
          if (
            onDismiss &&
            event.key === "Escape" &&
            !event.defaultPrevented &&
            event.currentTarget.contains(event.target as Node)
          ) {
            event.preventDefault();
            onDismiss();
          }
        }}
        className={clsx(styles.sidebar, className, {
          [styles["narrow-sidebar"]]: shouldNarrow,
        })}
        style={{
          // #3016 disable transition on ios mobile screen
          transition: isMobileScreen && isIOSMobile ? "none" : undefined,
        }}
      >
        {children}
        <div
          className={styles["sidebar-drag"]}
          onPointerDown={(e) => onDragStart(e as any)}
        >
          <DragIcon />
        </div>
      </div>
    </>
  );
}

export function SideBarHeader(props: {
  title?: string | React.ReactNode;
  subTitle?: string | React.ReactNode;
  logo?: React.ReactNode;
  action?: React.ReactNode;
  children?: React.ReactNode;
  shouldNarrow?: boolean;
}) {
  const { title, subTitle, logo, children, shouldNarrow } = props;
  return (
    <Fragment>
      <div
        className={clsx(styles["sidebar-header"], {
          [styles["sidebar-header-narrow"]]: shouldNarrow,
        })}
        data-tauri-drag-region
      >
        {props.action}
        <div className={styles["sidebar-title-container"]}>
          <div className={styles["sidebar-title"]} data-tauri-drag-region>
            {title}
          </div>
          <div className={styles["sidebar-sub-title"]}>{subTitle}</div>
        </div>
        <div className={clsx(styles["sidebar-logo"], "no-dark")}>{logo}</div>
      </div>
      {children}
    </Fragment>
  );
}

export function SideBarBody(props: {
  children: React.ReactNode;
  onClick?: (e: React.MouseEvent<HTMLDivElement, MouseEvent>) => void;
}) {
  const { onClick, children } = props;
  return (
    <div className={styles["sidebar-body"]} onClick={onClick}>
      {children}
    </div>
  );
}

export function SideBarTail(props: {
  primaryAction?: React.ReactNode;
  secondaryAction?: React.ReactNode;
}) {
  const { primaryAction, secondaryAction } = props;

  return (
    <div className={styles["sidebar-tail"]}>
      <div className={styles["sidebar-actions"]}>{primaryAction}</div>
      <div className={styles["sidebar-actions"]}>{secondaryAction}</div>
    </div>
  );
}

export function SideBar(props: { className?: string; drawer?: boolean }) {
  useHotKey();
  const { onDragStart, shouldNarrow, toggleSideBar } = useDragSideBar();
  const navigate = useNavigate();
  const hasHistory = useChatStore((state) =>
    state.sessions.some((s) => s.messages.length > 0),
  );
  const profile = useAccessStore((state) => state.friendProfile);
  const canSync = useAccessStore((state) => state.canSync);
  const hasIdentity = useAccessStore(
    (state) => state.identityVerified && !!state.accessCode,
  );
  useEffect(() => {
    if (canSync && props.drawer)
      window.dispatchEvent(new Event("campus:history-opened"));
  }, [canSync, props.drawer]);
  const mobile = useMobileScreen();

  return (
    <SideBarContainer
      onDragStart={onDragStart}
      shouldNarrow={shouldNarrow}
      className={props.className}
      onDismiss={
        props.drawer ? () => navigate(Path.Chat, { replace: true }) : undefined
      }
    >
      <SideBarHeader
        title="NextChat"
        subTitle={mobile ? profile?.name : undefined}
        action={
          !mobile &&
          !shouldNarrow && (
            <button
              className={styles.collapse}
              type="button"
              aria-label="收起侧边栏"
              title="收起侧边栏"
              onClick={toggleSideBar}
            >
              <StudyIcon name="menu" />
            </button>
          )
        }
        logo={
          mobile ? (
            <IconButton
              aria="返回当前对话"
              icon={<StudyIcon name="close" />}
              onClick={() => navigate(Path.Chat, { replace: true })}
            />
          ) : shouldNarrow ? (
            <button
              className={styles.collapse}
              type="button"
              aria-label="展开侧边栏"
              title="展开侧边栏"
              onClick={toggleSideBar}
            >
              <StudyIcon name="menu" />
            </button>
          ) : (
            <TideMark />
          )
        }
        shouldNarrow={shouldNarrow}
      >
        <div className={styles["sidebar-header-bar"]}>
          <IconButton
            icon={<StudyIcon name="add" />}
            text={shouldNarrow ? undefined : "新建对话"}
            aria="新建对话"
            className={styles["sidebar-bar-button"]}
            type="primary"
            onClick={() => {
              useChatStore.getState().startBlankChat();
              navigate(Path.Chat);
            }}
          />
        </div>
        <CampusLauncher place="sidebar" compact={shouldNarrow} />
        <button
          type="button"
          className={styles.shelf}
          aria-label="学习成果"
          title="回到以前做过的演示稿、报告、图片和自测"
          onClick={() => {
            useCampusUI.getState().dispatch({ kind: "collection" });
            navigate(Path.Chat);
          }}
        >
          <StudyIcon name="library" />
          {!shouldNarrow && (
            <>
              学习成果<span aria-hidden="true">›</span>
            </>
          )}
        </button>
        {!shouldNarrow && (
          <div className={styles["history-label"]}>
            最近的对话
            <button
              type="button"
              className={styles.handoff}
              aria-label="跨设备续聊"
              title="在手机和电脑之间接着聊"
              onClick={() => navigate(Path.Chat, { state: { handoff: "" } })}
            >
              <StudyIcon name="devices" />
              {canSync ? "同步" : "续聊"}
            </button>
            <button
              type="button"
              aria-label="搜索历史对话"
              title="搜索提问、回复和附件文字"
              onClick={() => {
                useCampusUI.getState().dispatch({ kind: "history" });
                navigate(Path.Chat);
              }}
            >
              <StudyIcon name="find" />
            </button>
          </div>
        )}
      </SideBarHeader>
      <SideBarBody>
        {(!mobile || props.drawer) && <ChatList narrow={shouldNarrow} />}
        {hasIdentity && !shouldNarrow && !hasHistory && (
          <button
            type="button"
            className={styles.deviceHint}
            onClick={() => navigate(Path.Chat, { state: { handoff: "" } })}
          >
            <StudyIcon name="devices" />
            <span>
              <strong>在另一台设备聊过？</strong>
              {canSync ? "开启同步或手动接收" : "用续聊链接或加密文件接收"}
            </span>
            <span aria-hidden="true">›</span>
          </button>
        )}
      </SideBarBody>
      <SideBarTail
        primaryAction={
          <IconButton
            aria="设置与数据"
            title="外观、模型、导出与清除缓存"
            icon={<SettingsIcon />}
            text={shouldNarrow ? undefined : "设置与数据"}
            onClick={() => navigate(Path.Settings)}
          />
        }
        secondaryAction={
          <div className={clsx(styles["sidebar-action"], styles.mobile)}>
            <IconButton
              icon={<StudyIcon name="trash" />}
              aria="删除当前对话"
              onClick={async () => {
                const id = useChatStore.getState().currentSession().id;
                const owner = currentIdentity();
                if (
                  (await showConfirm(Locale.Home.DeleteChat)) &&
                  currentIdentity() === owner
                ) {
                  const store = useChatStore.getState();
                  const index = store.sessions.findIndex((s) => s.id === id);
                  if (index >= 0) store.deleteSession(index);
                }
              }}
            />
          </div>
        }
      />
    </SideBarContainer>
  );
}
