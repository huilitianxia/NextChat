import { $, button, esc, number, need } from "./base.js";
import { loadImage, turn, crop, scanNumbers } from "./scan.js";
import { moveCell } from "./rowkeys.js";

// Keep raw pictures out of session state, exports, clipboard prompts and local storage.
export function readPhoto(ctx, fields, back, accept, initial = null) {
  const { session, modal, chooseFile, notice } = ctx,
    n = fields.length;
  let stage = "select",
    image = null,
    selection = null,
    portion = null,
    request = null,
    lines = [],
    marked = new Set(),
    sections = [],
    msg = "",
    ticket = 0;
  let reasons = [],
    pending = false;
  const here = () => ctx.current(session) && ctx.dialogIs("numbers");
  const cancel = () => {
    request?.abort();
    request = null;
    ticket++;
    pending = false;
  };
  const release = () => {
    cancel();
    image = portion = null;
    reasons = [];
    lines = [];
    sections = [];
    marked.clear();
  };
  const close = () => {
    cancel();
    back();
  };
  const span = () => (image ? [0, 0, image.width, image.height] : []);
  const columnLabel = fields.map((label, i) => i + 1 + "　" + label).join("　 →　");
  const preview = () => `<div class="scanSource">
   <div class="cropPanel" id="cropPanel"><canvas id="original"></canvas><span id="cropBox" hidden></span></div>
   <div class="actions">${
     button("takeAll", "整张图", "quiet", "undo") +
     button("rotateScan", "转 90°", "quiet", "swap") +
     button("newScan", "换图片", "quiet", "photo")
   }</div>
   </div>`;
  const manualRows = () => `<div class="scanTable">
   <div class="scanHeader"><b>原图</b>${fields
     .map((t) => "<b>" + esc(t) + "</b>")
     .join("")}<span></span></div>
   ${lines
     .map(
       (row, i) => `<div class="scanRow ${marked.has(i) ? "scanWarn" : ""}">
      <button type="button" class="scanCell" data-act="sourceLine" data-i="${i}" aria-label="查看第 ${
        i + 1
      } 行原图"><small>${i + 1}</small>${
        sections[i] ? '<canvas id="recog-' + i + '"></canvas>' : "<small>手填</small>"
      }</button>
      ${row
        .map(
          (v, j) =>
            `<label class="scanField"><input type="text" inputmode="decimal" data-r="${i}" data-c="${j}" aria-label="第 ${
              i + 1
            } 行 ${esc(fields[j])}" maxlength="40" value="${esc(v)}">${
              reasons[i]?.[j] ? "<small>" + esc(reasons[i][j]) + "</small>" : ""
            }</label>`,
        )
        .join("")}
      ${button(
        "delScanRow",
        "",
        "iconText",
        "minus",
        'aria-label="移除第 ' + (i + 1) + ' 行" data-i="' + i + '"',
      )}</div>`,
     )
     .join("")}
   </div>`;
  function paint(b, source, region, scale) {
    const [x, y, w, h] = region;
    b.width = w * scale;
    b.height = h * scale;
    b.getContext("2d").drawImage(source, x, y, w, h, 0, 0, b.width, b.height);
  }
  function activateCrop() {
    const b = $("original"),
      cut = $("cropBox");
    paint(b, image, span(), Math.min(1, 1450 / image.width));
    const pair = (e) => {
      const r = b.getBoundingClientRect();
      return [
        Math.max(0, Math.min(image.width, ((e.clientX - r.left) * image.width) / r.width)),
        Math.max(0, Math.min(image.height, ((e.clientY - r.top) * image.height) / r.height)),
      ];
    };
    let start = null;
    function show() {
      cut.hidden = !selection;
      if (!selection) return;
      const [x, y, w, h] = selection;
      Object.assign(cut.style, {
        left: (x / image.width) * 100 + "%",
        top: (y / image.height) * 100 + "%",
        width: (w / image.width) * 100 + "%",
        height: (h / image.height) * 100 + "%",
      });
    }
    show();
    b.onpointerdown = (e) => {
      if (!e.isPrimary || e.button !== 0) return;
      b.setPointerCapture(e.pointerId);
      start = pair(e);
      e.preventDefault();
    };
    b.onpointermove = (e) => {
      if (!start || !b.hasPointerCapture(e.pointerId)) return;
      const [x, y] = start,
        [X, Y] = pair(e);
      selection = [Math.min(x, X), Math.min(y, Y), Math.abs(X - x), Math.abs(Y - y)].map(Math.round);
      show();
    };
    b.onpointerup = b.onpointercancel = (e) => {
      if (!start) return;
      start = null;
      if (selection && (selection[2] < 40 || selection[3] < 18)) {
        selection = null;
        notice("选区过小，已恢复整图。");
      }
      show();
    };
  }
  async function open(file) {
    const key = ++ticket;
    try {
      const next = await loadImage(file);
      if (!here() || ticket !== key) return;
      image = next;
      stage = "crop";
      selection = null;
      msg = "";
      layout();
    } catch (e) {
      if (here() && ticket === key) notice(e.message || "图片打开失败", true);
    }
  }
  async function work() {
    if (!image || pending) return;
    stage = "working";
    msg = "";
    pending = true;
    layout();
    const id = ++ticket;
    request = new AbortController();
    try {
      portion = crop(image, selection || span());
      const out = await scanNumbers(portion, n, request.signal, (text) => {
        if (here() && ticket === id && $("scanProgress")) $("scanProgress").textContent = text;
      });
      if (!here() || id !== ticket) return;
      if (!out.rows.some((r) => r.some((x) => Number.isFinite(number(x)))))
        throw Error("没读到数字。请重新框选，或对照原图手填。");
      lines = out.rows;
      marked = out.marked;
      sections = out.sections;
      reasons = lines.map((r, i) => r.map((v, j) => out.concerns.get(i + ":" + j)));
      stage = "review";
    } catch (e) {
      if (!here() || id !== ticket) return;
      stage = "crop";
      msg = e?.message || "本次读取未成功，可以对照原图手动输入。";
    }
    if (here() && id === ticket) {
      pending = false;
      layout();
    }
  }
  function layout() {
    let body = "";
    if (stage === "select")
      body = `<p>选择一张带数字的清晰截图，或直接粘贴图片。第一次使用会按需加载识别工具。文件和读数留在本机。</p>
      <div class="notice">从左到右只要这 ${n} 列<br><b>${esc(columnLabel)}</b></div>
      <ul class="shortGuide"><li>优先用正向截图，每次最多 36 行。不要使用真实病例。</li><li>可以在下一步框出数字，避开表头、行号、单位和合计。</li><li>适用于印刷数字。手写、斜拍或带上下标的请选手填。若有 Excel 原表，直接打开表格更准确。</li></ul>
      <div class="dlgFoot">${
        button("backSheet", "回到填写", "quiet", "back") +
        button("newScan", "选一张表格图", "primary", "photo")
      }</div>`;
    if (stage === "crop")
      body = `<p><b>从左上拖到右下，只框出这 ${n} 列数字。</b></p>
      <p class="hint">${esc(columnLabel)}　·　如果只有数字，就直接点「识别数字」。</p>
      ${preview()}${msg ? '<div class="notice amber" role="alert">' + esc(msg) + "</div>" : ""}
      <div class="dlgFoot">${
        button("backSheet", "返回", "quiet", "back") +
        button("scanManual", "看图手填", "outline", "edit") +
        button("scanStart", "识别数字", "primary", "search")
      }</div>`;
    if (stage === "working")
      body = `<div class="scanBusy"><b id="scanProgress" role="status">正在分行和检查图像…</b><p class="hint">图片在浏览器里处理，不会发到模型。</p>${button(
        "cancelScan",
        "停止识别",
        "outline",
        "stop",
      )}</div>`;
    if (stage === "review")
      body = `<div class="notice amber">共 ${
        lines.length
      } 行，橙色行请重点核对。对照原图检查负号、小数点和遗漏。</div>
      <details class="scanOriginal" ${
        sections.some(Boolean) ? "" : "open"
      }><summary>查看原图，核对行数和顺序</summary><canvas id="scanCopy"></canvas></details>
      <div id="spotLine" hidden></div><p class="hint">点左侧小图放大，直接改右侧数字。需要补一行时，先点它上方的数字格。</p>
      <section style="--fields:${n}">${manualRows()}</section>
      <div class="actions">${
        button("insertScanRow", "补一行", "outline", "plus") +
        button("recrop", "重新框选", "quiet", "undo")
      }</div>
      <label class="remember"><input type="checkbox" id="checkPhoto">我已对照原图逐行核对数字、列顺序和单位。</label>
      <div class="dlgFoot">${
        button("backSheet", "返回", "quiet", "back") +
        button("acceptScan", "用核对后的数字计算", "primary", "check")
      }</div>`;
    modal(
      "numbers",
      stage === "review" ? "核对每个读数" : "从图片填表",
      body,
      "roomy scanDialog",
      release,
    );
    let active = -1;
    if (stage === "crop") activateCrop();
    const dialog = $("dialog");
    if (stage === "review") {
      paint(
        $("scanCopy"),
        portion,
        [0, 0, portion.width, portion.height],
        Math.min(1, 1200 / portion.width),
      );
      sections.forEach((r, i) => {
        if (r) paint($("recog-" + i), portion, r, Math.min(1, 360 / r[2]));
      });
      dialog.oninput = (e) => {
        const a = e.target;
        if (a.hasAttribute("data-r")) {
          lines[+a.dataset.r][+a.dataset.c] = a.value;
          $("checkPhoto").checked = false;
        }
      };
      for (const f of dialog.querySelectorAll("input[data-r]")) {
        f.onfocus = () => {
          active = +f.dataset.r;
        };
        f.onkeydown = (e) => moveCell(e, dialog, n);
      }
    } else if (stage === "select" || stage === "crop")
      dialog.onpaste = (e) => {
        const f = [...e.clipboardData.files].find((f) => f.type.startsWith("image/"));
        if (f) {
          e.preventDefault();
          open(f);
        }
      };
    ctx.setHandler(async (k, b) => {
      if (k === "backSheet") return close();
      if (k === "newScan") return chooseFile("image/jpeg,image/png,image/webp", open);
      if (k === "takeAll") {
        selection = null;
        layout();
      }
      if (k === "rotateScan") {
        image = turn(image);
        selection = null;
        layout();
      }
      if (k === "scanStart") return work();
      if (k === "cancelScan" || k === "recrop") {
        cancel();
        stage = "crop";
        layout();
      }
      if (k === "scanManual") {
        portion = crop(image, selection || span());
        marked = new Set();
        reasons = [];
        lines = Array.from({ length: 6 }, () => fields.map(() => ""));
        sections = lines.map(() => null);
        stage = "review";
        layout();
      }
      const i = +b.dataset.i;
      if (k === "sourceLine" && sections[i]) {
        const pane = $("spotLine");
        pane.hidden = false;
        pane.innerHTML =
          "<b>原图第 " +
          (i + 1) +
          " 行</b><canvas></canvas>" +
          button("dismissSpot", "", "iconText", "close", 'aria-label="收起原图"');
        paint(pane.querySelector("canvas"), portion, sections[i], Math.min(3, 1300 / sections[i][2]));
        pane.scrollIntoView({ block: "nearest" });
      }
      if (k === "dismissSpot") $("spotLine").hidden = true;
      if (k === "delScanRow" || k === "insertScanRow") {
        const adding = k === "insertScanRow";
        need(!adding || lines.length < 90, "最多校对 90 行。");
        need(adding || lines.length > 1, "请保留至少一行。");
        const loc = adding ? (active < 0 ? lines.length : active + 1) : i;
        if (adding) {
          lines.splice(
            loc,
            0,
            fields.map(() => ""),
          );
          sections.splice(loc, 0, null);
          reasons.splice(loc, 0, []);
        } else {
          lines.splice(loc, 1);
          sections.splice(loc, 1);
          reasons.splice(loc, 1);
        }
        marked = new Set(
          lines
            .map((_, idx) => idx)
            .filter((idx) =>
              adding
                ? idx === loc || marked.has(idx < loc ? idx : idx - 1)
                : marked.has(idx < loc ? idx : idx + 1),
            ),
        );
        layout();
        dialog.querySelector('input[data-r="' + Math.min(loc, lines.length - 1) + '"]')?.focus();
      }
      if (k === "acceptScan") {
        need($("checkPhoto").checked, "核对后，请先在下方打勾。");
        const rows = [];
        for (const [i, r] of lines.entries()) {
          if (!sections[i] && r.every((v) => !v.trim())) continue;
          const a = r.map(number);
          const j = a.findIndex((x) => !Number.isFinite(x));
          if (j >= 0) {
            dialog.querySelector('input[data-r="' + i + '"][data-c="' + j + '"]')?.focus();
            throw Error(
              "第 " + (i + 1) + " 行「" + fields[j] + "」请填有效数字，整行不要可点右侧减号。",
            );
          }
          rows.push(a);
        }
        accept(rows);
      }
    });
  }
  layout();
  if (initial) open(initial);
}
