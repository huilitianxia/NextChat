import { useEffect } from "react";

export function useMobileViewport(mobile: boolean) {
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!mobile || !viewport) return;
    const root = document.documentElement;
    const update = () => {
      if (viewport.scale !== 1) return;
      // On a short landscape screen even a suggestion strip can cover the
      // send button. Keep the normal threshold on tall portrait displays.
      const threshold = Math.min(100, window.innerHeight * 0.15);
      const keyboard = window.innerHeight - viewport.height > threshold;
      if (keyboard) {
        root.style.setProperty(
          "--mobile-viewport-height",
          Math.floor(viewport.height) + "px",
        );
        root.style.setProperty(
          "--mobile-viewport-top",
          Math.max(0, viewport.offsetTop) + "px",
        );
      } else {
        root.style.removeProperty("--mobile-viewport-height");
        root.style.removeProperty("--mobile-viewport-top");
      }
      root.toggleAttribute("data-mobile-keyboard", keyboard);
    };
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    window.addEventListener("resize", update);
    update();
    return () => {
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      root.style.removeProperty("--mobile-viewport-height");
      root.style.removeProperty("--mobile-viewport-top");
      root.removeAttribute("data-mobile-keyboard");
    };
  }, [mobile]);
}
