"use client";

import { ReactNode, useId, useMemo, useState } from "react";
import {
  parseQuiz,
  gradeQuestion,
  wrongAnswerDeck,
  quizStudyNotes,
  answerText,
  type QuizResponse,
} from "../utils/quiz";
import { useWeChatDownload, WeChatDownloadHint } from "./wechat-download";
import styles from "./finale.module.scss";

export default function QuizCard({
  code,
  fallback,
}: {
  code: string;
  fallback?: ReactNode;
}) {
  const quizId = useId();
  const quiz = useMemo(() => {
    try {
      return parseQuiz(code);
    } catch {
      return null;
    }
  }, [code]);
  const [graded, setGraded] = useState<Record<string, QuizResponse>>({});
  const [chosen, setChosen] = useState<Record<string, number[]>>({});
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [flipped, setFlipped] = useState<Record<string, boolean>>({});
  const [subset, setSubset] = useState<string[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const wx = useWeChatDownload();
  if (!quiz)
    return (
      <>
        {fallback ?? (
          <pre>
            <code>{code}</code>
          </pre>
        )}
      </>
    );
  const gradedQuestions = quiz.questions.filter((q) =>
    Object.hasOwn(graded, q.id),
  );
  const wrong = gradedQuestions
    .filter((q) => !gradeQuestion(q, graded[q.id]))
    .map((q) => q.id);
  const answered = gradedQuestions.length;
  const submit = (id: string, value: QuizResponse) =>
    setGraded((state) =>
      Object.hasOwn(state, id) ? state : { ...state, [id]: value },
    );
  function restart() {
    function keepOther<T>(state: Record<string, T>) {
      return subset
        ? Object.fromEntries(
            Object.entries(state).filter(([id]) => !subset.includes(id)),
          )
        : {};
    }
    setGraded(keepOther);
    setFlipped(keepOther);
    setChosen(keepOther);
    setTyped(keepOther);
  }
  async function download(kind: "word" | "anki") {
    if (busy || !quiz) return;
    setBusy(true);
    setError("");
    if (kind === "word") wx.onAttempt();
    try {
      const { wordBlob, saveFile } = await import("../utils/doc-io");
      const name = quiz.title.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_");
      if (kind === "word") {
        const blob = await wordBlob(quizStudyNotes(quiz), quiz.title);
        const file = name + "-复习稿.docx";
        wx.onReady(blob, file);
        await saveFile(blob, file);
      } else {
        const { ankiBlob } = await import("../utils/anki-export");
        await saveFile(
          await ankiBlob(wrongAnswerDeck(quiz, graded)),
          name + "-错题.apkg",
        );
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "导出失败，请重试。");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className={styles.quiz} aria-label={quiz.title}>
      <h3>{quiz.title}</h3>
      <div className={styles.toolbar}>
        <span aria-live="polite">
          已做 {answered}/{quiz.questions.length} · 正确率{" "}
          {answered
            ? Math.round(((answered - wrong.length) * 100) / answered) + "%"
            : "—"}
        </span>
        <button
          type="button"
          aria-pressed={subset !== null}
          disabled={!subset && !wrong.length}
          onClick={() => setSubset(subset ? null : wrong)}
        >
          {subset ? "查看全部题目" : "仅看错题"}
        </button>
        <button type="button" onClick={restart}>
          重新练习
        </button>
      </div>
      {quiz.questions.map((q, i) => {
        if (subset && !subset.includes(q.id)) return null;
        const done = Object.hasOwn(graded, q.id);
        return (
          <fieldset key={q.id}>
            <legend>
              {i + 1}. {q.question}
            </legend>
            {"options" in q ? (
              <>
                {q.options.map((option, index) => (
                  <label
                    key={index}
                    data-answer={
                      done && q.answer.includes(index) ? "correct" : undefined
                    }
                  >
                    <input
                      type={q.type === "single" ? "radio" : "checkbox"}
                      name={quizId + q.id}
                      checked={(chosen[q.id] || []).includes(index)}
                      disabled={done}
                      onChange={() => {
                        const prev = chosen[q.id] ?? [];
                        const next =
                          q.type === "single"
                            ? [index]
                            : prev.includes(index)
                            ? prev.filter((n) => n !== index)
                            : [...prev, index];
                        setChosen((state) => ({ ...state, [q.id]: next }));
                        if (q.type === "single") submit(q.id, next);
                      }}
                    />
                    {String.fromCharCode(65 + index)}. {option}
                  </label>
                ))}
                {!done && q.type === "multiple" && (
                  <button
                    type="button"
                    disabled={!chosen[q.id]?.length}
                    onClick={() => submit(q.id, chosen[q.id])}
                  >
                    提交本题
                  </button>
                )}
              </>
            ) : q.type === "flashcard" ? (
              <>
                <button
                  type="button"
                  aria-expanded={!!flipped[q.id]}
                  onClick={() =>
                    setFlipped((s) => ({ ...s, [q.id]: !s[q.id] }))
                  }
                >
                  {flipped[q.id] ? "收起答案" : "翻看答案"}
                </button>
                {flipped[q.id] && (
                  <div className={styles.cardBack}>
                    <strong>{q.answer}</strong>
                    {q.mnemonic && <p>记忆口诀 · {q.mnemonic}</p>}
                    {q.explanation && <p>{q.explanation}</p>}
                    {!done && (
                      <div className={styles.toolbar}>
                        <button
                          type="button"
                          onClick={() => submit(q.id, true)}
                        >
                          记住了
                        </button>
                        <button
                          type="button"
                          onClick={() => submit(q.id, false)}
                        >
                          还没记住
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </>
            ) : (
              <div className={styles.toolbar}>
                <input
                  aria-label={"第 " + (i + 1) + " 题填空答案"}
                  value={typed[q.id] ?? ""}
                  disabled={done}
                  onChange={(e) => {
                    const value = e.target.value;
                    setTyped((s) => ({ ...s, [q.id]: value }));
                  }}
                  onKeyDown={(e) => {
                    if (
                      e.key === "Enter" &&
                      !e.nativeEvent.isComposing &&
                      typed[q.id]?.trim()
                    ) {
                      e.preventDefault();
                      submit(q.id, typed[q.id]);
                    }
                  }}
                />
                {!done && (
                  <button
                    type="button"
                    disabled={!typed[q.id]?.trim()}
                    onClick={() => submit(q.id, typed[q.id])}
                  >
                    核对答案
                  </button>
                )}
              </div>
            )}
            {done && (
              <div role="status">
                <p
                  className={
                    gradeQuestion(q, graded[q.id])
                      ? styles.correct
                      : styles.wrong
                  }
                >
                  {q.type === "flashcard"
                    ? graded[q.id]
                      ? "已记住"
                      : "待复习"
                    : (gradeQuestion(q, graded[q.id])
                        ? "回答正确"
                        : "暂未答对") +
                      " · 正确答案 " +
                      answerText(q)}
                </p>
                {q.type !== "flashcard" && q.explanation && (
                  <p>{q.explanation}</p>
                )}
              </div>
            )}
          </fieldset>
        );
      })}
      <div className={styles.toolbar} data-export-hide>
        <button
          type="button"
          disabled={busy}
          onClick={() => void download("word")}
        >
          导出 Word 复习稿
        </button>
        <button
          type="button"
          disabled={!wrong.length || busy}
          onClick={() => void download("anki")}
        >
          错题导出 Anki (.apkg) · {wrong.length}
        </button>
      </div>
      {wx.show && (
        <WeChatDownloadHint
          text={quiz.title + "\n\n" + quizStudyNotes(quiz)}
          file={wx.file}
        />
      )}
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
    </section>
  );
}
