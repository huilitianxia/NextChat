#!/usr/bin/env node
// Run after yarn build. Only freshly created, isolated browser contexts are
// used. No local server, production account, model endpoint or Blob store.
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const pw = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const root = path.resolve(__dirname, "..");
const origin = "https://campus.localhost";
const apiCalls = [];
const errors = [];
const buckets = new Map();
let revision = 0;

function simulateStorage(route, body) {
  const id = route.request().headers()["x-nextchat-access-code"];
  const row = buckets.get(id);
  apiCalls.push(body.op);
  if (body.op === "read") {
    return route.fulfill({
      json:
        row && row.revision === body.revision
          ? { revision: body.revision, unchanged: true }
          : row || { revision: null, sealed: null },
    });
  }
  if ((row?.revision ?? null) !== body.revision)
    return route.fulfill({ status: 409, json: {} });
  assert.equal(body.op, "write");
  assert.match(body.sealed, /^C1[ZT]\./);
  assert.ok(!body.sealed.includes(id) && !body.sealed.includes("提问"));
  const saved = { sealed: body.sealed, revision: "test-" + ++revision };
  buckets.set(id, saved);
  return route.fulfill({ json: { revision: saved.revision } });
}

function serveAsset(route, url) {
  const file = url.pathname;
  const chunk = file.startsWith("/_next/static/");
  const dir = path.join(
    root,
    file === "/" ? ".next/server/app" : chunk ? ".next" : "public",
  );
  const name =
    file === "/"
      ? "index.html"
      : decodeURIComponent(file.slice(chunk ? "/_next/".length : 1));
  const filename = path.resolve(dir, name);
  if (
    !filename.startsWith(dir + path.sep) ||
    !fs.statSync(filename, { throwIfNoEntry: false })?.isFile()
  ) {
    errors.push("Missing static file: " + file);
    return route.fulfill({ status: 404, body: "missing asset" });
  }
  const types = {
    ".js": "application/javascript",
    ".html": "text/html; charset=utf-8",
    ".css": "text/css",
    ".mjs": "application/javascript",
  };
  return route.fulfill({
    path: filename,
    contentType: types[path.extname(filename)],
  });
}

async function device(
  browser,
  { mobile = false, canSync = false, blockChunk, replyGate } = {},
) {
  const context = await browser.newContext({
    viewport: mobile
      ? { width: 390, height: 844 }
      : { width: 1440, height: 900 },
    hasTouch: mobile,
    isMobile: mobile,
    locale: "zh-CN",
    serviceWorkers: "block",
    colorScheme: mobile ? "dark" : "light",
  });
  await context.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (text) => {
          window.copied = text;
        },
      },
    });
  });
  const prompts = [];
  context.on("page", (page) =>
    page.on("pageerror", (error) => errors.push(error.message)),
  );
  await context.route(/^https?:\/\//, async (route) => {
    try {
      const request = route.request();
      const url = new URL(request.url());
      const key = url.pathname;
      if (
        url.hostname === "www.googletagmanager.com" ||
        key.startsWith("/_vercel/")
      ) {
        return await route.fulfill({
          contentType: "application/javascript",
          body: "",
        });
      }
      if (url.origin !== origin) return await route.abort();
      if (
        key.startsWith("/_next/static/chunks/") &&
        key.endsWith(".js") &&
        blockChunk?.()
      ) {
        return await route.fulfill({
          status: 503,
          body: "fixture: asset unavailable",
        });
      }
      if (!key.startsWith("/api/")) return await serveAsset(route, url);
      if (key === "/api/config")
        return await route.fulfill({
          json: {
            needCode: true,
            hideUserApiKey: true,
            defaultModel: "gpt-6.3-astra",
          },
        });
      if (key === "/api/auth/verify") {
        const { code } = request.postDataJSON();
        return await route.fulfill({
          json: {
            name: "测试同学",
            badge: "校",
            greeting: "今天想了解什么？",
            major: "research",
            identityId: code === "fixture-A" ? "student-a" : "student-b",
            canSync,
          },
        });
      }
      if (key === "/api/chat-sync")
        return await simulateStorage(route, request.postDataJSON());
      if (key.endsWith("/chat/completions")) {
        const { stream, messages } = request.postDataJSON();
        if (!stream)
          return await route.fulfill({
            json: { choices: [{ message: { content: "题目笔记" } }] },
          });
        prompts.push(messages);
        if (replyGate) await replyGate;
        const last = messages
          .filter((msg) => msg.role === "user")
          .at(-1).content;
        const reply = { choices: [{ delta: { content: "答复" + last } }] };
        return await route.fulfill({
          contentType: "text/event-stream",
          body: "data: " + JSON.stringify(reply) + "\n\ndata: [DONE]\n\n",
        });
      }
      await route.fulfill({ json: { data: [], models: [] } });
    } catch (e) {
      errors.push(e.message);
      await route.abort().catch(() => {});
    }
  });
  async function tab() {
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    const button = (name) =>
      page
        .locator("button:visible")
        .and(page.getByRole("button", { name, exact: true }))
        .first();
    const editor = page
      .locator('textarea[aria-label="消息输入框"]:visible')
      .first();
    const text = (value) => page.getByText(value, { exact: true }).first();
    async function login(url = origin + "/#/chat", code = "fixture-A") {
      await page.goto(url);
      await page.locator("#friend-password").fill(code);
      await button("进入专属空间").click();
      await editor.waitFor();
    }
    async function send(question) {
      await editor.fill(question);
      await button("发送消息").click();
      await text("答复" + question).waitFor();
      await page.waitForFunction(
        () =>
          document.querySelector('textarea[aria-label="消息输入框"]')?.value ===
          "",
      );
    }
    async function history() {
      if (mobile)
        await page
          .locator(
            'button[aria-label*="侧边栏"]:visible,button[aria-label*="会话列表"]:visible,button[aria-label*="菜单"]:visible',
          )
          .first()
          .click();
      await button("跨设备续聊").waitFor();
    }
    async function handoff() {
      await history();
      await button("跨设备续聊").click();
    }
    async function copyLink() {
      await handoff();
      await button("生成续聊码").click();
      await button("复制续聊链接").click();
      await page.waitForFunction(() => !!window.copied);
      const link = await page.evaluate(() => window.copied);
      assert.ok(link.startsWith(locationPrefix()));
      assert.ok(!link.includes("fixture-A"));
      assert.equal(
        await page.locator("[data-campus-dialog] svg title").count(),
        1,
      );
      await button("关闭跨设备续聊").click();
      return link;
    }
    return {
      page,
      button,
      editor,
      text,
      login,
      send,
      history,
      handoff,
      copyLink,
      prompts,
      tab,
    };
  }
  return tab();
}
function locationPrefix() {
  return origin + "/#/continue=";
}

async function handoffFlow(browser) {
  const pc = await device(browser),
    phone = await device(browser, { mobile: true });
  await pc.login();
  await pc.send("简述回声的成因");
  const link = await pc.copyLink();
  await phone.login(link);
  await phone.button("接收并继续聊").waitFor();
  assert.equal(phone.prompts.length, 0);
  assert.ok(!phone.page.url().includes("continue="));
  await phone.button("接收并继续聊").click();
  await phone.text("答复简述回声的成因").waitFor();
  await phone.send("再出一道题");
  assert.ok(
    phone.prompts[0].some(
      (m) => m.role === "user" && m.content === "简述回声的成因",
    ),
  );
  const back = await phone.copyLink();
  await pc.editor.fill("保留未发草稿");
  const [picker] = await Promise.all([
    pc.page.waitForEvent("filechooser"),
    pc.button("添加图片、PDF、Word 或文本文件").click(),
  ]);
  await picker.setFiles({
    name: "收到的文本文件.txt",
    mimeType: "text/plain",
    buffer: Buffer.from(back.slice(locationPrefix().length)),
  });
  await pc.button("接收并继续聊").click();
  await pc.text("答复再出一道题").waitFor();
  assert.equal(await pc.editor.inputValue(), "保留未发草稿");
  assert.equal(pc.prompts.length, 1);
  await pc.page.goto(back);
  await pc.button("打开已有对话").click();
  const stranger = await device(browser);
  await stranger.login(back, "fixture-B");
  await stranger.page
    .getByRole("alert")
    .filter({ hasText: "无法解密" })
    .waitFor();
  assert.equal(await stranger.text("答复再出一道题").count(), 0);
  assert.equal(apiCalls.length, 0);
  console.log(
    "PASS manual handoff, confirmation, attachment routing, duplicate and identity checks",
  );
}

async function fileFlow(browser) {
  const pc = await device(browser),
    phone = await device(browser, { mobile: true });
  // A nonrepeating text forces the file route even with native compression.
  const question = Array.from({ length: 3800 }, (_, i) =>
    String.fromCharCode(0x4e00 + ((i * 7919) % 20000)),
  ).join("");
  await pc.login();
  await pc.send(question);
  await pc.handoff();
  await pc.button("生成续聊码").click();
  const [download] = await Promise.all([
    pc.page.waitForEvent("download"),
    pc.button("下载加密文件").click(),
  ]);
  const bytes = fs.readFileSync(await download.path());
  assert.ok(bytes.byteLength > 6000 && !bytes.includes(question));
  assert.equal(await pc.button("复制续聊链接").count(), 0);
  await phone.login(origin + "/#/continue");
  await phone.page.getByLabel("选择续聊文件", { exact: true }).setInputFiles({
    name: download.suggestedFilename(),
    mimeType: "text/plain",
    buffer: bytes,
  });
  await phone.button("接收并继续聊").click();
  await phone.text("答复" + question).waitFor();
  assert.equal(phone.prompts.length, 0);
  assert.equal(apiCalls.length, 0);
  console.log("PASS encrypted download and full-length mobile import");
}

async function tabFlow(browser) {
  const first = await device(browser);
  await first.login();
  await first.send("同一浏览器");
  const second = await first.tab();
  await second.page.goto(origin + "/#/chat");
  await second.text("答复同一浏览器").waitFor();
  await second.editor.fill("另一个标签页的独立草稿");
  await first.send("第一窗口追问");
  await second.page.bringToFront();
  await second.text("答复第一窗口追问").waitFor();
  assert.equal(await second.editor.inputValue(), "另一个标签页的独立草稿");
  // Leave a stale title editor open while another tab commits a rename.
  for (const view of [second, first]) {
    await view.page.bringToFront();
    const pencil = view.page
      .locator('button[aria-label^="重命名对话 "]')
      .first();
    await pencil.focus();
    await pencil.click();
    await view.page
      .getByLabel("对话名称")
      .fill(view === first ? "已改名" : "旧窗口");
  }
  await first.button("保存").click();
  await second.page.bringToFront();
  await second.page.locator('button[aria-label="重命名对话 已改名"]').waitFor();
  await second.button("保存").click();
  await second.page
    .getByRole("alert")
    .filter({ hasText: "名称已有更新" })
    .waitFor();
  await second.button("取消").click();
  await second.page.reload();
  await second.editor.waitFor();
  await second.page.locator('button[aria-label="重命名对话 已改名"]').waitFor();
  assert.equal(await second.editor.inputValue(), "另一个标签页的独立草稿");
  assert.equal(first.prompts.length, 2);
  console.log(
    "PASS tab updates, conflicting renames, draft isolation and reload",
  );
}

async function mobileRenameFlow(browser) {
  const phone = await device(browser, { mobile: true });
  const { page, button, editor } = phone;
  const name = page.getByLabel("对话名称");
  await phone.login();
  await phone.send("物理实验");
  await button("新建对话").click();
  await phone.send("复习计划");
  await editor.fill("仍在编辑的草稿");
  await phone.history();
  const title = button("复习计划");
  await title.waitFor();
  const handle = page.getByRole("button", { name: "拖动排序 复习计划" });
  await handle.waitFor();
  assert.equal(
    await title.getAttribute("data-rfd-drag-handle-draggable-id"),
    null,
  );

  if (browser.browserType().name() === "chromium") {
    // Lifting a finger over the new backdrop must not dismiss the dialog.
    const session = await page.context().newCDPSession(page);
    // The drawer starts outside the viewport. Wait for the slide to finish
    // before using physical touch coordinates instead of a locator click.
    await title.tap({ trial: true });
    const box = await title.boundingBox();
    await session.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }],
    });
    await name.waitFor();
    await session.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    await session.detach();
    await page.waitForFunction(
      () => document.activeElement?.getAttribute("aria-label") === "对话名称",
    );
    await name.fill("不保存");
    await button("取消").tap();
    await title.waitFor();
  }

  await button("对话操作 物理实验").tap();
  await button("重命名").tap();
  assert.equal(await name.inputValue(), "物理实验");
  await name.fill("   ");
  assert.ok(await button("保存").isDisabled());
  await name.fill("  实验报告  ");
  await name.dispatchEvent("compositionstart");
  await name.press("Enter");
  assert.ok(await name.isVisible());
  await name.dispatchEvent("compositionend");
  await button("保存").tap();
  await button("实验报告").waitFor();
  assert.equal(await title.getAttribute("aria-current"), "true");
  await button("对话操作 实验报告").tap();
  await button("置顶对话").tap();
  const rows = page.locator("[data-rfd-draggable-id]:visible");
  await rows.first().locator('[title="已置顶"]').waitFor();
  assert.ok((await rows.first().innerText()).includes("实验报告"));
  assert.equal(await rows.last().getAttribute("data-has-draft"), "true");
  assert.ok(!(await rows.last().innerText()).includes("仍在编辑的草稿"));
  await button("返回当前对话").tap();
  await editor.waitFor();
  assert.equal(await editor.inputValue(), "仍在编辑的草稿");
  await page.reload();
  await editor.waitFor();
  await phone.history();
  await rows.first().locator('[title="已置顶"]').waitFor();
  await button("对话操作 实验报告").tap();
  await button("取消置顶").tap();
  await rows
    .first()
    .getByRole("button", { name: "复习计划", exact: true })
    .waitFor();
  await button("实验报告").tap();
  await phone.text("答复物理实验").waitFor();
  assert.equal(phone.prompts.length, 2);
  console.log(
    "PASS mobile rename, IME, pinned order, draft, reload and normal navigation",
  );
}

async function composerFlow(browser) {
  const view = await device(browser, { mobile: true });
  const { page, editor, button } = view;
  await view.login();
  await view.send("del");
  await view.send("new");
  await view.text("答复del").waitFor();
  await editor.fill(":de");
  await view.text("删除聊天").waitFor();
  await editor.fill("已经换成普通问题了");
  await view.text("删除聊天").waitFor({ state: "hidden" });
  await editor.fill("：del");
  await button("发送消息").tap();
  await button("取消").tap();
  await view.text("答复new").waitFor();
  await editor.fill("一行\n两行\n三行");
  await page.waitForFunction(() => {
    const input = document.getElementById("chat-input");
    return input.rows === 3 && input.scrollHeight <= input.clientHeight + 1;
  });
  await editor.fill("第一行\n第二行\n第三行\n第四行\n第五行\n第六行");
  await editor.evaluate((e) => e.setSelectionRange(1, 8));
  await button("展开编辑草稿").tap();
  const expanded = page.getByLabel("完整草稿");
  await expanded.waitFor();
  await page.waitForFunction(
    () => document.activeElement?.getAttribute("aria-label") === "完整草稿",
  );
  assert.deepEqual(
    await expanded.evaluate((e) => [e.selectionStart, e.selectionEnd]),
    [1, 8],
  );
  await expanded.evaluate((e) => e.setSelectionRange(2, 7));
  await button("完成").tap();
  await page.waitForFunction(() => document.activeElement?.id === "chat-input");
  assert.deepEqual(
    await editor.evaluate((e) => [e.selectionStart, e.selectionEnd]),
    [2, 7],
  );
  assert.equal(view.prompts.length, 2);
  console.log(
    "PASS literal commands, delete confirmation, composer sizing and selection",
  );
}

async function optInFlow(browser) {
  const pc = await device(browser, { canSync: true }),
    phone = await device(browser, { canSync: true, mobile: true });
  await pc.login();
  await pc.send("仅在本机");
  await pc.button("新建对话").click();
  await pc.send("电脑提问");
  assert.equal(apiCalls.length, 0);
  await pc.handoff();
  await pc.page.locator("summary").filter({ hasText: "加入本机已有" }).click();
  const checks = pc.page.locator('details[open] label input[type="checkbox"]');
  assert.equal(await checks.count(), 2);
  await checks.first().check();
  for (const side of [pc, phone]) {
    if (side === phone) {
      await phone.login();
      await phone.handoff();
    }
    await side.button("在此设备开启同步").click();
    await side.page
      .getByText(/已同步.*1 段对话/)
      .first()
      .waitFor();
    await side.button("关闭跨设备续聊").click();
  }
  await phone.history();
  const chats = phone.page.locator(
    "[data-rfd-draggable-id]:visible,[data-rbd-draggable-id]:visible",
  );
  assert.equal(await chats.filter({ hasText: "仅在本机" }).count(), 0);
  await chats
    .filter({ hasText: /电脑提问|题目笔记/ })
    .first()
    .click();
  await phone.text("答复电脑提问").waitFor();
  assert.equal(phone.prompts.length, 0);
  console.log("PASS opt-in and selection with in-memory storage");
}

async function findFlow(browser) {
  const phone = await device(browser, { mobile: true });
  const { page, button, editor } = phone;
  const catalogRequests = [];
  page.on("request", (r) => {
    if (new URL(r.url()).pathname === "/prompts.json") catalogRequests.push(1);
  });
  await phone.login();
  await phone.send("混响实验第一章");
  await button("新建对话").tap();
  await phone.send("混响实验第二章");
  await editor.fill("先保留这一段");
  await button("+ 更多工具").tap();
  await button("查找工具").tap();
  const finder = page.getByRole("combobox", { name: "搜索模板与操作" });
  await finder.fill("工程推导");
  await page.getByRole("option").first().click();
  await page.waitForFunction(() =>
    document.getElementById("chat-input")?.value.includes("量纲与单位"),
  );
  assert.ok((await editor.inputValue()).startsWith("先保留这一段"));
  await page.keyboard.press("Control+k");
  await finder.fill("混响实验");
  await button("在对话中查找「混响实验」").click();
  const search = page.getByRole("searchbox", { name: "搜索全部对话" });
  await search.waitFor();
  assert.equal(await search.inputValue(), "混响实验");
  const results = page
    .locator("[data-campus-dialog]")
    .getByRole("button", { name: /答复混响实验/ });
  await page.getByLabel("消息类型").selectOption("assistant");
  await results.first().waitFor();
  assert.equal(await results.count(), 2);
  await results.first().tap();
  await button("下一条搜索结果").tap();
  await page
    .locator("[data-collected]")
    .filter({ hasText: "答复混响实验第一章" })
    .first()
    .waitFor();
  await button("返回搜索结果").tap();
  assert.equal(await search.inputValue(), "混响实验");
  assert.equal(await page.getByLabel("消息类型").inputValue(), "assistant");
  await results.first().tap();
  await page
    .locator("[data-collected]")
    .filter({ hasText: "答复混响实验第二章" })
    .first()
    .waitFor();
  await button("关闭搜索导航").tap();
  assert.ok((await editor.inputValue()).startsWith("先保留这一段"));
  assert.equal(phone.prompts.length, 2);
  assert.equal(catalogRequests.length, 0);
  assert.ok(!decodeURIComponent(page.url()).includes("混响实验"));
  console.log(
    "PASS mobile action lookup, search scopes, result traversal and draft safety",
  );
}

async function photoFlow(browser) {
  const { page, button, login, editor, prompts } = await device(browser, {
    mobile: true,
  });
  await login();
  await editor.fill("请比较图片");
  const [picker] = await Promise.all([
    page.waitForEvent("filechooser"),
    page
      .locator(
        'button[aria-label*="添加图片"]:visible,button[title^="图片、PDF"]:visible,button[title^="添加文件或图片"]:visible',
      )
      .first()
      .click(),
  ]);
  const content = fs.readFileSync(
    path.join(root, "public/icons/campus-512.png"),
  );
  await picker.setFiles(
    ["sample-a", "sample-b"].map((name) => ({
      name: name + ".png",
      mimeType: "image/png",
      buffer: content,
    })),
  );
  await button("预览第 2 张图片").tap();
  const preview = page.locator("[data-image-zoom]");
  await preview.getByAltText("第 2 张图片").waitFor();
  await button("放大图片").tap();
  assert.ok(Number(await preview.getAttribute("data-image-zoom")) > 1);
  await button("顺时针旋转").tap();
  assert.equal(await preview.getAttribute("data-rotation"), "90");
  await button("上一张").tap();
  await preview.getByAltText("第 1 张图片").waitFor();
  assert.equal(await preview.getAttribute("data-rotation"), "0");
  await button("关闭图片预览").tap();
  assert.equal(await editor.inputValue(), "请比较图片");
  assert.equal(prompts.length, 0);
  await button("移除第 1 张图片").tap();
  await button("预览第 2 张图片").waitFor({ state: "hidden" });
  await button("发送消息").tap();
  await page
    .getByRole("button", { name: "查看第 1 张图片，共 1 张", exact: true })
    .click();
  await preview.getByAltText("第 1 张图片").waitFor();
  await page.keyboard.press("Escape");
  await preview.waitFor({ state: "hidden" });
  await editor.waitFor();
  assert.equal(prompts.length, 1);
  assert.equal(
    prompts[0]
      .filter((m) => m.role === "user")
      .at(-1)
      .content.filter((c) => c.type === "image_url").length,
    1,
  );
  console.log(
    "PASS multi-image draft, reversible viewing, remove exactly one and open sent photo",
  );
}

async function quoteFlow(browser) {
  const { page, button, login, editor, prompts } = await device(browser, {
    mobile: true,
  });
  await login();
  await editor.fill("第一段材料\n\n需要推导的公式\n\n结论与误差");
  await button("发送消息").click();
  await page
    .locator("[data-assistant-message] p")
    .filter({ hasText: "结论与误差" })
    .waitFor();
  await editor.fill("我写的草稿");
  await button("更多回复操作").click();
  await button("引用追问").click();
  const choices = page.getByRole("group", { name: "回复段落" });
  await choices.getByText("结论与误差", { exact: true }).click();
  await choices.getByText("答复第一段材料", { exact: true }).click();
  await button("只看已选").click();
  assert.equal(await choices.getByRole("button", { pressed: true }).count(), 2);
  await button("加入草稿").click();
  const undo = button("撤回引用");
  await undo.waitFor();
  const draft = await editor.inputValue();
  assert.ok(draft.startsWith("我写的草稿"));
  assert.ok(
    draft.includes("> 答复第一段材料") && draft.includes("> 结论与误差"),
  );
  assert.ok(draft.indexOf("第一段") < draft.indexOf("结论"));
  assert.ok(!draft.includes("需要推导的公式"));
  await editor.fill(draft + "后来补充的问题");
  await undo.click();
  assert.equal(await editor.inputValue(), "我写的草稿\n\n后来补充的问题");
  assert.equal(prompts.length, 1);
  console.log(
    "PASS quote by paragraph, preserve original order and undo only the inserted quote",
  );
}

async function backgroundFlow(browser) {
  let complete;
  const replyGate = new Promise((resolve) => {
    complete = resolve;
  });
  const { page, editor, button, login, history, text, prompts } = await device(
    browser,
    { mobile: true, replyGate },
  );
  try {
    await login();
    await editor.fill("背景中的提问");
    await button("发送消息").click();
    await button("停止生成").waitFor();
    await history();
    await button("新建对话").tap();
    await editor.fill("另一段里的草稿");
    await history();
    await page.locator('[data-activity="writing"]').waitFor();
    complete();
    const ready = page.locator('[data-activity="ready"]');
    await ready.waitFor();
    assert.equal(await ready.count(), 1);
    await ready.locator("button[aria-describedby]").first().tap();
    await text("答复背景中的提问").waitFor();
    await history();
    const other = page.locator("[data-has-draft]");
    await other.waitFor();
    assert.equal(await ready.count(), 0);
    await other.locator("button[aria-describedby]").first().tap();
    await page.waitForFunction(
      () => document.getElementById("chat-input")?.value === "另一段里的草稿",
    );
    assert.equal(prompts.length, 1);
    console.log("PASS background reply, unread marker and second chat draft");
  } finally {
    complete();
  }
}

async function degradedFlow(browser) {
  let blocked = false;
  const phone = await device(browser, {
    mobile: true,
    blockChunk: () => blocked,
  });
  const { page, editor, button } = phone;
  await phone.login();
  await button("语音听写").waitFor();
  blocked = true;
  await phone.send("网络波动时答复仍然可读");
  const notice = page
    .locator('[role="status"]')
    .filter({ hasText: "已显示原文" });
  await notice.waitFor();
  await page
    .locator("[data-plain-message]")
    .filter({ hasText: "答复网络波动" })
    .waitFor();
  await editor.fill("已经写好下一句");
  blocked = false;
  await notice.getByRole("button").click();
  await page
    .locator(".markdown-body p")
    .filter({ hasText: "答复网络波动" })
    .waitFor();
  await notice.waitFor({ state: "hidden" });
  await page.getByText("Word", { exact: false }).first().waitFor();
  assert.equal(await editor.inputValue(), "已经写好下一句");
  assert.equal(phone.prompts.length, 1);
  console.log(
    "PASS missing reply assets, readable text, local retry without resending or losing drafts",
  );
}

(async () => {
  assert.ok(
    fs.existsSync(path.join(root, ".next/server/app/index.html")),
    "Run the web production build first.",
  );
  const engine = process.argv.includes("--webkit") ? "webkit" : "chromium";
  const browser = await pw[engine].launch({
    headless: true,
    ...(engine === "chromium" && process.env.CHROME_CHANNEL
      ? { channel: process.env.CHROME_CHANNEL }
      : {}),
  });
  try {
    await handoffFlow(browser);
    await fileFlow(browser);
    await tabFlow(browser);
    await mobileRenameFlow(browser);
    await composerFlow(browser);
    await findFlow(browser);
    await degradedFlow(browser);
    await backgroundFlow(browser);
    await quoteFlow(browser);
    await photoFlow(browser);
    await optInFlow(browser);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(
    e.message.replace(/C1[ZT]\.[\w.-]+/g, "[encrypted transfer]").slice(0, 500),
  );
  process.exitCode = 1;
});
