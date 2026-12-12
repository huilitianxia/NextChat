#!/usr/bin/env node
// Usage: node scripts/smoke-document-revision.cjs <standalone/server.js> <output-directory>
// Install Playwright separately, or set PLAYWRIGHT_MODULE to its installed module path.
// The standalone bundle needs public/ and .next/static/. For independent raster checks
// put Poppler's pdftoppm on PATH, or set PDFTOPPM_BIN to its executable.
// Only the model provider is simulated. The server, PDF parser, downloads and file formats are real.
const assert = require("node:assert/strict");
const { spawn, execFileSync } = require("node:child_process");
const fs = require("node:fs/promises");
const http = require("node:http");
const path = require("node:path");
const { once } = require("node:events");
const JSZip = require("jszip");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");

const original = "会议时间为上午九点。";
const changed = "会议时间为上午十点。";
const first = "原通知开头：各实验小组须提前到场，按签到表登记。";
const second = "保留条款：随身携带实验记录本，完成课程后交回。";
const signature = "签字栏：课程负责人";
const askReply = "第一组提前到场即可。";
const squash = (s) => s.replace(/\s+/gu, "");
const args = process.argv.slice(2);
const studentTools =
  args[2] === "--student-tools" ? require("./smoke-student-tools.cjs") : null;
const studentIntake =
  args[2] === "--student-intake" ? require("./smoke-student-intake.cjs") : null;
const imageReport =
  args[2] === "--image-report" ? require("./smoke-image-report.cjs") : null;
const studio =
  args[2] === "--studio" ? require("./smoke-campus-studio.cjs") : null;
if (studentTools || studentIntake || imageReport || studio) args.pop();
if (args.length !== 2)
  throw new Error("Specify the standalone server.js and an output directory");
const entry = path.resolve(args[0]);
const output = path.resolve(args[1]);
const file = (name) => path.join(output, name);

async function listen(server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return server.address().port;
}
async function close(server) {
  server.closeAllConnections();
  await new Promise((done) => server.close(done));
}
async function createInput(context) {
  const page = await context.newPage();
  try {
    await page.setContent(
      '<meta charset="utf-8"><style>@page{size:A4;margin:22mm}body{font:16px/1.7 "Microsoft YaHei",sans-serif}h1{font-size:25px}.next{break-before:page}</style><h1>课程通知</h1><p>' +
        first +
        "</p><p>" +
        original +
        '</p><h1 class="next">实验安排</h1><p>' +
        second +
        "</p><p>" +
        signature +
        "</p>",
    );
    await page.evaluate(() => document.fonts.ready);
    const pdf = await page.pdf({
      preferCSSPageSize: true,
      printBackground: true,
    });
    await fs.writeFile(file("01-课程通知-原件.pdf"), pdf);
    return pdf;
  } finally {
    await page.close();
  }
}
// Text extraction can pass with a broken embedded font. Independently rasterize each
// page with Poppler, and check for actual ink at the Chinese glyphs' PDF positions.
function verifyPrintedGlyphs(filename, pageNo, page, items) {
  const raster = execFileSync(
    process.env.PDFTOPPM_BIN || "pdftoppm",
    [
      "-f",
      String(pageNo),
      "-l",
      String(pageNo),
      "-singlefile",
      "-gray",
      "-r",
      "144",
      filename,
    ],
    { maxBuffer: 32 * 1024 * 1024, windowsHide: true },
  );
  const header = /^P5\s+(\d+)\s+(\d+)\s+255\r?\n/.exec(
    raster.subarray(0, 160).toString("latin1"),
  );
  assert(header, "Expected a raw PGM from pdftoppm");
  const width = Number(header[1]),
    height = Number(header[2]),
    px = raster.subarray(header[0].length);
  assert.equal(px.length, width * height);
  const viewport = page.getViewport({ scale: 2 });
  let checked = 0,
    visible = 0;
  for (const item of items) {
    if (!item.str || !item.width) continue;
    const chars = Array.from(item.str);
    // This fully Chinese test article uses full-width CJK characters and punctuation.
    if (
      !chars.every((c) => /[\u3000-\u303f\u3400-\u9fff\uff00-\uffef]/u.test(c))
    )
      continue;
    const [left, baseline] = viewport.convertToViewportPoint(
      item.transform[4],
      item.transform[5],
    );
    const step = (2 * item.width) / chars.length,
      em = 2 * item.height;
    for (let i = 0; i < chars.length; i++) {
      if (!/[\u3400-\u9fff]/u.test(chars[i])) continue;
      checked++;
      let ink = 0;
      for (
        let x = Math.max(0, Math.ceil(left + (i + 0.12) * step));
        x < Math.min(width, left + (i + 0.88) * step);
        x++
      ) {
        for (
          let y = Math.max(0, Math.floor(baseline - em));
          y < Math.min(height, baseline + em * 0.2);
          y++
        ) {
          if (px[y * width + x] < 140) ink++;
        }
      }
      if (ink >= 4) visible++;
    }
  }
  assert(
    checked >= 18 && visible / checked >= 0.96,
    `Page ${pageNo} actually printed only ${visible}/${checked} Chinese glyphs`,
  );
  return { checked, visible };
}
async function parsePdf(bytes, filename, printChecks) {
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await getDocument({
    data: new Uint8Array(bytes),
    isEvalSupported: false,
  }).promise;
  try {
    const pages = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      if (filename)
        printChecks.push(verifyPrintedGlyphs(filename, i, page, content.items));
      pages.push(content.items.map((x) => x.str || "").join(""));
    }
    return pages.map(squash);
  } finally {
    await doc.destroy();
  }
}
async function docxText(buffer) {
  const zip = await JSZip.loadAsync(buffer, { checkCRC32: true });
  assert(zip.file("[Content_Types].xml"), "Missing OOXML content types");
  const xml = await zip.file("word/document.xml").async("string");
  return squash(
    [...xml.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/gu)]
      .map((m) => m[1])
      .join(""),
  );
}
function verifyArticle(text) {
  const parts = ["课程通知", first, changed, "实验安排", second, signature].map(
    squash,
  );
  let last = -1;
  for (const item of parts) {
    const at = text.indexOf(item);
    assert(at > last, "Missing or out-of-order text: " + item);
    last = at;
  }
  assert(
    !text.includes(squash(original)),
    "Old meeting time leaked into the revised document",
  );
  assert.equal(
    text.split(squash(changed)).length,
    2,
    "The revised sentence must occur exactly once",
  );
}
async function download(page, button, name) {
  const [result] = await Promise.all([
    page.waitForEvent("download"),
    button.click(),
  ]);
  assert.equal(await result.failure(), null);
  await result.saveAs(file(name));
  return fs.readFile(file(name));
}

async function main() {
  await fs.mkdir(output, { recursive: true });
  await fs.access(entry);
  let mode = "revise";
  const requests = [];
  const intakeMessages = [];
  let browser, server;
  const upstream = http.createServer(async (req, res) => {
    if (studio && /\/images\/(?:generations|edits)$/.test(req.url)) {
      try {
        await studio.image(req, res);
      } catch (err) {
        console.error(err);
        res.statusCode = 400;
        res.end("{}");
      }
      return;
    }
    // Decode across chunk boundaries so a split Chinese character stays intact.
    req.setEncoding("utf8");
    let raw = "";
    for await (const chunk of req) raw += chunk;
    if (req.url.endsWith("/models")) {
      res.setHeader("Content-Type", "application/json");
      return res.end('{"data":[]}');
    }
    const body = JSON.parse(raw || "{}");
    if (studentIntake && body.stream) {
      intakeMessages.push(
        (body.messages || body.input || [])
          .filter((m) => m.role === "user")
          .map((m) => m.content),
      );
    }
    const edits = {
      revise: [{ page: 1, before: "九点", after: "十点" }],
      selective: [
        { page: 1, before: "九点", after: "十点" },
        { page: 2, before: "课程负责人", after: "临时联系人" },
      ],
      next: [{ page: 1, before: "十点", after: "十一点" }],
      unmatched: [{ page: 1, before: "此处原文没有这句话", after: "十点" }],
      "word-revision": [{ before: "已经传入", after: "已经校对" }],
    };
    const reply = studio
      ? studio.reply(body)
      : imageReport
      ? imageReport.forRequest(body)
      : studentTools
      ? studentTools.forRequest(body)
      : edits[mode]
      ? JSON.stringify({ patches: edits[mode] })
      : askReply;
    const lastUser = JSON.stringify(
      (body.messages || body.input || [])
        .filter((m) => m.role === "user")
        .at(-1) || {},
    );
    requests.push({
      mode,
      path: req.url,
      bytes: raw.length,
      hasFirst: squash(raw).includes(squash(first)),
      hasSignature: squash(raw).includes(squash(signature)),
      hasAppliedTime: squash(raw).includes(squash(changed)),
      hasOriginalTime: squash(raw).includes(squash(original)),
      guardedPages: Array.from(new Set(lastUser.match(/PageMark\d{2}/g) || [])),
      visionImages: (lastUser.match(/data:image\/jpeg;base64,/g) || []).length,
      docxBody: lastUser.includes("课程纪要正文已经传入"),
      localSummary: raw.includes("前文浓缩 · 本地摘录"),
      historyMarker: raw.includes("复习资料起始标记"),
      largeHistory: raw.includes("复习资料".repeat(1000)),
    });
    const responseAPI = req.url.endsWith("/responses");
    if (body.stream) {
      res.setHeader("Content-Type", "text/event-stream");
      const events = responseAPI
        ? [
            { type: "response.output_text.delta", delta: reply },
            {
              type: "response.completed",
              response: { status: "completed", output: [] },
            },
          ]
        : [{ choices: [{ delta: { content: reply } }] }];
      return res.end(
        events.map((v) => "data: " + JSON.stringify(v) + "\n\n").join("") +
          "data: [DONE]\n\n",
      );
    }
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify(
        responseAPI
          ? {
              output_text: reply,
              output: [
                {
                  type: "message",
                  content: [{ type: "output_text", text: reply }],
                },
              ],
            }
          : { choices: [{ message: { role: "assistant", content: reply } }] },
      ),
    );
  });
  try {
    const fakePort = await listen(upstream);
    const portProbe = http.createServer();
    const port = await listen(portProbe);
    await close(portProbe);
    const base = "http://127.0.0.1:" + port;
    const env = {};
    for (const k of [
      "SystemRoot",
      "WINDIR",
      "SystemDrive",
      "PATH",
      "Path",
      "PATHEXT",
      "COMSPEC",
      "USERPROFILE",
      "HOME",
      "LOCALAPPDATA",
      "APPDATA",
      "TMP",
      "TEMP",
      "LANG",
    ]) {
      if (process.env[k]) env[k] = process.env[k];
    }
    Object.assign(env, {
      NODE_ENV: "production",
      HOSTNAME: "127.0.0.1",
      PORT: String(port),
      NEXT_TELEMETRY_DISABLED: "1",
      CODE: "revision-smoke",
      IDENTITY_SECRET: "synthetic-revision-smoke-only",
      BASE_URL: "http://127.0.0.1:" + fakePort,
      OPENAI_API_KEY: "synthetic-local-provider",
      DEFAULT_MODEL: "gpt-6.3-astra",
      CUSTOM_MODELS: "-all,+gpt-6.3-astra,+gpt-6.2-sol",
      NODE_USE_ENV_PROXY: "0",
    });
    server = spawn(process.execPath, [entry], {
      cwd: path.dirname(entry),
      env,
      windowsHide: true,
      stdio: ["ignore", "ignore", "inherit"],
    });
    let ready = false;
    for (let i = 0; i < 100 && server.exitCode === null; i++) {
      try {
        ready = (await fetch(base)).ok;
      } catch {}
      if (ready) break;
      await new Promise((r) => setTimeout(r, 200));
    }
    assert(ready, "Local application did not start");
    browser = await chromium.launch({
      channel: process.env.CHROME_CHANNEL || "chrome",
      headless: true,
    });
    const ctx = await browser.newContext({
      viewport: { width: 1360, height: 960 },
      acceptDownloads: true,
      locale: "zh-CN",
      // Playwright's service-worker blocker injects a navigator.serviceWorker
      // property access that throws inside every opaque sandboxed diagram.
      serviceWorkers: studentTools ? "allow" : "block",
    });
    await ctx.route("**/*", (r) => {
      const u = new URL(r.request().url());
      return u.origin === base || ["blob:", "data:"].includes(u.protocol)
        ? r.continue()
        : r.abort();
    });
    const pdf =
      studentIntake || studentTools || imageReport || studio
        ? undefined
        : await createInput(ctx);
    const originals = pdf ? await parsePdf(pdf) : [];
    if (pdf) {
      assert.equal(originals.length, 2);
      assert(originals[1].includes(signature));
    }
    const page = await ctx.newPage();
    const fonts = new Set();
    page.on("response", (r) => {
      const pathname = new URL(r.url()).pathname;
      if (pathname.startsWith("/document-fonts/") && r.ok())
        fonts.add(pathname);
    });
    page.setDefaultTimeout(18000);
    await page.goto(base);
    await page.getByLabel("访问密码", { exact: true }).fill("revision-smoke");
    await page.getByRole("button", { name: "进入专属空间" }).click();
    const composer = page.getByRole("textbox", { name: "消息输入框" });
    await composer.waitFor();
    const upload = async (
      attachment = {
        name: "课程通知.pdf",
        mimeType: "application/pdf",
        buffer: pdf,
      },
    ) => {
      const chooser = page.waitForEvent("filechooser");
      await page
        .getByRole("button", { name: "添加图片、PDF、Word 或文本文件" })
        .click();
      await (await chooser).setFiles(attachment);
    };
    const button = (name) => page.getByRole("button", { name, exact: true });
    if (studio) {
      await studio.exercise({
        page,
        ctx,
        composer,
        upload,
        button,
        download,
        file,
        parsePdf,
        enableMobileWeChat: () => enableMobileWeChat(page, ctx, base),
      });
      return;
    }
    if (imageReport) {
      await imageReport.exercise({
        page,
        ctx,
        composer,
        upload,
        button,
        download,
        file,
        parsePdf,
        enableMobileWeChat: () => enableMobileWeChat(page, ctx, base),
      });
      return;
    }
    if (studentIntake) {
      await studentIntake.exercise({
        page,
        composer,
        upload,
        button,
        file,
        intakeMessages,
      });
      return;
    }
    if (studentTools) {
      await enableMobileWeChat(page, ctx, base);
      await studentTools.exercise({
        page,
        composer,
        button,
        download,
        file,
        visibleControlsFit,
      });
      return;
    }
    await upload();
    await button("修改并导出").click();
    const dialog = page.getByRole("dialog", { name: "修改并导出" });
    const db = (name) => dialog.getByRole("button", { name, exact: true });
    await dialog
      .getByRole("textbox", { name: "修改要求" })
      .fill("仅将会议时间从上午九点改为十点，其余所有段落保留。");
    await db("生成修改预览").click();
    await db("确认修改").waitFor();
    assert(
      !(await db("保存为 PDF").count()) ||
        !(await db("保存为 PDF").isEnabled()),
      "Premature download",
    );
    await dialog.screenshot({ path: file("02-修改预览.png") });
    await db("确认修改").click();
    const word = await download(
      page,
      db("下载完整 Word (.docx)"),
      "03-课程通知-修订版.docx",
    );
    verifyArticle(await docxText(word));
    assert.equal(
      await docxText(word),
      originals.join("").replace(original, changed),
    );
    const revised = await download(
      page,
      db("保存为 PDF"),
      "04-课程通知-修订版.pdf",
    );
    const printChecks = [];
    const pages = await parsePdf(
      revised,
      file("04-课程通知-修订版.pdf"),
      printChecks,
    );
    verifyArticle(pages.join(""));
    assert.deepEqual(pages, [
      originals[0].replace(original, changed),
      originals[1],
    ]);
    assert(
      (await fs.readFile(file("01-课程通知-原件.pdf"))).equals(pdf),
      "Source file was mutated",
    );
    assert(
      pages.length >= 2 && pages.slice(1).some((p) => p.includes(signature)),
      "Signature did not survive onto the later page",
    );
    await dialog.screenshot({ path: file("05-完整文件下载.png") });
    assert(
      requests.some((r) => r.mode === "revise" && r.hasFirst && r.hasSignature),
      "Revision request did not carry both source pages",
    );
    console.log(
      "PASS complete revised DOCX and PDF; original source pages",
      originals.length,
      "exported PDF pages",
      pages.length,
    );
    await exerciseOtherPaths({
      page,
      composer,
      upload,
      button,
      dialog,
      db,
      requests,
      ctx,
      base,
      word,
      setMode: (m) => {
        mode = m;
      },
    });
    await fs.writeFile(
      file("acceptance.json"),
      JSON.stringify(
        {
          originalPages: originals.length,
          revisedPdfPages: pages.length,
          docxBytes: word.length,
          pdfBytes: revised.length,
          embeddedDocxFontFiles: Object.keys(
            (await JSZip.loadAsync(word)).files,
          ).filter(
            (name) => name.startsWith("word/fonts/") && !name.endsWith("/"),
          ),
          fontAssets: [...fonts],
          printedChineseGlyphs: printChecks,
          requests,
        },
        null,
        2,
      ),
    );
  } finally {
    await browser?.close();
    if (server && server.exitCode === null) {
      server.kill();
      await Promise.race([
        once(server, "exit"),
        new Promise((r) => setTimeout(r, 2000)),
      ]);
    }
    if (upstream.listening) await close(upstream);
  }
}
async function exerciseOtherPaths({
  page,
  composer,
  upload,
  button,
  dialog,
  db,
  requests,
  ctx,
  base,
  word,
  setMode,
}) {
  await db("关闭修改并导出").click();
  setMode("unmatched");
  await button("修改并导出").click();
  await dialog
    .getByRole("textbox", { name: "修改要求" })
    .fill("测试无法定位的修改。");
  await db("生成修改预览").click();
  await dialog.getByText(/未能精确匹配原文/).waitFor();
  assert.equal(await db("确认修改").count(), 0);
  assert.equal(await db("保存为 PDF").count(), 0);
  await dialog.screenshot({ path: file("06-未匹配时保留原文.png") });
  await db("关闭修改并导出").click();
  await enableMobileWeChat(page, ctx, base);
  setMode("ask");
  await button("问这份文档").click();
  await composer.fill("第一组需要做什么？");
  await button("发送消息").click();
  const bar = page.getByLabel("回复导出").last();
  await bar.waitFor();
  const reply = await download(
    page,
    bar.getByRole("button", { name: /导出本条回复为 Word/ }),
    "07-普通问答-仅本条回复.docx",
  );
  const text = await docxText(reply);
  await checkCopy(page.getByLabel("微信下载帮助").last(), page, (copied) =>
    assert.equal(copied, askReply),
  );
  await checkKeyboard(page, composer);
  assert(
    text.includes(askReply) && !text.includes(signature),
    "Reply export must stay separate",
  );
  console.log(
    "PASS unmatched edits blocked; ordinary question and reply-only DOCX retained",
  );
  setMode("selective");
  await upload();
  await visibleControlsFit(page.getByLabel("待发送文档"));
  await button("修改并导出").click();
  await dialog
    .getByRole("textbox", { name: "修改要求" })
    .fill("把九点改为十点。");
  await checkKeyboard(page, dialog.getByRole("textbox", { name: "修改要求" }));
  await db("生成修改预览").click();
  await db("确认修改").waitFor();
  const secondChoice = dialog.getByRole("checkbox", {
    name: "采纳第 2 处修改",
  });
  await secondChoice.uncheck();
  await visibleControlsFit(dialog);
  assert(await db("确认修改").isEnabled());
  const fits = await dialog.evaluate(
    (el) =>
      el.scrollWidth <= el.clientWidth + 1 &&
      el.getBoundingClientRect().right <= innerWidth,
  );
  assert(fits, "Revision dialog overflows a 375px viewport");
  await page.screenshot({ path: file("08-手机宽度-修改预览.png") });
  await db("确认修改").click();
  const selective = await download(
    page,
    db("下载完整 Word (.docx)"),
    "09-微信-选择采纳.docx",
  );
  assert.equal(await docxText(selective), await docxText(word));
  const help = dialog.getByLabel("微信下载帮助");
  await checkCopy(help, page, (s) => verifyArticle(squash(s)));
  await download(page, db("保存为 PDF"), "10-微信-选择采纳.pdf");
  assert.match(
    await help
      .getByRole("link", { name: "再次保存文件" })
      .getAttribute("download"),
    /\.pdf$/,
  );
  await checkCopy(help, page, (s) => verifyArticle(squash(s)));
  const retryFile = await download(
    page,
    help.getByRole("link", { name: "再次保存文件" }),
    "10-微信-再次保存.pdf",
  );
  assert(retryFile.equals(await fs.readFile(file("10-微信-选择采纳.pdf"))));
  await visibleControlsFit(dialog);
  await page.screenshot({ path: file("11-微信-导出与复制.png") });
  setMode("next");
  await db("继续修改").click();
  await dialog
    .getByRole("textbox", { name: /修改要求/ })
    .fill("将已采纳稿中的会议时间再延后一小时。");
  await db("生成修改预览").click();
  await db("确认修改").click();
  const next = await download(
    page,
    db("下载完整 Word (.docx)"),
    "12-续改-第二轮.docx",
  );
  assert.equal(
    await docxText(next),
    (await docxText(word)).replace(changed, changed.replace("十点", "十一点")),
  );
  assert(
    requests.some(
      (r) => r.mode === "next" && r.hasAppliedTime && !r.hasOriginalTime,
    ),
  );
  await db("关闭修改并导出").click();
  console.log(
    "PASS 375px WeChat exports and clipboard, visual keyboard geometry, selective acceptance and second-round editing",
  );
  await exerciseIntake({
    page,
    ctx,
    upload,
    button,
    composer,
    requests,
    setMode,
  });
  await button("+ 更多工具").click();
  const meter = page.getByRole("dialog", { name: "更多工具" });
  await meter.getByText("今日已发起 9 次请求", { exact: true }).waitFor();
  console.log(
    "PASS daily usage counter matches nine user requests, including the rejected patch",
  );
  await meter.getByRole("button", { name: "关闭更多工具" }).click();
  await exerciseLightChat(page, composer, button, setMode, requests);
}
async function exerciseLightChat(page, composer, button, setMode, requests) {
  const note =
    "复习资料起始标记" + "复习资料".repeat(4250) + "复习资料结尾标记";
  const send = async (mode, text) => {
    setMode(mode);
    const reply = page.waitForResponse((r) =>
      /\/(responses|chat\/completions)(?:\?|$)/.test(r.url()),
    );
    await composer.fill(text);
    await button("发送消息").click();
    await (await reply).finished();
  };
  await send("long-history", note);
  await button("+ 更多工具").click();
  const originalTitle = (
    await page.locator(".window-header-main-title:visible").innerText()
  ).trim();
  await button("提炼当前结论并开启轻量化新对话").click();
  const tools = page.getByRole("dialog", { name: "更多工具" });
  if (await tools.isVisible()) await button("关闭更多工具").click();
  const header = page.locator(".window-header-main-title:visible");
  await header.filter({ hasText: "轻量续聊" }).waitFor();
  await send("light-followup", "用一句话复述上次讨论的结论。");
  assert(
    requests.some(
      (r) =>
        r.mode === "light-followup" &&
        r.localSummary &&
        r.historyMarker &&
        !r.largeHistory,
    ),
    "New conversation should send a local excerpt without the original 17k characters",
  );
  await button("打开会话侧边栏").click();
  await page
    .getByText(originalTitle, { exact: true })
    .and(page.locator('[class*="chat-item-title"]'))
    .first()
    .click();
  await page.getByText(note, { exact: true }).first().waitFor();
  console.log(
    "PASS 17k Chinese history opens a new conversation with a local summary while its original remains accessible",
  );
}
async function enableMobileWeChat(page, ctx, base) {
  await page.setViewportSize({ width: 375, height: 812 });
  const session = await ctx.newCDPSession(page);
  await session.send("Network.setUserAgentOverride", {
    userAgent:
      "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Mobile MicroMessenger/8.0",
  });
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], {
    origin: base,
  });
  assert.match(
    await page.evaluate(() => navigator.userAgent),
    /MicroMessenger/,
  );
}
async function checkCopy(hint, page, verify) {
  await hint.getByText(/微信内置浏览器可能拦截下载/).waitFor();
  await hint.getByRole("button", { name: "复制纯文本" }).click();
  await hint.getByText("已复制纯文本", { exact: true }).waitFor();
  verify(await page.evaluate(() => navigator.clipboard.readText()));
}
async function visibleControlsFit(container) {
  const overflowing = await container
    .locator('button, label:has(input[type="checkbox"]), a[download]')
    .evaluateAll((elements) =>
      elements
        .filter((el) => el.offsetWidth)
        .filter((el) => {
          const box = el.getBoundingClientRect();
          return (
            box.left < -1 ||
            box.right > innerWidth + 1 ||
            el.scrollWidth > el.clientWidth + 1
          );
        })
        .map((el) => el.textContent.trim()),
    );
  assert.deepEqual(overflowing, [], "Controls overflow 375px");
}
async function checkKeyboard(page, input) {
  await input.focus();
  try {
    await page.evaluate(() => {
      Object.defineProperty(visualViewport, "height", {
        configurable: true,
        value: 462,
      });
      Object.defineProperty(visualViewport, "offsetTop", {
        configurable: true,
        value: 12,
      });
      visualViewport.dispatchEvent(new Event("resize"));
      visualViewport.dispatchEvent(new Event("scroll"));
    });
    await page.waitForFunction(() =>
      document.documentElement.hasAttribute("data-mobile-keyboard"),
    );
    const box = await input.boundingBox();
    assert(
      box && box.y >= 11 && box.y + box.height <= 475,
      "Input is obscured by the visual keyboard: " + JSON.stringify(box),
    );
    const list = page.locator('[class*="chat-body"]').first();
    if (!(await page.getByRole("dialog").count()) && (await list.count())) {
      const remaining = await list.evaluate(
        (el) => el.scrollHeight - el.clientHeight - el.scrollTop,
      );
      assert(
        remaining <= 5,
        "Pinned latest message is hidden after keyboard resize: " + remaining,
      );
    }
  } finally {
    await page.evaluate(() => {
      delete visualViewport.height;
      delete visualViewport.offsetTop;
      visualViewport.dispatchEvent(new Event("resize"));
    });
  }
}
async function intakePdf(context, count, scanned) {
  const page = await context.newPage();
  try {
    await page.setContent(
      '<meta charset="utf-8"><style>@page{size:A4;margin:16mm}section+section{break-before:page}</style>',
    );
    await page.evaluate(
      ({ count, scanned }) => {
        for (let i = 1; i <= count; i++) {
          const section = document.body.appendChild(
            document.createElement("section"),
          );
          const label = "PageMark" + String(i).padStart(2, "0");
          if (scanned) {
            const canvas = section.appendChild(
              document.createElement("canvas"),
            );
            const pen = canvas.getContext("2d");
            pen.font = "22px sans-serif";
            pen.fillText(label + " 课程安排", 8, 36);
          } else
            section.textContent =
              label +
              " " +
              "各小组提前准备课程材料，完成课程后按要求交回记录。".repeat(15);
        }
      },
      { count, scanned },
    );
    return await page.pdf({ preferCSSPageSize: true });
  } finally {
    await page.close();
  }
}
async function exerciseIntake({
  page,
  ctx,
  upload,
  button,
  composer,
  requests,
  setMode,
}) {
  await button("移除 课程通知.pdf").click();
  const ask = async (mode, text) => {
    setMode(mode);
    const response = page.waitForResponse((r) =>
      /\/(responses|chat\/completions)(?:\?|$)/.test(r.url()),
    );
    await composer.fill(text);
    await button("发送消息").click();
    await (await response).finished();
    await page.getByRole("button", { name: "发送消息" }).waitFor();
    const sent = requests.find((r) => r.mode === mode);
    assert(sent, "Missing provider request for " + mode);
    return sent;
  };
  const { Document, Paragraph, Packer } = require("docx");
  const doc = await Packer.toBuffer(
    new Document({
      sections: [
        {
          children: [
            new Paragraph("课程纪要正文已经传入"),
            new Paragraph("本次培训的作业如下。"),
          ],
        },
      ],
    }),
  );
  await upload({
    name: "可编辑纪要.docx",
    mimeType:
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    buffer: doc,
  });
  await button("修改并导出").click();
  await page
    .getByRole("textbox", { name: "修改要求" })
    .waitFor()
    .catch(async (error) => {
      throw new Error(
        "DOCX editor failed to show its form: " +
          (await page.getByRole("dialog").allInnerTexts()),
        { cause: error },
      );
    });
  setMode("word-revision");
  await page
    .getByRole("textbox", { name: "修改要求" })
    .fill("将已经传入改为已经校对。");
  await button("生成修改预览").click();
  await button("确认修改").click();
  const fromWord = await download(
    page,
    button("下载完整 Word (.docx)"),
    "13-原生Word-修订版.docx",
  );
  assert.equal(
    await docxText(fromWord),
    "课程纪要正文已经校对本次培训的作业如下。",
  );
  await button("关闭修改并导出").click();
  await button("问这份文档").click();
  assert((await ask("word-question", "纪要里面有什么？")).docxBody);

  const guarded = await intakePdf(ctx, 26, false);
  const count = requests.length;
  await upload({
    name: "长课件.pdf",
    mimeType: "application/pdf",
    buffer: guarded,
  });
  const range = page.getByRole("dialog", { name: "选择本次发送的内容" });
  await range.waitFor();
  assert.equal(requests.length, count, "Large PDF sent before range selection");
  await range.getByLabel("起始页码").fill("8");
  await range.getByLabel("结束页码").fill("9");
  await range.getByRole("button", { name: "按页码范围导入" }).click();
  await button("问这份文档").click();
  assert.deepEqual(
    (await ask("page-range", "概括所选页。")).guardedPages.sort(),
    ["PageMark08", "PageMark09"],
  );
  const scan = await intakePdf(ctx, 6, true);
  const beforeScan = requests.length;
  await upload({
    name: "无文字层.pdf",
    mimeType: "application/pdf",
    buffer: scan,
  });
  const dialog = page.getByRole("dialog", { name: "扫描版 PDF" });
  await dialog.getByLabel("结束页码").fill("6");
  await dialog.getByRole("button", { name: "转为图片并添加" }).click();
  await dialog.getByRole("alert").waitFor();
  assert.equal(
    requests.length,
    beforeScan,
    "Scan was sent before confirmation",
  );
  await dialog.getByLabel("起始页码").fill("2");
  await dialog.getByLabel("结束页码").fill("3");
  await dialog.getByRole("button", { name: "转为图片并添加" }).click();
  await button("问这份文档").click();
  assert.equal((await ask("scanned", "读这两页图中的文字。")).visionImages, 2);
  console.log(
    "PASS DOCX dual entry and extraction, 26-page PDF sends only pages 8-9, scan blocks over-limit and sends only selected images",
  );
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
