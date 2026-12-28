"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAccessStore, useChatStore } from "../store";
import { useMobileScreen } from "../utils";
import {
  campusLink,
  campusTitles,
  campusUrl,
  draftRequest,
  parseStudioDraft,
  materialTarget,
  modelPriority,
  modelTrail,
  type CampusPage,
  type CampusRequest,
} from "../utils/studio-bridge";
import { currentIdentity, identityChanging } from "../utils/identity-storage";
import { hideCredentials } from "../utils/local-privacy";
import { rememberTool, findTool } from "../utils/tool-history";
import { StudyIcon } from "./study-icon";
import styles from "./campus-workspace.module.scss";

export const citeLabel: Partial<Record<CampusPage, string>> = {
  studio: "引用练习结果",
  study: "引用当前页",
  model: "引用模型参数",
  cad: "引用图纸",
};
export type Slot = {
  session: string;
  page: CampusPage;
  initialTopic?: string;
};
export type Intent = CampusRequest & {
  fromSession?: string;
  practice?: unknown;
  finish?: (ok: boolean) => void;
  ask?: boolean;
};
export function live(session: string, owner: string) {
  const s = useChatStore.getState();
  return (
    owner !== "locked" &&
    !identityChanging() &&
    currentIdentity() === owner &&
    s.sessions[s.currentSessionIndex]?.id === session
  );
}

// The only messages accepted are dispatched on the selected, same-origin frame.
// Never treat arbitrary message events, links, or text from a document as actions.
export function ToolFrame({
  slot,
  recent,
  active,
  intent,
  done,
  dispatch,
  owner,
}: {
  slot: Slot;
  recent: Map<string, string[]>;
  active: boolean;
  intent?: Intent;
  done: (intent: Intent, accepted: boolean) => void;
  dispatch: (request: Intent) => void;
  owner: string;
}) {
  const ref = useRef<HTMLIFrameElement>(null);
  const mobile = useMobileScreen();
  const [phase, setPhase] = useState<"loading" | "ready" | "error">("loading");
  const [attempt, retry] = useState(0);
  const { page, session, initialTopic } = slot;
  const priority = useAccessStore((s) =>
    page === "home" || page === "studio"
      ? modelPriority(s.friendProfile?.major)
      : undefined,
  );
  const path = campusUrl(page);
  const src = path + (initialTopic ? "#" + initialTopic : "");
  const delivered = useRef(new WeakSet<Intent>());
  const loadingFor = useRef(new WeakSet<Intent>());
  const trusted = useCallback(() => {
    const doc = ref.current?.contentDocument;
    return doc?.location.origin === window.location.origin &&
      doc.location.pathname === path
      ? doc
      : null;
  }, [path]);
  useEffect(() => {
    if (phase === "ready")
      trusted()?.documentElement.toggleAttribute("data-mobile-tool", mobile);
  }, [mobile, phase, trusted]);

  function loaded() {
    const doc = trusted();
    if (!doc || !doc.querySelector("[data-campus-nav]")) {
      setPhase("error");
      return;
    }
    doc.documentElement.dataset.hosted = "true";
    doc.documentElement.toggleAttribute("data-mobile-tool", mobile);
    setPhase("ready");
  }
  useEffect(() => {
    if (phase !== "loading") return;
    const timeout = window.setTimeout(() => setPhase("error"), 35000);
    return () => window.clearTimeout(timeout);
  }, [phase, attempt]);
  useEffect(() => {
    if (!intent || intent.signal?.aborted || delivered.current.has(intent))
      return;
    if (!active && !(page === "study" && intent.fromSession === session))
      return;
    if (phase === "loading") {
      loadingFor.current.add(intent);
      return;
    }
    if (phase === "error" && intent.file && !loadingFor.current.has(intent)) {
      loadingFor.current.add(intent);
      setPhase("loading");
      retry((n) => n + 1);
      return;
    }
    delivered.current.add(intent);
    const doc = trusted();
    if (!doc || phase === "error" || !live(session, owner))
      return done(intent, false);
    // A synchronous acknowledgement avoids a stale File being replayed on resume.
    const { topic, file, practice, ask } = intent;
    const accepted = !doc.dispatchEvent(
      new CustomEvent("campus:tool", {
        cancelable: true,
        detail: { topic, file, practice, ask },
      }),
    );
    done(intent, accepted);
  }, [active, done, intent, owner, phase, session, trusted, page]);
  useEffect(() => {
    const doc = trusted();
    if (!active || phase !== "ready" || !doc || !live(session, owner)) return;
    // Share only route keys within this chat. Never read lesson values, file
    // names or private text. A remounted workspace starts with no history.
    if (page === "home") {
      doc.dispatchEvent(
        new CustomEvent("campus:recent", {
          detail: [...(recent.get(session) || [])],
        }),
      );
      return;
    }
    const remember = () => {
      if (!live(session, owner) || trusted() !== doc) return;
      let path: string = page;
      if (page === "studio") {
        if (["#topics", "#inspect"].includes(doc.location.hash)) return;
        const { subject, tool } = doc.body.dataset;
        path = subject + "/" + tool;
      }
      rememberTool(useChatStore.getState().currentSession(), path);
      const updated = modelTrail(recent.get(session) || [], path);
      if (updated.length) recent.set(session, updated);
    };
    remember();
    if (page !== "studio") return;
    const watch = new MutationObserver(remember);
    watch.observe(doc.body, {
      attributes: true,
      attributeFilter: ["data-tool", "data-subject"],
    });
    return () => watch.disconnect();
  }, [active, page, phase, owner, recent, session, trusted]);
  useEffect(() => {
    const frame = ref.current;
    const doc = trusted();
    if (!active || phase !== "ready" || !frame || !doc) return;
    const anchor = (e: MouseEvent) => {
      if (
        e.defaultPrevented ||
        e.button !== 0 ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        e.shiftKey
      )
        return;
      const link = (e.target as Element)?.closest?.("a[href]");
      if (
        !link ||
        link.hasAttribute("download") ||
        link.hasAttribute("data-standalone")
      )
        return;
      const url = new URL(link.getAttribute("href")!, doc.baseURI);
      if (
        page === "guide" &&
        url.origin === window.location.origin &&
        url.pathname === path &&
        url.hash
      ) {
        const section = doc.getElementById(url.hash.slice(1));
        if (section) {
          e.preventDefault();
          section.scrollIntoView({ block: "start" });
        }
        return;
      }
      const destination = campusLink(url, window.location.origin);
      if (!destination || destination.page === page) return;
      e.preventDefault();
      if (trusted() === doc && live(session, owner)) dispatch(destination);
    };
    const receive = (e: Event) => {
      if (e.target !== frame || trusted() !== doc || !live(session, owner))
        return;
      const input = (e as CustomEvent).detail;
      if (
        input?.type === "practice" &&
        page === "study" &&
        typeof input.topic === "string" &&
        typeof input.finish === "function"
      ) {
        const next = campusLink(
          new URL(campusUrl("studio") + "#" + input.topic, location.origin),
          location.origin,
        );
        if (!next?.topic) return;
        e.preventDefault();
        dispatch({ ...next, practice: input.payload, finish: input.finish });
        return;
      }
      if (
        page === "home" &&
        input?.type === "material" &&
        typeof input.route === "string"
      ) {
        let file: unknown;
        try {
          file = structuredClone(input.file);
        } catch {
          return;
        }
        if (!(file instanceof File)) return;
        const target = materialTarget(input.route, file.name, file.size);
        if (!target) return;
        e.preventDefault();
        dispatch({ ...target, file });
        return;
      }
      const text = parseStudioDraft(input);
      if (!text || !citeLabel[page]) return;
      const append = new CustomEvent(draftRequest, {
        cancelable: true,
        detail: {
          session,
          text: page === "cad" ? hideCredentials(text) : text,
          type: "draft",
        },
      });
      if (window.dispatchEvent(append)) return;
      e.preventDefault();
      dispatch({ ask: true });
    };
    // Key events in an embedded exercise never reach the outer document.
    const searchTools = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.keyCode === 229 ||
        event.altKey ||
        event.shiftKey ||
        !(event.ctrlKey || event.metaKey) ||
        event.key.toLowerCase() !== "k" ||
        trusted() !== doc ||
        !live(session, owner)
      )
        return;
      event.preventDefault();
      if (!event.repeat) findTool();
    };
    doc.addEventListener("keydown", searchTools);
    doc.addEventListener("click", anchor, true);
    frame.addEventListener("campus:from-tool", receive);
    return () => {
      doc.removeEventListener("keydown", searchTools);
      doc.removeEventListener("click", anchor, true);
      frame.removeEventListener("campus:from-tool", receive);
    };
  }, [active, dispatch, owner, page, path, phase, session, trusted]);
  return (
    <div className={styles.page} hidden={!active} data-page={page}>
      {phase !== "ready" && (
        <div className={styles.loading} role="status">
          <StudyIcon name="tools" />
          {phase === "loading" ? (
            "正在打开" + campusTitles[page] + "…"
          ) : (
            <>
              <span>暂时打不开{campusTitles[page]}。对话还在。</span>
              <button
                type="button"
                onClick={() => {
                  setPhase("loading");
                  retry((n) => n + 1);
                }}
              >
                重新加载
              </button>
              <a href={src} target="_blank" rel="noopener noreferrer">
                在新标签页打开
              </a>
            </>
          )}
        </div>
      )}
      <iframe
        key={attempt}
        ref={ref}
        title={campusTitles[page]}
        data-campus-tool={page}
        data-model-priority={priority}
        data-partition={owner}
        src={src}
        onLoad={loaded}
        style={{ visibility: phase === "ready" ? "visible" : "hidden" }}
      />
    </div>
  );
}
