import { useEffect, type Dispatch, type SetStateAction } from "react";
import { currentIdentity, identityChanging } from "./identity-storage";

const requestName = "campus:open-studio";
const studyPath = "/campus-lab/studio/index.html#";
const duration = 2 * 60 * 60 * 1000;
const topicPattern = /^(?:topics|(?:chem|pharm|clinic|space|power)\/[a-z]+)$/;

export function openStudio(topic = "topics") {
  if (!topicPattern.test(topic)) return;
  const event = new CustomEvent(requestName, {
    detail: topic,
    cancelable: true,
  });
  if (window.dispatchEvent(event)) {
    window.open(studyPath + topic, "_blank", "noopener,noreferrer");
  }
}

export function parseStudioDraft(value: unknown) {
  if (!value || typeof value !== "object") return;
  const item = value as { type?: unknown; text?: unknown };
  if (
    item.type !== "draft" ||
    typeof item.text !== "string" ||
    item.text.length > 8000
  )
    return;
  return item.text.trim() || undefined;
}

// One random, transient capability per tab. No identity or conversation identifier
// ever goes into a link. Changing the conversation detaches all old listeners.
export function useStudioBridge(
  sessionId: string,
  setDraft: Dispatch<SetStateAction<string>>,
) {
  const owner = currentIdentity();
  useEffect(() => {
    if (!sessionId || owner === "locked") return;
    const clients = new Map<BroadcastChannel, number>();
    const close = (bc: BroadcastChannel) => {
      window.clearTimeout(clients.get(bc));
      clients.delete(bc);
      bc.close();
    };
    const receive = (event: Event) => {
      if (
        event.defaultPrevented ||
        !(event instanceof CustomEvent) ||
        typeof event.detail !== "string" ||
        !topicPattern.test(event.detail) ||
        owner !== currentIdentity() ||
        identityChanging()
      )
        return;
      if (
        typeof BroadcastChannel === "undefined" ||
        !window.crypto?.getRandomValues
      )
        return;
      const key = Array.from(
        window.crypto.getRandomValues(new Uint8Array(16)),
        (v) => v.toString(16).padStart(2, "0"),
      ).join("");
      let bc: BroadcastChannel;
      try {
        bc = new BroadcastChannel("campus.tutor." + key);
      } catch {
        return;
      }
      const expires = Date.now() + duration;
      const oldest = clients.keys().next().value;
      if (clients.size >= 12 && oldest) close(oldest);
      clients.set(
        bc,
        window.setTimeout(() => close(bc), duration),
      );
      bc.onmessage = (e: MessageEvent<unknown>) => {
        if (
          !clients.has(bc) ||
          e.origin !== window.location.origin ||
          owner !== currentIdentity() ||
          identityChanging() ||
          Date.now() >= expires
        )
          return;
        const text = parseStudioDraft(e.data);
        if (!text) return;
        setDraft((previous) =>
          previous.trim() ? previous + "\n\n" + text : text,
        );
        bc.postMessage("accepted");
      };
      event.preventDefault();
      window.open(
        studyPath + event.detail + "?draft=" + key,
        "_blank",
        "noopener,noreferrer",
      );
    };
    const clear = () => {
      for (const channel of Array.from(clients.keys())) close(channel);
    };
    window.addEventListener(requestName, receive);
    window.addEventListener("pagehide", clear);
    return () => {
      window.removeEventListener(requestName, receive);
      window.removeEventListener("pagehide", clear);
      clear();
    };
  }, [owner, sessionId, setDraft]);
}
