"use client";

import React, { Component, ComponentType, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { isChunkLoadError, lazyWithRetry } from "../utils/lazy-with-retry";
import { TideMark } from "./studio-symbol";
import styles from "./page-recovery.module.scss";

type PageOptions = {
  title: string;
  onReturn?: () => void;
  inlineTool?: boolean;
};

function refresh() {
  window.dispatchEvent(new Event("campus:before-reload"));
  window.location.reload();
}

export function StartupRecovery({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  useEffect(() => {
    window.addEventListener("online", onRetry);
    return () => window.removeEventListener("online", onRetry);
  }, [onRetry]);
  return (
    <main className={styles.page}>
      <div className={styles.panel} role="alert">
        <TideMark />
        <h2>暂时无法进入工作台</h2>
        <p>
          {message}
          <br />
          已保存的登录信息和本地资料会保留。
        </p>
        <div className={styles.actions}>
          <button onClick={onRetry}>重新连接</button>
        </div>
      </div>
    </main>
  );
}

export function PagePending({ title, onReturn, inlineTool }: PageOptions) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), 10000);
    return () => window.clearTimeout(timer);
  }, []);
  return (
    <div className={styles.page} data-inline-tool={inlineTool || undefined}>
      <div className={styles.panel} role="status">
        <TideMark />
        <p>{slow ? "加载时间较长，请检查网络连接。" : `正在打开${title}…`}</p>
        {slow && !inlineTool && <button onClick={refresh}>刷新页面</button>}
        {onReturn && (
          <button onClick={onReturn}>
            {inlineTool ? "返回总览" : "返回对话"}
          </button>
        )}
      </div>
    </div>
  );
}

// A page has no underlying UI to dismiss to. Keep a working exit, even
// when the failed module and its styles never arrived.
export class PageBoundary extends Component<
  React.PropsWithChildren<PageOptions>,
  { failure: "resource" | "render" | null }
> {
  state = { failure: null as "resource" | "render" | null };
  static getDerivedStateFromError(error: unknown) {
    return { failure: isChunkLoadError(error) ? "resource" : "render" };
  }
  render() {
    const { children, title, onReturn, inlineTool } = this.props;
    if (!this.state.failure) return children;
    return (
      <div className={styles.page} data-inline-tool={inlineTool || undefined}>
        <div className={styles.panel} role="alert">
          <TideMark />
          <h2>{title}暂时无法打开</h2>
          <p>
            {inlineTool
              ? "请检查网络后重试，或先使用其他工具。"
              : this.state.failure === "resource"
              ? "页面资源加载失败，请检查网络后重试。"
              : "页面显示遇到问题，请重试或刷新页面。"}
            <br />
            {inlineTool
              ? "其他工具的进度和对话草稿会保留。"
              : "无需清除浏览器数据。"}
          </p>
          <div className={styles.actions}>
            <button onClick={() => this.setState({ failure: null })}>
              重试
            </button>
            {onReturn && (
              <button onClick={onReturn}>
                {inlineTool ? "返回总览" : "返回对话"}
              </button>
            )}
            {!inlineTool && <button onClick={refresh}>刷新页面</button>}
          </div>
        </div>
      </div>
    );
  }
}

// Keep the lazy identity stable until a real failure. The boundary unmounts
// Content on failure, so retry creates a fresh promise without a full reload.
export function lazyPage<P extends object>(
  title: string,
  loader: () => Promise<{ default: ComponentType<P> }>,
  inlineTool = false,
) {
  function Content(props: P & Pick<PageOptions, "onReturn">) {
    const [View] = useState(() =>
      dynamic<P>(lazyWithRetry(loader), {
        ssr: false,
        loading: ({ error }) => {
          if (error) throw error;
          return (
            <PagePending
              title={title}
              onReturn={props.onReturn}
              inlineTool={inlineTool}
            />
          );
        },
      }),
    );
    return <View {...props} />;
  }
  return function DeferredPage(props: P & Pick<PageOptions, "onReturn">) {
    return (
      <PageBoundary
        title={title}
        onReturn={props.onReturn}
        inlineTool={inlineTool}
      >
        <Content {...props} />
      </PageBoundary>
    );
  };
}
