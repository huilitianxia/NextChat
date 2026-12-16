import { $, button, choose, esc, need } from "./base.js";
import { printWorksheet } from "./pocket.js";
import { transferInterview } from "./case-report.js";

const lengthMs = 5 * 60 * 1000;
const modeNames = { ready: "准备交接", live: "正在对练", paused: "已暂停", done: "互相反馈" };
const questions = [
  "问之前，是否介绍了自己，并等对方同意？",
  "是否给对方留了说完第一句话的时间？",
  "听到担忧后，是否用自己的话回应了感受？",
  "结束前，是否向对方核对了自己听到的内容？",
];
const answers = ["还没讨论", "做到了", "下轮再试"];
const fresh = () => ({
  mode: "ready",
  marked: [],
  selected: -1,
  remaining: lengthMs,
  until: 0,
  checks: questions.map(() => 0),
});
const episode = (s) => s.rounds[+s.p.scenario];
const remain = (t) =>
  t.until ? Math.max(0, Math.min(t.remaining, t.until - Date.now())) : t.remaining;
const clock = (t) => {
  const n = Math.ceil(remain(t) / 1000);
  return [Math.floor(n / 60), n % 60].map((x) => String(x).padStart(2, "0")).join(":");
};
function pause(t, done = false) {
  t.remaining = remain(t);
  t.until = 0;
  t.mode = done || !t.remaining ? "done" : "paused";
}
function hideOthers(s) {
  s.rounds.forEach((r) => {
    if (r.mode === "live") pause(r);
  });
}
const badge = (i) => "情境 " + String.fromCharCode(65 + i);
const ask =
  "先介绍自己，征求同意。听对方讲完再追问，留意事情的经过、对生活的影响和对方的担忧。最后试着小结，问有没有听错的地方。";
const reminder = "材料全是虚构的。只练沟通和记录，不推断疾病，不提供诊疗建议。";
const scriptNote =
  "只读开场白。听到问题再找对应话题，用自己的话回答。剧本没有提及的内容就说「这件事我不清楚」。";
function handout(c, id, items) {
  const sheet = (k, title, content) => `<section class="pocketPart">
    <div class="pocketHead"><span>校园工作台　/　临床沟通</span><span>${badge(
      id,
    )}　·　${k} / 2</span></div>
    <h1>${title}</h1>${content}</section>`;
  const first = sheet(
    1,
    "提问者用纸",
    `<p>面对面练习约 5 分钟。请把第二页交给搭档，自己只阅读这一页。${reminder}</p>
  <div class="paperPair"><h2>这次要做什么</h2><p>${ask}</p><h2>记下你听到的原话</h2>
    ${["最主要的困扰和时间经过", "相关表现及生活影响", "对方最在意的事", "没有问清楚的地方"]
      .map((t) => `<div class="pairBlank">${t}</div>`)
      .join("")}
    <h2>做一次一分钟汇报</h2><p>只根据刚才听到的内容复述。把未问到的内容留作「待核实」。</p>
    <h2>请搭档给你一句反馈</h2><div class="pairBlank">哪一句让对方愿意继续说？</div><div class="pairBlank">换一种问法会更好的是哪一句？</div></div>`,
  );
  const second = sheet(
    2,
    "扮演者用纸",
    `<p>${scriptNote} 已经回答的条目在前面打勾。</p>
    <div class="paperPair"><h2>${esc(c.label)}　/　${esc(c.age)}</h2>
    <p>开场白　「${esc(c.opening)}」</p>
    <div class="paperCues">${items
      .map(([, n], i) => `<div><b>□ ${esc(n)}</b><span>${esc(c.answers[i])}</span></div>`)
      .join("")}</div>
    <h2>结束后一起回想</h2>${questions
      .map((q) => `<div>□ ${esc(q)}</div>`)
      .join("")}<p>${reminder}</p></div>`,
  );
  return '<div class="pocketSheet">' + first + second + "</div>";
}
const line = (title, note) => `<div><b>${title}</b><p>${note}</p></div>`;
function setup(t) {
  return t.mode === "paused"
    ? `<div class="pairCard"><small>扮演者可以暂时收起屏幕</small><h2>已暂停，剩余 ${clock(
        t,
      )}</h2><p>继续时，请把屏幕交还给刚才负责回答的同学。</p></div>`
    : `<div class="pairCard"><small>两个人 · 一台设备 · 约五分钟</small><h2>先把这一页一起读完</h2>
    ${line("01　提问的同学", ask)}
    ${line(
      "02　扮演的同学",
      "接过手机再点开始。先说开场白，对方问到哪一项，再打开哪一项。每次回答后点「这条说过了」。",
    )}
    ${line(
      "03　一起复盘",
      "结束后一起看哪些话题说到过，相互给一句建议。再把屏幕交给提问者，练习一分钟汇报。",
    )}
    <p class="hint">口头对练，不开麦克风、不录音。想分开坐，也能把角色卡分两页打印。</p></div>`;
}
function live(c, t, items) {
  const i = t.selected,
    used = t.marked.includes(i);
  const topic =
    i < 0
      ? `<span>先读开场白，再点下方话题</span>`
      : `<span>${esc(items[i][1])}${used ? " · 已说过" : ""}</span><p>${esc(c.answers[i])}</p>
     ${button(
       "pairMark",
       used ? "取消这条标记" : "这条说过了",
       used ? "outline" : "primary",
       used ? "undo" : "check",
     )}`;
  return `<div class="pairLive">
    <div class="spread"><b>${esc(c.label)}</b><strong id="pairTimer" role="timer">${clock(
      t,
    )}</strong></div>
    <p class="hint">${esc(c.age)}　·　虚构角色，请独自看屏幕</p>
    <p class="pairWelcome">「${esc(c.opening)}」</p>
    <div class="pairReply" id="pairReply" aria-live="polite">${topic}</div>
    <div class="pairKeys">${items
      .map(([, name], j) =>
        button(
          "pairCue",
          (t.marked.includes(j) ? "✓ " : "") + name,
          "pairCue" + (t.marked.includes(j) ? " matched" : ""),
          "",
          `data-i="${j}" aria-pressed="${i === j}"`,
        ),
      )
      .join("")}</div>
    <p class="hint">点话题只查看剧本，点「这条说过了」才会记入复盘。没写到的内容请回答「我不清楚」。</p>
  </div>`;
}
function review(t, items) {
  const n = t.marked.length,
    pending = items.filter((v, i) => !t.marked.includes(i));
  return `<div class="pairCard"><small>交还屏幕 · 两个人一起看</small>
    <h2>${n ? "你们聊到了 " + n + " 个话题" : "本轮只记录了开场自述"}</h2>
    <p>${
      n
        ? t.marked.map((i) => esc(items[i][1])).join("、") + "。"
        : "没有勾选主题，可以先口头交流，再换角色重试。"
    }</p>
    ${
      pending.length
        ? `<details><summary>可以再追问的说法 · ${pending.length} 条</summary>${pending
            .map(([, name, q]) => line(esc(name), esc(q)))
            .join("")}</details>`
        : ""
    }
    <div class="pairChecks"><b>各说一句反馈</b><p class="hint">说说哪一句让你愿意继续讲，挑一句换个问法。下面只记你们商量好的评价。</p>
      ${questions
        .map(
          (q, i) =>
            `<div><p>${q}</p><div role="group" aria-label="${q}">${answers
              .slice(1)
              .map((a, j) =>
                button(
                  "pairCheck",
                  a,
                  "outline",
                  "",
                  `data-i="${i}" data-state="${j + 1}" aria-pressed="${t.checks[i] === j + 1}"`,
                ),
              )
              .join("")}</div></div>`,
        )
        .join("")}</div>
    </div>`;
}
export function partnered(cases, items, refs) {
  let timer = 0;
  const stop = () => clearInterval(timer);
  function settle(ctx, r) {
    const t = episode(ctx.session);
    if (r !== t || t.mode !== "live" || remain(t) > 0) return false;
    pause(t, true);
    stop();
    if (ctx.dialogIs("pairStop")) ctx.close();
    ctx.update();
    ctx.notice("五分钟到了，和搭档一起看记录。");
    ctx.focusTo("figure");
    return true;
  }
  return {
    id: "partner",
    section: "临床沟通",
    symbol: "clinic",
    short: "双人对练",
    title: "两人一组，练习问与答",
    settings: "选择情境",
    wordLabel: "下载双人对练记录 Word",
    intro: "一人提问，一人扮演虚构角色。提问者先读任务，再把屏幕交给搭档。只用本页就能练。",
    initial: () => ({ p: { scenario: "0" }, rounds: cases.map(fresh) }),
    controls: () => [
      choose(
        "scenario",
        "本轮情境",
        cases.map((c, i) => [String(i), badge(i)]),
        "共五个虚构情境。切换会暂停本轮，换回来可继续。",
      ),
    ],
    changed(k, ctx) {
      hideOthers(ctx.session);
      stop();
      return true;
    },
    guide: [
      ["只让搭档看回答", "先读左边的任务。把屏幕交给扮演者后，由搭档点击开始。", "figure", "读任务"],
      ["问到才回答", "点话题就能看到示范回答，真的说出后再做标记。随时能暂停。", "figure", "看本轮"],
      ["交换反馈", "结束后，找一句可以改进的提问。给下一轮换个角色或情境。", "controlTail", "选情境"],
    ],
    tutorial: [
      "找一位同学坐在对面，轮流扮演。提问者不要先看答案。手边只有一台设备也可以。",
      scriptNote,
      "已经说出的信息可以补勾或取消。点击暂停会收起脚本。切换页面会暂停，直接关掉网页会清空本轮记录。",
      "如果要纸笔练习，点「打印两张角色卡」。选单面打印，第一页给提问者，第二页只给扮演者。",
      "互评只用来交流感受。归纳练习会从已标记内容里挑出病史线索，未问过的内容不能当作对方否认。",
    ],
    boundary: reminder + " 话题记录由搭档手动标记，无自动语音分析。",
    refs,
    calc(s) {
      const id = Number(s.p.scenario),
        c = cases[id],
        t = episode(s),
        end = t.mode === "done",
        during = t.mode === "live";
      const notes = [
        {
          name: "本轮情况",
          head: ["情境", "阶段", "已标记话题", "剩余时间"],
          rows: [[badge(id), modeNames[t.mode], t.marked.length, clock(t)]],
        },
      ];
      if (end) {
        notes.push({
          name: "口头交流",
          head: ["话题", "记录", "脚本原话"],
          rows: items.map(([, name], i) => [
            name,
            t.marked.includes(i) ? "已说到" : "未标记",
            t.marked.includes(i) ? c.answers[i] : "—",
          ]),
        });
        notes.push({
          name: "搭档反馈",
          head: ["讨论问题", "一起选的结果"],
          rows: questions.map((v, i) => [v, answers[t.checks[i]]]),
        });
      }
      const action = during
        ? button("pairPause", "暂停并收起", "outline", "lock") +
          button("pairFinish", "结束并互评", "primary", "check")
        : end
        ? button("pairSend", "用说过的线索练汇报", "primary", "next") +
          button("pairReset", "交换角色再练", "outline", "undo")
        : button(
            "pairStart",
            t.mode === "ready" ? "搭档已接手，开始" : "继续本轮",
            "primary",
            "play",
          ) + (t.mode === "paused" ? button("pairFinish", "结束并互评", "outline", "check") : "");
      return {
        title: badge(id) + " · " + modeNames[t.mode],
        hint: end ? "一起看" : "5 分钟",
        viz: during ? live(c, t, items) : end ? review(t, items) : setup(t),
        actions: action,
        tail:
          (!during ? button("pairPaper", "打印两张角色卡", "outline full", "file") : "") +
          button("pairNext", "换下一个情境", "linkLike", "swap"),
        metrics: [
          ["已说到", t.marked.length, "项"],
          ["还没标记", items.length - t.marked.length, "项"],
          ["已讨论", t.checks.filter(Boolean).length, "项"],
        ],
        insight: end
          ? "只有勾选的话题才记入复盘。转到归纳练习时，会带上开场原话和已标记的病史线索。"
          : "按话题做记录，不能按条目多少判断沟通好坏。" +
            (during ? "扮演者暂时离开可以点「暂停并收起」。" : "开始练习时，请把手机交给搭档。"),
        tables: notes,
      };
    },
    mounted(ctx) {
      stop();
      const s = ctx.session,
        t = episode(s);
      if (t.mode === "live") {
        timer = setInterval(() => {
          if (!ctx.current(s) || t !== episode(s) || t.mode !== "live") {
            stop();
            return;
          }
          if (!settle(ctx, t) && $("pairTimer")) $("pairTimer").textContent = clock(t);
        }, 300);
      }
    },
    leave(ctx) {
      stop();
      hideOthers(ctx.session);
    },
    action(k, b, ctx) {
      const s = ctx.session,
        t = episode(s),
        id = +s.p.scenario;
      if (settle(ctx, t)) return;
      if (k === "pairPaper") {
        if (t.mode === "live") return;
        return printWorksheet(ctx, handout(cases[id], id, items));
      }
      if (k === "pairNext") {
        stop();
        hideOthers(s);
        s.p.scenario = String((id + 1) % cases.length);
        ctx.update(true);
        ctx.focusTo("figure");
        return;
      }
      if (k === "pairStart" && ["paused", "ready"].includes(t.mode)) {
        t.mode = "live";
        t.until = Date.now() + t.remaining;
        ctx.change();
        ctx.update(true);
        ctx.focusTo("figure");
        return;
      }
      if (k === "pairPause" && t.mode === "live") {
        pause(t);
        ctx.update();
        ctx.focusTo("figure");
        return;
      }
      if (k === "pairFinish" && ["live", "paused"].includes(t.mode)) {
        ctx.modal(
          "pairStop",
          "要一起看记录吗？",
          `<p>已标记 ${
            t.marked.length
          } 条。结束后不能再补勾。若刚才只打开了话题，没有点「这条说过了」，可以返回补记。</p><div class="dlgFoot">${
            button("close", "回到对练", "quiet") + button("pairEnd", "结束本轮", "primary", "check")
          }</div>`,
        );
        ctx.setHandler((a) => {
          if (a === "pairEnd") {
            pause(t, true);
            stop();
            ctx.close();
            ctx.update();
            ctx.focusTo("figure");
          }
        });
        return;
      }
      if (k === "pairCue" && t.mode === "live") {
        t.selected = +b.dataset.i;
        ctx.update();
        ctx.focusTo("pairReply");
        return;
      }
      if (k === "pairMark" && t.mode === "live") {
        const i = t.selected;
        need(items[i], "请先打开对应话题。");
        if (t.marked.includes(i)) t.marked = t.marked.filter((v) => v !== i);
        else t.marked.push(i);
        t.selected = -1;
        ctx.update();
        ctx.focusTo("pairReply");
        return;
      }
      if (t.mode !== "done") return;
      if (k === "pairCheck") {
        const i = +b.dataset.i,
          v = +b.dataset.state;
        t.checks[i] = t.checks[i] === v ? 0 : v;
        ctx.update();
        $("figure")
          .querySelector(`[data-act="pairCheck"][data-i="${i}"][data-state="${v}"]`)
          ?.focus({ preventScroll: true });
      }
      if (k === "pairSend") transferInterview(id, new Set(t.marked.map((i) => items[i][0])));
      if (k === "pairReset") {
        ctx.modal(
          "restartPair",
          "换个角色，再练这组？",
          `<p>这会清空这一组的标记和反馈。其他四组不受影响。想保留请先点「保存结果」。</p><div class="dlgFoot">${
            button("close", "先留着", "quiet") + button("pairRestart", "交换角色", "primary", "swap")
          }</div>`,
        );
        ctx.setHandler((a) => {
          if (a === "pairRestart") {
            s.rounds[id] = fresh();
            ctx.close();
            ctx.update();
            ctx.focusTo("figure");
          }
        });
      }
    },
  };
}
