import type { FlashDeck } from "./anki-export";

type QuestionBase = { id: string; question: string; explanation: string };
type Choice = QuestionBase & {
  type: "single" | "multiple";
  options: string[];
  answer: number[];
};
type Flashcard = QuestionBase & {
  type: "flashcard";
  answer: string;
  mnemonic: string;
};
type Cloze = QuestionBase & {
  type: "cloze";
  answer: string;
  aliases: string[];
};
export type QuizQuestion = Choice | Flashcard | Cloze;
export type Quiz = { title: string; questions: QuizQuestion[] };
export type QuizResponse = number[] | string | boolean;

function hasText(value: unknown, max: number): value is string {
  return typeof value === "string" && !!value.trim() && value.length <= max;
}

export function parseQuiz(code: string): Quiz {
  if (code.length > 60000) throw new Error("测验内容过长。");
  const data = JSON.parse(code);
  if (
    !Array.isArray(data?.questions) ||
    !data.questions.length ||
    data.questions.length > 50
  )
    throw new Error("测验需要 1–50 道题。");
  const ids = new Set<string>();
  const questions = data.questions.map(
    (q: any, index: number): QuizQuestion => {
      const invalid = () => new Error("第 " + (index + 1) + " 题格式无效。");
      if (!q || !hasText(q.question, 3000)) throw invalid();
      const id = String(q.id ?? index + 1);
      if (
        !/^[\p{L}\p{N}_-]{1,80}$/u.test(id) ||
        Object.hasOwn(Object.prototype, id) ||
        id === "prototype"
      )
        throw new Error("题目 ID 格式无效。");
      if (ids.has(id)) throw new Error("题目 ID 不能重复。");
      ids.add(id);
      const base = {
        id,
        question: q.question,
        explanation:
          typeof q.explanation === "string" ? q.explanation.slice(0, 6000) : "",
      };
      if (q.type === "flashcard" || q.type === "cloze") {
        if (!hasText(q.answer, 3000)) throw invalid();
        if (q.type === "flashcard") {
          if (q.mnemonic !== undefined && typeof q.mnemonic !== "string")
            throw invalid();
          return {
            ...base,
            type: q.type,
            answer: q.answer,
            mnemonic: q.mnemonic?.slice(0, 1200) ?? "",
          };
        }
        if (!/_{2,}/.test(q.question)) throw invalid();
        const aliases = q.aliases ?? [];
        if (
          !Array.isArray(aliases) ||
          aliases.length > 12 ||
          aliases.some((x) => !hasText(x, 3000))
        )
          throw invalid();
        return { ...base, type: q.type, answer: q.answer, aliases };
      }
      if (
        !["single", "multiple"].includes(q.type) ||
        !Array.isArray(q.options) ||
        q.options.length < 2 ||
        q.options.length > 8 ||
        q.options.some((o: unknown) => !hasText(o, 2000))
      )
        throw invalid();
      const raw = Array.isArray(q.answer) ? q.answer : [q.answer];
      const answer: number[] = raw.map((x: unknown) =>
        typeof x === "string" && /^[A-H]$/i.test(x)
          ? x.toUpperCase().charCodeAt(0) - 65
          : x,
      );
      if (
        !answer.length ||
        answer.some(
          (n) => !Number.isInteger(n) || n < 0 || n >= q.options.length,
        ) ||
        new Set(answer).size !== answer.length ||
        (q.type === "single" && answer.length !== 1)
      )
        throw invalid();
      return {
        ...base,
        type: q.type,
        options: q.options,
        answer: answer.sort((a, b) => a - b),
      };
    },
  );
  return {
    title: hasText(data.title, 150) ? data.title : "随堂测验",
    questions,
  };
}
export function gradeQuestion(q: QuizQuestion, response: QuizResponse) {
  if (q.type === "flashcard") return response === true;
  if (q.type === "cloze") {
    const normalize = (s: string) =>
      s.normalize("NFKC").trim().replace(/\s+/gu, " ");
    return (
      typeof response === "string" &&
      [q.answer, ...q.aliases].some((a) => normalize(a) === normalize(response))
    );
  }
  if (!Array.isArray(response)) return false;
  const values = [...new Set(response)].sort((a, b) => a - b);
  return (
    values.length === q.answer.length &&
    values.every((x, i) => x === q.answer[i])
  );
}

export function answerText(q: QuizQuestion) {
  if (q.type === "flashcard" || q.type === "cloze") return q.answer;
  return q.answer
    .map((n) => String.fromCharCode(65 + n) + ". " + q.options[n])
    .join("、");
}
function studyCard(q: QuizQuestion) {
  const options =
    "options" in q
      ? q.options.map(
          (option, i) => String.fromCharCode(65 + i) + ". " + option,
        )
      : [];
  return {
    front: [q.question, ...options].join("\n"),
    back: [
      "正确答案：" + answerText(q),
      q.explanation && "解析：" + q.explanation,
      q.type === "flashcard" && q.mnemonic && "记忆口诀：" + q.mnemonic,
    ]
      .filter(Boolean)
      .join("\n"),
  };
}
export function wrongAnswerDeck(
  quiz: Quiz,
  graded: Record<string, QuizResponse>,
): FlashDeck {
  return {
    name: quiz.title + " · 错题",
    cards: quiz.questions
      .filter(
        (q) => Object.hasOwn(graded, q.id) && !gradeQuestion(q, graded[q.id]),
      )
      .map(studyCard),
  };
}
export function quizStudyNotes(quiz: Quiz) {
  return quiz.questions
    .map((q, i) => {
      const card = studyCard(q);
      return (
        "## 第 " +
        (i + 1) +
        " 题\n\n" +
        [card.front, card.back]
          .map((s) => s.split("\n").join("\n\n"))
          .join("\n\n")
      );
    })
    .join("\n\n");
}
