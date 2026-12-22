import { useEffect, useRef, type PointerEvent, type TouchEvent } from "react";

// Read gestures only on dedicated handles and the sidebar. A scroller, text
// selection or slider inside the tool must keep its own touch behavior.
export function useSwipe(axis: "x" | "y", move: (forward: boolean) => void) {
  const origin = useRef<{ x: number; y: number }>();
  return {
    onTouchStart(event: TouchEvent) {
      const t = event.touches[0];
      origin.current =
        event.touches.length === 1 &&
        event.currentTarget.contains(event.target as Node) &&
        !(event.target as Element).closest(
          "textarea,input,[contenteditable=true],[role=slider],[data-rfd-drag-handle-draggable-id]",
        )
          ? { x: t.clientX, y: t.clientY }
          : undefined;
    },
    onTouchCancel() {
      origin.current = undefined;
    },
    onTouchEnd(event: TouchEvent) {
      const last = event.changedTouches[0],
        start = origin.current;
      origin.current = undefined;
      if (event.defaultPrevented || !start || !last || event.touches.length)
        return;
      const dx = last.clientX - start.x,
        dy = last.clientY - start.y;
      const [primary, cross] = axis === "x" ? [dx, dy] : [dy, dx];
      if (Math.abs(primary) >= 44 && Math.abs(primary) > Math.abs(cross) * 1.4)
        move(primary > 0);
    },
  };
}

// Keep taps and native scrolling intact. Only an unmoved finger or pen
// opens the editor. Some browsers deliver a click after a long press.
export function useTitlePress(open: () => void, rename: () => void) {
  const press = useRef<{ x: number; y: number; timer: number }>();
  const held = useRef(false);
  // A compatibility mouse event can land on the newly opened dialog or
  // its backdrop, not the button. React's delegated touchend is passive.
  const suppressTap = useRef((event: Event) => {
    if (held.current && event.cancelable) event.preventDefault();
  }).current;
  function cancel() {
    window.clearTimeout(press.current?.timer);
    press.current = undefined;
  }
  useEffect(() => cancel, []);
  function longPress() {
    cancel();
    if (held.current) return;
    held.current = true;
    rename();
  }
  return {
    onPointerDown(event: PointerEvent) {
      cancel();
      held.current = false;
      if (
        !event.isPrimary ||
        event.pointerType === "mouse" ||
        event.button !== 0
      )
        return;
      if (event.pointerType === "touch")
        event.currentTarget.addEventListener("touchend", suppressTap, {
          passive: false,
          once: true,
        });
      press.current = {
        x: event.clientX,
        y: event.clientY,
        timer: window.setTimeout(longPress, 480),
      };
    },
    onPointerMove(event: PointerEvent) {
      const start = press.current;
      if (
        start &&
        Math.hypot(event.clientX - start.x, event.clientY - start.y) > 10
      )
        cancel();
    },
    onPointerUp: cancel,
    onPointerLeave: cancel,
    onPointerCancel: cancel,
    onContextMenu(event: React.MouseEvent) {
      event.preventDefault();
      longPress();
    },
    onClick(event: React.MouseEvent) {
      if (!held.current || event.detail === 0) open();
    },
  };
}
