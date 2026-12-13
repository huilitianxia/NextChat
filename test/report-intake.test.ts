import {
  readExportReport,
  prepareReportBody,
  needsReportRetry,
} from "../app/utils/report-protocol";
import { fileRequest, fileGuidance } from "../app/utils/file-request";
import { reportImageScope } from "../app/utils/report-uploads";
import { renderedReportFigures } from "../app/utils/report-figures";
import { baseDraft, documentName } from "../app/utils/report-draft";
import { pictureIssue } from "../app/utils/report-files";
import { reportModel } from "../app/utils/report-model";
import { reportSlides } from "../app/utils/report-deck";
import { fromReply, deckOutline } from "../app/utils/slides";
import { reportFromDeck } from "../app/utils/deck-schema";

const ids = Array.from({ length: 5 }, (_, i) => "upload://img_" + (i + 6));
const request =
  "期末作业，使用已有模型，分析增益变化规律，个人分析与图片共同呈现";
const historical = [
  "我无法在当前对话中直接附上 `.docx` 文件。下面是**可直接复制到 Word 的报告正文**。",
  "---",
  "# MWorks 二阶系统增益 \\(K_A\\) 对阶跃响应的影响",
  "## 一、实验目的",
  "仅改变增益，比较响应曲线。",
  "## 二、仿真截图",
  ...ids.flatMap((_, i) => [
    "**【在此插入第 " + (i + 1) + " 张截图】**",
    "**图 " + (i + 1) + "　对应响应**",
    "比较峰值时间。",
  ]),
  "## 三、实验结论",
  "截图没有标出游标读数，表中为理论参考值。",
  "---",
  "**表 1 计算复核（可不放入 Word）：** 以下代码只用于计算。",
  "```python\nimport scipy\n```",
].join("\n\n");
const clean = (body: string, ask = "生成报告", urls = ids) =>
  prepareReportBody(
    { body, note: "", title: "实验", complete: true },
    ask,
    urls,
    renderedReportFigures,
  );

test.each([
  request,
  "生成个pdf报告",
  "把上一条的五张截图做成PDF实验报告",
  "请输出 Word、PDF、Excel 和 PPT",
])("rescues an authentic untagged reply to %s", (ask) => {
  const report = readExportReport(historical, ask)!;
  expect(report?.note).toBe("");
  expect(documentName(report.title)).toBe(
    "MWorks 二阶系统增益 KA 对阶跃响应的影响",
  );
  const { body, problem } = clean(report.body, ask);
  expect(problem).toBe("");
  expect(renderedReportFigures(body)).toEqual(ids);
  expect(body).not.toMatch(
    /插入第|计算复核|另存为|无法在|附上|import scipy|\*\*!\[/,
  );
  expect(body).toContain("表中为理论参考值");
  expect(
    fromReply(body)
      .slides.filter((s) => s.image)
      .map((s) => s.image),
  ).toEqual(ids);
});
test("only a refusal without substantive content offers a retry", () => {
  expect(
    needsReportRetry(
      "抱歉，我无法在当前对话直接附上 .docx 文件。",
      "给我一份 Word",
    ),
  ).toBe(true);
  expect(needsReportRetry(historical, request)).toBe(false);
  expect(readExportReport("你要几份？", "请做一份 Word")).toBeUndefined();
  expect(
    readExportReport("```markdown\n# 放大实验\n\n图一\n```", "生成 PDF 文件")
      ?.title,
  ).toBe("放大实验");
});
test("multi-format guidance uses one source and does not promote a lecture attachment", () => {
  const user = "生成报告和 Word、PDF、Excel、PPT 四种成品文件";
  expect(fileRequest(user)).toMatchObject({
    formats: ["docx", "pdf", "xlsx", "pptx"],
    wanted: true,
    mixed: true,
  });
  expect(fileGuidance(user)).toMatch(/只输出一个 export_doc/);
  expect(fileRequest("根据上传的 PDF 生成一份 PPT")).toMatchObject({
    mixed: false,
    formats: ["pptx"],
  });
  expect(
    fileRequest("请制作答辩 PPT\n[附件：x.txt]\n导出 PDF 文件"),
  ).toMatchObject({ mixed: false, formats: ["pptx"] });
  expect(fileRequest("如何生成 Excel 表格？").wanted).toBe(false);
  expect(fileGuidance("期末数据分析为什么错了？")).toBe("");
});
test("without image nodes, complete unique captions place figures in context and exclusions are respected", () => {
  const captions = ids
    .map((_, i) => "**图 " + (i + 1) + "　测试**\n\n说明")
    .join("\n\n");
  const result = clean(captions, "不要图片占位符");
  expect(result.body).not.toContain("## 附图");
  expect(renderedReportFigures(result.body)).toEqual(ids);
  expect(clean(captions + "\n\n图 2 重复").body).toContain("## 附图");
  expect(clean("说明", "不需要图片").body).toBe("说明");
  expect(clean("说明", "只用第一张图").body).not.toContain("img_7");
});
test("ordered report pictures survive translation to a deck and back, even on the same line", async () => {
  const list = fromReply(
    "看图 **![甲](upload://img_6)** 和 ![乙](upload://img_7)\n\n```text\n![样本](upload://img_8)\n```",
  );
  expect(list.slides.flatMap((s) => s.image ?? [])).toEqual(ids.slice(0, 2));
  const report = readExportReport(historical, request)!;
  const model = await reportModel(baseDraft(report, clean(report.body).body));
  const deck = await reportSlides(model);
  expect(renderedReportFigures(reportFromDeck(deck))).toEqual(ids);
  expect(deckOutline(deck)).not.toContain("复核");
});
const photos = {
  id: "photos",
  role: "user" as const,
  uploadImageIds: [6, 7],
  content: ["AA", "BB"].map((token) => ({
    type: "image_url" as const,
    image_url: { url: "data:image/png;base64," + token + "==" },
  })),
};
const question = { id: "u", role: "user" as const, content: "生成个pdf报告" };
const answer = {
  id: "b",
  role: "assistant" as const,
  content: "报告",
  reportUploadIds: [6, 7],
};
test("implicit short follow-ups take only the most recent uploaded batch", () => {
  const first = { ...photos, id: "old", uploadImageIds: [1, 2] };
  const batch = reportImageScope(
    [first, photos, question, { ...answer, reportUploadIds: [1, 2, 6, 7] }],
    "b",
    "u",
    question.content,
    "结果",
  );
  expect(batch.ids).toEqual(ids.slice(0, 2));
  expect(batch.inherited).toBe(true);
  const restricted = reportImageScope(
    [first, photos, { ...answer, reportUploadIds: [1, 2, 6, 7] }],
    "b",
    "photos",
    "这次的图片生成报告",
    "结果",
  );
  expect([...restricted.images.keys()]).toEqual(ids.slice(0, 2));
});
test("unrelated and missing older images are never recovered from invisible turns", () => {
  const middle = { ...question, id: "other", content: "换一个主题" };
  expect(
    reportImageScope(
      [photos, middle, question, answer],
      "b",
      "u",
      question.content,
      "结果",
    ).ids,
  ).toEqual([]);
  expect(
    reportImageScope(
      [photos, { ...question, content: "报告\n[附件：文件.txt]" }, answer],
      "b",
      "u",
      question.content,
      "结论",
    ).ids,
  ).toEqual([]);
  const cut = reportImageScope(
    [photos, question, { ...answer, reportUploadIds: [6] }],
    "b",
    "u",
    question.content,
    "结果",
  );
  expect(cut.images.has(ids[1])).toBe(false);
  const report = { body: "内容", title: "旧图" };
  expect(
    pictureIssue(
      baseDraft(report, clean("内容", "报告", cut.ids).body),
      cut.images,
    ),
  ).toContain("未关联");
});
test("a source PDF is not a second requested deliverable", () => {
  expect(fileRequest("把 PDF 转成 PPT")).toMatchObject({
    wanted: true,
    formats: ["pptx"],
    mixed: false,
  });
  expect(fileRequest("请来个 PDF 和 PPT").mixed).toBe(true);
});
