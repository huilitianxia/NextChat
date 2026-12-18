import { useState } from "react";
import { StudyIcon } from "./study-icon";
import styles from "./ios-install-hint.module.scss";

const dismissedKey = "campus:ios-install-dismissed";
let dismissedInSession = false;

export function isIosSafari(
  ua: string,
  touchPoints: number,
  standalone: boolean,
) {
  // iPadOS can request the desktop site and identify as a Mac.
  return (
    !standalone &&
    (/iPhone|iPad|iPod/.test(ua) ||
      (/Macintosh/.test(ua) && touchPoints > 1)) &&
    /Version\/[\d.]+.*Safari\//.test(ua) &&
    !/CriOS|FxiOS|EdgiOS|OPiOS|GSA\/|DuckDuckGo|YaBrowser|MicroMessenger|QQ\/|FBAN|FBAV|Instagram|Line\//i.test(
      ua,
    )
  );
}

function eligible() {
  if (
    typeof window === "undefined" ||
    dismissedInSession ||
    window.top !== window
  )
    return false;
  const nav = navigator as Navigator & { standalone?: boolean };
  if (
    !isIosSafari(
      nav.userAgent,
      nav.maxTouchPoints,
      Boolean(nav.standalone) ||
        Boolean(window.matchMedia?.("(display-mode: standalone)").matches),
    )
  )
    return false;
  try {
    return localStorage.getItem(dismissedKey) !== "1";
  } catch {
    return true;
  }
}

export function IosInstallHint() {
  const [visible, setVisible] = useState(eligible);
  if (!visible) return null;
  return (
    <aside data-install-hint className={styles.hint} aria-label="添加到主屏幕">
      <svg
        width="19"
        height="21"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
      >
        <path d="M8 6l4-4 4 4M12 2v13M7 10H4v11h16V10h-3" />
      </svg>
      <span>点击底部共享图标 → 添加到主屏幕，像原生 App 一样全屏使用</span>
      <button
        type="button"
        aria-label="不再显示安装提示"
        onClick={() => {
          dismissedInSession = true;
          try {
            localStorage.setItem(dismissedKey, "1");
          } catch {
            /* Private mode: keep this tab quiet. */
          }
          setVisible(false);
        }}
      >
        <StudyIcon name="close" />
      </button>
    </aside>
  );
}
