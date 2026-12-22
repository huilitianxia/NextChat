import type { StudyLocation } from "./study-collection";
import { splitReasoning } from "./reasoning";
import { hideCredentials } from "./local-privacy";
import { readTabRecord, saveTabRecord } from "./tab-storage";
import {
  findVisibleRanges,
  highlightRanges,
  revealNestedHit,
} from "./text-hit";

export type TurnLocation = StudyLocation & {
  heading?: number;
  offset?: number;
  needle?: string;
  fileIndex?: number;
};

export function visibleHeadings(raw: string) {
  const titles: string[] = [];
  let fence = "";
  for (const line of splitReasoning(raw).answer.split(/\r?\n/)) {
    const code = /^ {0,3}(\x60{3,}|~{3,})(.*)$/.exec(line);
    if (code) {
      if (!fence) fence = code[1];
      else if (
        code[1][0] === fence[0] &&
        code[1].length >= fence.length &&
        !code[2].trim()
      )
        fence = "";
    }
    if (fence) continue;
    const title = /^ {0,3}#{1,2}[ \t]+(.+)$/.exec(line)?.[1];
    if (title) titles.push(hideCredentials(title).trim().slice(0, 140));
  }
  return titles;
}

export function pageStart(requested: number, count: number, pageSize: number) {
  return Math.max(0, Math.min(count - pageSize, requested));
}

// Scroll anchoring is disabled for streamed messages. When a page is added
// above the viewport or dropped from it, keep the first visible turn at the
// same screen coordinate, even if the browser clamped scrollTop on removal.
function visibleTurn(list: HTMLElement) {
  const top = list.getBoundingClientRect().top;
  for (const element of Array.from(
    list.querySelectorAll<HTMLElement>('[id^="turn-"]'),
  )) {
    const rect = element.getBoundingClientRect();
    if (rect.bottom <= top || rect.top >= top + list.clientHeight) continue;
    return { element, offset: rect.top - top };
  }
}

export function captureTurn(list: HTMLElement) {
  const anchor = visibleTurn(list);
  if (!anchor) return;
  const { element, offset } = anchor;
  return () => {
    if (!list.contains(element)) return;
    const delta =
      element.getBoundingClientRect().top -
      list.getBoundingClientRect().top -
      offset;
    if (Math.abs(delta) > 0.5) list.scrollTop += delta;
  };
}

// This bookmark contains only an id and an offset. A window has a different
// absolute scrollTop whenever older pages have been unloaded.
export function rememberReading(
  key: string,
  list: HTMLElement,
  pinned: boolean,
) {
  if (!list.clientHeight) return;
  if (pinned) {
    saveTabRecord(key, null);
    return;
  }
  const visible = visibleTurn(list);
  if (!visible) return;
  saveTabRecord(
    key,
    JSON.stringify([visible.element.id.slice(5), visible.offset]),
  );
}

export function readingLocation(
  key: string,
  sessionId: string,
): TurnLocation | undefined {
  const raw = readTabRecord(key);
  if (!raw) return;
  try {
    const [messageId, offset] = JSON.parse(raw);
    if (typeof messageId === "string" && messageId && Number.isFinite(offset))
      return { sessionId, kind: "全文", messageId, offset };
  } catch {
    /* Ignore an interrupted tab save. */
  }
}

const targets: Record<TurnLocation["kind"], string> = {
  全文: "[data-assistant-message], .markdown-body",
  演示稿: '[aria-label="幻灯片预览"]',
  自测: '[aria-label="答题进度"]',
  资料: "details",
  图片: '[aria-label="生成的图片"],[aria-label="修改后的图片"]',
  报告: '[aria-label="报告预览"]',
  图表: "table,svg[role=img]",
};

// Called after the target page has committed. Exports, images and Markdown
// above the turn may still be loading and change its position independently.
export function revealTurn(
  list: HTMLElement,
  location: TurnLocation,
  active: () => boolean,
) {
  const item = document.getElementById("turn-" + location.messageId);
  if (!item || !list.contains(item)) return;
  let marker: Element | null = null;
  let mutations: MutationObserver | undefined;
  let sizes: ResizeObserver | undefined;
  let hit: Range | undefined;
  let clearHighlight: (() => void) | undefined;
  let openedFile: HTMLDetailsElement | undefined;
  function show() {
    if (!active() || !item || !list.contains(item)) return;
    if (location.needle && !hit?.startContainer.isConnected) {
      const message = item.querySelector(".markdown-body");
      const file =
        location.fileIndex === undefined
          ? undefined
          : message?.querySelectorAll<HTMLDetailsElement>(
              "details[data-sent-file]",
            )[location.fileIndex];
      if (file && openedFile !== file) {
        openedFile = file;
        file.open = true;
      }
      const body =
        file?.querySelector("[data-file-source]") ?? (!file ? message : null);
      if (body) {
        const ranges = findVisibleRanges(body, location.needle);
        clearHighlight?.();
        clearHighlight = highlightRanges(ranges);
        hit = ranges[0];
      }
    }
    const target =
      location.heading !== undefined && location.heading >= 0
        ? item.querySelectorAll(".markdown-body h1,.markdown-body h2")[
            location.heading
          ]
        : item.querySelector(targets[location.kind]);
    // A provisional text view can be replaced by typeset content at any time.
    if (
      target &&
      (!location.needle || hit) &&
      !item.querySelector("[data-plain-message]")
    )
      mutations?.disconnect();
    const section = target?.closest("section");
    const match = hit?.startContainer.parentElement;
    const highlight =
      match?.closest("p,li,h1,h2,h3,h4,h5,h6,td,th,summary,pre") ??
      (section && item.contains(section) && location.heading === undefined
        ? section
        : target || item);
    if (marker !== highlight) {
      marker?.removeAttribute("data-collected");
      marker = highlight;
      if (location.offset === undefined)
        marker.setAttribute("data-collected", "true");
    }
    const destination =
      location.kind === "全文" && (location.heading ?? -1) < 0 ? item : marker;
    if (hit && match) revealNestedHit(hit, match, list);
    const rect =
      hit?.getBoundingClientRect?.() ?? destination.getBoundingClientRect();
    const offset =
      location.offset === undefined
        ? hit
          ? Math.min(140, Math.round(list.clientHeight / 4))
          : 14
        : Math.max(
            16 - (rect.bottom - rect.top),
            Math.min(location.offset, list.clientHeight / 2),
          );
    const delta = rect.top - list.getBoundingClientRect().top - offset;
    if (Math.abs(delta) > 0.5) list.scrollTop += delta;
  }
  if (typeof MutationObserver !== "undefined") {
    mutations = new MutationObserver(show);
    mutations.observe(item, { subtree: true, childList: true });
  }
  let resizeFrame: number | undefined;
  if (typeof ResizeObserver !== "undefined") {
    sizes = new ResizeObserver(() => {
      if (resizeFrame !== undefined) return;
      resizeFrame = requestAnimationFrame(() => {
        resizeFrame = undefined;
        show();
      });
    });
    sizes.observe(list);
    for (const turn of Array.from(list.querySelectorAll('[id^="turn-"]'))) {
      sizes.observe(turn);
      if (turn === item) break;
    }
  }
  show();
  return () => {
    mutations?.disconnect();
    sizes?.disconnect();
    if (resizeFrame !== undefined) cancelAnimationFrame(resizeFrame);
    clearHighlight?.();
    marker?.removeAttribute("data-collected");
  };
}
