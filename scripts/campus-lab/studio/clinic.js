import { goToTopic } from "../engine/host.js";
import { $, esc, button, need, neat, choose, tag } from "./base.js";
import { reportLesson, transferInterview } from "./case-report.js";
import { atlas } from "./slide.js";
import { partnered } from "./partner.js";
const refs = [
  [
    "https://med.stanford.edu/md/mdhandbook/section-5-assessment-of-student-academic-performance/section-5-5-standardized-patient-teaching-and-assessment-activities.html",
    "Stanford Medicine · 标准化病人教学",
  ],
  [
    "https://medschool.vanderbilt.edu/vpmm/wp-content/uploads/sites/57/2021/02/Instruction-Medical-History.pdf",
    "Vanderbilt · 病史采集教学",
  ],
  ["https://www.ahrq.gov/evidencenow/tools/oars-model.html", "AHRQ · 倾听与沟通"],
];
const items = [
  [
    "intro",
    "开场和征求同意",
    "您好，我是见习同学，方便聊几分钟吗？",
    /你好|您好|见习|我叫|实习|方便.*聊|可以.*问|同意/,
  ],
  [
    "story",
    "开放提问",
    "请先从头说说，最近哪里不舒服？",
    /不舒服|怎么了|怎么啦|哪里不适|什么问题|来.*原因|从头|主要.*困扰|讲讲|说说.*情况/,
  ],
  [
    "start",
    "开始与经过",
    "最早什么时候开始？后来有什么变化？",
    /多久|何时|什么时候|几天|开始|起病|持续|变化|病程|以前也|多长时间/,
  ],
  [
    "detail",
    "具体感受",
    "具体是什么感觉？有多明显？",
    /具体|程度|感觉|性质|频率|多严重|几次|几分|什么样|怎么样|位置|部位/,
  ],
  [
    "factor",
    "加重与缓解",
    "什么情况下会加重或好一些？",
    /加重|诱因|缓解|怎么.*好转|减轻|什么情况|好一点|什么.*有关|什么.*影响/,
  ],
  [
    "related",
    "伴随表现",
    "除此以外，还有没有别的不舒服？",
    /伴随|其他.*症状|还.*不舒服|还有.*别的|别的.*感觉|除此|发热|发烧|气短|腹痛|咳嗽|胸痛/,
  ],
  [
    "past",
    "既往情况",
    "过去有什么疾病或类似经历吗？",
    /既往|病史|慢性|过去.*病|手术|类似.*经历|得过|其他.*病/,
  ],
  ["drug", "用药情况", "最近用过什么药或保健品吗？", /吃.*药|用.*药|药物|服.*药|保健品|自行.*处理/],
  ["allergy", "过敏史", "有没有已知的药物或食物过敏？", /过敏|不耐受/],
  ["family", "家庭情况", "家里人有类似情况或长期疾病吗？", /家人|家族|家里|亲属|父母/],
  [
    "life",
    "生活与环境",
    "平常作息、饮食和学习环境怎么样？",
    /作息|饮食|环境|生活|职业|吸烟|饮酒|抽烟|喝酒|熬夜|工作|睡眠/,
  ],
  [
    "impact",
    "对生活的影响",
    "对上课或日常生活有什么影响？",
    /上课|日常|生活.*影响|学习.*影响|影响.*(工作|生活|学习|睡眠)/,
  ],
  [
    "concern",
    "担忧和期望",
    "这次最担心什么？希望得到什么帮助？",
    /担心|担忧|顾虑|期待|期望|希望|害怕|最困扰/,
  ],
  [
    "support",
    "回应感受",
    "这段时间确实不容易，谢谢您愿意告诉我。",
    /理解|不容易|辛苦|谢谢.*(分享|告诉|配合)|听起来|一定.*难受|能体会/,
  ],
  [
    "close",
    "总结和核对",
    "我想把刚才听到的总结一下，您看看还有遗漏吗？",
    /总结|核对|遗漏|补充|复述|说得对吗|理解得对|确认一下/,
  ],
];
const cases = [
  {
    label: "小林 · 反复鼻部不适",
    initial: "林",
    age: "21 岁 · 在校生",
    opening: "我早上总是连着打喷嚏，最近有点影响生活了。",
    answers: [
      "可以的，我下午还有一节课。",
      "早上刚起床时会打不少喷嚏，还会流清鼻涕。",
      "这次大约三周了，最近一周几乎每天都有。",
      "鼻子发痒，连续打四五个喷嚏。过一阵子又好些。",
      "收拾书柜、换床单时更明显，离开寝室后常会好转。",
      "有时眼睛也痒，没感觉发热，也没有气短。",
      "去年春天也有过一阵子类似的情况。",
      "近期没有服药，也没用保健品。",
      "我没有明确的药物或食物过敏记录。",
      "妈妈换季时也常打喷嚏。",
      "最近搬了寝室。新房间收拾时灰尘比较多。",
      "上早课的时候老得擦鼻涕，怕影响同桌。",
      "担心会不会传染给同学，想弄清楚和寝室有没有关系。",
      "谢谢你，我确实有点怕同学介意。",
      "请别忘了我刚换过寝室，还有打扫卫生时更明显这件事。",
    ],
  },
  {
    label: "小周 · 入睡困难",
    initial: "周",
    age: "22 岁 · 在校生",
    opening: "最近躺下好久都睡不着，白天上课总走神。",
    answers: [
      "可以，想麻烦您先听听我怎么说。",
      "睡着越来越晚，白天很累。",
      "大概两个星期前开始，临近期末这几天更明显。",
      "躺下后常常要一个小时左右才睡着。白天会犯困。",
      "晚上看手机或喝了咖啡之后更难入睡，周末好一些。",
      "有时心里烦躁，没有明显疼痛，也没有发热。",
      "上学期考试前有过几天，很快就过去了。",
      "没有吃过助眠药，也没在用其他药物。",
      "我没有已知的药物或食物过敏。",
      "暂时没听家人说有类似情况。",
      "宿舍最近熄灯晚，复习时我常喝咖啡。",
      "早课听不进去，做作业也变慢了。",
      "我怕考试时脑子转不动，想知道还要留意些什么。",
      "这件事我没怎么跟同学说过，谢谢你听我讲。",
      "我最在意的是白天不能专心，不只是睡得晚。",
    ],
  },
  {
    label: "陈老师 · 声音嘶哑",
    initial: "陈",
    age: "34 岁 · 教师",
    opening: "这阵子一上完课，声音就变得很哑。",
    answers: [
      "没问题，今天课少，正好有空。",
      "主要是说久了嗓音变粗，有时候得停下来缓一缓。",
      "十天左右了，起初只在晚上，现在下午也能感觉到。",
      "讲话费力，嗓子干，平时小声交流还可以。",
      "连续讲课后尤其明显。周末少说话时好很多。",
      "偶尔清嗓，没有发热，也没有呼吸不适。",
      "以前学期末也有过短时间声嘶。",
      "用过几次润喉糖，没有其他用药。",
      "目前没有已知药物过敏。",
      "家里人没有类似情况。",
      "最近替同事代课，教室里没有扩音设备。",
      "连续两节课之后很难继续授课。",
      "担心下周的公开课能不能顺利讲完。",
      "谢谢理解。我更担心课程进度被耽误。",
      "对，我增加代课量是在这次声嘶之前。",
    ],
  },
];
cases.push(
  {
    label: "小许 · 读书后眼睛发涩",
    initial: "许",
    age: "20 岁 · 在校生",
    opening: "最近读书读久了眼睛发涩，想歇一下。",
    answers: [
      "可以，我有点担心能不能正常复习。",
      "前阵子复习时间长，晚自习快结束时眼睛会发涩。",
      "大约十天前开始，最近连续几天都有。",
      "两只眼睛都有点干，像有细沙一样。",
      "看屏幕久了会更明显，课间休息一会儿感觉好些。",
      "有时候会流泪，自己没有觉得视力突然变差。",
      "以前期末也偶尔发生过，平时戴框架眼镜。",
      "没有自己用眼药水，最近也没用其他药物。",
      "不记得有没有明确的药物过敏记录。",
      "家里人有没有类似情况，我不太清楚。",
      "我最近都在空调教室复习，晚上还会用手机看资料。",
      "阅读中途得停下来，复习进度比预想的慢。",
      "担心耽误考试，也想知道和最近的用眼习惯有没有关系。",
      "谢谢你愿意听我慢慢讲。",
      "请记得是两只眼睛，而且看得越久越明显。",
    ],
  },
  {
    label: "小安 · 久坐后的肩颈不适",
    initial: "安",
    age: "23 岁 · 实习生",
    opening: "实习以来经常坐在电脑前，下午肩颈就有些发紧。",
    answers: [
      "可以，不过过一会儿要回去开会。",
      "上午还好，到下午常觉得脖子后面和肩膀发紧。",
      "有一个多月了，这一星期更频繁。",
      "是酸胀紧绷的感觉，脖子后面和两边肩膀比较明显。",
      "坐在电脑前很久时容易出现，离开座位走走好像好一点。",
      "没有注意到手麻，偶尔觉得头有些沉。",
      "以前画图很久也有过类似的感觉。",
      "一直没因为这件事吃药。",
      "我没有印象，需要回去查一查记录。",
      "父母有没有类似情况，我还没有问。",
      "每天对着笔记本画图，一坐下常忘了时间。",
      "影响下午集中精力，但开会时又不好离开座位。",
      "我很在意实习表现，想知道怎么把情况说清楚。",
      "有点怕同事觉得我在抱怨。谢谢你能理解。",
      "下午明显、和坐得久有关系，这两点请帮我记下来。",
    ],
  },
);
const episode = () => ({
  dialog: [],
  done: false,
  summary: "",
  clock: 0,
  spent: 0,
  prompt: "",
  page: 0,
});
const active = (s) => s.cases[Number(s.p.caseId)];
const covered = (t) => new Set(t.dialog.map((v) => v.key).filter(Boolean));
const now = (t) =>
  t.done ? t.spent : t.clock ? Math.max(0, Math.floor((Date.now() - t.clock) / 1000)) : 0;
const times = (n) =>
  String(Math.floor(n / 60)).padStart(2, "0") + "∶" + String(n % 60).padStart(2, "0");
function classify(q) {
  const s = q.replace(/\s/g, "");
  if (/建议.*药|治疗|处方|开药|诊断|怎么治|吃什么药/.test(s)) return -1;
  const priority = [
    "close",
    "support",
    "concern",
    "family",
    "allergy",
    "drug",
    "impact",
    "related",
    "past",
    "start",
    "factor",
    "life",
    "detail",
    "story",
    "intro",
  ];
  for (const name of priority) {
    const i = items.findIndex((x) => x[0] === name);
    if (items[i][3].test(s)) return i;
  }
  return -1;
}
let heartbeat = null,
  spoken = false;
function stop() {
  clearInterval(heartbeat);
  heartbeat = null;
  if (spoken && "speechSynthesis" in window)
    try {
      speechSynthesis.cancel();
    } catch {}
  spoken = false;
}
function speak(s) {
  need(
    "speechSynthesis" in window && typeof SpeechSynthesisUtterance === "function",
    "这个浏览器暂不支持朗读，文字练习仍然可用。",
  );
  const voices = speechSynthesis.getVoices(),
    v = voices.find((v) => /^zh[-_]/i.test(v.lang) && v.localService);
  need(v, "没有找到设备上的中文离线语音。可用文字练习，或在系统中安装中文语音后再试。");
  if (spoken) speechSynthesis.cancel();
  const a = new SpeechSynthesisUtterance(s);
  a.lang = v.lang;
  a.voice = v;
  a.rate = 0.98;
  a.onend = () => (spoken = false);
  spoken = true;
  speechSynthesis.speak(a);
}
const panel = (s, c, t, count) => {
  const exam = s.p.mode === "timer",
    seconds = now(t);
  const top = `<div class="patientTop"><span class="initial">${c.initial}</span><div><b>${esc(
    c.label,
  )}</b><p>${esc(c.age)}　·　虚构标准化病人</p></div><span class="timer" id="timer">${times(
    exam ? Math.max(0, 300 - seconds) : seconds,
  )}</span></div>`;
  const msg = `<div class="conversation" id="dialogue" role="log" aria-label="练习记录"><div class="patient">${esc(
    c.opening,
  )}</div>
 ${t.dialog
   .map(
     (pair) =>
       `<div class="you">${esc(pair.q)}</div><div class="patient">${esc(pair.a)}${
         pair.key && !exam && !t.done ? "<small>" + esc(pair.tag) + "</small>" : ""
       }</div>`,
   )
   .join("")}</div>`;
  return (
    top +
    msg +
    (t.done
      ? `<div class="noteDone"><strong>我对这次谈话的归纳</strong><p>${esc(
          t.summary || "没有填写总结。可对照下方逐项复盘。",
        )}</p></div>`
      : `
 <div class="sendLine"><input type="text" id="askPatient" aria-label="想问病人的问题" maxlength="140" placeholder="一次问一件事，回车提问" value="${esc(
   t.prompt,
 )}">${button("question", "提问", "primary", "ask")}</div>
 <div class="hint">这是本机脚本练习，只匹配提问主题。请勿输入真实患者信息。</div>`)
  );
};
const badId = (t) =>
  /(?:1[3-9]\d{9}|\d{17}[\dXx]|(?:住院号|病案号|身份证号|手机号)\s*[：:]?\s*\w{4,})/.test(t);
const noRx =
  "虚构病例，仅训练问诊表达与信息整理。覆盖提示按提问主题匹配，不评判诊断，不提供处方，也不能替代正式考核。";
const consult = {
  id: "consult",
  title: "模拟问诊练习室",
  short: "模拟问诊",
  section: "临床沟通",
  symbol: "clinic",
  settings: "选择练习",
  wordLabel: "下载本次问诊复盘 Word",
  reviewDeck: items.map(([, name, q]) => [
    "练习「" + name + "」时，试着说一句自己的话。",
    "可以这样说　" + q,
    "问诊表达",
  ]),
  intro: "选一位虚构患者，试着听出对方最关心的事。可以自己提问，也可以用旁边的示范问句。",
  initial: () => ({ cases: cases.map(episode), p: { caseId: "0", mode: "practice" } }),
  controls: (s) => [
    choose(
      "caseId",
      "今天和谁聊？",
      cases.map((c, i) => [String(i), c.label]),
      "切换病例时保留本页记录。",
    ),
    choose(
      "mode",
      "练习方式",
      [
        ["practice", "带提示练习"],
        ["timer", "5 分钟限时练习"],
      ],
      "第一次提问后开始计时。切换方式会保留已用时间。",
    ),
  ],
  guide: [
    ["先打招呼", "用示范问句开场，或在下方输入“您好，方便聊几分钟吗？”", "controlTail", "看示范"],
    ["一次只问一件事", "听完第一句，再问起病经过、具体感受和对生活的影响。", "askPatient", "自己问"],
    [
      "归纳后复盘",
      "点「结束并复盘」，用一两句话总结。系统会列出已问和漏问的主题。",
      "sceneActions",
      "找结束按钮",
    ],
  ],
  refs,
  boundary: noRx,
  tutorial: [
    "自由提问采用本机关键词匹配，一次只匹配一个主题。若对答不贴切，换个说法或用提示句。未被识别的问题不会自动计分。",
    "计时模式不显示引导问句。结束后逐条核对你实际问过的内容。AI 练习会先给出提问草稿，由你决定是否发送。",
  ],
  changed() {
    stop();
  },
  calc(s) {
    const c = cases[+s.p.caseId],
      t = active(s),
      seen = covered(t),
      n = seen.size,
      exam = s.p.mode === "timer";
    const rest = items.filter(([k]) => !seen.has(k)),
      done = t.done,
      shown = rest.slice(t.page * 4, t.page * 4 + 4);
    const suggestions = (shown.length ? shown : rest.slice(0, 4))
      .map(
        ([k, tag, v]) =>
          `<button class="suggest" data-act="exampleQ" data-key="${k}"><b>${tag}</b><span>${v}</span></button>`,
      )
      .join("");
    const tail = done
      ? '<p class="hint">可以切换另一位患者。已练的记录会留在本页，离开前记得保存。</p>'
      : exam
      ? '<p class="notice">限时练习不提供示范问句。计时仅作自测，可随时结束。</p>'
      : `<div class="spread"><b>试试这样问</b>${
          rest.length > 4 ? button("moreQ", "换一组", "linkLike", "swap") : ""
        }</div>${suggestions || "<p>已经讨论过所有主题，可以总结了。</p>"}`;
    const extra = done
      ? `<section class="panel reflection"><h3>对照问诊清单</h3><p class="hint">带勾的主题已被识别。展开可以看到本例的固定回答。</p>
   ${items
     .map(
       ([k, tr, q], i) =>
         `<details><summary>${tag(
           seen.has(k) ? "✓ 已问" : "可补问",
           seen.has(k) ? "" : "orange",
         )}${esc(tr)}</summary><p>${esc(q)}</p><p>${esc(c.answers[i])}</p></details>`,
     )
     .join("")}</section>`
      : "";
    const turns = t.dialog.map((v) => [v.q, v.a, v.tag || "未识别"]);
    return {
      title: done ? "问诊结束 · 对照记录" : exam ? "限时练习" : "对话练习",
      hint: done ? "已结束" : t.clock ? "计时中" : "尚未计时",
      viz: panel(s, c, t, n),
      tail,
      actions:
        (done
          ? button("passFacts", "带线索去归纳", "primary", "next") +
            button("repeatCase", "再练这位", "outline", "undo")
          : button("finishVisit", "结束并复盘", "primary", "check")) +
        (!done && !t.dialog.length ? button("pairGo", "和同学对练", "outline", "swap") : "") +
        button("speak", "朗读上句", "outline", "sound") +
        button("aiCase", done ? "AI 复盘草稿" : "让 AI 扮演患者", "quiet", "ask"),
      metrics: [
        ["提问轮数", t.dialog.length, "轮"],
        ["覆盖主题", n + " / " + items.length],
        ["已问到担忧", seen.has("concern") ? "是" : "待补问"],
      ],
      insight: done
        ? rest.length
          ? "再练一次时可先留意「" +
            rest
              .slice(0, 3)
              .map((r) => r[1])
              .join("、") +
            "」。"
          : "15 项主题都出现过。再回看表达是否自然、有没有给对方充分叙述的机会。"
        : "先问开放性问题，再针对刚听到的线索追问。遇到担忧时，先回应感受再核对信息。",
      steps: done
        ? [
            ["本次总结", t.summary || "未填写", "把患者亲口说出的事实与自己的推测分开。"],
            [
              "对方最在意的事",
              c.answers[12],
              seen.has("concern") ? "已覆盖担忧主题。" : "建议明确询问本次期望。",
            ],
            [
              "待补问题",
              rest.map((r) => r[1]).join("、") || "已覆盖全部主题。",
              "共用时 " + times(now(t)) + "。关键词匹配只用于复习。",
            ],
          ]
        : [
            ["开场", "先介绍自己并询问是否方便交流。", "尊重对方意愿。"],
            ["先听再问", "先听对方自述，再分开问开始时间、感受、诱因和影响。", "每次只问一个主题。"],
            ["收尾", "用自己的话归纳，询问是否需要更正或补充。", "本练习没有真实医疗建议。"],
          ],
      tables: [
        { name: "练习记录", head: ["提问", "固定回应", "匹配主题"], rows: turns },
        ...(done
          ? [
              {
                name: "复盘清单",
                head: ["主题", "是否问到", "示范问句"],
                rows: items.map(([k, n, q]) => [n, seen.has(k) ? "是" : "可补问", q]),
              },
            ]
          : []),
      ],
      after: extra,
    };
  },
  mounted(ctx) {
    const s = ctx.session,
      t = active(s);
    clearInterval(heartbeat);
    const box = $("dialogue");
    box.scrollTop = box.scrollHeight;
    if (!t.done) {
      const input = $("askPatient");
      input.oninput = () => (t.prompt = input.value);
      input.onkeydown = (e) => {
        if (e.key === "Enter" && !e.isComposing) {
          e.preventDefault();
          this.action("question", input, ctx);
        }
      };
      if (t.clock)
        heartbeat = setInterval(() => {
          if (!ctx.current(s) || t.done) return;
          const seconds = now(t);
          if (s.p.mode === "timer" && seconds >= 300) {
            if (ctx.dialogIs("finishVisit")) t.summary = neat($("summaryText")?.value, 520);
            t.spent = 300;
            t.done = true;
            stop();
            ctx.close();
            ctx.update();
            ctx.notice("练习时间到，问诊记录已保留在本页。");
            return;
          }
          if ($("timer"))
            $("timer").textContent = times(s.p.mode === "timer" ? 300 - seconds : seconds);
        }, 500);
    }
  },
  prompt(s) {
    const t = active(s),
      c = cases[+s.p.caseId];
    const seed =
      "仅在虚构教学场景下练习临床沟通，不讨论现实诊疗、处方或真实患者。" +
      c.label +
      "，" +
      c.age +
      "。开场白「" +
      c.opening +
      "」\n";
    if (!t.done)
      return (
        seed +
        "请扮演上述标准化病人。只按照下面的教学脚本回答我实际问到的内容，使用日常表达，未给的信息说不知道。第一轮只说开场白。等我说结束后再按覆盖主题和沟通方式复盘。\n" +
        items.map(([k, n], i) => n + "　" + c.answers[i]).join("\n")
      );
    return (
      seed +
      "请以带教老师的口吻，点评下面的问诊表达、漏问和总结，给出三条更自然的追问句。不要预测疾病。\n" +
      t.dialog.map((v) => "我问　" + v.q + "\n患者　" + v.a).join("\n") +
      "\n我的总结　" +
      t.summary +
      "\n待补问　" +
      items
        .filter((x) => !covered(t).has(x[0]))
        .map((x) => x[1])
        .join("、")
    );
  },
  action(k, el, ctx) {
    const s = ctx.session,
      t = active(s),
      c = cases[+s.p.caseId];
    if (k === "speak") return speak(t.dialog.at(-1)?.a || c.opening);
    if (k === "aiCase") return ctx.ask(this.prompt(s));
    if (k === "passFacts" && t.done) return transferInterview(+s.p.caseId, covered(t));
    if (k === "repeatCase") {
      ctx.modal(
        "repeat",
        "重新练这位患者？",
        '<p>本次记录将清空，其他病例不受影响。</p><div class="dlgFoot">' +
          button("close", "取消", "quiet") +
          button("clearVisit", "重新开始", "primary") +
          "</div>",
      );
      ctx.setHandler((a) => {
        if (a === "clearVisit") {
          stop();
          s.cases[+s.p.caseId] = episode();
          ctx.close();
          ctx.update(true);
        }
      });
      return;
    }
    if (t.done) return;
    if (k === "moreQ") {
      t.page = (t.page + 1) % Math.ceil((items.length - covered(t).size) / 4);
      ctx.update();
      return;
    }
    if (k === "finishVisit") {
      ctx.modal(
        "finishVisit",
        "你会怎样归纳？",
        `<p>只写这个虚构案例。用自己的话概括主要困扰、经过和担忧，不需要给诊断。</p><label class="stack">我的总结（可选）<textarea id="summaryText" rows="5" maxlength="520" placeholder="患者主要担心……我还想核对……"></textarea></label><div class="dlgFoot">${
          button("close", "再问几句", "outline") + button("grade", "查看复盘", "primary", "check")
        }</div>`,
      );
      ctx.setHandler((a) => {
        if (a === "grade") {
          t.summary = neat($("summaryText").value, 520);
          t.spent = now(t);
          t.done = true;
          stop();
          ctx.close();
          ctx.update(true);
          ctx.focusTo("explain");
        }
      });
      return;
    }
    if (k === "pairGo") {
      goToTopic("clinic/partner");
      return;
    }
    if (k === "question" || k === "exampleQ") {
      const i =
        k === "exampleQ"
          ? items.findIndex((a) => a[0] === el.dataset.key)
          : classify($("askPatient").value);
      const q = k === "exampleQ" ? items[i][2] : neat($("askPatient").value, 140);
      if (badId(q)) {
        ctx.notice("请使用虚构材料，不要输入个人号码或病案号。", true);
        return;
      }
      if (!q) {
        ctx.notice("先输入一个问题，或点示范问句。");
        return;
      }
      if (t.dialog.length >= 60) {
        ctx.notice("已到 60 轮，请先结束复盘。");
        return;
      }
      t.clock ||= Date.now();
      t.dialog.push({
        q,
        a: i >= 0 ? c.answers[i] : "我没太听明白，可以换个说法、一次只问一件事吗？",
        tag: i < 0 ? "" : items[i][1],
        key: i < 0 ? "" : items[i][0],
      });
      t.page = 0;
      t.prompt = "";
      ctx.update();
      if (k === "question") $("askPatient")?.focus({ preventScroll: true });
      else if (matchMedia("(max-width:760px)").matches) ctx.focusTo("dialogue");
    }
  },
  leave: stop,
};
export const clinic = [
  consult,
  partnered(cases, items, refs),
  reportLesson(cases, items, refs),
  atlas,
];
