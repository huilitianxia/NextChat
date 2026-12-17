// The starter sheets use the same diagrams and example values as the interactive app.
const fs = require("node:fs"),
  path = require("node:path"),
  es = require("esbuild");
const base = path.resolve(__dirname, ".."),
  out = process.env.LAB_OUT ? path.resolve(process.env.LAB_OUT) : path.join(base, "release"),
  site = path.join(base, "build/site/guide");
const m = { exports: {} };
const code = es.buildSync({
  absWorkingDir: base,
  stdin: {
    contents:
      "export {chem} from './studio/chem.js';export {pharm} from './studio/pharm.js';export {digital} from './studio/digital.js';export {space} from './studio/space.js';",
    resolveDir: base,
  },
  define: { __DRAW_WORKER__: '""', __VENDOR_PATHS__: "{}", __ROOM_WORKER__: '""' },
  write: false,
  platform: "node",
  format: "cjs",
  bundle: true,
  tsconfigRaw: { compilerOptions: {} },
  charset: "utf8",
}).outputFiles[0].text;
new Function("module", "exports", "require", code)(m, m.exports, require);
function chart(group, id, patch = {}) {
  const d = m.exports[group].find((v) => v.id === id),
    state = Object.assign(d.initial(), patch);
  return d
    .calc(state)
    .viz.match(/<svg.*?<\/svg>/s)[0]
    .replace(/ (data-(?:act|i)|tabindex|aria-pressed)="[^"]*"/g, "")
    .replaceAll(' role="button"', "");
}
const lessons = [
  {
    key: "chem",
    subject: "化学与化工",
    color: "#135f50",
    paper: "#e4f0e9",
    entry: "plot",
    title: "四行数字，画出第一张图",
    brief: "不需要安装作图软件。在手机上逐格填，或者从电脑表格复制两列。",
    task: "先画一条直线",
    result: "斜率 2，截距 3",
    resultNote: "每当左列加 1，右列就加 2。横坐标是 0 时，纵坐标是 3。",
    plot: chart("chem", "plot", {
      rows: [
        [0, 3],
        [1, 5],
        [2, 7],
        [3, 9],
      ],
    }),
    steps: [
      ["打开「两列数据作图」", "点「换成我的数据」，选择「逐行填写」，再点「清空填我的」。"],
      ["按行输入这四对数", "左列依次填 0、1、2、3，右列填 3、5、7、9。点「用这组数据计算」。"],
      [
        "在图上读结果",
        "选「散点和拟合直线」。点「放大读图」可看每个点，点「下载图片」可把图放进报告。",
      ],
    ],
    more: [
      ["rate", "时间和浓度", "比较反应级数"],
      ["vapor", "温度和蒸气压", "求摩尔汽化焓"],
      ["pipe", "流量和压降", "计算流动阻力"],
      ["repeat", "每组测了好几遍", "画均值和误差棒"],
    ],
    tip: "只有表格截图也能试",
    advice:
      "在「换成我的数据」里，有数字表就选「截图读表」，只框数字，核对负号和小数点。只有曲线就选「图上取数」，先标好坐标轴。图上读到的是估计值。",
  },
  {
    key: "pharm",
    subject: "药学",
    color: "#146575",
    paper: "#e3f0ef",
    entry: "curve",
    title: "看懂药时曲线上的三个数",
    brief: "用一组虚构课堂读数，先找最高点，再看面积从哪里来。",
    task: "峰值、时间和面积",
    result: "2 小时，8 mg/L",
    resultNote: "观测区间内的小梯形加起来，面积为 50.375 mg·h/L。",
    plot: chart("pharm", "curve"),
    steps: [
      ["先找橙色圆点", "直接打开「药时曲线」，暂时不用输入数字。橙点是这次读数里的最高点。"],
      [
        "沿两条轴读数",
        "向下读时间，向左读浓度。点结果旁的问号，可以看 Cmax、Tmax 和 AUC 各自的意思。",
      ],
      [
        "亲自算一小块",
        "拖动「选一块小梯形」。先把两端浓度求平均，再乘时间差。展开「一步一步看过程」核对代入式。",
      ],
    ],
    more: [
      ["standard", "标准液和未知读数", "反算浓度"],
      ["release", "每次都取走一点", "核对累计溶出量"],
      ["effect", "两条药效曲线", "比较效价与效应"],
      ["cards", "想背老师的笔记", "做题卡，错题重练"],
    ],
    tip: "换成老师的表之前",
    advice:
      "先看时间是分钟还是小时。做标准曲线时，表里只放已知浓度，另填未知读数和稀释倍数。只用课堂资料，勿填真实病历或据此决定用药。",
  },
  {
    key: "power",
    subject: "电气工程",
    color: "#31588b",
    paper: "#e8edf6",
    entry: "logic",
    title: "从一盏灯到数电仿真",
    brief: "三个人表决，至少两人同意才亮灯。先试开关，再核对真值表。",
    task: "验证三人表决",
    result: "011 → 001 → 101",
    resultNote: "三次输出应当依次为 1、0、1。A 在最前，C 在最后。",
    plot: chart("digital", "logic"),
    steps: [
      [
        "先看右边的三个开关",
        "打开「组合逻辑」。初始 B、C 接通，输出 Y 亮。点 B 关掉它，观察灯熄灭。",
      ],
      ["再点 A，观察输出", "此时 A、C 接通，灯应该重新亮起。想改判断规则，点「改真值表」再应用。"],
      [
        "把文件带去机房",
        "下载 ZIP 并解压。把 class_logic.v 加入 Quartus 设计工程。带 _tb 的文件只用于仿真，按包内说明核对波形。",
      ],
    ],
    more: [
      ["syslab", "作业指定 MWORKS", "导出 Syslab 脚本"],
      ["trace", "仿真没有通过", "读 VCD 找差异"],
      ["filter", "Multisim 滤波", "开示例，导出网表"],
      ["spectrum", "示波器的数据", "从频谱找主峰"],
    ],
    tip: "别把不同软件的文件混用",
    advice:
      "MWORKS.Syslab 选 Julia 环境打开 .jl。Multisim 的 .ms14 是固定示例，改参数后用 .cir 网表。Quartus 上板前按课程要求设引脚和时钟。",
  },
  {
    key: "space",
    subject: "建筑设计",
    color: "#8b4c28",
    paper: "#f4ebde",
    entry: "sound",
    title: "先听教室，再做一页展板",
    brief: "从同一次模拟击掌开始。只动一个参数，比较两种顶棚的效果。",
    task: "对比两种顶棚",
    result: "约 2.31 秒 → 0.80 秒",
    resultNote: "示例覆盖率为 65%。读数基于假设的材料系数，只用于课堂讨论。",
    plot: chart("space", "sound"),
    steps: [
      [
        "调低音量，再点「前后对比」",
        "第一段是原教室，短暂停顿后是加了吸声板的方案。观察尾音消失的快慢。",
      ],
      [
        "记住这组，再拖滑杆",
        "把「顶棚覆盖率」拉到 0%，点「查看对照」。没有吸声板时，改造后和原教室的数值相同。",
      ],
      [
        "让三张图直接排好",
        "在声学图下点「生成一页展板」。有 3DM 时，也可到「模型出图」选图层，点「看三时刻日影」再排展板。",
      ],
    ],
    more: [
      ["views", "手里有 Rhino 文件", "出轴测、立面和剖线"],
      ["board", "已经有三张图片", "拼成一页 PDF"],
      ["shade", "想看哪里有阴影", "选两点比较遮挡"],
      ["study", "老师发了长 PDF", "先生成章节速览"],
    ],
    tip: "模型怎么打开",
    advice:
      "想看教室内部可先隐藏 03_Ceiling 和 04_Treatment。看日影时检查经纬度、真北和基准面。若只有轮廓，请回 Rhino 保存带渲染网格的副本。日影仅供课堂比选。",
  },
  {
    key: "clinic",
    subject: "临床医学",
    color: "#295b71",
    paper: "#e5eef1",
    entry: "consult",
    title: "问清楚，再用一分钟复述",
    brief: "从一次虚构的见习谈话开始。只练沟通和归纳，不涉及真实患者。",
    task: "听懂当事人的担忧",
    result: "先问，再核对",
    resultNote: "提问后看「已问到担忧」是否变化。结束后回看哪些主题还没涉及。",
    plot: '<div class="script"><span>虚构情境　/　小林</span><div>我早上总是连着打喷嚏，最近有点影响生活了。</div><div>这次最担心什么？</div><div>担心会不会传染给同学，想弄清楚和寝室有没有关系。</div></div>',
    steps: [
      [
        "选带提示的练习",
        "选第一位虚构患者。点一个开场示范问句，也可以自己输入「您好，方便聊几分钟吗？」。",
      ],
      [
        "先听经过，再问期望",
        "分开问「什么时候开始？」和「这次最担心什么？」。页面按关键词匹配主题，没对上时可换个说法。",
      ],
      [
        "结束并复盘",
        "写下自己的归纳，点「带线索去归纳」。把没有依据的说法放入「信息不足」，最后试着口头复述一分钟。",
      ],
    ],
    more: [
      ["present", "练归纳和口述", "区分已问与未知"],
      ["slide", "有一张教学图片", "标注后遮住自测"],
      ["cards", "想背自己的笔记", "粘贴问题和答案"],
      ["partner", "找同学搭档", "双人对练或打角色卡"],
    ],
    tip: "没有提到的事情，保留为未知",
    advice:
      "没有询问过，不等于当事人明确否认。这里是固定的课堂脚本，覆盖情况不代表临床评分。请勿输入真实病历、联系方式、住院号或含个人信息的照片。",
  },
];
const arrow = '<span aria-hidden="true">↗</span>';
const file = fs.readFileSync(path.join(__dirname, "guide.html"), "utf8");
const two = (i) => String(i + 1).padStart(2, "0");
for (const web of [true, false]) {
  const home = web ? "../index.html" : "./开始试用.html",
    studio = web ? "../studio/index.html" : "./专业工作室.html";
  const sections = lessons
    .map((x, i) => {
      const url = studio + "#" + x.key + "/" + x.entry;
      const goto = (k) =>
        k === "model"
          ? web
            ? "../model/index.html"
            : "./犀牛模型台.html"
          : k === "study"
          ? web
            ? "../study/index.html"
            : "./课件研读.html"
          : studio + "#" + x.key + "/" + k;
      return `<article id="${x.key}" style="--accent:${x.color};--wash:${x.paper}">
    <div class="bar"><a href="${home}">校园工作台</a><span>${
      x.subject
    }　/　上手卡</span><i></i><span>${two(i)}　/　05</span></div>
    <section class="lead"><div><h1>${x.title}</h1><p>${
      x.brief
    }</p><a class="go" href="${url}">打开这道练习 ${arrow}</a></div><a href="${url}" class="qr" aria-label="打开${
      x.subject
    }练习"></a></section>
    <div class="illustration"><div class="figure">${x.plot}</div>
    <div class="result"><span>${x.task}</span><b>${x.result}</b><p>${x.resultNote}</p></div></div>
    <section class="steps">${x.steps
      .map(([name, text], j) => `<div><b>${j + 1}</b><div><h2>${name}</h2><p>${text}</p></div></div>`)
      .join("")}</section>
    <section class="paths"><h3>还有别的材料？</h3><div>${x.more
      .map(([k, q, a]) => `<a href="${goto(k)}"><span>${q}</span><b>${a} ${arrow}</b></a>`)
      .join("")}</div></section>
    <aside><b>${x.tip}</b><p>${x.advice.replace("；", "。")}</p></aside>
    <footer>${
      ["chem", "pharm", "power"].includes(x.key)
        ? `<a href="${goto("table")}">手里有一张表？先看它能做什么 ↗</a>`
        : x.key === "space"
        ? `<a href="${goto("model")}">没有模型？试试廊架示例 ↗</a>`
        : `<a href="${goto("study")}#cards">从课件做一组复习题 ↗</a>`
    }　刷新前请保存需要的结果。</footer>
    </article>`;
    })
    .join("\n");
  const html = file
    .replace("@@subjects", lessons.map((x) => `<a href="#${x.key}">${x.subject}</a>`).join(""))
    .replace("@@body", () => sections);
  const folder = web ? site : out;
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, web ? "index.html" : "五专业上手卡.html"), require("./navigation.cjs")(html, "guide", web));
}
console.log("Built five interactive starter sheets.");
