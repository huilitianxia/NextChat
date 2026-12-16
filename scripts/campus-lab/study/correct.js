import { esc, el as $ } from "../engine/box.js";
import { plain } from "../engine/notes.js";
import { clean, release } from "../engine/pdf.js";
export function openCorrection(job, entry, { modal, hot }) {
  const p = entry.p,
    title = p.custom || entry.title;
  const others = job.book.need.filter((item) => item.p.n !== p.n && item.usable).length;
  const flagged = entry.flags.map(esc).join("、");
  const exact = (p.text || "").split("\n").some((t) => t.trim() === title);
  const source = p.uncertain
    ? "两次标题识别结果不同，请对照原图确认。"
    : "请检查数字、公式、符号和单位。";
  modal(
    "edit",
    "校订第 " + p.n + " 页",
    `<div class="proofGrid">
   <section>
    <div class="spread"><b>课件原页</b><button class="minor" id="enlargeProof" type="button">放大两倍</button></div>
    <div id="proofFrame" class="proofFrame" tabindex="0" role="region" aria-label="原页对照，可滚动查看"><small>正在准备原图…</small></div>
    <p class="fine">只修改本次摘录，原 PDF 不变。${
      others ? "另外 " + others + " 页文字可继续核对。" : ""
    }</p>
   </section>
   <section>
    <div class="notice ${flagged ? "alert" : ""}">${
      flagged ? "<b>" + flagged + "</b><br>" : ""
    }${source}</div>
    <label for="editHeading">提纲标题</label><input id="editHeading" maxlength="64" value="${esc(
      title,
    )}">
    ${
      exact
        ? '<label class="practiceConsent"><input type="checkbox" id="matchTitle" checked>同步更新正文第一处独占一行的同名标题</label>'
        : ""
    }
    <label for="editText">本页正文</label><textarea id="editText" rows="8" maxlength="250000">${esc(
      p.text || "",
    )}</textarea>
   </section>
  </div>
  <div class="btns">
   ${hot("close", "取消", "minor")}
   ${hot("finishEdit", "保存并标为已核对", others ? "outline" : "primary", "check")}
   ${others ? hot("verifyNext", "保存并看下一页", "primary", "right") : ""}
  </div>`,
    true,
  );
  $("dialog").classList.add("correctDialog");
  const holder = $("proofFrame"),
    zoom = $("enlargeProof");
  zoom.onclick = () => {
    const enlarged = holder.classList.toggle("proofZoom");
    zoom.textContent = enlarged ? "适应宽度" : "放大两倍";
    if (!enlarged) holder.scrollLeft = 0;
  };
  job.pdf
    .draw(p.n, 1880, p.rot || 0)
    .then((canvas) => {
      if (holder !== $("proofFrame")) {
        release(canvas);
        return;
      }
      canvas.id = "proofPage";
      canvas.setAttribute("aria-label", "第 " + p.n + " 页原始内容");
      holder.replaceChildren(canvas);
    })
    .catch(() => {
      holder.textContent = "原页加载失败，请返回后重试或对照原文件。";
    });
}
export function correction(p, entry) {
  const custom = plain($("editHeading").value);
  const body = clean($("editText").value);
  if (!body || !custom) throw Error("请填写标题和本页可读的内容。");
  const old = p.custom || entry.title;
  const rows = body.split("\n");
  if ($("matchTitle")?.checked && custom !== old) {
    const pos = rows.findIndex((t) => t.trim() === old);
    if (pos >= 0) rows[pos] = custom;
  }
  const text = rows.join("\n");
  if (text.length > 250000) throw Error("本页内容太长，请精简后再试。");
  return {
    text,
    custom,
    lead: custom,
    ack: true,
    method: "edit",
    uncertain: false,
    damaged: false,
    grade: p.text === text && custom === old ? p.grade : 0,
  };
}
