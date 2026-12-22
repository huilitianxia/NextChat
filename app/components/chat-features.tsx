"use client";
import React, {
  Component,
  type ComponentType,
  type ReactNode,
  createContext,
  lazy,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
} from "react";
import { lazyWithRetry } from "../utils/lazy-with-retry";
import { attachmentPreview } from "../utils/attachment-policy";
import type { Markdown } from "./markdown";
import styles from "./chat-features.module.scss";

// One status for the conversation, even if dozens of messages share a missing
// module. No messages, files or access details leave the component tree.
function createRecovery() {
  const failed = new Map<() => void, string>();
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((fn) => fn());
  return {
    add(title: string, retry: () => void) {
      failed.set(retry, title);
      notify();
      return () => {
        failed.delete(retry);
        notify();
      };
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    labels: () => Array.from(new Set(failed.values())).join("、"),
    retry: () => Array.from(failed.keys()).forEach((tryAgain) => tryAgain()),
  };
}
const RecoveryContext = createContext<ReturnType<typeof createRecovery> | null>(
  null,
);

export function ChatFeatures({ children }: { children: ReactNode }) {
  const [registry] = useState(createRecovery);
  return (
    <RecoveryContext.Provider value={registry}>
      {children}
    </RecoveryContext.Provider>
  );
}

export function FeatureNotice() {
  const registry = useContext(RecoveryContext)!;
  const titles = useSyncExternalStore(
    registry.subscribe,
    registry.labels,
    () => "",
  );
  useEffect(() => {
    window.addEventListener("online", registry.retry);
    return () => window.removeEventListener("online", registry.retry);
  }, [registry]);
  if (!titles) return null;
  const label = titles.length > 12 ? "部分功能" : titles;
  return (
    <div className={styles.notice} data-export-hide role="status">
      <span>
        {label}暂不可用{titles.includes("排版") ? "，已显示原文" : ""}
      </span>
      <button
        type="button"
        aria-label={"重新加载" + label}
        onClick={registry.retry}
      >
        重试加载
      </button>
    </div>
  );
}

function FeatureFailure({
  title,
  retry,
  children,
}: {
  title: string;
  retry: () => void;
  children?: ReactNode;
}) {
  const registry = useContext(RecoveryContext);
  useEffect(() => registry?.add(title, retry), [registry, title, retry]);
  return <>{children}</>;
}

class FeatureBoundary extends Component<{
  fallback: ReactNode;
  children: ReactNode;
}> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

// Share one in-flight import per feature. Only failed instances opt in to the
// next generation, so a retry never remounts healthy editors, rows or inputs.
export function chatFeature<P extends object>(
  title: string,
  loader: () => Promise<{ default: ComponentType<P> }>,
  Plain?: ComponentType<P>,
) {
  const load = lazyWithRetry(loader);
  const nextView = () =>
    lazy(async () => {
      const { default: Part } = await load();
      return {
        default: function Ready({ inputs }: { inputs: P }) {
          return <Part {...inputs} />;
        },
      };
    });
  let current = { View: nextView(), id: 0 };
  function Feature(props: P) {
    const [generation, setGeneration] = useState(() => current);
    const retry = useCallback(() => {
      if (generation === current)
        current = { View: nextView(), id: current.id + 1 };
      setGeneration(current);
    }, [generation]);
    const View = generation.View;
    const plain = Plain ? <Plain {...props} /> : null;
    return (
      <FeatureBoundary
        key={generation.id}
        fallback={
          <FeatureFailure title={title} retry={retry}>
            {plain}
          </FeatureFailure>
        }
      >
        <Suspense fallback={plain}>
          <View inputs={props} />
        </Suspense>
      </FeatureBoundary>
    );
  }
  Feature.displayName = "ChatFeature(" + title + ")";
  return Feature;
}

// Ordinary selectable text while the rich renderer is unavailable. Keep
// attachments collapsed, never inject HTML, and preserve the source controls.
export function PlainMessage(props: React.ComponentProps<typeof Markdown>) {
  const {
    content,
    loading,
    foldAttachments,
    fontSize,
    fontFamily,
    onDoubleClickCapture,
    onContextMenu,
  } = props;
  const preview = foldAttachments ? attachmentPreview(content) : undefined;
  return (
    <div
      className={"markdown-body " + styles.plain}
      style={{ fontSize, fontFamily }}
      dir="auto"
      data-plain-message
      onDoubleClickCapture={onDoubleClickCapture}
      onContextMenu={onContextMenu}
    >
      {loading ? (
        "…"
      ) : preview ? (
        <>
          {preview.question}
          {preview.files.map((file, index) => (
            <details key={index} data-sent-file>
              <summary>{file.name}</summary>
              {file.notice && <small>{file.notice}</small>}
              <div data-file-source tabIndex={0}>
                {file.source}
              </div>
            </details>
          ))}
        </>
      ) : (
        content
      )}
    </div>
  );
}
