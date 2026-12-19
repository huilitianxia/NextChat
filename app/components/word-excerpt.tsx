"use client";

import { useMemo, useState } from "react";
import {
  attachmentCharacterCount,
  numberLabel,
} from "../utils/attachment-policy";
import { hideCredentials, privacyReview } from "../utils/local-privacy";
import { wordExcerptText, type WordExcerpt } from "../utils/word-excerpt";
import { CampusDialog } from "./campus-dialog";
import { StudyIcon } from "./study-icon";
import styles from "./word-excerpt.module.scss";

const batch = 50;

export function WordExcerptDialog({
  fileName,
  word,
  available,
  onChoice,
}: {
  fileName: string;
  word: WordExcerpt;
  available: number;
  onChoice: (choice: { wordText: string } | null) => void;
}) {
  const { sections, sourcePages, remainingPages, characters: fullCount } = word;
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(batch);
  const [selected, setSelected] = useState<Set<number>>(() => new Set());
  const [preview, setPreview] = useState(false);
  const [edited, setEdited] = useState<string>();
  const selectedText = useMemo(
    () => wordExcerptText(sections, selected),
    [sections, selected],
  );
  const value = edited ?? selectedText;
  const count = attachmentCharacterCount(value.trim());
  const over = count > available;
  const omitted =
    word.template &&
    (selected.size
      ? value.match(/\[图片或对象\]/g)?.length ?? 0
      : word.template.objects);
  const filter = query.trim().toLowerCase();
  const matches = useMemo(
    () =>
      sections
        .map((_, i) => i)
        .filter(
          (i) =>
            !filter ||
            sections[i].text.toLowerCase().includes(filter) ||
            sections[i].title.toLowerCase().includes(filter),
        ),
    [sections, filter],
  );
  const manual = edited !== undefined;
  function toggle(index: number) {
    const next = new Set(selected);
    if (next.has(index)) next.delete(index);
    else next.add(index);
    setSelected(next);
  }
  return (
    <CampusDialog title="选择 Word 内容" onClose={() => onChoice(null)}>
      <div className={styles.picker} data-preview={preview}>
        <div className={styles.file} title={hideCredentials(fileName)}>
          <StudyIcon name="document" />
          <strong>{hideCredentials(fileName)}</strong>
          <span>{numberLabel(fullCount)} 字符</span>
        </div>
        <p className={styles.reason}>
          {word.template && word.template.forms > 1 && !word.redacted ? (
            `已在本机读出 ${
              word.template.forms
            } 份实验表单。勾选这次要做的实验${
              fullCount <= available ? "，也可以全选文字" : ""
            }。`
          ) : (
            <>
              {sourcePages > remainingPages
                ? `原件标注 ${numberLabel(sourcePages)} 页，缺少可靠分页。`
                : fullCount > available
                ? `正文超过本次可用的 ${numberLabel(available)} 字符。`
                : ""}
              可勾选章节或段落
              {fullCount <= available ? "，也可将全部文字作为文本添加" : ""}
              。需要按页选取时请用 PDF。
            </>
          )}
        </p>
        {word.redacted && <p role="status">{privacyReview}</p>}
        <div className={styles.switcher}>
          <button
            type="button"
            aria-pressed={!preview}
            onClick={() => setPreview(false)}
          >
            选择内容
          </button>
          <button
            type="button"
            aria-pressed={preview}
            onClick={() => setPreview(true)}
          >
            预览与编辑{selected.size ? `（${selected.size}）` : ""}
          </button>
        </div>
        <div className={styles.panes}>
          <div className={styles.choices}>
            <label className={styles.search}>
              <StudyIcon name="find" />
              <input
                type="search"
                aria-label="搜索章节或正文"
                placeholder="搜索章节或正文"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setShown(batch);
                }}
              />
            </label>
            <div className={styles.row}>
              <strong>
                {filter
                  ? `匹配 ${matches.length} 项`
                  : `已选 ${selected.size} / ${sections.length} 项`}
              </strong>
              {manual ? (
                <button type="button" onClick={() => setEdited(undefined)}>
                  撤销编辑，重新选择
                </button>
              ) : (
                <>
                  {fullCount <= available &&
                    !filter &&
                    selected.size < sections.length && (
                      <button
                        type="button"
                        onClick={() => setSelected(new Set(matches))}
                      >
                        全选文字
                      </button>
                    )}
                  {selected.size > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelected(new Set())}
                    >
                      清空
                    </button>
                  )}
                </>
              )}
            </div>
            <div
              className={styles.list}
              key={filter}
              role="group"
              aria-label="可选段落"
            >
              {matches.slice(0, shown).map((i) => {
                const section = sections[i];
                return (
                  <label key={i} data-picked={selected.has(i)}>
                    <input
                      type="checkbox"
                      checked={selected.has(i)}
                      onChange={() => toggle(i)}
                      disabled={manual}
                    />
                    <span>{section.title}</span>
                    <small>{numberLabel(section.characters)} 字</small>
                  </label>
                );
              })}
              {matches.length > shown && (
                <button
                  type="button"
                  onClick={() => setShown((n) => n + batch)}
                >
                  显示更多
                </button>
              )}
              {!matches.length && (
                <p>
                  没有找到相关内容。
                  <button type="button" onClick={() => setQuery("")}>
                    查看全部
                  </button>
                </p>
              )}
            </div>
          </div>
          <div className={styles.preview}>
            <div className={styles.row}>
              <strong>{manual ? "正在编辑摘录" : "所选文字"}</strong>
              {manual ? (
                <button type="button" onClick={() => setEdited(undefined)}>
                  撤销编辑
                </button>
              ) : (
                <span>{selected.size ? "可直接删改" : "按原文顺序合并"}</span>
              )}
            </div>
            {selected.size ? (
              <textarea
                key={selectedText.length + ":" + Array.from(selected).join(",")}
                aria-label="编辑所选文字"
                spellCheck={false}
                value={value}
                onChange={(e) =>
                  setEdited(
                    e.target.value === selectedText
                      ? undefined
                      : e.target.value,
                  )
                }
              />
            ) : (
              <div className={styles.empty}>
                <StudyIcon name="outline" />
                <strong>
                  {word.template?.forms
                    ? "按实验项目选择表单"
                    : "勾选需要的章节或段落"}
                </strong>
                <span>
                  {word.template?.forms
                    ? "核对项目名称，再与指导书一起添加"
                    : "比如只选这次要做的实验"}
                </span>
              </div>
            )}
          </div>
        </div>
        <p className={styles.note}>
          {word.template
            ? `旧版 DOC 仅提取文字。[空] 表示空白单元格。${
                word.template.incompleteTables ? "部分表格请对照原件。" : ""
              }${
                omitted
                  ? `${
                      selected.size ? "所选内容" : "原件"
                    }有 ${omitted} 处图片或对象，可另附截图。`
                  : ""
              }`
            : "仅摘录段落和表格文字，插图、嵌入公式请另附截图。"}
          点击发送后才会交给模型。
        </p>
        <div className={styles.footer}>
          <span data-over={over} aria-live="polite">
            {over
              ? `超出 ${numberLabel(count - available)} 字符，请减少内容`
              : `${numberLabel(count)} / ${numberLabel(available)} 字符`}
          </span>
          <button type="button" onClick={() => onChoice(null)}>
            取消
          </button>
          <button
            type="button"
            className={styles.add}
            disabled={!count || over}
            onClick={() => onChoice({ wordText: value.trim() })}
          >
            添加所选文字
          </button>
        </div>
      </div>
    </CampusDialog>
  );
}
