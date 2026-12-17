import { el as $, esc, sendToClipboard } from "../engine/box.js";

export function courseFormat(doc) {
  const ppt = doc.kind === "pptx";
  $("presentationBar").hidden = !ppt;
  $("slideTables").hidden = true;
  $("slideDetails").textContent = "预览说明";
  $("slideCaption").textContent = "正在读取幻灯片";
  $("showView").textContent = ppt ? "讲义" : "原页";
  $("pageKind").textContent = ppt ? "讲义" : "原页";
  const zoom = document.querySelector("button.mini[data-do=zoom]");
  if (zoom) {
    zoom.title = ppt ? "放大讲义预览" : "放大原页";
    zoom.setAttribute("aria-label", zoom.title);
  }
}

export async function presentInfo(job, n) {
  if (job.pdf.kind !== "pptx") return;
  $("slideTables").hidden = true;
  $("slideDetails").textContent = "预览说明";
  $("slideCaption").textContent = "正在读取第 " + n + " 页";
  try {
    const info = await job.pdf.extra(n);
    if (job.closed || job.at !== n) return;
    const label = info.hidden
      ? "原放映中隐藏 · 已按页序保留"
      : info.notes.length
      ? "本页含" + info.notes.join("、") + "，请核对原件"
      : "复杂版式以原文件为准";
    $("slideTables").hidden = !info.tables;
    if (info.tables)
      $("slideTables").textContent =
        info.tables > 1
          ? "用表格练习 · " + info.tables
          : info.hasSeries
          ? "用图表数据"
          : "用表格练习";
    $("slideCaption").textContent = label;
    $("slideCaption").title = label;
    $("slideDetails").textContent = info.hasNotes ? "讲者备注与说明" : "预览说明";
  } catch {
    if (!job.closed && job.at === n) $("slideCaption").textContent = "此页请查看原文件";
  }
}

export async function lectureDetails(job, modal, flash) {
  const n = job.at;
  if (job.pdf.kind !== "pptx") return;
  const info = await job.pdf.extra(n);
  const notes = info.hasNotes
    ? await job.pdf.notes(n).catch(() => "本页备注无法读取，请在原软件里查看。")
    : "";
  if (job.closed || job.at !== n) return;
  modal(
    "slides",
    "第 " + n + " 页 · 讲义预览",
    `${
      notes
        ? `<h3>讲者备注</h3><p id="speakerContent"></p><p class="fine">只在这里显示。不会随提纲、自测、提问或阅读进度一起保存。</p>`
        : "<p>这页没有可提取的讲者备注。</p>"
    }
    <h3>哪些内容要看原件</h3>
    ${info.notes.length ? `<p>本页检测到${esc(info.notes.join("、"))}。</p>` : ""}
    <p>页码按文件中的幻灯片顺序排列，保留隐藏页。提纲优先使用文字和表格，全图页会尝试本机识别。</p>
    <p>讲义预览根据文字框和图片重绘，母版、字体、公式、图表及动画可能有差异。取数或提交之前请对照原件。需要原排版时，可用 PowerPoint 或 WPS 另存 PDF 后研读。</p>
    <div class="btns">${
      notes ? '<button class="outline" id="copySpeaker">复制本页备注</button>' : ""
    }<button class="primary" data-do="close">返回研读</button></div>`,
  );
  if (notes) {
    $("speakerContent").textContent = notes;
    $("copySpeaker").onclick = async () => {
      if (await sendToClipboard(notes)) flash("已复制本页备注。");
      else {
        if (!$("speakerContent")) return;
        const range = document.createRange();
        range.selectNodeContents($("speakerContent"));
        const selection = window.getSelection();
        selection?.removeAllRanges();
        selection?.addRange(range);
        flash("已选中备注，请复制。");
      }
    };
  }
}
