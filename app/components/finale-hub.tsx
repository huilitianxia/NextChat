"use client";
import { lazyModal } from "./lazy-modal";

import { useEffect } from "react";
import dynamic from "next/dynamic";
import { useFinale } from "../store/finale";
import { isUtility, openCampus } from "../utils/studio-bridge";
import { useCapstone } from "../store/capstone";
import styles from "./finale.module.scss";
const EquationScratchpad = lazyModal(
  () => import("./equation-scratchpad"),
  "公式草稿本",
);
const CurveFitter = lazyModal(() => import("./curve-fitter"), "实验数据拟合台");
const SpeechPlayer = dynamic(() => import("./speech-player"), { ssr: false });
export default function FinaleHub() {
  const { tool, zen, open, toggleZen } = useFinale();
  const file = useCapstone((s) => s.file);
  useEffect(() => {
    document.documentElement.dataset.zen = String(zen);
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape" && zen && !tool) toggleZen();
    };
    document.addEventListener("keydown", key);
    return () => {
      delete document.documentElement.dataset.zen;
      document.removeEventListener("keydown", key);
    };
  }, [zen, tool, toggleZen]);
  useEffect(() => {
    if (isUtility(tool)) {
      openCampus({ page: tool });
      open(null);
    }
  }, [tool, open]);
  const close = () => open(null);
  return (
    <>
      {file && (
        <CurveFitter
          file={file}
          onClose={() => useCapstone.setState({ file: null })}
        />
      )}
      <SpeechPlayer />
      {tool === "equations" && <EquationScratchpad onClose={close} />}{" "}
      {zen && (
        <button className={styles.exitZen} onClick={toggleZen}>
          退出专注阅读 · Esc
        </button>
      )}
    </>
  );
}
