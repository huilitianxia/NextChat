"use client";

import { useContext } from "react";
import { QuizTracker } from "./quiz-tracker";
import {
  drillPrompt,
  quizKey,
  validGrades,
  type Graded,
} from "../utils/quiz-progress";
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
  const tracker = useContext(QuizTracker);
  const key = useMemo(() => quizKey(code), [code]);
  const [graded, setGraded] = useState<Graded>(() =>
    validGrades(quiz, tracker?.records?.[key]),
  );
  const [single, setSingle] = useState(false);
  const [step, setStep] = useState(0);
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
  const visible = quiz.questions.filter(
    (q) => !subset || subset.includes(q.id),
  );
  const selected = visible[Math.min(step, visible.length - 1)];
  const submit = (id: string, value: QuizResponse) => {
    if (Object.hasOwn(graded, id)) return;
    const next = { ...graded, [id]: value };
    setGraded(next);
    tracker?.record(key, next);
  };
  function restart() {
    function keepOther<T>(state: Record<string, T>) {
      return subset
        ? Object.fromEntries(
            Object.entries(state).filter(([id]) => !subset.includes(id)),
          )
        : {};
    }
    const next = keepOther(graded);
    setGraded(next);
    tracker?.record(key, next);
    setStep(0);
    setFlipped(keepOther);
    setChosen(keepOther);
    setTyped(keepOther);
  }
  async function download(kind: "word" | "anki") {
    if (busy || !quiz) return;
    setBusy(true);
    setError("");
    wx.onAttempt();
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
        const blob = await ankiBlob(wrongAnswerDeck(quiz, graded));
        const filename = name + "-错题.apkg";
        wx.onReady(blob, filename);
        await saveFile(blob, filename);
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
      <progress
        className={styles.quizProgress}
        value={answered}
        max={quiz.questions.length}
        aria-label="答题进度"
      />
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
          onClick={() => {
            setSubset(subset ? null : wrong);
            setStep(0);
          }}
        >
          {subset ? "查看全部题目" : "仅看错题"}
        </button>
        <button type="button" onClick={restart}>
          重新练习
        </button>
      </div>
      {quiz.questions.length > 1 && (
        <div className={styles.quizNav}>
          <button
            type="button"
            aria-pressed={single}
            onClick={() => {
              setStep(
                Math.max(
                  0,
                  visible.findIndex((q) => !Object.hasOwn(graded, q.id)),
                ),
              );
              setSingle(!single);
            }}
          >
            {single ? "查看整套" : "逐题练习"}
          </button>
          {single ? (
            <>
              <button
                type="button"
                disabled={step <= 0}
                onClick={() => setStep(step - 1)}
              >
                上一题
              </button>
              <span>
                {step + 1} / {visible.length}
              </span>
              <button
                type="button"
                disabled={step >= visible.length - 1}
                onClick={() => setStep(step + 1)}
              >
                下一题
              </button>
            </>
          ) : (
            tracker && answered > 0 && <small>进度随本条回复保存</small>
          )}
        </div>
      )}
      {quiz.questions.map((q, i) => {
        if (single && selected !== q) return null;
        if (subset && !subset.includes(q.id)) return null;
        const done = Object.hasOwn(graded, q.id);
        const savedAnswer = graded[q.id];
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
                      done && q.answer.includes(index)
                        ? "correct"
                        : done &&
                          Array.isArray(savedAnswer) &&
                          savedAnswer.includes(index)
                        ? "wrong"
                        : undefined
                    }
                  >
                    <input
                      type={q.type === "single" ? "radio" : "checkbox"}
                      name={quizId + q.id}
                      checked={(Array.isArray(savedAnswer)
                        ? savedAnswer
                        : chosen[q.id] || []
                      ).includes(index)}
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
                  maxLength={3000}
                  value={
                    typeof savedAnswer === "string"
                      ? savedAnswer
                      : typed[q.id] ?? ""
                  }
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
        {!!wrong.length && tracker && (
          <button
            type="button"
            onClick={() => tracker.prepare(drillPrompt(quiz, graded))}
          >
            围绕错题再出一组
          </button>
        )}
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
