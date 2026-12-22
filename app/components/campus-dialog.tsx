"use client";
import { ReactNode, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import styles from "./campus.module.scss";
export function CampusDialog({
  title,
  children,
  onClose,
  sheet = false,
  wide = false,
  compact = false,
  workspace = false,
  photo = false,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  sheet?: boolean;
  wide?: boolean;
  compact?: boolean;
  workspace?: boolean;
  photo?: boolean;
}) {
  const [mounted, setMounted] = useState(false),
    ref = useRef<HTMLDivElement>(null),
    id = useId();
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    setMounted(true);
  }, []);
  useEffect(() => {
    if (!mounted) return;
    const opener = document.activeElement as HTMLElement | null;
    // Ctrl K can originate inside a same-origin workbench exercise. Keep
    // the precise field so cancelling the search doesn't lose keyboard focus.
    const frame =
      opener instanceof HTMLIFrameElement &&
      opener.hasAttribute("data-campus-tool")
        ? opener
        : null;
    const field = frame?.contentDocument?.activeElement as HTMLElement | null;
    const initial =
      ref.current?.querySelector<HTMLElement>("[data-initial-focus]") ??
      ref.current?.querySelector<HTMLButtonElement>("button");
    initial?.focus({ preventScroll: true });
    const key = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        (event.key !== "Escape" && event.key !== "Tab")
      )
        return;
      if (
        Array.from(
          document.querySelectorAll(
            "[data-campus-dialog],[data-workbench-modal]",
          ),
        ).at(-1) !== ref.current
      )
        return;
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        close.current();
      }
      if (event.key === "Tab") {
        const list = [
          ...(ref.current?.querySelectorAll<HTMLElement>(
            'button:not(:disabled), a[href], input:not(:disabled), select, textarea, [tabindex="0"]',
          ) ?? []),
        ].filter((el) => el.getClientRects().length);
        const first = list[0],
          last = list.at(-1);
        if (!first) {
          event.preventDefault();
          return;
        }
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        }
        if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", key, true);
    return () => {
      document.removeEventListener("keydown", key, true);
      if (opener?.isConnected) opener.focus({ preventScroll: true });
      if (
        frame?.isConnected &&
        field?.isConnected &&
        field.tagName !== "BODY" &&
        field.ownerDocument === frame.contentDocument &&
        frame.getClientRects().length &&
        field.getClientRects().length &&
        typeof field.focus === "function"
      )
        field.focus({ preventScroll: true });
    };
  }, [mounted]);
  if (!mounted) return null;
  return createPortal(
    <div
      className={
        sheet ? styles.backdrop + " " + styles.sheetBackdrop : styles.backdrop
      }
      data-workspace={workspace || undefined}
      data-photo={photo || undefined}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={ref}
        className={wide ? styles.dialog + " " + styles.wide : styles.dialog}
        data-compact={compact || undefined}
        data-campus-dialog
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
      >
        <header>
          <h2 id={id}>{title}</h2>
          <button type="button" onClick={onClose} aria-label={`关闭${title}`}>
            ×
          </button>
        </header>
        <div className={styles.dialogBody}>{children}</div>
      </div>
    </div>,
    document.body,
  );
}
