import { fireEvent, render, screen, within } from "@testing-library/react";
import QuizCard from "../app/components/quiz-card";
import {
  gradeQuestion,
  parseQuiz,
  quizStudyNotes,
  wrongAnswerDeck,
} from "../app/utils/quiz";
import { studyPrompt } from "../app/utils/study-prompt";

const questions = [
  {
    id: "card",
    type: "flashcard",
    question: "电阻单位？",
    answer: "欧姆",
    mnemonic: "欧姆记作 Ω",
    explanation: "单位符号与物理量要对应。",
  },
  {
    id: "case",
    type: "single",
    question: "本例给出的位移单位？",
    options: ["毫米", "秒"],
    answer: [0],
    explanation: "位移属于长度。",
  },
  {
    id: "blank",
    type: "cloze",
    question: "毫安符号为____。",
    answer: "mA",
    aliases: ["毫安"],
    explanation: "前缀 m 表示千分之一。",
  },
];
const code = JSON.stringify({ title: "实验自测", questions });

test("material prompt uses the existing quiz protocol for three interactive question types", () => {
  const prompt = studyPrompt("讲义.pptx");
  for (const s of [
    "讲义.pptx",
    "quiz",
    "flashcard",
    "single",
    "cloze",
    "explanation",
  ])
    expect(prompt).toContain(s);
});
test("flashcard scoring requires recall and cloze matching respects unit case, aliases and character width", () => {
  const quiz = parseQuiz(code);
  expect(gradeQuestion(quiz.questions[0], false)).toBe(false);
  expect(gradeQuestion(quiz.questions[0], true)).toBe(true);
  for (const text of ["mA", "  ｍＡ ", "毫安"])
    expect(gradeQuestion(quiz.questions[2], text)).toBe(true);
  expect(gradeQuestion(quiz.questions[2], "MA")).toBe(false);
  expect(
    wrongAnswerDeck(quiz, { card: false, blank: "MA" }).cards,
  ).toHaveLength(2);
});
test.each([
  { type: "flashcard", question: "正面", answer: [] },
  { type: "cloze", question: "没有空格", answer: "字" },
  { type: "cloze", question: "用____填空", answer: "字", aliases: [52] },
])("rejects invalid recall card %#", (q) =>
  expect(() => parseQuiz(JSON.stringify({ questions: [q] }))).toThrow(),
);
test("invalid blocks retain their original readable Markdown code view", () => {
  render(
    <QuizCard
      code="{invalid"
      fallback={
        <pre>
          <code>{"{invalid"}</code>
        </pre>
      }
    />,
  );
  expect(screen.getByText("{invalid")).toBeVisible();
  expect(screen.queryByRole("alert")).toBeNull();
});
test("recall, case choice, cloze, wrong-only practice and full reset stay on one local deck", () => {
  render(<QuizCard code={code} />);
  const quiz = screen.getByRole("region", { name: "实验自测" });
  expect(within(quiz).queryByText("欧姆记作 Ω", { exact: false })).toBeNull();
  const button = (name: string) => within(quiz).getByRole("button", { name });
  fireEvent.click(button("翻看答案"));
  expect(within(quiz).getByText(/欧姆记作 Ω/)).toBeVisible();
  fireEvent.click(button("记住了"));
  fireEvent.click(within(quiz).getByRole("radio", { name: "B. 秒" }));
  expect(
    within(quiz).getByRole("radio", { name: "A. 毫米" }).closest("label"),
  ).toHaveAttribute("data-answer", "correct");
  fireEvent.change(within(quiz).getByLabelText("第 3 题填空答案"), {
    target: { value: "mA" },
  });
  fireEvent.click(button("核对答案"));
  expect(within(quiz).getByText("已做 3/3 · 正确率 67%")).toBeVisible();
  fireEvent.click(button("仅看错题"));
  expect(within(quiz).getAllByRole("group")).toHaveLength(1);
  fireEvent.click(button("重新练习"));
  fireEvent.click(within(quiz).getByRole("radio", { name: "A. 毫米" }));
  expect(within(quiz).getByText("已做 3/3 · 正确率 100%")).toBeVisible();
  fireEvent.click(button("查看全部题目"));
  fireEvent.click(button("重新练习"));
  expect(within(quiz).getByText("已做 0/3 · 正确率 —")).toBeVisible();
  expect(button("仅看错题")).toBeDisabled();
});
test("the full study manuscript includes every question, option, answer, mnemonic and explanation regardless of score", () => {
  const result = quizStudyNotes(parseQuiz(code));
  for (const question of questions) {
    expect(result).toContain(question.question);
    expect(result).toContain(question.explanation);
  }
  for (const term of [
    "记忆口诀：欧姆记作 Ω",
    "正确答案：欧姆",
    "正确答案：A. 毫米",
    "B. 秒",
    "正确答案：mA",
    "第 3 题",
  ])
    expect(result).toContain(term);
});
