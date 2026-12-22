import { STUDY_TOOLS } from "../app/config/quick-tools";
import { commandMatches } from "../app/utils/command-search";
import { findVisibleRanges, matchingAttachment } from "../app/utils/text-hit";

const exercises = STUDY_TOOLS.map(([topic, title, keywords]) => ({
  topic,
  title,
  keywords,
}));
test("all direct studio exercise names map to unique topics", () => {
  expect(new Set(STUDY_TOOLS.map(([key]) => key)).size).toBe(
    STUDY_TOOLS.length,
  );
  for (const item of exercises) {
    expect(item.topic).toMatch(/^(chem|power|pharm|clinic|space)\/[a-z]+$/);
    expect(commandMatches(exercises, item.title)[0]).toEqual(item);
  }
});
test.each([
  [" MWＯRKS ", "power/syslab"],
  ["化工 压降", "chem/pipe"],
  ["药时曲线", "pharm/curve"],
  ["数电 计数", "power/counter"],
  ["教室 声学", "space/sound"],
])("matches subject and software words for %s", (query, topic) => {
  expect(commandMatches(exercises, query)[0]?.topic).toBe(topic);
});
test("full names and abbreviations take priority over a generic match", () => {
  const entries = [
    { title: "打开学习成果", keywords: "做PPT PPT 报告" },
    { title: "做 PPT", keywords: "生成幻灯片" },
    { title: "演示稿", keywords: "制作PPT" },
  ];
  expect(commandMatches(entries, "做ＰＰＴ")[0].title).toBe("做 PPT");
  expect(commandMatches(entries, "不存在的练习")).toEqual([]);
  expect(commandMatches(entries, "")).toEqual(entries);
});
test("matching an attachment body skips the plain question and unrelated files", () => {
  const raw =
    "先读第一个文档\n\n[附件：第一份.txt]\n\x60\x60\x60text\n空白\n\x60\x60\x60\n\n[附件：第二份.txt]\n\x60\x60\x60text\n第143行，桃花渡口\n\x60\x60\x60";
  expect(matchingAttachment(raw, "桃花渡口")).toBe(1);
  expect(matchingAttachment(raw, "空白")).toBe(0);
  expect(matchingAttachment(raw, "第一份")).toBeUndefined();
  expect(matchingAttachment(raw, "文档")).toBeUndefined();
  expect(matchingAttachment(raw, "未找到")).toBeUndefined();
});
test("matching visible text avoids hidden content or modifying a reader's text selection", () => {
  const root = document.createElement("div");
  root.innerHTML =
    "<button>公式</button><i hidden>公式</i><p>第一行 公式 ABC [x+y] 和 公式</p>";
  document.body.appendChild(root);
  const selection = window.getSelection()!;
  const r = document.createRange();
  r.selectNodeContents(root.querySelector("p")!);
  selection.removeAllRanges();
  selection.addRange(r);
  const original = selection.toString(),
    markup = root.innerHTML;
  expect(
    findVisibleRanges(root, "公式 [x+y] abc").map((hit) => hit.toString()),
  ).toEqual(["公式", "ABC", "[x+y]", "公式"]);
  expect(findVisibleRanges(root, " ")).toEqual([]);
  expect(selection.toString()).toBe(original);
  expect(root.innerHTML).toBe(markup);
  selection.removeAllRanges();
  root.remove();
});
