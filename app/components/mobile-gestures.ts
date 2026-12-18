import { useRef, type TouchEvent } from "react";

// Read gestures only on dedicated handles and the sidebar. A scroller, text
// selection or slider inside the tool must keep its own touch behavior.
export function useSwipe(axis: "x" | "y", move: (forward: boolean) => void) {
  const origin = useRef<{ x: number; y: number }>();
  return {
    onTouchStart(event: TouchEvent) {
      const t = event.touches[0];
      origin.current =
        event.touches.length === 1 &&
        !(event.target as Element).closest(
          "textarea,input,[contenteditable=true],[role=slider]",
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
      if (!start || !last || event.touches.length) return;
      const dx = last.clientX - start.x,
        dy = last.clientY - start.y;
      const [primary, cross] = axis === "x" ? [dx, dy] : [dy, dx];
      if (Math.abs(primary) >= 44 && Math.abs(primary) > Math.abs(cross) * 1.4)
        move(primary > 0);
    },
  };
}
