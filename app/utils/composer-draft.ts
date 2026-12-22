import type { ChatSession } from "../store/chat";
import type { TextAttachment } from "./attachments";

type DraftFiles = {
  images: string[];
  documents: TextAttachment[];
  sources: Array<{ documentId: string; page: number } | null>;
  originals: Map<string, File>;
};

// File objects and page previews stay in this tab. They must never enter the
// persisted chat store or be copied to a fork of the conversation.
function createDraft() {
  const empty: DraftFiles = {
    images: [],
    documents: [],
    sources: [],
    originals: new Map(),
  };
  let files = empty;
  // Undefined means the tab has not finished loading this draft. Only a
  // presence flag is exposed to the history list, never the student's text.
  let hasText: boolean | undefined;
  const listeners = new Set<() => void>();
  function update(next: DraftFiles) {
    files = next;
    listeners.forEach((notify) => notify());
  }
  return {
    touched: false,
    // Keep the redacted text locally while a database write is pending or
    // unavailable. Empty text is meaningful (a cleared or sent draft).
    text: undefined as { value: string } | undefined,
    subscribe(notify: () => void) {
      listeners.add(notify);
      return () => listeners.delete(notify);
    },
    read: () => files,
    pending: () => !!(files.images.length || files.documents.length) || hasText,
    noteText(value: string) {
      const next = !!value.trim();
      if (hasText === next) return;
      hasText = next;
      listeners.forEach((notify) => notify());
    },
    update(next: DraftFiles) {
      this.touched = true;
      update(next);
    },
    sent(snapshot: DraftFiles) {
      // An older completion must not clear a newer selection.
      if (files === snapshot && files !== empty) update(empty);
    },
  };
}

let drafts = new WeakMap<ChatSession, ReturnType<typeof createDraft>>();
export function composerDraft(session: ChatSession) {
  let draft = drafts.get(session);
  if (!draft) {
    draft = createDraft();
    drafts.set(session, draft);
  }
  return draft;
}

export function resetComposerDrafts() {
  drafts = new WeakMap();
}
