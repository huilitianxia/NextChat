"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { SELECTION_ACTIONS, selectionPrompt } from "../utils/selection-actions";
import { MAX_QUOTE, quoteToolbarPosition } from "../utils/quoted-passage";
import styles from "./polish.module.scss";
import { clipToVault } from "../store/capstone";
import { useChatStore } from "../store/chat";
export default function SelectionActions({
  onPrompt,
  onQuote,
}: {
  onPrompt: (text: string) => void;
  onQuote: (text: string) => void;
}) {
  const toolbar = useRef<HTMLDivElement>(null);
  const [selection, setSelection] = useState<{
    text: string;
    rect: DOMRect;
  } | null>(null);
  useLayoutEffect(() => {
    const element = toolbar.current;
    if (!selection || !element) return;
    const viewport = window.visualViewport;
    const view = {
      top: viewport?.offsetTop ?? 0,
      left: viewport?.offsetLeft ?? 0,
      width: viewport?.width || innerWidth,
      height: viewport?.height || innerHeight,
    };
    element.style.width = Math.min(510, view.width - 24) + "px";
    const offset = quoteToolbarPosition(
      selection.rect,
      element.getBoundingClientRect(),
      view,
    );
    element.style.left = offset.left + "px";
    element.style.top = offset.top + "px";
  }, [selection]);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const inspect = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const value = window.getSelection();
        if (
          !value ||
          value.isCollapsed ||
          !value.rangeCount ||
          !value.toString().trim()
        ) {
          setSelection(null);
          return;
        }
        const range = value.getRangeAt(0);
        const element = (node: Node) =>
          (node.nodeType === Node.ELEMENT_NODE
            ? (node as Element)
            : node.parentElement
          )?.closest("[data-assistant-message]");
        const start = element(range.startContainer),
          end = element(range.endContainer);
        if (!start || start !== end || value.toString().length > MAX_QUOTE) {
          setSelection(null);
          return;
        }
        const rect = range.getBoundingClientRect();
        if (rect.bottom <= 0 || rect.top >= innerHeight) {
          setSelection(null);
          return;
        }
        setSelection({ text: value.toString(), rect });
      }, 140);
    };
    const hide = () => {
      clearTimeout(timer);
      setSelection(null);
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") hide();
    };
    document.addEventListener("selectionchange", inspect);
    document.addEventListener("scroll", hide, true);
    window.addEventListener("resize", hide);
    window.visualViewport?.addEventListener("resize", hide);
    document.addEventListener("keydown", key);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("selectionchange", inspect);
      document.removeEventListener("scroll", hide, true);
      window.removeEventListener("resize", hide);
      window.visualViewport?.removeEventListener("resize", hide);
      document.removeEventListener("keydown", key);
    };
  }, []);
  if (!selection) return null;
  return createPortal(
    <div
      ref={toolbar}
      role="toolbar"
      aria-label="划词操作"
      className={styles.selectionPill}
      onMouseDown={(event) => event.preventDefault()}
    >
      <button
        type="button"
        onClick={() => {
          onQuote(selection.text);
          setSelection(null);
          window.getSelection()?.removeAllRanges();
        }}
      >
        引用追问
      </button>
      {SELECTION_ACTIONS.map((action) => (
        <button
          type="button"
          key={action}
          aria-label={action}
          onClick={() => {
            onPrompt(selectionPrompt(action, selection.text));
            setSelection(null);
            window.getSelection()?.removeAllRanges();
          }}
        >
          {action === "制作为 Anki 卡片" ? "Anki 卡片" : action}
        </button>
      ))}
      <button
        type="button"
        aria-label="收藏到知识手账"
        onClick={() => {
          void clipToVault({
            content: selection.text,
            sessionId: useChatStore.getState().currentSession().id,
          });
          setSelection(null);
          window.getSelection()?.removeAllRanges();
        }}
      >
        记到手账
      </button>
    </div>,
    document.body,
  );
}
