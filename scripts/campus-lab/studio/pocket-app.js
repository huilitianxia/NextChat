// The downloaded HTML also produces its own next copy. Always rebuild from the
// known template and the selected card fields, never copy the current DOM.
import { pocketPage, drawFive } from "./pocket-frame.js";
const $ = (id) => document.getElementById(id);
const assets = {
  code: $("runProgram").textContent,
  hash: $("runProgram").dataset.hash,
  css: $("sheetStyle").textContent,
};
const pack = JSON.parse($("campus-deck-v1").textContent);
const { items } = pack,
  all = items.map((_, i) => i);
const label = (i) => ["还要练", "未练习", "已记住"][items[i][2] + 1];
let order = pack.order || all.slice(),
  at = pack.at || 0,
  history = [],
  open = false;
const missed = () => all.filter((i) => items[i][2] === -1);
const remaining = () => all.filter((i) => items[i][2] === 0);
function notice(t) {
  $("notice").textContent = t;
}
function count() {
  const n = items.length,
    k = missed().length,
    r = remaining().length;
  return "已记住 " + (n - k - r) + "　还要练 " + k + "　未练 " + r;
}
function render(refocus = false) {
  const i = order[at],
    complete = i == null;
  const weak = missed().length;
  $("question").hidden = complete;
  $("done").hidden = !complete;
  $("flip").hidden = open || complete;
  $("miss").hidden = $("yes").hidden = !open || complete;
  $("actionRow").hidden = complete;
  $("undo").disabled = !history.length;
  $("weak").disabled = weak === 0;
  $("weak").textContent = "还要练 · " + weak;
  $("five").hidden = items.length <= 5;
  $("tally").textContent = count();
  $("progress").max = order.length;
  $("progress").value = at;
  $("counter").textContent = complete
    ? "本轮 " + order.length + " 张"
    : at + 1 + " / " + order.length;
  if (complete) {
    $("round").textContent = weak
      ? "这组还有 " + weak + " 张标了「还要练」，可以集中再过一遍。"
      : remaining().length
      ? "这组还有 " + remaining().length + " 张没有练过。"
      : "本组都记住了。休息一下，晚些时候再试。";
  } else {
    $("step").textContent = "第 " + (i + 1) + " 题　/　" + (open ? "对照要点" : "先回忆");
    $("prompt").textContent = items[i][0];
    $("question").classList.toggle("shown", open);
    $("answer").textContent = open ? items[i][1] : "想好后点此翻开";
    $("question").setAttribute("aria-expanded", String(open));
  }
  $("status").textContent = "本组共 " + items.length + " 张";
  $("keys").hidden = complete;
  if (refocus) {
    const target = complete ? $(weak ? "weak" : "all") : $("question");
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: "nearest" });
  }
}
function start(rows) {
  if (!rows.length) return;
  order = rows;
  at = 0;
  history = [];
  open = false;
  if (!$("index").hidden) changeView(false);
  notice("");
  render(true);
}
function mark(value) {
  const i = order[at];
  if (i == null || !open) return;
  history.push([at, i, items[i][2]]);
  items[i][2] = value;
  at++;
  open = false;
  notice("");
  render(true);
}
function flip() {
  if (at >= order.length) return;
  open = !open;
  render(true);
}
$("flip").onclick = $("question").onclick = flip;
$("miss").onclick = () => mark(-1);
$("yes").onclick = () => mark(1);
$("undo").onclick = () => {
  const back = history.pop();
  if (!back) return;
  at = back[0];
  items[back[1]][2] = back[2];
  open = true;
  notice("已撤回上一次自评。");
  render(true);
};
$("weak").onclick = () => start(missed());
$("all").onclick = () => start(all.slice());
$("five").onclick = () => {
  start(drawFive(all, (i) => items[i][2]));
  notice("优先抽取没练过的题，其次是要重练的题。");
};
function list() {
  const q = $("find").value.trim().toLowerCase(),
    frag = document.createDocumentFragment();
  for (const i of all) {
    if (q && !items[i][0].toLowerCase().includes(q)) continue;
    const b = document.createElement("button"),
      prompt = document.createElement("span"),
      t = document.createElement("small");
    prompt.textContent = i + 1 + ". " + items[i][0];
    t.textContent = label(i);
    b.append(prompt, t);
    b.onclick = () => start(all.slice(i));
    frag.appendChild(b);
  }
  $("list").replaceChildren(frag);
  if (!$("list").childElementCount) $("list").textContent = "没有找到，换个词试试。";
}
function changeView(visible) {
  $("study").hidden = visible;
  $("index").hidden = !visible;
  $("view").textContent = visible ? "返回翻卡" : "查看题单";
  if (visible) {
    $("find").value = "";
    list();
  }
}
$("view").onclick = () => changeView($("index").hidden);
$("find").oninput = list;
function write(withGrades) {
  const next = {
    title: pack.title,
    items: items.map(([q, a, g]) => [q, a, withGrades ? g : 0]),
    ...(withGrades ? { order, at } : {}),
  };
  const payload = pocketPage(next, assets);
  const ref = URL.createObjectURL(new Blob([payload], { type: "text/html;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = ref;
  link.download =
    pack.title.replace(/[\\/:*?"<>|]/g, "_") + (withGrades ? "·进度" : "·自测") + ".html";
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(ref), 30000);
  notice(
    withGrades
      ? "下次打开下载列表里的进度版。原文件没有改变。"
      : "已请求下载一份新文件，包含全部题目和答案，不含自评。",
  );
}
$("save").onclick = () => write(true);
$("clean").onclick = () => write(false);
function print(key) {
  document.body.classList.toggle("onlyQuestions", !key);
  window.print();
}
$("paper").onclick = () => print(false);
$("answerKey").onclick = () => print(true);
window.addEventListener("afterprint", () => document.body.classList.remove("onlyQuestions"));
window.addEventListener("keydown", (e) => {
  if (
    e.defaultPrevented ||
    e.altKey ||
    e.ctrlKey ||
    e.metaKey ||
    e.shiftKey ||
    e.repeat ||
    e.isComposing ||
    !$("index").hidden ||
    at >= order.length
  )
    return;
  const t = e.target;
  if (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable) return;
  if (e.key === " " && (t === document.body || t.id === "question" || t.id === "flip")) {
    e.preventDefault();
    flip();
  } else if (open && ["ArrowLeft", "ArrowRight"].includes(e.key)) {
    e.preventDefault();
    mark(e.key === "ArrowLeft" ? -1 : 1);
  }
});
render();
$("play").hidden = false;
document.body.classList.add("playing");
