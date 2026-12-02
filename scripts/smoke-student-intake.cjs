// Run via smoke-document-revision.cjs <standalone/server.js> <output-directory> --student-intake
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const PptxGenJS = require("pptxgenjs");
const XLSX = require("xlsx");

async function exercise({
  page,
  composer,
  upload,
  button,
  file,
  intakeMessages,
}) {
  async function ask(text) {
    if (text) {
      await button("问这份文档").click();
      await composer.fill(text);
    }
    const ready = page.waitForResponse((r) =>
      /\/(responses|chat\/completions)(?:\?|$)/.test(r.url()),
    );
    const before = intakeMessages.length;
    await button("发送消息").click();
    await (await ready).finished();
    await button("发送消息").waitFor();
    assert.equal(intakeMessages.length, before + 1);
    return intakeMessages.at(-1);
  }
  const ppt = new PptxGenJS();
  for (let n = 1; n <= 26; n++) {
    const slide = ppt.addSlide();
    slide.addText("实验单元-" + n + "#", { x: 1, y: 1, w: 5, h: 1 });
    slide.addTable(
      [
        ["测点", "单位"],
        ["电压-" + n, "伏特"],
      ],
      { x: 1, y: 2, w: 5, h: 2 },
    );
    slide.addNotes("讲授备注-" + n + "#");
  }
  await upload({
    name: "课程演示.pptx",
    mimeType:
      "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    buffer: await ppt.write({ outputType: "nodebuffer" }),
  });
  const range = page.getByRole("dialog", { name: "选择本次发送的内容" });
  await range.getByLabel("起始页码").fill("23");
  await range.getByLabel("结束页码").fill("24");
  await range.screenshot({ path: file("上传-课件选区.png") });
  assert.equal(intakeMessages.length, 0);
  await range.getByRole("button", { name: "按页码范围导入" }).click();
  await button("生成考点自测").click();
  const quizDraft = await composer.inputValue();
  assert(quizDraft.includes("课程演示.pptx") && quizDraft.includes("quiz"));
  for (const type of ["flashcard", "single", "cloze"])
    assert(quizDraft.includes(type));
  assert.equal(
    intakeMessages.length,
    0,
    "Study action must only prepare a draft",
  );
  const slides = (await ask()).at(-1);
  assert.equal(typeof slides, "string");
  assert(
    slides.includes(quizDraft),
    "Submitted revision of the draft lost the quiz protocol",
  );
  assert.deepEqual(slides.match(/实验单元-\d+#/g), [
    "实验单元-23#",
    "实验单元-24#",
  ]);
  assert.deepEqual(slides.match(/讲授备注-\d+#/g), [
    "讲授备注-23#",
    "讲授备注-24#",
  ]);
  assert(slides.includes("测点\t单位") && slides.includes("电压-24\t伏特"));

  const book = XLSX.utils.book_new();
  for (const name of ["电压采样", "沉降观测"]) {
    XLSX.utils.book_append_sheet(
      book,
      XLSX.utils.aoa_to_sheet([
        ["测点编号", "设备工况", "读数", "单位"],
        ...Array.from({ length: 2400 }, (_, i) => [
          name + "-" + (i + 1),
          "重复加载",
          i / 10,
          "单位尾标",
        ]),
      ]),
      name,
    );
  }
  await upload({
    name: "工程数据.xlsx",
    mimeType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: XLSX.write(book, { bookType: "xlsx", type: "buffer" }),
  });
  const pending = page.getByRole("status").filter({ hasText: "已按预算截取" });
  await pending.waitFor();
  const notice = (await pending.innerText()).match(/已按预算截取[^\n]+/)?.[0];
  await pending.screenshot({ path: file("上传-工作表选区.png") });
  const sheets = (await ask("核对当前工作簿的两张表")).at(-1);
  assert.equal(typeof sheets, "string");
  assert.equal(sheets.match(/测点编号\t设备工况\t读数\t单位/g)?.length, 2);
  assert(sheets.includes("电压采样-1\t") && sheets.includes("沉降观测-1\t"));
  assert(
    !sheets.includes("沉降观测-2400\t") && !sheets.includes("电压采样-2400\t"),
  );
  const data = sheets.split("\n").filter((row) => /^第 \d+ 行\t/.test(row));
  assert(data.length > 0 && data.every((row) => row.endsWith("单位尾标")));
  const preview = sheets.match(/\x60{3,}text\n([\s\S]*?)\n\x60{3,}/)?.[1];
  assert(preview && Array.from(preview).length <= 30000);
  const code =
    "# 电气课程实验\n" +
    "# 量纲测量\n".repeat(140) +
    "def calculate(i, r):\n    return i * r\n";
  await upload({
    name: "分析.py",
    mimeType: "application/octet-stream",
    buffer: Buffer.from(code),
  });
  const history = await ask("核对单位换算代码");
  assert(
    history.at(-1).includes("[附件：分析.py]") &&
      history
        .at(-1)
        .includes(String.fromCharCode(96).repeat(3) + "python\n" + code),
  );
  assert(
    history.every((m) => !JSON.stringify(m).includes("工程数据.xlsx")),
    "Oversized stale workbook should be omitted on the next send",
  );
  const report = {
    requests: intakeMessages.length,
    pptx: {
      totalPages: 26,
      sentPages: [23, 24],
      tableCells: true,
      speakerNotes: true,
      studyDraftWithoutAutoSend: true,
    },
    xlsx: {
      sheetCount: 2,
      sourceDataRows: 4800,
      sentDataRows: data.length,
      characters: Array.from(preview).length,
      notice,
    },
    code: { name: "分析.py", language: "python", earlierWorkbookOmitted: true },
  };
  await fs.writeFile(
    file("upload-acceptance.json"),
    JSON.stringify(report, null, 2) + "\n",
    "utf8",
  );
  console.log(
    "PASS real PPTX, multi-sheet XLSX, Python uploads and cross-turn omission",
    JSON.stringify(report),
  );
}

module.exports = { exercise };
