"use client";
import { useState } from "react";
import { CampusDialog } from "./campus-dialog";
import { useChatStore } from "../store";
import { slideTargets, reviseSlide } from "../utils/slide-points";
import type { PartChange } from "../utils/report-draft";
import type { CampusSlide } from "../utils/deck-schema";
import PartAssistant from "./part-assistant";
import styles from "./report-workspace.module.scss";

export default function SlidePointEditor({
  slide,
  index,
  onChange,
  onClose,
}: {
  slide: CampusSlide;
  index: number;
  onChange: (v: CampusSlide) => void;
  onClose: () => void;
}) {
  const [sessionId] = useState(
    () => useChatStore.getState().currentSession().id,
  );
  const fields = slideTargets(slide);
  const first = fields.find((p) => /^b\d/.test(p.id)) ?? fields[0];
  const [id, setId] = useState(first.id),
    [value, setValue] = useState(first.original);
  const [ai, setAi] = useState(false),
    [pending, setPending] = useState(false),
    [error, setError] = useState("");
  const [ask, setAsk] = useState(false);
  const point = fields.find((p) => p.id === id);
  const selection = point ? [point] : fields.filter((p) => p.original.trim());
  const dirty = pending || !!(point && !ai && point.original !== value);
  function apply(items: PartChange[]) {
    try {
      onChange(reviseSlide(slide, selection, items));
      onClose();
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <CampusDialog
      compact
      title={"定向修改 · 第 " + (index + 1) + " 页"}
      onClose={() => (dirty ? setAsk(true) : onClose())}
    >
      <div className={styles.studio + " " + styles.slidePoint}>
        {ask ? (
          <div className={styles.manual}>
            <b>放弃尚未应用的修改？</b>
            <div className={styles.row}>
              <button
                className={styles.primary}
                type="button"
                onClick={() => setAsk(false)}
              >
                继续编辑
              </button>
              <button type="button" onClick={onClose}>
                放弃并关闭
              </button>
            </div>
          </div>
        ) : null}
        <label className={styles.locate}>
          要修改的位置
          <select
            aria-label="选择幻灯片要点"
            value={id}
            disabled={dirty}
            onChange={(e) => {
              setId(e.target.value);
              setValue(
                fields.find((p) => p.id === e.target.value)?.original ?? "",
              );
              if (e.target.value === "all") setAi(true);
              setError("");
            }}
          >
            {fields.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label + " · " + p.original.slice(0, 32)}
              </option>
            ))}
            <option value="all">本页全部文字</option>
          </select>
        </label>
        <div className={styles.modes}>
          <button
            type="button"
            disabled={!point || dirty}
            aria-pressed={!ai}
            onClick={() => setAi(false)}
          >
            手动修改
          </button>
          <button
            type="button"
            disabled={dirty}
            aria-pressed={ai}
            onClick={() => setAi(true)}
          >
            AI 定向修改
          </button>
        </div>
        {ai ? (
          <PartAssistant
            key={id}
            targets={selection}
            page={index + 1}
            sessionId={sessionId}
            validate={(items) => {
              reviseSlide(slide, selection, items);
            }}
            onApply={apply}
            onPending={setPending}
          />
        ) : (
          point && (
            <div className={styles.manual}>
              <label>
                {point.label}
                <textarea
                  rows={4}
                  aria-label="修改幻灯片要点"
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                />
              </label>
              <div className={styles.row}>
                <button
                  disabled={!dirty}
                  type="button"
                  className={styles.primary}
                  onClick={() =>
                    apply([{ id, before: point.original, after: value }])
                  }
                >
                  应用到本页
                </button>
                <button type="button" onClick={onClose}>
                  取消
                </button>
              </div>
            </div>
          )
        )}
        {error && <p role="alert">{error}</p>}
      </div>
    </CampusDialog>
  );
}
