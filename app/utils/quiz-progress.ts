import type { Quiz, QuizResponse } from "./quiz";
import { gradeQuestion } from "./quiz";
import { presentationKey } from "./deck-schema";
export type Graded = Record<string, QuizResponse>;
export type QuizRecords = Record<string, Graded>;
export type QuizBinding = {
  records?: QuizRecords;
  record: (key: string, graded: Graded) => void;
  prepare: (prompt: string) => void;
};
export function quizKey(code: string) {
  return presentationKey(code.trim().replace(/\r\n?/g, "\n"));
}

// Only keep answer values. Do not import rendered HTML, scores, or identities.
export function cleanQuizRecords(value: unknown): QuizRecords | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return;
  const results: QuizRecords = {};
  for (const [key, data] of Object.entries(value).slice(-12)) {
    if (
      !/^\d{1,6}-[a-z\d]{1,10}$/.test(key) ||
      !data ||
      typeof data !== "object" ||
      Array.isArray(data)
    )
      continue;
    const valid: Graded = {};
    for (const [id, v] of Object.entries(data).slice(0, 50)) {
      if (
        !/^[\p{L}\p{N}_-]{1,80}$/u.test(id) ||
        Object.hasOwn(Object.prototype, id) ||
        id === "prototype"
      )
        continue;
      if (
        typeof v === "boolean" ||
        (typeof v === "string" && v.length <= 3000) ||
        (Array.isArray(v) &&
          v.length > 0 &&
          v.length <= 8 &&
          v.every((n) => Number.isInteger(n) && n >= 0 && n <= 7))
      )
        valid[id] = v;
    }
    if (Object.keys(valid).length) results[key] = valid;
  }
  if (Object.keys(results).length && JSON.stringify(results).length <= 180000)
    return results;
}
export function validGrades(quiz: Quiz | null, value?: Graded) {
  const result: Graded = {};
  if (!quiz || !value) return result;
  for (const q of quiz.questions) {
    const v = value[q.id];
    if (
      (q.type === "flashcard" && typeof v === "boolean") ||
      (q.type === "cloze" &&
        typeof v === "string" &&
        v.trim() &&
        v.length <= 3000) ||
      ("options" in q &&
        Array.isArray(v) &&
        v.length > 0 &&
        (q.type !== "single" || v.length === 1) &&
        new Set(v).size === v.length &&
        v.every((n) => Number.isInteger(n) && n >= 0 && n < q.options.length))
    )
      result[q.id] = v;
  }
  return result;
}
export function applyGradeRecord(
  records: QuizRecords | undefined,
  key: string,
  graded: Graded,
): QuizRecords | undefined {
  const updated = { ...records };
  delete updated[key];
  if (Object.keys(graded).length) updated[key] = graded;
  return cleanQuizRecords(updated);
}
export function quizTotals(quiz: Quiz, grades?: Graded) {
  const valid = validGrades(quiz, grades);
  const answered = quiz.questions.filter((q) => Object.hasOwn(valid, q.id));
  const mistakes = answered.filter((q) => !gradeQuestion(q, valid[q.id]));
  return {
    answered: answered.length,
    correct: answered.length - mistakes.length,
    total: quiz.questions.length,
    mistakes,
  };
}
export function drillPrompt(quiz: Quiz, graded: Graded) {
  const missed = quizTotals(quiz, graded).mistakes;
  if (!missed.length) return "";
  const examples = missed
    .slice(0, 6)
    .map((q, i) => String(i + 1) + "、" + q.question.slice(0, 260))
    .join("\n");
  return (
    "请针对以下复习中没掌握的考点，再设计 " +
    Math.min(6, Math.max(3, missed.length)) +
    " 道互动自测（quiz）。换数据和表述，不要照搬原题。先让我作答，解析说明最容易混淆的地方。\n" +
    examples
  );
}
