"use client";

import { useState } from "react";
import {
  AttachmentBudget,
  attachmentCharacterCount,
  attachmentLimitLabel,
  numberLabel,
} from "../utils/attachment-policy";
import {
  AttachmentTextLimitError,
  PDF_SCAN_NOTICE,
  PdfPageRange,
  ScanOptions,
  validPdfSelection,
} from "../utils/attachments";
import { WholeCourseButton } from "./whole-course";
import { WordExcerptDialog } from "./word-excerpt";
import { CampusDialog } from "./campus-dialog";
import styles from "./chat.module.scss";

export type AttachmentImportChoice =
  | { characters: number }
  | { wordText: string }
  | PdfPageRange
  | null;

function PageSelector({
  range,
  maxPages,
  submit,
  onRange,
}: {
  range: PdfPageRange;
  maxPages: number;
  submit: string;
  onRange: (value: PdfPageRange) => void;
}) {
  const [start, setStart] = useState(String(range.start));
  const [end, setEnd] = useState(
    String(Math.min(range.start + maxPages - 1, range.end)),
  );
  const [error, setError] = useState("");
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        const selected = { start: Number(start), end: Number(end) };
        if (!validPdfSelection(selected, range, maxPages)) {
          setError(
            `请输入 ${range.start} 至 ${range.end} 内的有效起止页码，每次最多 ${maxPages} 页。`,
          );
        } else onRange(selected);
      }}
    >
      <div className={styles["attachment-page-fields"]}>
        <label>
          起始页码
          <input
            type="number"
            inputMode="numeric"
            value={start}
            min={range.start}
            max={range.end}
            onChange={(event) => {
              setStart(event.target.value);
              setError("");
            }}
          />
        </label>
        <label>
          结束页码
          <input
            type="number"
            inputMode="numeric"
            value={end}
            min={range.start}
            max={range.end}
            onChange={(event) => {
              setEnd(event.target.value);
              setError("");
            }}
          />
        </label>
      </div>
      {error && (
        <p role="alert" className={styles["attachment-error"]}>
          {error}
        </p>
      )}
      <button type="submit">{submit}</button>
    </form>
  );
}

export function ScanImportDialog({
  sourceFile,
  fileName,
  scan,
  onChoice,
}: {
  sourceFile?: File;
  fileName: string;
  scan: ScanOptions;
  onChoice: (range: PdfPageRange | false) => void;
}) {
  return (
    <CampusDialog title="扫描版 PDF" onClose={() => onChoice(false)}>
      <div className={styles["attachment-import"]}>
        <p>
          <strong>{fileName}</strong> · 共 {scan.pages} 页
        </p>
        <WholeCourseButton
          file={sourceFile}
          onTransfer={() => onChoice(false)}
        />
        <p>
          {sourceFile
            ? "如果只需要模型看几张原图，也可以在下面选页。"
            : PDF_SCAN_NOTICE}
        </p>
        {scan.maxPages > 0 ? (
          <>
            <p>
              本次最多识别 {scan.maxPages}{" "}
              页。所选页面将在本地压缩，点击发送后才交给视觉模型。
            </p>
            <PageSelector
              range={scan.range}
              maxPages={scan.maxPages}
              submit="转为图片并添加"
              onRange={onChoice}
            />
          </>
        ) : (
          <p>请切换至支持图片的模型，或移除已添加的图片与页面后再试。</p>
        )}
        <button type="button" onClick={() => onChoice(false)}>
          取消并改传可编辑文本
        </button>
      </div>
    </CampusDialog>
  );
}

export function AttachmentImportDialog({
  sourceFile,
  fileName,
  overflow,
  budget,
  alreadyAttached,
  onChoice,
}: {
  sourceFile?: File;
  fileName: string;
  overflow: AttachmentTextLimitError;
  budget: AttachmentBudget;
  alreadyAttached: number;
  onChoice: (choice: AttachmentImportChoice) => void;
}) {
  const pdf = overflow.pdf;
  const kept = attachmentCharacterCount(overflow.prefix);
  const [input, setInput] = useState(String(kept));
  const [error, setError] = useState("");
  if (overflow.word)
    return (
      <WordExcerptDialog
        key={fileName}
        fileName={fileName}
        word={overflow.word}
        available={overflow.available}
        onChoice={onChoice}
      />
    );
  return (
    <CampusDialog title="选择本次发送的内容" onClose={() => onChoice(null)}>
      <div className={styles["attachment-import"]}>
        <p>
          <strong>{fileName}</strong>
          {pdf && ` · 共 ${numberLabel(pdf.pages)} 页`} · 本次提取{" "}
          {numberLabel(overflow.characterCount)} 字符
        </p>
        <p>
          {attachmentLimitLabel(budget)}
          {alreadyAttached > 0 &&
            `本次还可选择 ${
              pdf?.maxPages !== undefined ? pdf.maxPages + " 页、" : ""
            }${numberLabel(overflow.available)} 字符。`}
        </p>
        <WholeCourseButton
          file={sourceFile}
          onTransfer={() => onChoice(null)}
        />
        {pdf && (pdf.maxPages ?? pdf.pages) > 0 && (
          <PageSelector
            range={{ start: 1, end: pdf.pages }}
            maxPages={pdf.maxPages ?? pdf.pages}
            submit="按页码范围导入"
            onRange={onChoice}
          />
        )}
        {kept > 0 && (
          <form
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              const characters = Number(input);
              if (
                !Number.isInteger(characters) ||
                characters < 1 ||
                characters > kept
              )
                setError(`请输入 1 至 ${numberLabel(kept)} 之间的整数。`);
              else onChoice({ characters });
            }}
          >
            <div className={styles["attachment-page-fields"]}>
              <label>
                截取开头文字（最多 {numberLabel(kept)} 字符）
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={kept}
                  value={input}
                  onChange={(event) => {
                    setInput(event.target.value);
                    setError("");
                  }}
                />
              </label>
            </div>
            {error && (
              <p role="alert" className={styles["attachment-error"]}>
                {error}
              </p>
            )}
            <button type="submit">添加开头文字</button>
          </form>
        )}
        <p className={styles["attachment-import-detail"]}>
          仅发送所选内容。
          {overflow.revisionText !== undefined
            ? "完整原文保留在本机，可按范围修改并导出全文。"
            : "若需导出完整修订稿，请改传独立章节或较短的完整文档。"}
        </p>
        <button type="button" onClick={() => onChoice(null)}>
          取消导入
        </button>
      </div>
    </CampusDialog>
  );
}
