// Run via smoke-document-revision.cjs <standalone/server.js> <output-dir> --image-report
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs/promises");
const JSZip = require("jszip");
const title = "二阶系统阻尼响应实验报告";
const plots = [
  {
    id: 1,
    damping: 0.7,
    w: 900,
    h: 300,
    color: "#126eb0",
    caption: "图1 阻尼比 0.7 的响应",
  },
  {
    id: 2,
    damping: 0.4,
    w: 760,
    h: 320,
    color: "#c25b24",
    caption: "图2 阻尼比 0.4 的响应",
  },
];
const aside = "两幅响应图已整理到报告中。";
const fence = String.fromCharCode(96).repeat(3);
const answer = [
  aside,
  '<export_doc title="' + title + '">',
  "## 实验条件",
  "采用单位阶跃输入，自然频率为 \\(\\omega_n=4\\) rad/s，比较两种阻尼比。下表为理论计算值。",
  "| 阻尼比 | 超调量 | 峰值时间 |",
  "|---|---|---|",
  "| 0.7 | 4.60% | 1.10 秒 |",
  "| 0.4 | 25.38% | 0.86 秒 |",
  "",
  "![图1 阻尼比 0.7 的响应](upload://img_1)",
  "",
  "![图2 阻尼比 0.4 的响应](upload://img_2)",
  "",
  "## 比较结论",
  "峰值时间由下式给出。",
  "\\[t_p=\\frac{\\pi}{\\omega_n\\sqrt{1-\\zeta^2}}\\]",
  "阻尼比较小时，首次峰值提前，超调量增大。",
  "",
  "表1计算复核",
  fence + "python",
  "print('audit_only_marker')",
  fence,
  "</export_doc>",
].join("\n");
const calls = [],
  scoped = [];
function forRequest(body) {
  const message = (body.messages || body.input || [])
    .filter((m) => m.role === "user")
    .at(-1);
  if (!body.stream) return "响应分析";
  const parts = Array.isArray(message?.content) ? message.content : [];
  const text = JSON.stringify(message?.content);
  if (text?.includes("改为实验对象与条件")) {
    const request = JSON.parse(
      typeof message.content === "string"
        ? message.content
        : parts.find((p) => p.text?.includes("items")).text,
    );
    scoped.push(request);
    return JSON.stringify({
      edits: request.items.map((p) => ({
        id: p.id,
        before: p.text,
        after: "实验对象与条件",
      })),
    });
  }
  if (text?.includes("缺失引用检查"))
    return '<export_doc title="缺失引用检查">\n应插入原图。\n\n![无法找到的图](upload://img_999)\n</export_doc>';
  if (text?.includes("再用一句话说明结论")) return "提高阻尼比可减小超调量。";
  calls.push(
    parts
      .filter((p) => p.type === "image_url" || p.type === "input_image")
      .map((p) => {
        const i = parts.indexOf(p);
        return {
          priorLabel: parts[i - 1]?.text,
          embedded: /^data:image\/[^;]+;base64,/.test(
            p.image_url?.url ?? p.image_url ?? "",
          ),
        };
      }),
  );
  return answer;
}
async function plotFiles(page, file) {
  const files = [];
  for (const spec of plots) {
    const data = await page.evaluate(({ id, damping: z, w, h, color }) => {
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const p = canvas.getContext("2d");
      p.fillStyle = "#fafbf9";
      p.fillRect(0, 0, w, h);
      p.fillStyle = color;
      p.fillRect(0, 0, 9, h);
      p.font = "bold 22px sans-serif";
      p.fillText("二阶阶跃响应   /   ζ = " + z, 44, 38);
      const x = 52,
        y = h - 45,
        dx = (w - x - 38) / 3,
        dy = (y - 62) / 1.5;
      p.strokeStyle = "#c9d4d6";
      p.fillStyle = "#31404a";
      p.font = "15px sans-serif";
      for (let j = 0; j <= 3; j++) {
        const xx = x + j * dx,
          yy = y - j * 0.5 * dy;
        p.beginPath();
        p.moveTo(xx, 62);
        p.lineTo(xx, y);
        p.moveTo(x, yy);
        p.lineTo(w - 38, yy);
        p.stroke();
        p.fillText(j, x + j * dx - 3, h - 22);
        p.fillText((j * 0.5).toFixed(1), 18, yy + 5);
      }
      p.fillText("t / s", w - 53, h - 4);
      const k = Math.sqrt(1 - z * z);
      p.strokeStyle = color;
      p.lineWidth = 4;
      p.beginPath();
      for (let i = 0; i <= 400; i++) {
        const t = (3 * i) / 400,
          response =
            1 -
            Math.exp(-4 * z * t) *
              (Math.cos(4 * k * t) + (z / k) * Math.sin(4 * k * t));
        if (i) p.lineTo(x + t * dx, y - response * dy);
        else p.moveTo(x, y);
      }
      p.stroke();
      return canvas.toDataURL("image/png").split(",")[1];
    }, spec);
    const name = "输入-图" + spec.id + ".png",
      buffer = Buffer.from(data, "base64");
    await fs.writeFile(file(name), buffer);
    files.push({ name, buffer, mimeType: "image/png" });
  }
  return files;
}
function contentCheck(text) {
  for (const term of [
    "实验条件",
    "超调量",
    "4.60%",
    "25.38%",
    "峰值时间",
    "阻尼比较小时",
  ])
    assert(text.includes(term), "Missing body: " + term);
  for (const wrong of [
    aside,
    "audit_only_marker",
    "表1计算复核",
    "在此插入",
    "upload://",
    "\\sqrt",
    "\\frac",
    "<export_doc",
  ])
    assert(!text.includes(wrong), "Unexpected in manuscript: " + wrong);
}

// Count chart-specific colors in the PDF after an independent Poppler render.
// A DOM image with valid naturalWidth could still be clipped or omitted in print.
function checkPrintedFigures(path, pages) {
  const pixels = [0, 0];
  for (let i = 1; i <= pages; i++) {
    const raster = execFileSync(
      process.env.PDFTOPPM_BIN || "pdftoppm",
      ["-f", String(i), "-l", String(i), "-singlefile", "-r", "96", path],
      { windowsHide: true, maxBuffer: 24 * 1024 * 1024 },
    );
    const header = /^P6\s+(\d+)\s+(\d+)\s+255\r?\n/.exec(
      raster.subarray(0, 160).toString("latin1"),
    );
    assert(header, "Expected RGB PPM from Poppler");
    for (let pos = header[0].length; pos < raster.length; pos += 3) {
      const r = raster[pos],
        g = raster[pos + 1],
        b = raster[pos + 2];
      if (
        Math.abs(r - 18) < 20 &&
        Math.abs(g - 110) < 20 &&
        Math.abs(b - 176) < 20
      )
        pixels[0]++;
      if (
        Math.abs(r - 194) < 20 &&
        Math.abs(g - 91) < 20 &&
        Math.abs(b - 36) < 20
      )
        pixels[1]++;
    }
  }
  assert(
    pixels.every((n) => n > 450),
    "Both uploaded charts must leave visible ink in the PDF: " + pixels,
  );
  return pixels;
}
async function verifyWord(bytes, page) {
  const zip = await JSZip.loadAsync(bytes, { checkCRC32: true });
  const xml = await zip.file("word/document.xml").async("string");
  const rel = await zip.file("word/_rels/document.xml.rels").async("string");
  assert(
    xml.includes("<m:f>") && xml.includes("<m:rad>") && xml.includes("<w:tbl>"),
    "Native editable equation/table missing",
  );
  const visibleText = Array.from(
    xml.matchAll(/<(?:w|m):t(?:\s[^>]*)?>([\s\S]*?)<\/(?:w|m):t>/g),
    (match) => match[1],
  ).join("");
  contentCheck(visibleText);
  const media = [];
  for (const match of xml.matchAll(/<a:blip\b[^>]*\br:embed="([^"]+)"/g)) {
    const row = [...rel.matchAll(/<Relationship\b[^>]+>/g)]
      .map((x) => x[0])
      .find((x) => x.includes('Id="' + match[1] + '"'));
    const target = row?.match(/Target="([^"]+)"/)?.[1];
    assert(
      target && target.startsWith("media/"),
      "Expected embedded media relationship",
    );
    const raw = await zip.file("word/" + target).async("base64");
    const pixels = await page.evaluate(async (data) => {
      const image = new Image();
      image.src = "data:image/png;base64," + data;
      await image.decode();
      const c = document.createElement("canvas");
      c.width = image.naturalWidth;
      c.height = image.naturalHeight;
      const p = c.getContext("2d");
      p.drawImage(image, 0, 0);
      return {
        w: c.width,
        h: c.height,
        color: Array.from(p.getImageData(4, 64, 1, 1).data),
      };
    }, raw);
    media.push(pixels);
  }
  assert.equal(media.length, 2);
  const extents = [
    ...xml.matchAll(/<wp:extent\b[^>]*\bcx="(\d+)"[^>]*\bcy="(\d+)"/g),
  ];
  assert.equal(extents.length, 2);
  media.forEach((image, i) => {
    const { w, h } = plots[i];
    assert.equal(image.w / image.h, w / h);
    const [r, , b] = image.color;
    assert(i === 0 ? b > r + 50 : r > b + 50);
    const x = Number(extents[i][1]),
      y = Number(extents[i][2]);
    assert(
      Math.abs(x / y - w / h) < 0.012 && x <= 7 * 914400 && x > 0,
      "Distorted or oversized figure",
    );
  });
  return media;
}

async function checkWorkspace({ page, button, download, file, parsePdf }) {
  const direct = await download(
    page,
    button("下载 PDF (.pdf)"),
    "双图报告-直接下载.pdf",
  );
  const pages = await parsePdf(direct);
  contentCheck(pages.join("").replace(/\s/g, ""));
  checkPrintedFigures(file("双图报告-直接下载.pdf"), pages.length);
  const originalCalls = calls.length;
  await button("预览与修改").click();
  const editor = page.getByRole("dialog", { name: "预览与修改", exact: true });
  const act = (name) => editor.getByRole("button", { name, exact: true });
  const ready = () =>
    editor.locator("[data-target]").first().waitFor({ timeout: 30000 });
  await ready();
  assert.equal(
    await editor.getByLabel("选择页码").locator("option").count(),
    pages.length,
  );
  assert(
    await editor.evaluate(
      (el) => el.clientWidth <= 375 && el.scrollWidth === el.clientWidth,
    ),
  );
  await page.screenshot({ path: file("375-报告预览.png") });
  await act("表格").click();
  const b2 = act("修改表 1 · B2");
  await b2.click();
  const field = editor.getByLabel("修改选中内容");
  assert.equal(await field.inputValue(), "4.60%");
  await field.fill("4.61%");
  await page.setViewportSize({ width: 375, height: 444 });
  await page.waitForTimeout(250);
  const box = await act("应用修改").boundingBox();
  assert(
    box && box.y + box.height <= 445,
    "The editor must keep the apply action above the keyboard",
  );
  await act("应用修改").click();
  await page.setViewportSize({ width: 375, height: 812 });
  await b2.waitFor();
  assert.equal(await b2.innerText(), "4.61%");
  await act("撤销").click();
  await b2.waitFor();
  assert.equal(await b2.innerText(), "4.60%");
  await act("重做").click();
  await b2.waitFor();
  assert.equal(await b2.innerText(), "4.61%");
  await editor.getByLabel("统计汇总").check();
  await act("报告").click();
  await ready();
  await act("修改小标题 1").click();
  await act("AI 改这处").click();
  await editor.getByLabel("定向修改要求").fill("改为实验对象与条件");
  await act("生成修改建议").click();
  await editor.getByLabel("采纳第 1 处修改").waitFor();
  await act("应用已选修改 (1)").click();
  await ready();
  await act("保存并返回").click();
  await page.reload();
  const report = page.getByLabel("报告预览", { exact: true }).first();
  await report.getByText("实验对象与条件", { exact: true }).waitFor();
  assert.equal(await report.locator("img").count(), 2);
  assert.equal(
    await report.locator("tbody tr").first().locator("td").nth(1).innerText(),
    "4.61%",
  );
  const pkg = await JSZip.loadAsync(
    await download(page, button("打包下载 (.zip)"), "双图报告-定向改稿.zip"),
    { checkCRC32: true },
  );
  assert.equal(Object.keys(pkg.files).length, 4);
  const part = async (ext) => pkg.file(title + "." + ext).async("nodebuffer");
  const sheet = require("xlsx").read(await part("xlsx"), { type: "buffer" });
  assert.equal(sheet.Sheets["表格1"].B2.t, "n");
  assert(Math.abs(sheet.Sheets["表格1"].B2.v - 0.0461) < 1e-8);
  assert.equal(sheet.Sheets["表格1"].B3.w, "25.38%");
  assert.match(sheet.Sheets["统计汇总"].D2.f, /^AVERAGE\(/);
  const doc = await JSZip.loadAsync(await part("docx"));
  const word = await doc.file("word/document.xml").async("string");
  assert.match(word, /实验对象与条件/);
  assert.match(word, /4\.61%/);
  assert(!word.includes("audit_only_marker"));
  assert.equal(doc.file(/^word\/media\/.+/).length, 2);
  const deck = await JSZip.loadAsync(await part("pptx"));
  const slides = (
    await Promise.all(
      deck.file(/^ppt\/slides\/slide\d+\.xml/).map((f) => f.async("string")),
    )
  ).join("");
  assert.match(slides, /实验对象与条件/);
  assert.match(slides, /4\.61%/);
  assert.equal((slides.match(/<p:pic>/g) || []).length, 2);
  const revised = (await parsePdf(await part("pdf")))
    .join("")
    .replace(/\s/g, "");
  assert.match(revised, /实验对象与条件/);
  assert.match(revised, /4\.61%/);
  assert.equal(
    calls.length,
    originalCalls,
    "local downloads and manual edits cannot call the model",
  );
  assert.equal(scoped.length, 1);
  assert.equal(scoped[0].items.length, 1);
  assert(!JSON.stringify(scoped[0]).includes("25.38%"));

  // A plain answer gets an editable file counterpart without mutating the
  // original chat text or invoking the model a second time.
  await button("更多格式").last().click();
  await page
    .getByRole("group", { name: "更多文件格式" })
    .getByRole("button", { name: "预览与修改", exact: true })
    .click();
  const plain = page.getByRole("dialog", { name: "文件稿 · 原回复保留" });
  await plain.getByRole("button", { name: "修改段落 1", exact: true }).click();
  await plain.getByLabel("修改选中内容").fill("调整后仅用于报告的结论。");
  await plain.getByRole("button", { name: "应用修改", exact: true }).click();
  await plain.getByRole("button", { name: "保存并返回", exact: true }).click();
  await page.reload();
  await page
    .getByText("提高阻尼比可减小超调量。", { exact: true })
    .first()
    .waitFor();
  await button("文件稿 · 继续修改与下载").click();
  await plain.getByRole("button", { name: "修改段落 1", exact: true }).click();
  assert.equal(
    await plain.getByLabel("修改选中内容").inputValue(),
    "调整后仅用于报告的结论。",
  );
  await plain.getByRole("button", { name: "取消", exact: true }).click();
  await plain.getByRole("button", { name: "完成", exact: true }).click();
  assert.equal(scoped.length, 1);

  console.log(
    "PASS 375px report preview, point and cell editing, real four-format ZIP and scoped model patch",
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
  page.on("pageerror", (e) => errors.push(e.message));
  await upload(await plotFiles(page, file));
  await page.getByLabel(/待发送图片，共 2 张/).waitFor();
  await composer.fill(
    "请把这两张曲线按上传顺序写进中文实验报告，比较峰值时间和超调量，列出表格和公式，导出 .docx 和 .pdf。",
  );
  await button("发送消息").click();
  const report = page.getByLabel("报告预览", { exact: true }).first();
  await report.getByRole("img", { name: plots[1].caption }).waitFor();
  assert(
    calls.some(
      (ids) =>
        ids.length === 2 &&
        ids.every(
          (x, i) =>
            x.embedded && x.priorLabel.includes("upload://img_" + (i + 1)),
        ),
    ),
    "No ordered image/id pairs in actual upstream user message",
  );
  await composer.fill("再用一句话说明结论。");
  await button("发送消息").click();
  await page
    .getByText("提高阻尼比可减小超调量。", { exact: true })
    .first()
    .waitFor();
  await page.reload();
  await report.waitFor();
  await enableMobileWeChat();
  const images = report.locator("img");
  assert.equal(await images.count(), 2);
  for (let i = 0; i < 2; i++) {
    const natural = await images.nth(i).evaluate(async (img) => {
      await img.decode();
      return [img.naturalWidth, img.naturalHeight];
    });
    assert.deepEqual(natural, [plots[i].w, plots[i].h]);
  }
  assert((await report.locator(".katex").count()) >= 2);
  assert.equal(await report.locator("table").count(), 1);
  const displayed = await report.innerText();
  assert(
    !displayed.includes(aside) && !displayed.includes("audit_only_marker"),
  );
  await page.setViewportSize({ width: 1100, height: 1750 });
  await report.scrollIntoViewIfNeeded();
  await report.screenshot({ path: file("双图报告-在线预览.png") });
  await page.setViewportSize({ width: 375, height: 812 });
  const word = await download(
    page,
    button("下载 Word (.docx)"),
    "双图响应实验报告.docx",
  );
  const wordImages = await verifyWord(word, page);
  await page.getByLabel("微信下载帮助").first().waitFor();
  // Leave native print settings untouched. Record what the app hands to print(),
  // then invoke Chromium's PDF print backend with that same page and print CSS.
  await page.evaluate(() => {
    const open = window.open.bind(window);
    window.open = (...args) => {
      const out = open(...args);
      if (out)
        out.print = () => {
          out.__testedPrint = {
            fonts: out.document.fonts.status,
            mathFaces: Array.from(out.document.fonts).filter(
              (face) => face.status === "loaded" && /KaTeX/.test(face.family),
            ).length,
            images: Array.from(out.document.images, (img) => [
              img.complete,
              img.naturalWidth,
              img.naturalHeight,
            ]),
            table: out.document.querySelectorAll("table").length,
            equations: out.document.querySelectorAll(".katex").length,
          };
        };
      return out;
    };
  });
  const [popup] = await Promise.all([
    page.waitForEvent("popup"),
    button("导出 PDF (.pdf)").click(),
  ]);
  try {
    await popup.waitForFunction(() => !!window.__testedPrint, null, {
      timeout: 50000,
    });
  } catch (failure) {
    console.error(
      "Print diagnostics",
      await page.getByRole("alert").allTextContents(),
      popup.isClosed()
        ? "closed"
        : await popup.evaluate(() => ({
            ready: document.documentElement.dataset.reportReady,
            body: document.body.innerText.slice(0, 150),
            fonts: document.fonts.status,
            pictures: Array.from(document.images, (i) => [
              i.complete,
              i.naturalWidth,
            ]),
            sheets: Array.from(
              document.querySelectorAll('link[rel="stylesheet"]'),
              (l) => [l.href, !!l.sheet],
            ),
            printFunction: window.print.toString().slice(0, 80),
          })),
    );
    throw failure;
  }
  const ready = await popup.evaluate(() => window.__testedPrint);
  assert.equal(ready.fonts, "loaded");
  assert(ready.mathFaces > 0, "Printing should use the real KaTeX fonts");
  assert.equal(ready.table, 1);
  assert(ready.equations >= 2);
  assert.deepEqual(
    ready.images,
    plots.map(({ w, h }) => [true, w, h]),
  );
  const pdf = await popup.pdf({
    path: file("双图响应实验报告.pdf"),
    format: "A4",
    preferCSSPageSize: true,
    printBackground: true,
  });
  const pageTexts = await parsePdf(pdf);
  contentCheck(pageTexts.join(""));
  const printedInk = checkPrintedFigures(
    file("双图响应实验报告.pdf"),
    pageTexts.length,
  );
  await popup.close();
  await checkWorkspace({ page, button, download, file, parsePdf });
  await composer.fill("缺失引用检查：请生成报告。");
  await button("发送消息").click();
  await page.getByLabel("报告预览", { exact: true }).nth(1).waitFor();
  const unexpected = [];
  page.on("download", () => unexpected.push("download"));
  page.on("popup", () => unexpected.push("popup"));
  for (const name of ["下载 Word (.docx)", "导出 PDF (.pdf)"]) {
    const invalid = page.getByRole("button", { name, exact: true }).last();
    if (await invalid.isEnabled()) await invalid.click();
  }
  await page
    .getByText(
      /(未找到|找不到|缺少|未关联|无法.*(读取|找到)|不存在|缺失|无效).*(图|img_999)|(图|img_999).*(未找到|未关联|不存在|无法|缺失|不可用)/,
    )
    .last()
    .waitFor();
  assert.deepEqual(unexpected, [], "Missing image should block both exports");
  assert.deepEqual(errors, []);
  await fs.writeFile(
    file("浏览器验收.json"),
    JSON.stringify(
      {
        requestImages: calls[0],
        wordImages,
        ready,
        pdfPages: pageTexts.length,
        printedInk,
        pageErrors: errors,
      },
      null,
      2,
    ),
  );
  console.log(
    "PASS two distinct upload ids and photos, history reload, online report, DOCX and print/PDF, missing image and WeChat guidance",
  );
}
module.exports = { forRequest, exercise };
