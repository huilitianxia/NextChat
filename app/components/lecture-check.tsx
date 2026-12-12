"use client";
import { useMemo, useState } from "react";
import { CampusDialog } from "./campus-dialog";
import {
  askAboutPage,
  readingPages,
  referencedPages,
} from "../utils/lecture-pages";
import styles from "./studio.module.scss";
import { StudyIcon } from "./study-icon";

export default function LectureCheck({
  answer,
  source,
  prepare,
}: {
  answer: string;
  source: string;
  prepare: (text: string) => void;
}) {
  const pages = useMemo(() => readingPages(source), [source]);
  const refs = useMemo(() => referencedPages(answer), [answer]);
  const [active, choose] = useState<number>();
  if (!pages.length || !refs.length) return null;
  const found = pages.filter((p) => refs.includes(p.page));
  const missing = refs.filter((n) => !found.some((p) => p.page === n));
  const item = active === undefined ? undefined : pages[active];
  return (
    <div data-export-hide className={styles.check}>
      <button
        type="button"
        onClick={() => choose(found.length ? pages.indexOf(found[0]) : 0)}
      >
        <StudyIcon name="document" /> 核对课件原文
        <span>
          {missing.length
            ? missing.length + " 个页码未匹配"
            : refs.length + " 个页码"}
        </span>
      </button>
      {item && (
        <CampusDialog title="核对课件原文" onClose={() => choose(undefined)}>
          <div className={styles.reader}>
            <p className={styles.note}>
              请对照本次导入的原文核实结论，页码相同不代表内容一致。
            </p>
            <div className={styles.presets} aria-label="提到的页码">
              {found.map((p) => (
                <button
                  type="button"
                  key={pages.indexOf(p)}
                  aria-pressed={p === item}
                  onClick={() => choose(pages.indexOf(p))}
                >
                  {pages.some((other) => other.page === p.page && other !== p)
                    ? p.name + " · "
                    : ""}
                  {p.title}
                </button>
              ))}
            </div>
            {missing.length > 0 && (
              <p role="status" className={styles.note}>
                第 {missing.join("、")}{" "}
                页在已导入文字中没有对应内容，不能据此核实。
              </p>
            )}
            <label className={styles.field}>
              查阅本次资料
              <select
                aria-label="查阅已导入页"
                value={active}
                onChange={(e) => choose(Number(e.target.value))}
              >
                {pages.map((p, i) => (
                  <option key={i} value={i}>
                    {p.name} · {p.title}
                  </option>
                ))}
              </select>
            </label>
            {item.notice && <p className={styles.note}>{item.notice}</p>}
            <div
              className={styles.excerpt}
              key={active}
              tabIndex={0}
              aria-label="对应页原文"
            >
              {item.source}
            </div>
            <button
              className={styles.primary}
              type="button"
              onClick={() => {
                choose(undefined);
                prepare(askAboutPage(item));
              }}
            >
              带着这页追问
            </button>
          </div>
        </CampusDialog>
      )}
    </div>
  );
}
