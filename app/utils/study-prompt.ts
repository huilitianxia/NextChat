// Shared by the welcome preset and the attachment action. Generation uses the
// normal chat request, including its document scope and session budget.
export function studyPrompt(filename?: string) {
  return [
    filename
      ? "请根据本次所选《" + filename + "》的内容生成考点自测。"
      : "请根据我接下来上传的 PPT、PDF 或 Word 课件生成考点自测。",
    "先列出 3 个复习重点，再按材料设计 6 道题，混合翻卡、单选（可用教学病例）和挖空题。解析用一句话解释原因，有页码就标明。材料不足时说明缺少的依据。",
    '请仅用一个标为 quiz 的代码块装题，内容是 JSON 对象 {"title":"考点自测","questions":[...]}。每题有唯一 id、type、question、answer、explanation。',
    "flashcard 的 answer 是文字，可附 mnemonic 记忆口诀。single 带 2–8 个 options，answer 是从 0 开始的正确索引数组。cloze 的 question 用 ____ 标一个空，answer 是标准文字答案，aliases 可列等价写法。",
  ].join("\n");
}

export function interactiveQuizGuide(input: string) {
  const query = input.split(/^(?:\[附件：|> )/m, 1)[0].slice(0, 2200);
  if (
    !/(?:互动自测|考点自测|做成翻卡|[出做]一(?:套|组).{0,12}题|考考我|出[一二三四五六七八九十\d]+道.{0,8}题)/.test(
      query,
    ) ||
    query.includes("flashcard") ||
    /(?:不用|不要|无需).{0,8}(?:自测|出题|题目|互动)/.test(query)
  )
    return "";
  return (
    "用户需要互动刷题时，遵循他明确要求的题数、语言和范围。" +
    studyPrompt().split("\n").slice(-2).join("\n")
  );
}
