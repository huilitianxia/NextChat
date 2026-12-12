// Run via smoke-document-revision.cjs <standalone/server.js> <output-directory> --student-tools
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const XLSX = require("xlsx");
const JSZip = require("jszip");

const quiz = {
  title: "期末自测",
  questions: [
    {
      id: "a",
      type: "flashcard",
      question: "电阻的单位？",
      answer: "欧姆",
      mnemonic: "欧姆记作 Ω",
      explanation: "符号为 Ω。",
    },
    {
      id: "b",
      type: "single",
      question: "位移传感器读数单位？",
      options: ["毫米", "秒"],
      answer: [0],
      explanation: "长度用毫米表示。",
    },
    {
      id: "c",
      type: "cloze",
      question: "电流单位是____。",
      answer: "安培",
      explanation: "国际单位制使用安培。",
    },
  ],
};
const fence = (language, content) =>
  String.fromCharCode(96).repeat(3) +
  language +
  "\n" +
  content +
  "\n" +
  String.fromCharCode(96).repeat(3);
const report = [
  "## 电路实验记录",
  "本实验用电压表和电流表测量定值电阻。在同一工作点读取电压和电流，按 $R=\\frac{U}{I}$ 计算阻值。两次测量的不确定度彼此独立时，电阻的相对标准不确定度为",
  "$$\\frac{u_R}{R}=\\sqrt{(u_U/U)^2+(u_I/I)^2}$$",
  "| 实验量 | 单位 |\n| --- | --- |\n| 电流 | 安培 |\n| 电阻 | 欧姆 |",
  fence(
    "python",
    "def resistance(voltage, current):\n    return voltage / current",
  ),
  "以伏特和安培代入，输出单位为欧姆。应在电流读数稳定且大于仪表分辨率时记录数据。",
].join("\n\n");
const reply = [
  report,
  fence("mermaid", "flowchart LR\n  A[采样] --> B[换算] --> C[误差分析]"),
  fence("mermaid", "flowchart TD\nA[未闭合"),
  fence("quiz", JSON.stringify(quiz)),
  fence("quiz", "{invalidStudyJSON}"),
].join("\n\n");

async function exercise({
  page,
  composer,
  button,
  download,
  file,
  visibleControlsFit,
}) {
  const errors = [];
  const diagnostics = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") diagnostics.push(msg.text().slice(0, 400));
  });
  page.on("requestfailed", (req) =>
    diagnostics.push(req.url().split("?")[0] + " " + req.failure()?.errorText),
  );
  page.on("pageerror", (e) => errors.push(e.message));
  await composer.fill("生成一份电路实验记录并附自测");
  await button("发送消息").click();
  const frame = page.frameLocator('iframe[title="Mermaid 图表预览"]').first();
  try {
    await frame.locator("#artifact-root svg").waitFor({ timeout: 30000 });
  } catch (error) {
    console.error(
      "Diagram diagnostics",
      await page.getByRole("alert").allTextContents(),
      errors,
      diagnostics,
      (await page.locator("body").innerText()).slice(-2200),
      page.frames().map((f) => f.url()),
    );
    await page.screenshot({ path: file("diagram-diagnostics.png") });
    throw error;
  }
  await page
    .getByRole("alert")
    .filter({ hasText: "Mermaid 语法有误" })
    .waitFor();
  await page.locator("pre code").filter({ hasText: "A[未闭合" }).waitFor();
  const diagram = page
    .locator('iframe[title="Mermaid 图表预览"]')
    .locator("xpath=ancestor::section[1]");
  await visibleControlsFit(diagram);
  await diagram.getByRole("button", { name: "放大细节" }).click();
  assert(
    (await frame
      .locator("#artifact-root svg")
      .evaluate((el) => el.clientWidth)) > 100,
  );
  await diagram.getByRole("button", { name: "恢复原寸" }).click();
  const svg = await download(
    page,
    diagram.getByRole("button", { name: "保存 SVG" }),
    "流程图.svg",
  );
  assert(svg.toString().includes("误差分析"));
  assert(!svg.toString().includes("<foreignObject"));
  await diagram.getByLabel("微信下载帮助").getByText("再次保存文件").waitFor();
  const png = await download(
    page,
    diagram.getByRole("button", { name: "保存 PNG" }),
    "流程图.png",
  );
  const raster = await page.evaluate(async (data) => {
    const image = new Image();
    image.src = "data:image/png;base64," + data;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(image, 0, 0);
    const pix = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let ink = 0;
    for (let i = 0; i < pix.length; i += 4)
      if (pix[i] < 185 && pix[i + 3] === 255) ink++;
    return {
      width: image.width,
      height: image.height,
      corner: [...pix.slice(0, 4)],
      ink,
    };
  }, png.toString("base64"));
  assert.deepEqual(raster.corner, [255, 255, 255, 255]);
  assert(
    raster.width > 400 && raster.ink > 100,
    "HD diagram should contain visible labels and arrows",
  );
  const table = page
    .locator("div")
    .filter({ has: page.locator("table th", { hasText: "实验量" }) })
    .filter({ has: button("复制表格") })
    .last();
  await visibleControlsFit(table);
  await button("复制表格").click();
  await page.getByText("已复制表格", { exact: true }).waitFor();
  const clipboard = await page.evaluate(async () => {
    const [item] = await navigator.clipboard.read();
    return {
      html: await (await item.getType("text/html")).text(),
      tsv: await (await item.getType("text/plain")).text(),
    };
  });
  assert(
    clipboard.html.includes("<table") && clipboard.html.includes("实验量"),
  );
  assert(clipboard.tsv.includes("电阻\t欧姆"));
  const excel = await download(
    page,
    table.getByRole("button", { name: "导出 Excel (.xlsx)", exact: true }),
    "实验对比表.xlsx",
  );
  await table.getByLabel("微信下载帮助").getByText("再次保存文件").waitFor();
  const workbook = XLSX.read(excel, { type: "buffer", cellStyles: true });
  assert.equal(workbook.SheetNames.length, 1);
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  assert.deepEqual(XLSX.utils.sheet_to_json(sheet, { header: 1 }), [
    ["实验量", "单位"],
    ["电流", "安培"],
    ["电阻", "欧姆"],
  ]);
  assert(sheet["!cols"][0].wch > 8);
  const card = page.getByRole("region", { name: "期末自测" });
  await visibleControlsFit(card);
  await card.getByRole("button", { name: "翻看答案" }).click();
  await card.getByRole("button", { name: "记住了" }).click();
  await card.getByRole("radio", { name: /秒/ }).check();
  await card.getByLabel("第 3 题填空答案").fill("安培");
  await card.getByRole("button", { name: "核对答案" }).click();
  await card.getByText(/已做 3\/3 · 正确率 67%/).waitFor();
  await card.getByRole("button", { name: "仅看错题" }).click();
  assert.equal(await card.locator("fieldset").count(), 1);
  await card.getByRole("button", { name: "重新练习" }).click();
  await page
    .locator("pre code")
    .filter({ hasText: "invalidStudyJSON" })
    .waitFor();
  const review = await download(
    page,
    card.getByRole("button", { name: "导出 Word 复习稿" }),
    "期末自测-复习稿.docx",
  );
  const reviewXml = await (await JSZip.loadAsync(review))
    .file("word/document.xml")
    .async("string");
  for (const text of ["欧姆", "毫米", "安培", "长度用毫米表示"])
    assert(reviewXml.includes(text), text);
  const doc = await download(
    page,
    button("导出本条回复为 Word"),
    "电路实验笔记.docx",
  );
  const xml = await (await JSZip.loadAsync(doc))
    .file("word/document.xml")
    .async("string");
  for (const text of [
    "电路实验记录",
    "<m:oMath",
    "<m:f>",
    "<m:rad>",
    "<w:tbl>",
    "resistance",
  ])
    assert(xml.includes(text), text);
  assert(!xml.includes("\\frac") && !xml.includes("\\sqrt"));
  await composer.fill("输出一份独立实验报告供下载，保留示例代码。");
  await button("发送消息").click();
  const standalone = await download(
    page,
    button("下载 Word (.docx)"),
    "实验报告.docx",
  );
  const standaloneXml = await (await JSZip.loadAsync(standalone))
    .file("word/document.xml")
    .async("string");
  for (const token of [
    "电路实验记录",
    "<m:oMath",
    "<m:f>",
    "<m:rad>",
    "<w:tbl>",
    "resistance",
  ])
    assert(standaloneXml.includes(token), token);
  assert(
    !standaloneXml.includes("\\frac") && !standaloneXml.includes("\\sqrt"),
  );
  await button("导出 PDF (.pdf)").waitFor();
  assert.deepEqual(errors, []);
  await card.scrollIntoViewIfNeeded();
  await page.screenshot({ path: file("375px-自测.png") });
  await fs.writeFile(
    file("学生工具验收.json"),
    JSON.stringify(
      {
        viewport: 375,
        userAgent: await page.evaluate(() => navigator.userAgent),
        raster,
        tableRows: 3,
        quizAnswered: 3,
        quizCorrect: 2,
        wordBytes: doc.length,
        reviewBytes: review.length,
        xlsxBytes: excel.length,
        pageErrors: errors,
      },
      null,
      2,
    ),
  );
  console.log(
    "PASS 375px WeChat controls; diagram render, fallback, PNG and SVG; HTML/TSV clipboard and Excel; all three quiz interactions; actual Word report and study notes",
  );
}
function forRequest(body) {
  const last = (body.messages || body.input || [])
    .filter((m) => m.role === "user")
    .at(-1);
  return JSON.stringify(last || "").includes("独立实验报告") ? report : reply;
}
module.exports = { forRequest, exercise };
