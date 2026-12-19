"use client";
import { lazyPage } from "./page-recovery";
import {
  type Utility,
  utilityTitles,
  openCampus,
} from "../utils/studio-bridge";
import { CurrentTool, ToolSwitcher } from "./utility-body";
import styles from "./campus-utilities.module.scss";

// Tools stay mounted when hidden. Render loading and recovery inside their own
// panel so a late failure cannot open a dialog over a different conversation.
const panels = {
  encoder: lazyPage(
    utilityTitles.encoder,
    () => import("./local-encoder"),
    true,
  ),
  citations: lazyPage(
    utilityTitles.citations,
    () => import("./citation-formatter"),
    true,
  ),
  vault: lazyPage(utilityTitles.vault, () => import("./knowledge-vault"), true),
  macros: lazyPage(utilityTitles.macros, () => import("./prompt-macros"), true),
  toolbox: lazyPage(
    utilityTitles.toolbox,
    () => import("./discipline-toolbox"),
    true,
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
  const home = () => openCampus({ page: "home" });
  return (
    <div className={styles.area} hidden={!active} data-utility={page}>
      <CurrentTool.Provider value={{ active, session, page, append }}>
        <ToolSwitcher page={page} />
        <Panel onClose={home} onReturn={home} />
      </CurrentTool.Provider>
    </div>
  );
}
