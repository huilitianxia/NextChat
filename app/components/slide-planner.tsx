"use client";
import { useState } from "react";
import { CampusDialog } from "./campus-dialog";
import { StudioSymbol } from "./studio-symbol";
import { deckRequest, PITCHES, type Pitch } from "../utils/studio-intent";
import styles from "./studio.module.scss";

export default function SlidePlanner({
  files,
  seed,
  onClose,
  onPrepare,
  onAttach,
}: {
  files: string[];
  seed: string;
  onClose: () => void;
  onPrepare: (prompt: string) => void;
  onAttach: () => void;
}) {
  const [topic, setTopic] = useState(""),
    [pitch, setPitch] = useState<Pitch>("课程汇报"),
    [pages, setPages] = useState(8),
    [notes, setNotes] = useState(true);
  const hasData = !!(seed.trim() || files.length || topic.trim());
  return (
    <CampusDialog title="做 PPT" onClose={onClose}>
      <div className={styles.form}>
        <div className={styles.intro}>
          <StudioSymbol kind="slides" />
          <div>
            <h3>课堂演示</h3>
            <p>选场景和页数，生成后可改稿、换配色、演练并导出。</p>
          </div>
        </div>
        <label className={styles.field}>
          汇报主题
          <textarea
            autoFocus={false}
            rows={2}
            maxLength={500}
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder={
              files.length
                ? "可留空，直接从资料提炼主题"
                : "例如：不同增益对系统阶跃响应的影响"
            }
          />
        </label>
        {seed.trim() && (
          <p className={styles.note}>
            会保留输入框已有内容，补上这次的演示要求。
          </p>
        )}
        {files.length > 0 && (
          <div className={styles.files}>
            {files.map((name, i) => (
              <span key={i}>{name}</span>
            ))}
          </div>
        )}
        <div className={styles.field} role="group" aria-label="汇报场景">
          汇报场景
          <div className={styles.choices}>
            {(Object.keys(PITCHES) as Pitch[]).map((name) => (
              <button
                type="button"
                key={name}
                aria-pressed={pitch === name}
                onClick={() => setPitch(name)}
              >
                {name}
              </button>
            ))}
          </div>
          <p className={styles.note}>{PITCHES[pitch]}</p>
        </div>
        <div className={styles.field} role="group" aria-label="计划页数">
          计划页数
          <div className={styles.choices}>
            {[5, 8, 12, 16].map((n) => (
              <button
                type="button"
                aria-pressed={n === pages}
                key={n}
                onClick={() => setPages(n)}
              >
                {n} 页
              </button>
            ))}
          </div>
        </div>
        <label className={styles.toggle}>
          <input
            type="checkbox"
            checked={notes}
            onChange={(e) => setNotes(e.target.checked)}
          />
          附逐页演讲备注
        </label>
        <div className={styles.footer}>
          <button
            onClick={() => {
              onPrepare(deckRequest(topic, pitch, pages, notes, ["新资料"]));
              onAttach();
            }}
          >
            添加课件并填入要求
          </button>
          <button
            disabled={!hasData}
            className={styles.primary}
            onClick={() =>
              onPrepare(deckRequest(topic, pitch, pages, notes, files))
            }
          >
            填入对话
          </button>
        </div>
        <p className={styles.note}>
          可以先核对问题和附件，点发送后才会请求模型。
        </p>
      </div>
    </CampusDialog>
  );
}
