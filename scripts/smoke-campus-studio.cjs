// Run via smoke-document-revision.cjs <standalone server.js> <output> --studio.
// All inputs are fabricated for this test. Only loopback requests are permitted.
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const JSZip = require("jszip");

let recordStart = "",
  sentOriginalRecord = false;
let photos = [];
let verifiedSources = 0;
const media = [],
  chats = [];
const deck = {
  title: "图书馆节能试点",
  slides: [
    {
      title: "图书馆节能试点",
      layout: "title",
      subtitle: "两周课堂模拟数据 · 用电与客流对照",
      notes:
        "选取试点前后各七天作比较。所有数值均为教学模拟，先看日均耗电，再检验客流变化对结论的影响。",
    },
    {
      title: "先统一口径，再看变化",
      layout: "steps",
      bullets: [
        "统一周期：核对开馆天数，两组各取七天",
        "核算用电：分别求出每天的平均耗电量",
        "比较客流：用电量除以同期入馆人次",
        "查找偏差：标出未知因素，如天气和运行时长",
      ],
      notes: "同样长度的两周，并不意味着环境完全相同。",
    },
    {
      title: "用电与客流的变化",
      chart: {
        type: "bar",
        name: "日均用电量 (kWh)",
        labels: ["试点前", "试点后"],
        values: [680, 595],
      },
      layout: "two-column",
      bullets: [
        "试点前",
        "日均 680 kWh，1200 人次",
        "试点后",
        "日均 595 kWh，1250 人次",
      ],
      notes:
        "用电下降了 85 kWh，入馆人次增加了 50。每人次用电量由约 0.567 降到 0.476 kWh，降幅约 16%。",
    },
    {
      title: "核对观测记录",
      layout: "bullets",
      image: "upload://img_1",
      bullets: ["核对记录表", "记录测量边界", "排查遗漏项"],
      notes:
        "这组数据仅供课堂练习。每组记录七天，需要继续核对温度、开馆时长和设备使用情况。",
    },
    {
      title: "什么值得继续验证？",
      layout: "focus",
      bullets: [
        "日均用电下降 12.5%",
        "温度、设备运行时间与考试周客流仍需对照。",
      ],
      notes:
        "按日均用电计算，降幅为 (680 − 595) ÷ 680 = 12.5%。要分辨措施本身的贡献，还需控制运行时长和温度等因素。",
    },
  ],
};
const textReply = [
  "# 时间常数复习笔记",
  "当电阻为 10 kΩ，电容为 10 μF，时间常数为 $\\tau=RC$。",
  "## 实验结论",
  "| 电阻 | 时间常数 |\\n| --- | ---: |\\n| 10 kΩ | 0.1 s |\\n| 20 kΩ | 0.2 s |\\n| 30 kΩ | 0.3 s |".replaceAll(
    "\\n",
    "\n",
  ),
  "- 增大电阻会延长时间常数。",
  "- 在元件偏差范围内比较实测和理论值。",
].join("\n\n");
function reply(body) {
  const user = (body.messages || body.input || [])
    .filter((m) => m.role === "user")
    .at(-1);
  const ppt = /可编辑的 PPT/.test(JSON.stringify(user));
  if (!body.stream)
    return /时间常数|互动自测/.test(JSON.stringify(body))
      ? "RC 电路复习"
      : /实测值和推导值/.test(JSON.stringify(body))
      ? "实习整理"
      : "图书馆节能试点";
  if (JSON.stringify(user).includes("实测值和推导值")) {
    photos = [
      ...JSON.stringify(user).matchAll(/data:image\/(jpeg|png|webp);base64,/gi),
    ].map((m) => m[1]);
    sentOriginalRecord =
      !!recordStart && JSON.stringify(body).includes(recordStart);
  }
  chats.push({
    ppt,
    model: body.model,
    protocol:
      JSON.stringify(body).includes("演示文稿") &&
      JSON.stringify(body).includes("two-column"),
  });
  if (JSON.stringify(user).includes("并带页码说明改变")) {
    if (
      JSON.stringify(body).includes("原始分页标记") &&
      JSON.stringify(user).includes("680")
    )
      verifiedSources++;
    return "第 3 页列出了日均用电从 680 kWh 降至 595 kWh，降幅为 12.5%。第 8 页是否有温度记录？当前材料未见该页，无法核对。";
  }
  if (JSON.stringify(user).includes("单元编号")) {
    if (
      JSON.stringify(user).includes("ZeroDivisionError") &&
      !JSON.stringify(body).includes("should-not-send")
    )
      verifiedSources++;
    return "第 2 个代码单元中的除数是 0，请先确认预期的分母。";
  }
  if (JSON.stringify(user).includes("三道互动自测")) {
    return (
      "同一组单位换个角度想。\n\n```quiz\n" +
      JSON.stringify({
        title: "电路课堂自测",
        questions: [
          {
            id: "q1",
            type: "single",
            question: "电阻的单位是什么？",
            options: ["欧姆", "安培"],
            answer: [0],
            explanation: "欧姆衡量电阻，安培衡量电流。",
          },
          {
            id: "q2",
            type: "flashcard",
            question: "RC 电路的时间常数？",
            answer: "电阻与电容之积。",
            explanation: "使用国际单位制。",
          },
          {
            id: "q3",
            type: "cloze",
            question: "时间常数的国际单位为 ____。",
            answer: "秒",
            explanation: "用秒计。",
          },
        ],
      }) +
      "\n```"
    );
  }
  return ppt
    ? "已整理为五页演示。\n\n```slides\n" + JSON.stringify(deck) + "\n```"
    : textReply;
}
async function image(req, res) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const buffer = Buffer.concat(chunks),
    edit = req.url.endsWith("/edits");
  if (edit) {
    const form = await new Response(buffer, {
      headers: { "Content-Type": req.headers["content-type"] },
    }).formData();
    media.push({
      edit,
      model: form.get("model"),
      mask: form.get("mask")?.size,
      picture: form.get("image")?.size,
    });
  } else {
    const body = JSON.parse(buffer);
    media.push({
      edit,
      size: body.size,
      quality: body.quality,
      n: body.n,
      model: body.model,
    });
  }
  const png = await fs.readFile(
    path.join(
      __dirname,
      "../public/icons",
      edit ? "campus-192.png" : "campus-512.png",
    ),
  );
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify({ data: [{ b64_json: png.toString("base64") }] }));
}
async function sampleRecord(ctx) {
  const source = await ctx.newPage();
  try {
    await source.setViewportSize({ width: 910, height: 660 });
    await source.setContent(`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><style>
    *{box-sizing:border-box}body{margin:0;padding:50px 60px;background:#edf6f4;font:25px/1.55 "Microsoft Yahei",sans-serif;color:#193b41}
    header{display:flex;justify-content:space-between;color:#176c68;font-size:24px}
    h1{font-size:48px;margin:35px 0 24px;letter-spacing:-1px}
    section{padding:12px 34px;background:white;border:1px solid #d1e3df;border-radius:22px}
    div{display:grid;grid-template-columns:2fr 1.2fr 1.2fr;align-items:center;padding:22px 0;border-bottom:1px solid #dce9e7}
    div:last-child{border:0}i{font-style:normal;color:#627e7d}b{font-size:34px}b:last-child{color:#12786d}footer{font-size:22px;color:#53696d;margin-top:26px}
   </style><body><header><span>能源管理实习　/　02</span><span>记录人　示例同学</span></header>
    <h1>图书馆 · 两周观测记录</h1><section><div><i>日均指标</i><i>试点前</i><i>试点后</i></div>
    <div><span>耗电量（kWh）</span><b>680</b><b>595</b></div><div><span>入馆人次</span><b>1,200</b><b>1,250</b></div></section>
    <footer>教学模拟数据　·　每组 7 天，天气和开馆时长待核对</footer></body></html>`);
    return await source.screenshot({ animations: "disabled" });
  } finally {
    await source.close();
  }
}
async function verifyWorkspaceLayout({ page, composer, button, snap }) {
  const viewport = async (width, height) => {
    await page.setViewportSize({ width, height });
    await page.waitForFunction(
      (phone) =>
        Boolean(document.querySelector('[aria-label="打开会话侧边栏"]')) ===
        phone,
      width <= 900,
    );
    await page.evaluate(() => document.fonts.ready);
  };
  await viewport(1366, 768);
  await button("切换模型").waitFor();
  const currentModel = await button("切换模型").getAttribute("title");
  await button("设置与数据").click();
  await page.getByRole("heading", { name: "偏好设置" }).waitFor();
  assert.equal(
    await page.locator("#friend-default-model").innerText(),
    currentModel,
  );
  assert(!(await page.locator("main").innerText()).includes("新会话固定使用"));
  await button("返回对话").click();
  await composer.waitFor();
  const original = await composer.elementHandle();
  const welcome = await page
    .getByRole("region", { name: "专属欢迎卡片" })
    .boundingBox();
  const box = await composer.boundingBox();
  const shortcuts = await page
    .getByRole("region", { name: "学习与创作" })
    .boundingBox();
  assert(
    welcome.y + welcome.height <= box.y && box.y + box.height < shortcuts.y,
    "desktop composer must sit between the greeting and study shortcuts",
  );
  assert.equal(
    await page.getByRole("region", { name: "工作流模板" }).count(),
    0,
  );
  await snap("desktop-start");
  const note = "请核对 **时间常数** 与单位，保留公式 $\\tau=RC$。";
  await composer.fill(note);
  await composer.evaluate((el) => el.setSelectionRange(2, 4));
  for (const [width, height] of [
    [667, 375],
    [320, 568],
    [375, 812],
  ]) {
    await viewport(width, height);
    assert(
      await original.evaluate(
        (el) => el === document.querySelector("#chat-input"),
      ),
    );
    assert.equal(await composer.inputValue(), note);
    assert.deepEqual(
      await composer.evaluate((el) => [el.selectionStart, el.selectionEnd]),
      [2, 4],
    );
    const send = await button("发送消息").boundingBox();
    assert(
      send.y > height * 0.7 && send.y + send.height <= height,
      "mobile send target is in the bottom dock",
    );
    assert.equal(
      await page.locator('[id^="turn-"]').count(),
      0,
      "unsent draft appeared as a message",
    );
  }
  await button("打开会话侧边栏").click();
  const drawer = page.getByRole("dialog", { name: "会话侧边栏" });
  await drawer.waitFor();
  assert((await drawer.boundingBox()).width < 375);
  await drawer.getByRole("button", { name: "学习工具" }).click();
  await page.getByRole("navigation", { name: "学习工具" }).waitFor();
  await page.keyboard.press("Escape");
  await page
    .getByRole("dialog", { name: "学习工具" })
    .waitFor({ state: "hidden" });
  await snap("history-drawer");
  await button("返回当前对话").click();
  await composer.waitFor();
  assert.equal(await composer.inputValue(), note);
  await button("+ 更多工具").click();
  await button("展开输入").click();
  await button("预览排版").click();
  const preview = page.getByRole("region", { name: "草稿预览" });
  await preview.locator(".katex").first().waitFor();
  assert.equal(
    await preview.locator("strong").first().textContent(),
    "时间常数",
  );
  await button("继续编辑").click();
  assert.equal(await page.getByLabel("完整草稿").inputValue(), note);
  await button("完成").click();
  await composer.fill("");
  await snap("mobile-start");
  assert.equal(chats.length, 0, "preview or navigation called a model");
  console.log(
    "PASS centered desktop input, one mounted mobile draft, keyboard selection, drawer and local math preview",
  );
}

async function exercise({
  page,
  ctx,
  composer,
  upload,
  button,
  download,
  file,
  parsePdf,
  enableMobileWeChat,
}) {
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  const snap = async (name) => {
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(250);
    await page.screenshot({
      path: file(name + ".png"),
      animations: "disabled",
      caret: "hide",
    });
    const issues = await page.evaluate(() => {
      const issues = [];
      if (document.documentElement.scrollWidth > innerWidth + 1)
        issues.push("screen");
      for (const el of document.querySelectorAll(
        '[role="dialog"] button,[aria-label="幻灯片预览"] button,[aria-label="回复导出"] button',
      )) {
        const r = el.getBoundingClientRect();
        if (!r.width || r.top > innerHeight || r.bottom < 0) continue;
        if (
          r.left < -1 ||
          r.right > innerWidth + 1 ||
          el.scrollWidth > el.clientWidth + 2
        )
          issues.push(el.innerText.slice(0, 35));
      }
      return issues;
    });
    assert.deepEqual(issues, [], name + " layout: " + JSON.stringify(issues));
  };
  const dialog = page.getByRole("dialog").last();
  const db = (name) => dialog.getByRole("button", { name, exact: true });
  const showDeck = () =>
    page.getByRole("region", { name: "幻灯片预览" }).last();
  const stageButton = (name) =>
    showDeck().getByRole("button", { name, exact: true });
  const newChat = async () => {
    await button("打开会话侧边栏").waitFor();
    await page
      .locator(".window-header")
      .getByRole("button", { name: "新建对话" })
      .click();
    await button("体验示例").waitFor();
  };
  try {
    await verifyWorkspaceLayout({ page, composer, button, snap });
    await page.setViewportSize({ width: 375, height: 812 });
    await button("体验示例").click();
    await page.getByRole("button", { name: /做一份答辩 PPT/ }).click();
    assert.match(await composer.inputValue(), /680/);
    assert.equal(chats.length, 0);
    await snap("examples");
    await composer.fill("");
    await upload({
      name: "现场记录.txt",
      buffer: Buffer.from(
        "客流量 1200 人次\n日均用电 680 kWh\n补充客流 1250 人次\n试点后日均用电 595 kWh",
      ),
      mimeType: "text/plain",
    });
    await button("预览 现场记录.txt").click();
    await page.getByRole("searchbox").fill("客流");
    await db("下一处").click();
    assert.equal(
      await dialog.locator('mark[data-active="true"]').innerText(),
      "客流",
    );
    assert.equal(await dialog.locator("mark").count(), 2);
    await snap("source");
    const txt = await download(page, db("存为 TXT"), "现场记录.txt");
    assert.match(txt.toString("utf8"), /1250/);
    const localWord = await download(
      page,
      db("文字版 Word"),
      "现场记录-文字版.docx",
    );
    assert.match(
      await (await JSZip.loadAsync(localWord))
        .file("word/document.xml")
        .async("string"),
      /1250/,
    );
    await db("做 PPT").click();
    await db("5 页").click();
    await dialog.getByLabel("汇报主题").fill("图书馆节能试点");
    await snap("planner");
    await db("填入对话").click();
    assert.match(await composer.inputValue(), /5 页/);
    assert.equal(chats.length, 0);
    const record = await sampleRecord(ctx);
    recordStart = record.toString("base64").slice(80, 280);
    await upload({
      name: "用电示意.png",
      buffer: record,
      mimeType: "image/png",
    });
    await page.getByRole("group", { name: /待发送图片，共 1 张/ }).waitFor();
    await button("发送消息").click();
    await stageButton("逐页改稿").waitFor();
    assert.equal(chats[0].protocol, true);
    assert.equal(chats[0].model, "gpt-6.3-astra");
    assert.equal(
      await page.locator("pre").filter({ hasText: "two-column" }).count(),
      0,
    );
    await snap("deck-in-chat");
    const bottomGap = () =>
      showDeck().evaluate((e) => {
        let p = e.parentElement;
        while (p && p !== document.body) {
          if (
            /scroll|auto/.test(getComputedStyle(p).overflowY) &&
            p.scrollHeight > p.clientHeight
          )
            return p.scrollHeight - p.scrollTop - p.clientHeight;
          p = p.parentElement;
        }
        return 0;
      });
    assert(
      (await bottomGap()) < 5,
      "the newly generated deck must be in view after asynchronous layout",
    );
    await stageButton("下一页").click();
    await stageButton("逐页改稿").click();
    await dialog.getByLabel("本页标题").fill("四步验证节能效果");
    await dialog
      .getByRole("textbox", { name: "演讲备注" })
      .fill(
        "核对客流变化与单位。我们用千瓦时衡量耗电，用入馆人次表示客流，两组比较要覆盖同样长的观测周期。",
      );
    await dialog.getByLabel("PPT 配色").selectOption("tech");
    await snap("editor");
    const jump = dialog.getByLabel("跳到幻灯片");
    await jump.selectOption("2");
    assert.equal(
      await dialog.getByLabel("本页标题").inputValue(),
      "用电与客流的变化",
    );
    await jump.selectOption("1");
    await db("新增一页").click();
    await db("移除此页").click();
    await db("上一页").click();
    await db("后移此页").click();
    await db("前移此页").click();
    await db("开始演练").click();
    await snap("rehearse");
    await db("保存并返回").click();
    await stageButton("逐页改稿").waitFor();
    await page.reload();
    await stageButton("逐页改稿").waitFor();
    assert.equal(await showDeck().getByLabel("PPT 配色").inputValue(), "tech");
    await page.setViewportSize({ width: 1366, height: 850 });
    await stageButton("下一页").click();
    await showDeck()
      .getByRole("img", { name: /四步验证节能效果/ })
      .waitFor();
    await stageButton("逐页改稿").click();
    await snap("desktop-editor");
    await db("保存并返回").click();
    const bytes = await download(
      page,
      stageButton("导出 PPT (.pptx)"),
      "图书馆节能试点.pptx",
    );
    const archive = await JSZip.loadAsync(bytes, { checkCRC32: true });
    assert.equal(archive.file(/^ppt\/slides\/slide\d+\.xml$/).length, 5);
    assert.equal(archive.file(/^ppt\/charts\/chart\d+\.xml$/).length, 1);
    const xml = await archive.file("ppt/slides/slide2.xml").async("string");
    assert.match(xml, /四步验证节能效果/);
    assert.match(xml, /标出未知因素/);
    assert.match(xml, /0D1A2C/);
    assert.match(
      await archive.file("ppt/slides/slide4.xml").async("string"),
      /<p:pic>/,
    );
    assert.match(
      await archive.file("ppt/notesSlides/notesSlide2.xml").async("string"),
      /客流变化与单位/,
    );
    await showDeck().getByText("讲稿与大纲", { exact: true }).click();
    // Observe the app handing a fully rendered page to print, then use Chromium's print backend once.
    await page.evaluate(() => {
      const open = window.open.bind(window);
      window.open = (...args) => {
        const win = open(...args);
        if (win)
          win.print = () => {
            win.__handedToPrint = true;
          };
        return win;
      };
    });
    await showDeck().getByLabel("跳到幻灯片").selectOption("3");
    const snapshot = await download(
      page,
      stageButton("本页高清 PNG"),
      "观测记录-第4页.png",
    );
    assert.equal(snapshot.readUInt32BE(16), 2560);
    assert.equal(snapshot.readUInt32BE(20), 1440);
    for (const [label, filename, handout] of [
      ["幻灯片 PDF", "节能演示.pdf", false],
      ["A4 讲义 PDF", "节能讲义.pdf", true],
    ]) {
      const opening = page.waitForEvent("popup", { timeout: 16000 });
      await stageButton(label).click();
      const print = await opening;
      try {
        await print.waitForFunction(
          () =>
            window.__handedToPrint &&
            document.documentElement.dataset.slidesReady === "true",
        );
        assert.equal(await print.locator("figure > svg").count(), 5);
        assert.equal(await print.locator("figure image").count(), 1);
        const source = await print.locator("figure image").getAttribute("href");
        assert.equal(
          source,
          "data:image/png;base64," + record.toString("base64"),
        );
        const pdf = await print.pdf({
          preferCSSPageSize: true,
          printBackground: true,
          path: file(filename),
        });
        const chapters = await parsePdf(pdf);
        assert(chapters.join("").includes("四步验证节能效果"));
        if (handout) {
          assert(chapters.length >= 3 && chapters.length <= 5);
          assert(chapters.join("").includes("客流变化与单位"));
        } else {
          assert.equal(chapters.length, 5);
          assert(!chapters.join("").includes("客流变化与单位"));
          assert(chapters[2].includes("595"));
        }
        console.log(
          "PASS",
          filename,
          chapters.length,
          "pages, Unicode text and embedded photo",
        );
      } finally {
        await print.close();
      }
    }
    const doc = await download(
      page,
      stageButton("下载 Word 讲稿"),
      "演讲备注.docx",
    );
    const docZip = await JSZip.loadAsync(doc, { checkCRC32: true });
    const notes = await docZip.file("word/document.xml").async("string");
    assert.match(notes, /核对客流变化与单位/);
    assert(!notes.includes("two-column"));
    console.log(
      "PASS uploaded TXT and PNG, preview search, generated slide protocol, editable illustrated PPTX, restored changes, speaker notes in Word",
    );
    await page.setViewportSize({ width: 375, height: 812 });
    await newChat();
    await composer.fill("帮我整理时间常数复习笔记。");
    await button("发送消息").click();
    await button("导出本条回复为 Word").waitFor();
    for (const width of [320, 375]) {
      await page.setViewportSize({ width, height: 812 });
      const centers = await Promise.all(
        [
          "导出本条回复为 Word",
          "PDF",
          "更多格式",
          "复制回复",
          "更多回复操作",
        ].map(async (name) => {
          const rect = await button(name).boundingBox();
          assert(rect.x >= 0 && rect.x + rect.width <= width + 1);
          return rect.y + rect.height / 2;
        }),
      );
      assert(
        Math.max(...centers) - Math.min(...centers) < 2,
        "reply buttons wrapped at " + width,
      );
    }
    await snap("mobile-answer");
    const tableFile = await download(
      page,
      button("表格转 PPT"),
      "实验数据表.pptx",
    );
    const tab = await JSZip.loadAsync(tableFile, { checkCRC32: true });
    const tabXml = await tab.file("ppt/slides/slide1.xml").async("string");
    assert(
      tabXml.includes("<a:tbl>") &&
        tabXml.includes("30 kΩ") &&
        tabXml.includes("0.3 s"),
    );
    await button("作图").click();
    await db("折线图").click();
    await db("下一个读数").click();
    await dialog.getByText(/20 kΩ · 时间常数/).waitFor();
    await snap("quick-graph");
    const imageBytes = await download(page, db("高清 PNG"), "实验曲线.png");
    assert.equal(imageBytes.readUInt32BE(16), 2400);
    const graphPpt = await download(
      page,
      db("可编辑 PPT 图表"),
      "实验曲线.pptx",
    );
    const graphZip = await JSZip.loadAsync(graphPpt, { checkCRC32: true });
    const native = await graphZip
      .file(/^ppt\/charts\/chart\d+\.xml$/)[0]
      .async("string");
    assert(
      native.includes("lineChart") &&
        native.includes("0.3") &&
        native.includes("10 kΩ"),
    );
    assert(graphZip.file(/^ppt\/embeddings\/.+\.xlsx$/).length);
    const graphWord = await download(page, db("Word 图和表"), "实验曲线.docx");
    const graphDoc = await (await JSZip.loadAsync(graphWord))
      .file("word/document.xml")
      .async("string");
    assert.match(graphDoc, /<w:drawing/);
    assert.match(graphDoc, /<w:tbl>/);
    assert.match(graphDoc, /30 kΩ/);
    await db("关闭表格作图").click();
    console.log(
      "PASS measured series to 2400-pixel PNG, native Office chart with workbook and Word image + table",
    );
    await button("更多格式").click();
    await snap("formats");
    const md = await download(page, button("Markdown (.md)"), "复习笔记.md");
    assert.match(md.toString("utf8"), /# 时间常数复习笔记/);
    const plain = await download(page, button("纯文本 (.txt)"), "复习笔记.txt");
    assert(
      plain.toString("utf8").includes("增大电阻") &&
        !plain.toString("utf8").includes("\\tau"),
    );
    await button("PDF").click();
    await db("打印 / 存为 PDF").waitFor();
    const popup = page.waitForEvent("popup", { timeout: 16000 });
    await db("打印 / 存为 PDF").click();
    const print = await popup;
    await print.waitForFunction(
      () =>
        window.__handedToPrint &&
        document.documentElement.dataset.reportReady === "true",
    );
    const paper = await print.pdf({
      format: "A4",
      printBackground: true,
      path: file("复习笔记.pdf"),
    });
    assert((await parsePdf(paper)).join("").includes("时间常数复习笔记"));
    await print.close();
    await db("关闭本条回复 · PDF 预览").click();
    await button("排成 PPT").click();
    await stageButton("逐页改稿").waitFor();
    assert.equal(chats.length, 2, "local conversions must not call a model");
    console.log(
      "PASS single-answer PDF, Markdown, plain text and local slide conversion",
    );
    // Local PDF workshop: preserve selected source text, order and a rotated photograph.
    await newChat();
    await button("+ 更多工具").click();
    await db("整理 PDF").click();
    const chooser = page.waitForEvent("filechooser");
    await db("添加照片或 PDF").click();
    await (
      await chooser
    ).setFiles([
      { name: "复习笔记.pdf", mimeType: "application/pdf", buffer: paper },
      {
        name: "素材.png",
        mimeType: "image/png",
        buffer: await fs.readFile(
          path.join(__dirname, "../public/icons/campus-192.png"),
        ),
      },
    ]);
    await db("生成 PDF · 共 2 页").waitFor();
    const range = dialog.getByLabel("第 1 份材料页码");
    await range.fill("2");
    await dialog.getByRole("alert").waitFor();
    assert.equal(await db("生成 PDF · 共 2 页").count(), 0);
    await range.fill("1");
    await db("上移").last().click();
    await db("旋转 90°").first().click();
    await snap("paper-tool");
    await db("生成 PDF · 共 2 页").click();
    const merged = await download(page, db("下载 PDF"), "合并作业.pdf");
    const { PDFDocument } = require("pdf-lib"),
      mix = await PDFDocument.load(merged);
    assert.equal(mix.getPageCount(), 2);
    assert.equal(mix.getPage(0).getRotation().angle, 90);
    assert((await parsePdf(merged))[1].includes("时间常数复习笔记"));
    await db("关闭整理 PDF").click();
    assert.equal(chats.length, 2);
    console.log(
      "PASS local photo + PDF, invalid range block, reorder and rotation",
    );
    await composer.fill("请按时间常数出三道互动自测。");
    await button("发送消息").click();
    const quiz = page.getByRole("region", { name: "电路课堂自测" });
    const action = (name) => quiz.getByRole("button", { name, exact: true });
    await action("逐题练习").click();
    await quiz.getByRole("radio", { name: /安培/ }).click();
    await action("下一题").click();
    await action("翻看答案").click();
    await action("记住了").click();
    await action("下一题").click();
    await quiz.getByLabel("第 3 题填空答案").fill("秒");
    await action("核对答案").click();
    await quiz.getByText("已做 3/3 · 正确率 67%").waitFor();
    await page.waitForTimeout(400);
    await page.reload();
    await quiz.getByText("已做 3/3 · 正确率 67%").waitFor();
    assert.equal(
      await quiz.getByRole("radio", { name: /安培/ }).isChecked(),
      true,
    );
    await action("仅看错题").click();
    assert.equal(await quiz.locator("fieldset").count(), 1);
    await snap("resume-quiz");
    await action("围绕错题再出一组").click();
    assert.match(await composer.inputValue(), /复习中没掌握/);
    await composer.fill("");
    await button("更多会话操作").click();
    await db("学习成果").click();
    await db("只看有错题的自测").click();
    assert.equal(
      await dialog.getByRole("button", { name: /电路课堂自测/ }).count(),
      1,
    );
    await dialog
      .getByRole("group", { name: "成果分类" })
      .getByRole("button", { name: "全部", exact: true })
      .click();
    await snap("collection");
    await dialog.getByLabel("查找学习成果").fill("节能");
    await dialog
      .getByRole("button", { name: /演示稿.*图书馆节能试点/ })
      .first()
      .click();
    await stageButton("逐页改稿").waitFor();
    assert.equal(await showDeck().getByLabel("PPT 配色").inputValue(), "tech");
    assert.equal(chats.length, 3);
    console.log(
      "PASS quiz progress reload, mistakes, practice prompt, search across lectures and jump to a saved deck",
    );
    await newChat();
    // Direct wording should offer the drawing panel, never charge before confirmation.
    const ask = "帮我画一张海洋主题社团海报";
    await composer.fill(ask);
    await button("发送消息").click();
    assert.equal(await dialog.getByLabel("画面描述").inputValue(), ask);
    assert.equal(await db("海报 2:3").getAttribute("aria-pressed"), "true");
    assert.equal(media.length, 0);
    assert.equal(chats.length, 3);
    await page.keyboard.press("Escape");
    await button("画图改图").waitFor();
    assert.equal(await composer.inputValue(), ask);
    await composer.fill("");
    await button("画图改图").click();
    await db("答辩封面").click();
    await db("草图").click();
    assert.equal(media.length, 0);
    await snap("art-controls");
    await db("生成 1 张图片").click();
    await button("带图追问").waitFor();
    assert.deepEqual(media[0], {
      edit: false,
      size: "1536x864",
      quality: "low",
      n: 1,
      model: "gpt-image-2.6-sunburst",
    });
    const png = await download(page, button("下载原图"), "mock-result.png");
    assert.equal(png.readUInt32BE(0), 0x89504e47);
    await page.reload();
    await button("继续微调").click();
    const canvas = dialog.getByLabel("图片修改区域画布");
    await canvas.waitFor();
    await page.waitForFunction(
      () =>
        document.querySelector('canvas[aria-label="图片修改区域画布"]')
          ?.width === 512,
    );
    const bounds = await canvas.boundingBox();
    await page.mouse.move(bounds.x + 75, bounds.y + 85);
    await page.mouse.down();
    await page.mouse.move(bounds.x + 137, bounds.y + 154, { steps: 10 });
    await page.mouse.up();
    await db("撤销").click();
    await canvas.click({ position: { x: 70, y: 70 } });
    await db("清理杂乱背景").click();
    await snap("edit-mask");
    await db("图像微调 (Image-2.6)").click();
    await button("下载高清修改图").waitFor();
    assert(media[1].edit && media[1].mask > 0 && media[1].picture > 0);
    assert.equal(media.length, 2);
    await button("带图追问").last().click();
    await page.getByRole("group", { name: /待发送图片，共 1 张/ }).waitFor();
    console.log(
      "PASS explicit one-image request, NDJSON result, PNG save, real canvas mask, undo, compare, attach result",
    );
    const change = "把这张图片背景换成浅蓝色";
    await composer.fill(change);
    await button("发送消息").click();
    assert.equal(await dialog.getByLabel("修改要求").inputValue(), change);
    await page.keyboard.press("Escape");
    assert.equal(media.length, 2);
    assert.equal(chats.length, 3);
    await composer.fill("");
    await button("移除第 1 张图片").click();
    await newChat();
    await button("拍照识题").click();
    const pick = page.waitForEvent("filechooser");
    await db("从相册选图").click();
    await (
      await pick
    ).setFiles([
      { name: "页二.png", buffer: png, mimeType: "image/png" },
      { name: "页一.png", buffer: record, mimeType: "image/png" },
    ]);
    await db("第 2 张图片").click();
    await db("当前图片前移").click();
    assert.equal(await db("第 1 张图片").getAttribute("aria-pressed"), "true");
    const draw = async (x, y, x2, y2) => {
      const target = dialog.getByAltText("待调整的题图");
      await target.evaluate((img) => img.decode());
      await page.waitForTimeout(240);
      const box = await target.boundingBox();
      const area = await dialog.getByLabel("题图框选区域").boundingBox();
      assert(
        Math.abs(area.width - box.width) < 1 &&
          Math.abs(area.height - box.height) < 1,
      );
      await page.mouse.move(box.x + box.width * x, box.y + box.height * y);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width * x2, box.y + box.height * y2, {
        steps: 12,
      });
      await page.mouse.up();
    };
    await db("隐私遮挡").click();
    await draw(0.63, 0.035, 0.965, 0.162);
    await snap("redact");
    await db("应用遮挡").click();
    const current = dialog.getByAltText("第 1 张题图预览");
    await current.waitFor();
    const channel = await current.evaluate(async (img) => {
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0);
      return Array.from(
        ctx.getImageData(canvas.width * 0.72, canvas.height * 0.11, 1, 1).data,
      );
    });
    assert(
      channel[0] < 45 &&
        channel[1] < 45 &&
        channel[2] < 55 &&
        channel[3] === 255,
    );
    await db("手动裁剪").click();
    await draw(0.01, 0.02, 0.99, 0.87);
    await db("应用裁剪").click();
    await current.waitFor();
    const reduced = await current.evaluate(async (img) => {
      await img.decode();
      return [img.naturalWidth, img.naturalHeight, img.src.split(",")[0]];
    });
    assert(
      reduced[0] < 910 &&
        reduced[1] < 660 &&
        reduced[2] === "data:image/jpeg;base64",
    );
    await dialog.getByLabel("用途").selectOption("实验报告");
    await snap("photo-ordered");
    await db("添加照片").click();
    await page.getByRole("group", { name: /待发送图片，共 2 张/ }).waitFor();
    assert.match(await composer.inputValue(), /实测值和推导值/);
    assert.equal(chats.length, 3);
    await button("发送消息").click();
    await button("排成答辩 PPT").waitFor();
    assert.equal(chats.length, 4);
    assert.equal(await page.getByLabel("报告预览").locator("img").count(), 2);
    assert.equal(
      await page
        .getByLabel("报告预览")
        .getByRole("button", { name: "作图", exact: true })
        .count(),
      1,
    );
    await button("排成答辩 PPT").click();
    await stageButton("逐页改稿").waitFor();
    await button("收起答辩 PPT").click();
    assert.equal(await stageButton("逐页改稿").count(), 0);
    assert.equal(photos[0], "jpeg");
    assert.equal(photos[1], "png");
    assert.equal(photos.length, 2);
    assert(
      !sentOriginalRecord,
      "original unredacted image must not appear in the request",
    );
    console.log(
      "PASS explicit creation/edit routing without charges, two-photo reordering, solid redaction, crop and report prompt",
    );
    await newChat();
    await upload({
      name: "节能课件.pdf",
      buffer: await fs.readFile(file("节能演示.pdf")),
      mimeType: "application/pdf",
    });
    await button("预览 节能课件.pdf").waitFor();
    await composer.fill("请核对资料中的用电量，并带页码说明改变。");
    await button("发送消息").click();
    await page.getByRole("button", { name: /核对课件原文/ }).click();
    await dialog.getByText(/第 8 页在已导入文字中没有对应内容/).waitFor();
    assert.match(
      (await dialog.getByLabel("对应页原文").innerText()).replaceAll(/\s/g, ""),
      /680/,
    );
    await snap("lecture-check");
    await db("带着这页追问").click();
    assert.match(await composer.inputValue(), /《节能课件.pdf》第 3 页/);
    assert.equal(chats.length, 5);
    await composer.fill("我的草稿先保留");
    await button("更多回复操作").click();
    await db("模拟答辩").click();
    const follow = await composer.inputValue();
    assert.match(follow, /我的草稿先保留/);
    assert.match(follow, /先从关键结论的依据开始/);
    assert.equal(chats.length, 5);
    await composer.fill("");
    await newChat();
    const notebook = JSON.stringify({
      nbformat: 4,
      metadata: { language_info: { name: "python" } },
      cells: [
        { cell_type: "markdown", source: ["# 电路实验"] },
        {
          cell_type: "code",
          source: "print(1/0)",
          outputs: [
            {
              output_type: "error",
              ename: "ZeroDivisionError",
              evalue: "should-not-send",
              traceback: ["should-not-send"],
            },
          ],
        },
      ],
    });
    await upload({
      name: "实验.ipynb",
      buffer: Buffer.from(notebook),
      mimeType: "application/octet-stream",
    });
    await button("预览 实验.ipynb").click();
    assert(!(await dialog.innerText()).includes("should-not-send"));
    await snap("notebook");
    await db("按单元排错").click();
    assert.match(await composer.inputValue(), /单元编号/);
    await button("发送消息").click();
    await button("复制回复").waitFor();
    assert.equal(chats.length, 6);
    assert.equal(verifiedSources, 2);
    assert.deepEqual(errors, []);
    console.log(
      "PASS prior lecture PDF re-upload, real page and missing-page checks, draft-safe oral exam follow-up, notebook privacy",
    );
    await button("打开会话侧边栏").click();
    await button("搜索历史对话").click();
    const find = dialog.getByLabel("搜索全部对话");
    await find.fill("未见该页");
    await dialog
      .locator("mark")
      .filter({ hasText: "未见该页" })
      .first()
      .waitFor();
    await snap("text-search");
    await dialog.getByRole("button", { name: /未见该页/ }).click();
    await page.getByRole("button", { name: /核对课件原文/ }).waitFor();
    assert.equal(chats.length, 6);
    assert.deepEqual(errors, []);
    console.log(
      "PASS sidebar text search, matched excerpt and cross-session jump without an extra model call",
    );
    const fake = "sk-" + "proj-" + "EXAMPLE".repeat(7);
    await composer.fill("帮我看一下报错 " + fake);
    await button("发送消息").click();
    assert((await composer.inputValue()).includes("密钥已隐藏"));
    assert(!(await composer.inputValue()).includes(fake));
    assert.equal(chats.length, 6);
    await composer.fill("");
    await upload({
      name: "配置.log",
      mimeType: "text/plain",
      buffer: Buffer.from("OPENAI_API_KEY=" + fake + "\n报错日志"),
    });
    await button("预览 配置.log").click();
    assert(!(await dialog.innerText()).includes(fake));
    assert((await dialog.innerText()).includes("报错日志"));
    assert.equal(chats.length, 6);
    console.log(
      "PASS synthetic secrets removed from the compose field and log before any chat request.",
    );
  } catch (err) {
    await page.screenshot({
      path: file("failure.png"),
      animations: "disabled",
    });
    console.error({ errors, media, chats });
    throw err;
  }
}
module.exports = { exercise, image, reply };
