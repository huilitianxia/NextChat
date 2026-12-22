import {
  readExportReport,
  needsReportRetry,
  prepareReportBody as prepare,
  REPORT_PROMPT,
} from "../app/utils/report-protocol";
import { renderedReportFigures } from "../app/utils/report-figures";
test("a question about a lab report stays a normal answer, while requested files still have a preview", () => {
  const text = "## 实验报告怎么复习？\n\n先说清楚目的，再整理原始读数。";
  expect(readExportReport(text, "实验报告 · 期末复习")).toBeUndefined();
  expect(
    readExportReport("# 如何写实验报告\n\n先准备材料。", "给我学习建议"),
  ).toBeUndefined();
  expect(
    readExportReport("# 课程报告写作技巧\n\n先写大纲。", "谈谈课程报告"),
  ).toBeUndefined();
  expect(readExportReport(text, "请生成 Word 文件")?.complete).toBe(true);
  expect(
    readExportReport("# 电路实验报告\n\n参数表", "课堂笔记")?.complete,
  ).toBe(true);
});
const prepareReportBody = (
  report: Parameters<typeof prepare>[0],
  request: string,
  ids: string[],
) => prepare(report, request, ids, renderedReportFigures);

const fence = String.fromCharCode(96).repeat(3);
const wrap = (body: string) =>
  '简短说明\n<export_doc title="参数实验报告">\n' +
  body +
  "\n</export_doc>\n下载说明";
const report = (body: string) => readExportReport(wrap(body))!;
const images = ["upload://img_3", "upload://img_4"];

test.each(["quiz", "mermaid"])(
  "an untagged study answer keeps its interactive %s block",
  (kind) => {
    const interactive = fence + kind + "\nexample\n" + fence;
    const answer = "## 电路实验记录\n时间常数\n" + interactive;
    expect(readExportReport(answer, "生成实验记录并附自测")).toBeUndefined();
    const marked = readExportReport(wrap("时间常数") + "\n" + interactive);
    expect(marked?.body).toBe("时间常数");
    expect(marked?.note).toContain(interactive);
  },
);

test("raw observations, quoted titles and separator-like tokens inside a data block remain intact", () => {
  const data = fence + "csv\n增益,峰值\n2,1.43\n" + fence;
  expect(prepareReportBody(report(data), "生成报告", []).body).toBe(data);
  expect(
    readExportReport('<export_doc title="Euler\'s report">\nOK\n</export_doc>')
      ?.title,
  ).toBe("Euler's report");
  expect(readExportReport("<export_doc>\n正文\n</export_doc>")?.complete).toBe(
    true,
  );
});

test("fenced display equations survive the removal of unrequested verification code", () => {
  const math = String.raw`\frac{K}{1+s}`;
  const r = prepareReportBody(
    report([fence + "latex", math, fence].join("\n")),
    "生成报告",
    [],
  );
  expect(r.body).toBe(["$$", math, "$$"].join("\n"));
});

test("an unsupported-file reply gets a retry action, an actual unwrapped report can be exported", () => {
  expect(
    needsReportRetry("我无法直接生成 Word 文件。", "请输出 Word 报告"),
  ).toBe(true);
  expect(needsReportRetry("我无法识别图中的数值。", "请生成报告")).toBe(false);
  expect(
    readExportReport("# 增益实验报告\n\n参数表", "请比较这几张图")?.body,
  ).toBe("参数表");
  expect(
    readExportReport("# 二阶响应对比\n\n参数表", "生成 Word 报告")?.title,
  ).toBe("二阶响应对比");
});

test("the model contract advertises real file capabilities and defines the upload protocol", () => {
  for (const entry of [
    "Word",
    "PDF",
    "<export_doc",
    "upload://img_N",
    "不要声称无法生成",
    "复核脚本",
  ])
    expect(REPORT_PROMPT).toContain(entry);
});
test("separates delivery prose from the report, with a closed envelope required for export", () => {
  const result = report("结果正文");
  expect(result).toEqual({
    title: "参数实验报告",
    body: "结果正文",
    note: "简短说明\n下载说明",
    complete: true,
  });
  expect(
    readExportReport('<export_doc title="实验">\n尚未结束')?.complete,
  ).toBe(false);
  expect(readExportReport(wrap("结果") + "\n" + wrap("另一个"))?.complete).toBe(
    false,
  );
});
test("ignores examples inside code fences, permits an actual wrapped deliverable and preserves closing markers inside examples", () => {
  const sample = fence + "xml\n" + wrap("示例") + "\n" + fence;
  expect(readExportReport(sample)).toBeUndefined();
  expect(
    readExportReport(
      fence +
        'markdown\n<export_doc title="实验报告">\n结果\n</export_doc>\n' +
        fence,
      "生成报告",
    )?.body,
  ).toBe("结果");
  expect(
    report(fence + "xml\n</export_doc>\n" + fence + "\n结论").body,
  ).toContain("结论");
});
test("removes a verification section without touching formulas, table values, technical limitations or figure captions", () => {
  const body = [
    "好的，下面是实验报告：",
    "行内 \\(K_A=4\\)",
    "|量|值|",
    "|---|---|",
    "|增益|4|",
    "表1计算复核",
    fence + "python",
    "print(4)",
    fence,
    "截图无法读出精确的峰值时间。",
    "免责声明：本报告仅供参考。",
  ].join("\n");
  const result = prepareReportBody(report(body), "生成报告", []).body;
  expect(result).not.toMatch(/复核|print|python|好的|免责声明/);
  expect(result).toContain("截图无法读出精确的峰值时间。");
  expect(result).toContain("|增益|4|");
});
test("explicitly requested source code survives intact, an ordinary fenced conversation stays ordinary", () => {
  const code = fence + "python\nprint(4)\n" + fence;
  expect(prepareReportBody(report(code), "附上 Python 代码", []).body).toBe(
    code,
  );
  expect(readExportReport("普通回复\n" + code)).toBeUndefined();
  expect(readExportReport("# 实验报告\n数据", "生成报告")?.body).toBe("数据");
  expect(
    readExportReport("抱歉，我无法生成文件。", "生成报告"),
  ).toBeUndefined();
});
test("replaces unambiguous placeholders using turn order and preserves image exclusions", () => {
  const fixed = prepareReportBody(
    report("如图所示。\n【在此插入第2张截图】"),
    "所有图片都放入报告",
    images,
  );
  expect(fixed.body).toContain("![图2](upload://img_4)");
  expect(fixed.body).toContain("](upload://img_3)");
  expect(fixed.body.match(/upload:\/\/img_4/g)).toHaveLength(1);
  expect(
    prepareReportBody(report("结论"), "只要第2张图", images).body,
  ).not.toMatch(/img_3/);
  expect(
    prepareReportBody(report("【在此插入第3张截图】"), "", images).problem,
  ).toContain("无法");
});

test("enumerated figures and a request excluding code still retain every omitted screenshot", () => {
  const result = prepareReportBody(
    report("结果"),
    "把第1张和第2张截图都放入报告，不要代码",
    images,
  );
  expect(renderedReportFigures(result.body)).toEqual(images);
});
test("links and code samples cannot count as embedded images; reference-style figures cannot silently disappear from Word", () => {
  const result = prepareReportBody(
    report(
      "见[图](upload://img_3) 和 " +
        String.fromCharCode(96) +
        "![图](upload://img_4)" +
        String.fromCharCode(96),
    ),
    "整合截图",
    images,
  );
  expect(renderedReportFigures(result.body)).toEqual(images);
  expect(
    prepareReportBody(
      report("![图][r]\n\n[r]: upload://img_3"),
      "生成报告",
      images,
    ).problem,
  ).toContain("行内图片");
});
test("explicit local ordinals select the right figure or explain unavailable or conflicting references", () => {
  expect(
    renderedReportFigures(
      prepareReportBody(report("结果"), "只要第二张图", images).body,
    ),
  ).toEqual([images[1]]);
  expect(
    prepareReportBody(report("![错图](upload://img_3)"), "只要第二张图", images)
      .problem,
  ).toContain("不一致");
  expect(
    prepareReportBody(report("结果"), "仅用第3张图", images).problem,
  ).toContain("编号");
  expect(
    prepareReportBody(report("结果"), "仅用第1张图", []).problem,
  ).toContain("编号");
});
