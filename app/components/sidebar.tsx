import { lazyModal } from "./lazy-modal";
import React, { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { CampusDialog } from "./campus-dialog";

import styles from "./home.module.scss";

import { IconButton } from "./button";
import SettingsIcon from "../icons/settings.svg";
import { TideMark } from "./studio-symbol";
import { useCampusUI } from "../store/campus";
import { StudyIcon } from "./study-icon";
import DeleteIcon from "../icons/delete.svg";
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
import dynamic from "next/dynamic";
import { showConfirm } from "./ui-lib";
import clsx from "clsx";

const ChatList = dynamic(async () => (await import("./chat-list")).ChatList, {
  loading: () => null,
});
const LocalEncoder = lazyModal(() => import("./local-encoder"), "本地编码工具");

export function useHotKey() {
  const chatStore = useChatStore();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey) {
        if (e.key === "ArrowUp") {
          chatStore.nextSession(-1);
        } else if (e.key === "ArrowDown") {
          chatStore.nextSession(1);
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });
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
  const chatStore = useChatStore();
  const profile = useAccessStore((state) => state.friendProfile);
  const [encoder, setEncoder] = useState(false);
  const [showTools, setShowTools] = useState(false);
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
              chatStore.newSession();
              navigate(Path.Chat);
            }}
          />
        </div>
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
        <ChatList narrow={shouldNarrow} />
      </SideBarBody>
      <button
        type="button"
        aria-label="学习工具"
        aria-haspopup="dialog"
        aria-expanded={showTools}
        className={styles.toolbox}
        onClick={() => setShowTools(true)}
      >
        <StudyIcon name="tools" />
        {!shouldNarrow && (
          <>
            学习工具
            <StudyIcon name="expand" />
          </>
        )}
      </button>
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
              icon={<DeleteIcon />}
              aria="删除当前对话"
              onClick={async () => {
                if (await showConfirm(Locale.Home.DeleteChat)) {
                  chatStore.deleteSession(chatStore.currentSessionIndex);
                }
              }}
            />
          </div>
        }
      />
      {showTools && (
        <CampusDialog
          title="学习工具"
          compact
          sheet={mobile}
          onClose={() => setShowTools(false)}
        >
          <nav className={styles["study-tools"]} aria-label="学习工具">
            <IconButton
              icon={<StudyIcon name="code" />}
              text="本地编码工具"
              title="本地编码工具"
              aria="本地编码工具"
              onClick={() => {
                setShowTools(false);
                setEncoder(true);
              }}
            />
            <IconButton
              icon={<StudyIcon name="library" />}
              text="参考文献格式化器"
              title="参考文献格式化器"
              aria="参考文献格式化器"
              onClick={() => {
                setShowTools(false);
                void import("../store/finale").then(({ useFinale }) =>
                  useFinale.getState().open("citations"),
                );
              }}
            />
            <IconButton
              icon={<StudyIcon name="notebook" />}
              text="知识手账"
              title="知识手账"
              aria="知识手账"
              onClick={() => {
                setShowTools(false);
                void import("../store/finale").then(({ useFinale }) =>
                  useFinale.getState().open("vault"),
                );
              }}
            />
            <IconButton
              icon={<StudyIcon name="tools" />}
              text="专业百宝箱"
              title="专业百宝箱"
              aria="专业百宝箱"
              onClick={() => {
                setShowTools(false);
                void import("../store/finale").then(({ useFinale }) =>
                  useFinale.getState().open("toolbox"),
                );
              }}
            />
            <IconButton
              icon={<StudyIcon name="reply" />}
              text="个人快捷指令库"
              title="个人快捷指令库"
              aria="个人快捷指令库"
              onClick={() => {
                setShowTools(false);
                void import("../store/finale").then(({ useFinale }) =>
                  useFinale.getState().open("macros"),
                );
              }}
            />
          </nav>
        </CampusDialog>
      )}
      {encoder && <LocalEncoder onClose={() => setEncoder(false)} />}
    </SideBarContainer>
  );
}
