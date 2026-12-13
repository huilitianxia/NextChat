"use client";
import { useMemo } from "react";
import { canonicalFigures } from "../utils/report-figures";
import {
  baseDraft,
  readReportDraft,
  type ReportDraft,
} from "../utils/report-draft";
import { matchedSlides } from "../utils/report-files";
import { studyName, readableReply } from "../utils/study-export";
import type { DeckBinding } from "../utils/deck-schema";
import ReportWorkspace from "./report-workspace";

export default function ReplyWorkspace({
  content,
  uploads,
  sessionId,
  saved,
  onStore,
  onClose,
  draft,
  onSave,
}: DeckBinding & {
  content: string;
  uploads?: ReadonlyMap<string, string>;
  sessionId: string;
  saved?: ReportDraft;
  onStore: (value?: ReportDraft) => void;
  onClose: () => void;
}) {
  const original = useMemo(() => {
    const body = canonicalFigures(readableReply(content));
    const title = /^#\s+([^\n]{1,180})\n/.exec(body)?.[1] ?? studyName(body);
    return { ...baseDraft({ title, body }, body), manual: true };
  }, [content]);
  const stored = readReportDraft(saved);
  const current =
    stored?.manual && stored.source === original.source ? stored : original;
  const slides = matchedSlides(current, draft);
  return (
    <ReportWorkspace
      initial={{ draft: current, images: uploads ?? new Map(), slides }}
      original={original}
      sessionId={sessionId}
      onClose={onClose}
      onSave={(next, deck) => {
        const clear =
          JSON.stringify(next) === JSON.stringify(original) && !deck;
        onStore(clear ? undefined : { ...next, manual: true });
        if (deck !== slides) onSave?.(deck);
        onClose();
      }}
    />
  );
}
