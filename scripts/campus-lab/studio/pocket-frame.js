// Used both by the studio and the small downloaded practice sheet. No file paths,
// chat context, browser storage or document metadata are part of the format.
const text = (t) =>
  String(t)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const json = (pack) =>
  JSON.stringify(pack)
    .replaceAll("<", "\\u003c")
    .replaceAll(">", "\\u003e")
    .replaceAll("&", "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");

export function drawFive(list, grade) {
  const shuffle = (arr) => {
    for (let n = arr.length - 1; n > 0; n--) {
      const k = Math.floor(Math.random() * (n + 1));
      [arr[n], arr[k]] = [arr[k], arr[n]];
    }
    return arr;
  };
  return [0, -1, 1].flatMap((g) => shuffle(list.filter((i) => (grade(i) || 0) === g))).slice(0, 5);
}

export function worksheet(pack, key = true) {
  const { title, items } = pack;
  const section = (
    answer = false,
  ) => `<section class="pocketPart"><div class="pocketHead"><span>校园工作台　/　${
    answer ? "参考要点" : "空白自测"
  }</span><span>共 ${items.length} 题</span></div>
    <h1>${text(title)}</h1>
    <p>${
      answer
        ? "按原题号核对。答案来自本组复习卡，请以课程资料为准。"
        : "先尝试用自己的话回答，在需要重练的题号旁做标记。"
    }</p>
    <div class="pocketList">${items
      .map(
        ([q, a], i) =>
          `<div class="pocketItem"><b>${String(i + 1).padStart(2, "0")}</b><div>${
            answer
              ? `<small>${text(q)}</small><p>${text(a)}</p>`
              : `<p>${text(q)}</p><div class="pocketLines"></div>`
          }</div></div>`,
      )
      .join("")}</div></section>`;
  return '<div class="pocketSheet">' + section() + (key ? section(true) : "") + "</div>";
}

export function pocketPage(pack, assets) {
  const { title } = pack;
  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-${
    assets.hash
  }'; style-src 'unsafe-inline'; base-uri 'none'; object-src 'none'; form-action 'none'; connect-src 'none'">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="referrer" content="no-referrer"><meta name="color-scheme" content="light dark">
<meta name="format-detection" content="telephone=no"><title>${text(title)} · 校园工作台</title>
<style id="sheetStyle">${assets.css}</style></head>
<body>
<div id="play" hidden>
<header><div class="brand"><svg width="29" height="30" viewBox="0 0 32 32" aria-hidden="true"><path fill="currentColor" d="M1 6l14 6v18L1 24zm30 0-14 6v18l14-6z"/><path fill="#c87341" d="M1 1l15 6L31 1v3L16 10 1 4z"/><path stroke="white" stroke-width="1.8" d="M5 14l6 3m10 0 6-3m-6 8 6-3"/></svg>校园工作台</div><nav><button id="view">查看题单</button><button id="save">保存进度</button></nav></header>
<main>
<div class="label"><span>离线自测</span><span id="tally"></span></div>
<h1>${text(title)}</h1>
<div id="study">
<div class="bar"><progress id="progress" aria-label="本轮进度"></progress><span id="counter"></span></div>
<section id="table" aria-live="polite" aria-atomic="true">
<button id="question" aria-describedby="answer" type="button"><span id="step"></span><strong id="prompt"></strong><span id="answer"></span></button>
<div id="done" hidden><strong>本轮完成</strong><p id="round"></p></div>
</section>
<div id="actionRow"><button class="solid" id="flip">翻开答案</button><button id="miss" hidden>还要练</button><button class="solid" id="yes" hidden>记住了</button></div>
<div class="bar small"><button id="undo">撤回上一题</button><span id="status"></span></div>
<div id="options"><button id="weak">重练错题</button><button id="five">抽五张</button><button id="all">全部重练</button></div>
<p class="hint" id="keys">空格翻卡　← 还要练　→ 记住了</p>
</div>
<section id="index" hidden>
<label class="search">查找题目<input id="find" type="search" maxlength="100" placeholder="输入题目中的字"></label>
<p class="hint">点题目从这张开始，按题号练到最后一张。</p>
<div id="list"></div>
</section>
<div id="notice" role="status"></div>
<footer><b>下次怎么接着练？</b><p>点「保存进度」，下次打开新下载的网页。原文件不会自动改变。给同学可另存一份不带自评的副本。文件内含题目和答案，请先检查内容。</p>
<div class="tools"><button id="paper">打印题目</button><button id="answerKey">打印题目和答案</button><button id="clean">另存无自评版</button></div>
<p>打印时可以选择另存为 PDF。仅作课堂自测，请对照课件核实。</p></footer></main></div>
<div id="handout"><p class="intro">若不能翻卡，请将这个文件保存到电脑，用浏览器打开。下面是同一份练习的题目和参考要点。</p>${worksheet(
    pack,
  )}</div>
<script id="campus-deck-v1" type="application/json">${json(pack)}</script>
<script id="runProgram" data-hash="${assets.hash}">${assets.code}</script>
</body></html>`;
}
