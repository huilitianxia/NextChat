"use client";
import { useEffect, useState } from "react";
import { reportSlides } from "../utils/report-deck";
import type { CampusDeck, DeckBinding } from "../utils/deck-schema";
import type { ReportDraft } from "../utils/report-draft";
import { reportModel, type ReportModel } from "../utils/report-model";
import { slideKey } from "../utils/report-files";
import SlidesPreview from "./slides-preview";

export default function ReportSlidesPreview({
  draft,
  model,
  slides,
  images,
  onSave,
  onClose,
}: {
  draft: ReportDraft;
  model?: ReportModel;
  slides?: DeckBinding["draft"];
  images: ReadonlyMap<string, string>;
  onSave?: DeckBinding["onSave"];
  onClose?: () => void;
}) {
  const [deck, setDeck] = useState<CampusDeck>(),
    [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    setDeck(undefined);
    setError("");
    void (async () => {
      const result = await reportSlides(model ?? (await reportModel(draft)));
      if (live) setDeck(result);
    })().catch((e) => {
      if (live) setError(e.message);
    });
    return () => {
      live = false;
    };
  }, [draft.title, draft.body, model]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!deck && !slides)
    return error ? (
      <p role="alert">{error}</p>
    ) : (
      <p role="status">正在排版演示稿…</p>
    );
  return (
    <SlidesPreview
      content={draft.body}
      title={draft.title}
      sourceId={slideKey(draft)}
      preparedDeck={deck ?? slides?.deck}
      uploads={images}
      draft={slides}
      onSave={onSave}
      onClose={onClose}
      convert
    />
  );
}
