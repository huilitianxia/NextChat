"use client";
import { lazyModal } from "./lazy-modal";
import {
  type Utility,
  utilityTitles,
  openCampus,
} from "../utils/studio-bridge";
import { CurrentTool, ToolSwitcher } from "./utility-body";
import styles from "./campus-utilities.module.scss";

// Use the original forms and their storage, with the same lazy load recovery as
// the other study features. Only mount a form once the student actually uses it.
const panels = {
  encoder: lazyModal(() => import("./local-encoder"), utilityTitles.encoder),
  citations: lazyModal(
    () => import("./citation-formatter"),
    utilityTitles.citations,
  ),
  vault: lazyModal(() => import("./knowledge-vault"), utilityTitles.vault),
  macros: lazyModal(() => import("./prompt-macros"), utilityTitles.macros),
  toolbox: lazyModal(
    () => import("./discipline-toolbox"),
    utilityTitles.toolbox,
  ),
};

export function CampusUtility({
  page,
  active,
  session,
  append,
}: {
  page: Utility;
  active: boolean;
  session: string;
  append: (text: string) => void;
}) {
  const Panel = panels[page];
  return (
    <div className={styles.area} hidden={!active} data-utility={page}>
      <CurrentTool.Provider value={{ active, session, page, append }}>
        <ToolSwitcher page={page} />
        <Panel onClose={() => openCampus({ page: "home" })} />
      </CurrentTool.Provider>
    </div>
  );
}
