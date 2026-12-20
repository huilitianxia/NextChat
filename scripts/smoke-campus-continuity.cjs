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

async function device(browser, { mobile = false, canSync = false } = {}) {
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
    name: "示例.campus-chat (2).txt",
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
  await second.page.reload();
  await second.editor.waitFor();
  assert.equal(await second.editor.inputValue(), "另一个标签页的独立草稿");
  assert.equal(first.prompts.length, 2);
  console.log("PASS tab updates, draft isolation and reload");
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
