import { goToTopic } from "../engine/host.js";
import { button, esc, neat, choose, $ } from "./base.js";
const fields = [
  ["主要不适和经过", "先说本次来谈的原因，再按时间顺序整理。"],
  ["相关表现与影响因素", "把一起出现的表现和加重、缓解的情境放在这里。"],
  ["既往、用药与过敏", "区分过去的经历、用药情况和过敏记录。"],
  ["家庭与日常环境", "如家庭情况、居住或学习环境。"],
  ["生活影响与担忧", "患者自己的困扰、期望或担忧。"],
  ["信息不足，不能写", "这条说法没有来自本次对话的依据。保留为待核实。"],
];
const classes = {
  story: 0,
  start: 0,
  detail: 0,
  factor: 1,
  related: 1,
  past: 2,
  drug: 2,
  allergy: 2,
  family: 3,
  life: 3,
  impact: 4,
  concern: 4,
};
const themes = Object.keys(classes);
const keyOrder = [
  "detail",
  "drug",
  "concern",
  "family",
  "related",
  "past",
  "impact",
  "start",
  "life",
  "allergy",
  "factor",
  "story",
];
let carried = null;
export function transferInterview(caseId, topics) {
  carried = { caseId, keys: themes.filter((k) => topics.has(k)) };
  goToTopic("clinic/present");
}
function restart(s, list) {
  s.sequence = list;
  s.index = 0;
  s.reveal = false;
  s.ended = false;
  s.answers = Array(list.length).fill(-1);
  s.draft = "";
  s.checked = [];
}
function asText(chosen, fields, c) {
  const lines = [c.label + " · " + c.age + "（虚构练习）"];
  for (const [i, [title]] of fields.slice(0, 5).entries()) {
    const items = chosen.filter((v) => v.target === i);
    lines.push(
      title + "　" + (items.length ? items.map((a) => a.text).join(" ") : "本组材料未涉及。"),
    );
  }
  return lines.join("\n");
}
export function reportLesson(cases, items, links) {
  const make = (id, keys) => {
    const c = cases[id],
      data = [{ target: 0, key: "open", text: c.opening, name: "开场自述" }];
    const rest = keyOrder.filter((key) => keys.includes(key));
    for (const k of rest) {
      const j = items.findIndex((v) => v[0] === k);
      data.push({ target: classes[k], key: k, text: c.answers[j], name: items[j][1] });
    }
    data.splice(Math.min(3, data.length), 0, {
      target: 5,
      key: "vital",
      text: "本次测量的体温为 36.7 ℃。",
      name: "未提供测量值",
    });
    data.push({
      target: 5,
      key: "absent",
      text: "已经完成了所有检查，结果均正常。",
      name: "未提供检查结果",
    });
    return data;
  };
  return {
    id: "present",
    section: "临床沟通",
    short: "病史归纳",
    title: "把问到的线索说清楚",
    settings: "汇报练习",
    symbol: "book",
    intro: "读一条线索，选它应该放在哪里。留意混进来的两句推测，最后练习用自己的话做一分钟汇报。",
    initial() {
      const s = { p: { id: "0" }, from: null };
      restart(s, make(0, themes));
      return s;
    },
    controls: (s) => [
      choose(
        "id",
        "练哪组材料",
        [
          ...(s.from ? [["interview", "刚才那次问诊"]] : []),
          ...cases.map((c, i) => [String(i), c.label + " · 完整例题"]),
        ],
        "切换材料会重新开始归类。只用刚问过的内容，请先在问诊结束后选「带线索去归纳」。",
      ),
    ],
    changed(k, { session: s }) {
      stopClock(s);
      const from = s.p.id === "interview" ? s.from : null;
      restart(s, make(from?.caseId ?? Number(s.p.id), from?.keys ?? themes));
      s.origin = "sample";
    },
    guide: [
      ["先看原话", "先选一项归类，点错也可以对照解释。", "figure", "去归类"],
      [
        "分清未问和否认",
        "记录里没出现的事实，不能写成患者否认或检查正常。",
        "action:unclear",
        "看例子",
      ],
      [
        "再口头说一次",
        "全部归类后，按五个主题复述。先自己写一句，再打开参考。",
        "controlTail",
        "练汇报",
      ],
    ],
    refs: links,
    boundary:
      "虚构课堂材料。只练信息归类与沟通，分类是本题参考口径，有交叉时可结合老师要求解释。不评价疾病或用药。",
    tutorial: [
      "若从问诊页带入，只使用本例的开场自述和你实际问到的固定回答，不转入自由提问和个人总结。",
      "已经问过但对方不知道、明确否认和从未提到，是三种不同情况。不要补写诊断、测量值或处方。",
      "口述计时只在本页显示，不开麦克风，不录音。下面的参考按主题归纳患者原话，适合核对遗漏。",
    ],
    quiz: [
      "一句“这段时间没感觉发热”，可以改写成哪条记录？",
      ["体温测量正常", "本人自述没有感到发热"],
      1,
      "主观感受与测量结果需要区分。",
    ],
    calc(s) {
      if (carried) {
        s.from = carried;
        carried = null;
        s.p.id = "interview";
        restart(s, make(s.from.caseId, s.from.keys));
        s.origin = "sample";
      }
      const id = s.p.id === "interview" ? s.from.caseId : +s.p.id,
        c = cases[id],
        all = s.sequence;
      const i = s.index,
        current = all[i],
        answer = s.answers[i],
        seen = answer !== -1;
      const done = s.ended,
        correct = s.answers.filter((v, i) => v === all[i].target).length,
        answered = s.answers.filter((v) => v !== -1).length;
      const ok = seen && answer === current.target,
        reference = asText(all, fields, c);
      const card = `<div class="interviewCard"><small>线索 ${i + 1} / ${
        all.length
      }</small><strong>${esc(current.text)}</strong><p>你会把它放到哪一项？</p>
      <div class="clueChoices">${fields
        .map(([k], j) =>
          button(
            "classifyFact",
            k,
            seen ? (j === current.target ? "correct" : j === answer ? "wrong" : "answer") : "answer",
            "",
            'data-i="' + j + '" ' + (seen ? "disabled" : ""),
          ),
        )
        .join("")}</div>
      ${
        seen
          ? `<div class="notice ${ok ? "" : "amber"}" role="status">${
              ok ? "和参考一致。" : "本题的参考归类是「" + fields[current.target][0] + "」。"
            }${esc(fields[current.target][1])}</div>`
          : ""
      }</div>`;
      const summary = `<div class="interviewCard"><small>归类完成 · 现在试试自己说</small><strong>最需要先说清楚的两件事是什么？</strong><p>用第一句概括主要不适，再说时间、经过和当事人最在意的问题。请用本例材料，别写真实病历。</p>
        <label class="stack">我的复述<textarea id="recap" rows="4" maxlength="650" placeholder="可以先打几个关键词，再练习口头汇报。">${esc(
          s.draft,
        )}</textarea></label>
        ${
          s.reveal
            ? '<section class="modelRecap"><b>按原话归类的参考</b>' +
              reference
                .split("\n")
                .slice(1)
                .map((t) => "<p>" + esc(t) + "</p>")
                .join("") +
              '<p class="notice amber">两句无依据的信息不应写进汇报。</p></section>'
            : ""
        }</div>`;
      const tail = done
        ? '<div class="practiceClock"><strong id="oralTime">01∶00</strong>' +
          button("oralClock", "开始一分钟口述", "outline", "time") +
          "<small>仅倒计时，不使用麦克风。</small></div>"
        : '<div class="hint">本组含 ' +
          (all.length - 2) +
          " 条虚构材料、2 条无依据说法。请选择最主要的主题。归类结束后可做一分钟复述。</div>";
      return {
        title: c.label,
        hint: s.p.id === "interview" ? "本次问诊" : "固定例题",
        viz: done ? summary : card,
        after: "",
        tail,
        actions: done
          ? button("showFacts", s.reveal ? "收起参考" : "对照原话", "primary", "book") +
            button("oralClock", "一分钟口述", "outline", "time") +
            button("againFacts", "重练本组", "quiet", "undo")
          : button(
              "nextFact",
              i === all.length - 1 ? "开始归纳" : "下一条",
              "primary",
              "next",
              seen ? "" : "disabled",
            ) + button("unclear", "为什么有些话不能写？", "quiet", "help"),
        metrics: [
          ["归类进度", answered + " / " + all.length],
          ["与参考一致", correct, "条"],
          ["建议回看", answered - correct, "条"],
        ],
        insight: done
          ? "先复述再打开对照。已归类的原话可下载到 Word，未出现的事实保留为未知。"
          : "记录原话、按主题归纳、标出尚不明确的内容。不要为了填满表格补造资料。",
        steps: [
          ["只用本次材料", c.opening, "先区分患者自述、实际测量与待核实问题。"],
          ["核对经历和影响", "注意时间、伴随表现、用药过敏与当事人的担忧。", "没有材料的主题留空。"],
          [
            "口头归纳",
            done ? s.draft || "暂未写下自己的复述。" : "答完后再尝试一分钟复述。",
            "分类分数只用于复习，不评价临床能力。",
          ],
        ],
        tables: [
          {
            name: "归类记录",
            head: ["线索", "我的归类", "参考归类", "对照"],
            rows: all
              .filter((v, j) => s.answers[j] >= 0)
              .map((v, j) => [
                v.text,
                fields[s.answers[j]][0],
                fields[v.target][0],
                s.answers[j] === v.target ? "一致" : "再看一次",
              ]),
          },
          ...(done
            ? [
                {
                  name: "参考原话",
                  head: ["主题", "原话"],
                  rows: all.filter((v) => v.target < 5).map((v) => [fields[v.target][0], v.text]),
                },
              ]
            : []),
        ],
      };
    },
    mounted(ctx) {
      const s = ctx.session;
      const t = $("recap");
      if (t)
        t.oninput = () => {
          s.draft = neat(t.value, 650);
          ctx.result.steps[2][1] = s.draft || "暂未写下自己的复述。";
        };
      clockLabel(s);
    },
    leave({ session: s }) {
      stopClock(s);
    },
    action(k, b, ctx) {
      const s = ctx.session;
      if (k === "unclear")
        return ctx.modal(
          "missing",
          "没问过，可以写成没有吗？",
          '<p><b>本次没有问到过敏情况</b></p><p>可以写成「过敏情况尚未核实」。如果对方曾明确作答，就按实际表述记录。</p><div class="notice">“没提过”只说明材料里缺少这一项。它并不代表对方已经否认。</div><div class="dlgFoot">' +
            button("close", "回到练习", "primary") +
            "</div>",
        );
      if (k === "classifyFact" && s.answers[s.index] < 0) {
        s.answers[s.index] = +b.dataset.i;
      } else if (k === "nextFact" && s.answers[s.index] >= 0) {
        if (s.index === s.sequence.length - 1) s.ended = true;
        else s.index++;
      } else if (k === "showFacts") s.reveal = !s.reveal;
      else if (k === "againFacts") {
        stopClock(s);
        restart(s, s.sequence);
      } else if (k === "oralClock") {
        const was = !!s.timer;
        stopClock(s);
        if (!was) {
          s.until = Date.now() + 60000;
          s.timer = setInterval(() => {
            if (!ctx.current(s)) {
              stopClock(s);
              return;
            }
            if (Date.now() >= s.until) {
              stopClock(s);
              clockLabel(s, 0);
              ctx.notice("一分钟到了，回看是否遗漏了当事人的担忧。");
              return;
            }
            clockLabel(s);
          }, 250);
        }
        clockLabel(s);
        ctx.focusTo("controlTail");
        return;
      } else return;
      ctx.update();
      if (k === "nextFact") ctx.focusTo("figure");
    },
  };
}
function stopClock(s) {
  clearInterval(s.timer);
  s.timer = null;
  s.until = 0;
}
function clockLabel(s, n = s.until ? Math.ceil((s.until - Date.now()) / 1000) : 60) {
  const t = $("oralTime");
  if (t) t.textContent = n >= 60 ? "01∶00" : "00∶" + String(Math.max(0, n)).padStart(2, "0");
  for (const btn of document.querySelectorAll('[data-act="oralClock"]'))
    btn.textContent = s.timer ? "停止计时" : "开始一分钟口述";
}
