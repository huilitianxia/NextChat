import { $, esc, button, choose, neat, need, save } from "./base.js";
import { loadTable, textRows } from "./office.js";
import { drawFive } from "./pocket-frame.js";
import { choosePocket, downloadPocket, makePocket, pocketRows } from "./pocket.js";

const label = (x) => (x === 1 ? "已记住" : x === -1 ? "还要练" : "未练习");
const code = (x) => (x === "已记住" ? 1 : x === "还要练" ? -1 : 0);
const clean = (s, len = 600) => neat(String(s ?? "").replace(/\s+/g, " "), len);
export function cardRows(source) {
  const rows = source.filter((r) => r.some((v) => String(v ?? "").trim()));
  if (
    ["问题", "题目", "正面", "front", "question", "名词", "概念"].includes(
      String(rows[0]?.[0]).toLowerCase(),
    ) &&
    /^(解释|答案|参考要点|背面|含义|释义|back|answer)$/i.test(rows[0]?.[1])
  )
    rows.shift();
  need(rows.length > 0 && rows.length <= 300, "请准备 1 到 300 张卡。先试三五行就能开始。");
  const out = [],
    questions = new Set();
  for (const [i, row] of rows.entries()) {
    const q = clean(row[0], 900),
      a = clean(row[1], 1600),
      grade = code(row[2]);
    need(q && a, "第 " + (i + 1) + " 张缺少问题或答案。请用中文冒号或表格两列分开。");
    need(
      q.length <= 210 && a.length <= 400,
      "第 " + (i + 1) + " 张太长。建议将每个知识点拆成一句话，问题最多 210 字，答案最多 400 字。",
    );
    need(!questions.has(q), "第 " + (i + 1) + " 张题目与前面重复。请在题目中加关键词区分。");
    questions.add(q);
    out.push([q, a, "我的卡片", grade]);
  }
  return out;
}
export function pastedCards(raw) {
  need(String(raw).trim(), "请先粘贴笔记。点「试用示范」可看填写方法。");
  need(raw.length <= 160000, "内容太长，请分章节制作。");
  const input = raw
    .replace(/^\uFEFF/, "")
    .replace(/\r\n?/g, "\n")
    .trim();
  if (/^第\s*\d+\s*页　/.test(input) && !input.includes("\t") && input.includes("\n")) {
    const rows = input.split(/\n\s*\n(?=第\s*\d+\s*页　)/).map((part) => {
      const [q, ...a] = part.split("\n");
      return [q, a.join(" ")];
    });
    need(rows.length <= 300, "这组超过 300 张。请在课件研读的「做成工作室复习卡」里按页码分组。");
    return cardRows(rows.filter((r) => !r[1].includes("本页可用正文较少")));
  }
  if (raw.includes("\t")) return cardRows(textRows(raw));
  const lines = raw
    .split(/\r?\n/)
    .map((v) => v.trim())
    .filter(Boolean)
    .map((s) => {
      const blanks = [...s.matchAll(/【([^【】]+)】/g)];
      if (blanks.length === 1) return [s.replace(blanks[0][0], "（　　）"), blanks[0][1]];
      const j = s.search(/[:：]/);
      return j >= 0 ? [s.slice(0, j), s.slice(j + 1)] : [s, ""];
    });
  return cardRows(lines);
}
export function tsvText(rows) {
  const raw = (x) => {
    let t = String(x ?? "")
      .replace(/[\r\n\t]/g, " ")
      .trim();
    if (/^[=+\-@#]/.test(t)) t = "'" + t;
    return t.includes('"') ? '"' + t.replaceAll('"', '""') + '"' : t;
  };
  return rows.map((r) => r.slice(0, 2).map(raw).join("\t")).join("\n") + "\n";
}
const sampleNotes = [
  "自变量：在横轴上安排的量。",
  "残差：观测值减去拟合值。",
  "有序数据中居中的位置用【中位数】描述。",
].join("\n");
export function collect(ctx, incoming = null) {
  const s = ctx.session;
  let cardTitle = "",
    cards = incoming ? cardRows(incoming) : null,
    text = "",
    file = !!incoming;
  function revise(index, selection, scroll) {
    const [question, answer] = cards[index];
    ctx.modal(
      "cardCorrection",
      "校订第 " + (index + 1) + " 张",
      `<p>对照课件改正错字，可以把课件页码留在题目前。修改后这张卡会回到未练习。</p>
    <label class="stack">题目<textarea id="revisedQuestion" rows="3" maxlength="210">${esc(
      question,
    )}</textarea></label>
    <label class="stack">参考要点<textarea id="revisedAnswer" rows="5" maxlength="400">${esc(
      answer,
    )}</textarea></label>
    <div class="dlgFoot">${
      button("ignoreRevision", "保留原文", "quiet", "back") +
      button("saveRevision", "保存校订", "primary", "check")
    }</div>`,
    );
    ctx.setHandler((k) => {
      if (k === "ignoreRevision") return open(selection, scroll);
      if (k !== "saveRevision") return;
      const q = clean($("revisedQuestion").value),
        a = clean($("revisedAnswer").value);
      need(q && a, "题目和参考要点都不能空着。");
      need(
        !cards.some(([v], i) => i !== index && q === v),
        "题目重复了。请加上页码或更具体的关键词。",
      );
      if (q !== question || a !== answer) cards[index] = [q, a, "我的卡片", 0];
      open(selection, scroll);
    });
  }
  function open(selection, scroll = 0) {
    const form = `<p>一行一张。用冒号分开词条和解释，也可以在一句话里把要背的词放进【】。还可以复制 Excel 的问题和答案两列。</p>
   <label class="stack">粘贴自己的课程笔记<textarea id="cardInput" rows="6" maxlength="160000" placeholder="${esc(
     sampleNotes,
   )}">${esc(text)}</textarea></label>
   <p class="hint">也可在课件研读里点「翻卡自测 → 做成工作室复习卡」，直接带到这里，或打开 TSV 和复习包里的「自测卡.txt」。也能打开本工具的离线自测页，读回卡片和自评。</p><p class="hint">仅保留问题、答案与本工具的自评列。请勿填写真实病历、个人身份、口令或无权使用的材料。</p>
   <div class="actions">${
     button("parseCards", "预览卡片", "primary", "book") +
     button("fileCards", "打开表格、文本或自测页", "outline", "up") +
     button("sampleCards", "试用示范", "quiet", "sample")
   }</div>`;
    const preview = cards
      ? `<div class="notice">共 ${cards.length} 张。去掉不想练的勾选，点「校订」能改错字。${
          cards.some((v) => v[3]) ? "会一并恢复表里的自评标记。" : ""
        }</div>
     <label class="remember"><input type="checkbox" id="keepEveryCard" checked>全选　<span id="selectedCardCount">已选 ${
       cards.length
     } 张</span></label>
     <div class="scrollTable chooseCardRows"><table>
     <thead><tr><th>选</th><th>题目</th><th>参考要点</th><th>自评</th></tr></thead>
     <tbody>${cards
       .map(
         ([q, a, t, state], i) =>
           `<tr><td><input type="checkbox" data-keep="${i}" aria-label="保留第 ${
             i + 1
           } 张" checked></td><td>${esc(q)}</td><td>${esc(a)}</td><td>${esc(
             label(state),
           )}<br>${button(
             "reviseCard",
             "校订",
             "linkLike",
             "",
             `data-i="${i}" aria-label="校订第 ${i + 1} 张"`,
           )}</td></tr>`,
       )
       .join("")}</tbody>
     </table></div>
     <p class="hint">随时可以切回内置练习。离开页面前，导出 Excel 可保留这组卡和自评。</p>
     ${
       s.mine.length
         ? '<p class="notice amber">开始后将替换这门课上一次导入的卡组。请先保存需要的内容。</p>'
         : ""
     }
     <div class="dlgFoot">${
       button("editCardSource", file ? "重新选择" : "返回修改", "outline", "back") +
       button("takeCards", "开始练这组", "primary", "play")
     }</div>`
      : form;
    ctx.modal("makeCards", cards ? "核对卡片" : "用自己的笔记做卡片", preview, "roomy");
    const boxes = Array.from($("dialog").querySelectorAll("input[data-keep]"));
    if (cards) {
      const all = $("keepEveryCard");
      const mark = () => {
        const selected = boxes.filter((t) => t.checked).length;
        $("selectedCardCount").textContent = "已选 " + selected + " 张";
        all.indeterminate = selected > 0 && selected < boxes.length;
        all.checked = selected === boxes.length;
      };
      all.onchange = () => {
        boxes.forEach((t) => (t.checked = all.checked));
        mark();
      };
      boxes.forEach((t, i) => {
        t.onchange = mark;
        if (selection) t.checked = selection[i];
      });
      mark();
      document.querySelector(".chooseCardRows").scrollTop = scroll;
    }
    ctx.setHandler(async (k, el) => {
      if (k === "reviseCard")
        return revise(
          Number(el.dataset.i),
          boxes.map((x) => x.checked),
          document.querySelector(".chooseCardRows").scrollTop,
        );
      if (k === "editCardSource") {
        cards = null;
        file = false;
        open();
      }
      if (k === "sampleCards") {
        $("cardInput").value = sampleNotes;
        $("cardInput").focus();
      }
      if (k === "parseCards") {
        text = $("cardInput").value;
        cards = pastedCards(text);
        cardTitle = "";
        open();
      }
      if (k === "fileCards") {
        text = $("cardInput").value;
        ctx.chooseFile(".xlsx,.csv,.tsv,.txt,.html", async (f) => {
          need(f.size <= 8 * 1024 * 1024, "请仅保留卡片需要的列，文件不超过 8 MB。");
          let result,
            title = "";
          if (/\.html$/i.test(f.name)) {
            const restored = pocketRows(await f.text());
            result = cardRows(restored.rows);
            title = restored.title;
          } else if (/\.txt$/i.test(f.name)) result = pastedCards(await f.text());
          else {
            const book = await loadTable(f),
              sheet = book.find((x) => x.name === "概念卡") || book[0];
            result = cardRows(await sheet.rows());
          }
          if (!ctx.current(s) || !ctx.dialogIs("makeCards")) return;
          file = true;
          cardTitle = title;
          cards = result;
          open();
        });
      }
      if (k === "takeCards" && cards) {
        const selected = cards.filter((_, i) => boxes[i]?.checked);
        need(selected.length, "请至少勾选一张卡片。");
        cards = selected;
        s.mine = cards;
        s.cardTitle = cardTitle;
        const prev = Object.entries(s.grades).filter(([id]) => !id.startsWith("m"));
        s.grades = Object.fromEntries(prev);
        cards.forEach((v, i) => {
          if (v[3]) s.grades["m" + i] = v[3];
        });
        s.p.set = "mine";
        s.origin = "imported";
        begin(s);
        ctx.close();
        ctx.update(true);
        ctx.focusTo("figure");
      }
    });
  }
  open();
}
function begin(s, chosen = null, drawn = false) {
  s.drawn = drawn;
  s.review = chosen;
  s.show = false;
  s.i = 0;
  s.picked = null;
}
function shuffleOptions(cards, list, selected) {
  const seen = new Set([cards[selected][1]]);
  const other = list.filter((i) => {
    const a = cards[i][1];
    if (seen.has(a)) return false;
    seen.add(a);
    return true;
  });
  if (other.length < 2) return null;
  let seed = selected * 7219 + 113;
  for (const k of cards[selected][0]) seed = (Math.imul(seed, 33) + k.codePointAt(0)) >>> 0;
  const first = seed % other.length;
  const second = (first + 1 + ((seed >>> 7) % (other.length - 1))) % other.length;
  const a = [other[first], other[second]];
  a.splice((seed >>> 11) % 3, 0, selected);
  return a;
}
const itemKey = (s, i) => (s.p.set === "mine" ? "m" : "b") + i;
export function revisionCards(defaults, spec = {}) {
  const sets = [...new Set(defaults.map((v) => v[2]))];
  const entries = (s) => (s.p.set === "mine" ? s.mine : defaults);
  const rows = (s) =>
    entries(s)
      .map((_, i) => i)
      .filter((i) => ["mine", "all"].includes(s.p.set) || entries(s)[i][2] === s.p.set);
  const isPharm = spec.id === "pharm";
  return {
    id: "cards",
    section: isPharm ? "药理学" : "考前复习",
    title: isPharm ? "翻卡复习药理概念" : "用自己的笔记做自测卡",
    short: isPharm ? "药理自测" : "复习卡片",
    settings: "卡组和练习方式",
    symbol: "book",
    intro: "点卡片翻看答案。也可以粘贴「概念：解释」或打开两列表格，换成自己的复习题。",
    initial: () => ({
      p: { set: "all", way: "flip" },
      i: 0,
      grades: {},
      show: false,
      review: null,
      picked: null,
      mine: [],
    }),
    controls: (s) => [
      choose("set", "练习范围", [
        ...(s.mine.length ? [["mine", "我的卡片 · " + s.mine.length + " 张"]] : []),
        ["all", "内置全部 · " + defaults.length + " 张"],
        ...(sets.length > 1
          ? sets.map((k) => [k, k + " · " + defaults.filter((v) => v[2] === k).length + " 张"])
          : []),
      ]),
      choose(
        "way",
        "怎么练",
        [
          ["flip", "先想再翻卡"],
          ["pick", "三选一配对"],
        ],
        "配对选项来自当前卡组。只有一次机会，选错后会进入重练清单。",
      ),
    ],
    changed(k, { session: s }) {
      begin(s);
      s.origin = s.p.set === "mine" ? "imported" : "sample";
    },
    guide: [
      [
        "先用例题试一次",
        "先想一句自己的答案，再翻卡核对。没有把握的题点「还要练」。",
        "figure",
        "看卡片",
      ],
      [
        "把老师的笔记放进来",
        "可以复制表格两列，或用冒号隔开词条和解释。先试用三张示范卡。",
        "action:makeCards",
        "做自己的卡",
      ],
      [
        "只练漏掉的题",
        "选择「只练没记住的」。保存 Excel 后，下次用「我的笔记做卡」打开同一张表，可恢复自评。",
        "controlTail",
        "去重练",
      ],
    ],
    refs: spec.refs || [],
    boundary:
      "用于课堂知识自测。配对题按原卡片的对应关系判断，请回看课本核对。不要填入真实个人信息或患者资料。",
    tutorial: [
      "粘贴示例「自变量：放在横轴的量」。每行只做一张，也可以粘贴「这张图的横轴是【时间】」做填空题。",
      "老师给了 PDF？打开课件研读，点「翻卡自测 → 做成工作室复习卡」，选好页码和专业。再核对题目、取消不需要的题，就能开始。",
      "Excel 第一列放题目，第二列放答案。若上传本页导出的 Excel，将优先读取「概念卡」这张工作表。表里原有的自评标记也会恢复。",
      "点「带走或打印」做成单独的离线自测页，能抽五张或打印成试卷。网页内点「保存进度」，下次打开新文件即可继续。自测页也能在「我的笔记做卡」中读回题目和自评。",
      "答过的题会在本页记录。导出 Word 查看复习记录，或导出制表符文本导入支持两列题卡的软件。刷新前请先保存。",
    ],
    panel() {
      return (
        '<div class="actions cardActions">' +
        button("makeCards", "我的笔记做卡", "outline full", "plus") +
        button("pocket", "带走或打印", "outline full", "down") +
        "</div>"
      );
    },
    calc(s) {
      const deck = entries(s),
        list = rows(s),
        active = s.review || list,
        id = active[s.i],
        done = id == null;
      const graded = (i) => s.grades[itemKey(s, i)];
      const missed = list.filter((i) => graded(i) === -1).length,
        ok = list.filter((i) => graded(i) === 1).length;
      const options = !done && s.p.way === "pick" ? shuffleOptions(deck, list, id) : null;
      const face = done
        ? `<div class="flash"><span>本轮完成</span><h2>${
            missed ? "还有 " + missed + " 张可以再看一遍。" : "可以休息一下了。"
          }</h2></div>`
        : options
        ? `<div class="interviewCard"><small>哪一项与这张卡片匹配？</small><strong>${esc(
            deck[id][0],
          )}</strong><div class="cardOptions">${options
            .map((k, i) =>
              button(
                "chooseCard",
                String.fromCharCode(65 + i) + ". " + deck[k][1],
                s.picked != null
                  ? k === id
                    ? "correct"
                    : k === s.picked
                    ? "wrong"
                    : "answer"
                  : "answer",
                "",
                'data-i="' + k + '" ' + (s.picked != null ? "disabled" : ""),
              ),
            )
            .join("")}</div>${
            s.picked != null
              ? '<div class="notice ' +
                (s.picked === id ? "" : "amber") +
                '">' +
                (s.picked === id
                  ? "对应正确。"
                  : "这张卡应对应「" + esc(deck[id][1]) + "」。已加入重练。") +
                "</div>"
              : ""
          }</div>`
        : `<button data-act="flip" class="flash"><span>${
            s.show ? "对照答案" : esc(deck[id][2]) + " · 先回忆"
          }</span><strong>${esc(deck[id][0])}</strong><p>${
            s.show ? esc(deck[id][1]) : "点击翻卡，或选择下方按钮"
          }</p></button>`;
      const actions = done
        ? button("allCards", "再来一轮", "primary", "undo")
        : options
        ? s.picked != null
          ? button("advanceCard", "下一张", "primary", "next")
          : ""
        : s.show
        ? button("miss", "还要练", "outline", "undo") + button("yes", "记住了", "primary", "check")
        : button("flip", "翻开答案", "primary", "book");
      return {
        title: s.drawn ? "课间五题" : s.review ? "回顾卡片" : options ? "三选一配对" : "主动回忆",
        hint: done ? "已完成" : "第 " + (s.i + 1) + " / " + active.length + " 张",
        viz: face,
        actions,
        selection: s.drawn && s.review ? s.review.map((i) => list.indexOf(i)) : null,
        metrics: [
          ["已记住", ok, "张"],
          ["还要练", missed, "张"],
          ["没做过", list.length - ok - missed, "张"],
        ],
        tail:
          (list.length > 5 ? button("fiveCards", "课间抽五张", "outline full", "swap") : "") +
          button("wrong", "只练没记住的", "outline full", "undo", !missed ? "disabled" : "") +
          button("allCards", "本组从头开始", "linkLike"),
        insight:
          "统计本组最近一次自评。点「带走或打印」，可下载独立的自测网页，也能把题目和答案分开打印。",
        warnings: s.p.way === "pick" && !options && !done ? ["本组不同答案不足三个，暂用翻卡。"] : [],
        tables: [
          {
            name: "概念卡",
            head: ["题目", "参考要点", "自评"],
            rows: list.map((i) => [deck[i][0], deck[i][1], label(graded(i))]),
          },
        ],
      };
    },
    files(s, r) {
      const a = r.tables[0].rows;
      const entry = (title, set) => [
        title + " · TSV",
        "用制表符分隔的正反两列。可给 Anki 等软件导入。",
        () => save(title + ".tsv", tsvText(set), "text/tab-separated-values;charset=utf-8"),
      ];
      const missed = a.filter((v) => v[2] === "还要练");
      return [
        entry("全部复习卡", a),
        ...(missed.length ? [entry("只收还要练的题", missed)] : []),
        [
          "离线自测页 · HTML",
          "带走本组全部题目和答案，无需联网，默认不带自评。要选范围或打印，请点「带走或打印」。",
          (ctx) =>
            downloadPocket(
              makePocket((s.p.set === "mine" && s.cardTitle) || ctx.track.title + "复习卡", a),
            ),
        ],
      ];
    },
    action(k, b, ctx) {
      const s = ctx.session,
        list = rows(s),
        id = (s.review || list)[s.i];
      if (k === "makeCards") return collect(ctx);
      if (k === "pocket") return choosePocket(ctx);
      if (k === "flip" && id != null) s.show = !s.show;
      else if (k === "chooseCard" && s.picked == null && id != null) {
        s.picked = +b.dataset.i;
        s.grades[itemKey(s, id)] = s.picked === id ? 1 : -1;
      } else if ((k === "advanceCard" || k === "yes" || k === "miss") && id != null) {
        if (k !== "advanceCard") s.grades[itemKey(s, id)] = k === "yes" ? 1 : -1;
        s.i++;
        s.show = false;
        s.picked = null;
      } else if (k === "fiveCards") {
        begin(
          s,
          drawFive(list, (i) => s.grades[itemKey(s, i)]),
          true,
        );
        ctx.notice("优先抽取没练过的题，其次是要重练的题。");
      } else if (k === "wrong" || k === "allCards") {
        begin(s, k === "wrong" ? list.filter((i) => s.grades[itemKey(s, i)] === -1) : null);
      } else return;
      ctx.update();
      if (["wrong", "allCards", "fiveCards"].includes(k)) ctx.focusTo("figure");
    },
  };
}
export function addReview(lessons) {
  const deck = lessons
    .filter((d) => d.quiz)
    .map((d) => [d.quiz[0], d.quiz[1][d.quiz[2]] + "。" + d.quiz[3], d.section]);
  for (const step of lessons) if (step.reviewDeck) deck.push(...step.reviewDeck);
  return deck.length ? [...lessons, revisionCards(deck)] : lessons;
}
