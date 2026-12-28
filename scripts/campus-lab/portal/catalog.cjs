const names = {
  pdf: "通用",
  space: "建筑",
  power: "电气",
  chem: "化学",
  pharm: "药学",
  clinic: "临床",
};

const catalogue = [
  {
    key: "study",
    category: "pdf",
    name: "课件研读",
    app: "课件",
    suffix: "PDF · PPTX",
    lead: "逐页读课件、看讲者备注。核对扫描页，挑一节做自测。",
    url: "@@study",
    art: "@@course-art",
    accept: "pdf pptx",
    search: "扫描 课件 幻灯片 PowerPoint WPS 讲义 文档 OCR 演讲者 备注 学习",
    steps: [
      "打开自带的 52 页建筑声学样例，或打开老师的 PDF、PPTX。",
      "在提纲里点页码，对照课件检查公式和文字。打开 PPTX 时，点「讲者备注与说明」可单独看备注。",
      "点「用表格练习」把幻灯片中的原生表格带到工作室。图片里的表格可用「拿这页练习」框选。需要复习时，导出 Word 或离线自测卡。",
    ],
    boundary:
      "PPTX 会按原顺序整理文字和表格。讲义预览不播放动画，复杂版式、图表和公式请对照原件。旧版 PPT 请先另存为 PPTX 或 PDF。",
  },
  {
    key: "circuit",
    category: "power",
    name: "滤波电路",
    app: "Multisim",
    suffix: "MS14 · CIR",
    lead: "选低通、高通或带通，调元件看波形。下载工程或读回网表。",
    url: "@@studio#power/filter",
    accept: "cir ms14",
    search: "spice netlist 模电 rc rlc 电阻 电容 扫频 高通 低通 电气",
    steps: [
      "点「工程与接线」取一份 .ms14，用 Multisim 打开初始电路。",
      "在网页改 R、C 或信号频率，点「下载 .cir 网表」保存当前值。",
      "点「读回 .cir / 初始工程」预览参数差别。仿真软件导出的扫频表请用「对照扫频」选列。",
    ],
    boundary:
      "只识别本站三个未改动的 MS14 样例和指定接线的 CIR 网表。不读取任意 Multisim 工程，也不执行网表指令。",
    related: [
      ["示波器读数", "power/scope"],
      ["频谱分析", "power/spectrum"],
    ],
  },
  {
    key: "molecule",
    category: "chem",
    name: "分子结构与键角",
    app: "Avogadro",
    suffix: "MOL · SDF · XYZ",
    lead: "拖动三维结构，选三点量夹角。调整角度再导出坐标。",
    url: "@@studio#chem/mol",
    accept: "xyz mol sdf",
    search: "avogadro 化学 三维 结构 分子 原子 键长 键角 v2000",
    steps: [
      "先用水分子练手。点「打开结构」可以换成自己的单个分子。",
      "依次选择三个原子，第二个点是角的顶点。旋转视角不会改变测量值。",
      "点「调整夹角」，拖动滑块并应用。导出 MOL 或 XYZ，再到分子编辑器打开。",
    ],
    boundary:
      "支持单个小分子的 XYZ 或 V2000 MOL / SDF。只移动第三个原子演示几何变化，不做结构优化。二维文件仅作平面测量，XYZ 连线仅作示意。",
  },
  {
    key: "model",
    category: "space",
    name: "犀牛模型台",
    app: "Rhino",
    suffix: "3DM",
    lead: "转动廊架，改长度、起伏和木色。另存 3DM，再打开对比。",
    url: "@@model",
    art: "@@model-art",
    accept: "3dm",
    search: "rhino 犀牛 建筑 三维 曲面 廊架 参数 3d",
    steps: [
      "先打开廊架原案，把长度从 16.40 米改成 18.60 米。",
      "拖动屋面起伏和格栅数量，旋转模型看看转折处。",
      "导出 3DM 后用 Rhino 打开，或重新拖回本页继续改。下方还有四个文件可供对照。",
    ],
    boundary:
      "自带模板支持继续调参数。外部 3DM 以预览、图层查看和改色为主，复杂几何请回 Rhino 检查。",
    related: [
      ["3DM 轴测与剖线", "space/views"],
      ["日影对照", "space/shade"],
    ],
  },
  {
    key: "cad",
    category: "space",
    name: "CAD 读图",
    app: "AutoCAD",
    suffix: "DXF · DWG",
    lead: "展开二维图纸，单独看墙体或家具。查找标注，放大局部再提问。",
    url: "./cad/index.html",
    filePath: "cad",
    accept: "dxf dwg",
    search: "autocad 建筑 制图 天正 平面图 工程图 图纸 图层 标注 量距 尺寸",
    art: `<svg viewBox="0 0 460 200" role="img" aria-label="建筑平面图与活动图层">
      <g transform="translate(90 16) rotate(-4 130 84)">
       <rect x="13" y="10" width="253" height="161" rx="3" fill="#b7cfce"/>
       <rect width="253" height="161" rx="3" fill="#fffefb" stroke="#9ab9bb"/>
       <g fill="none" stroke="#3a676f"><path stroke-width="3.4" d="M93 136H28V29H104M135 29H224V136H118M152 30V93M152 117V136M152 83H224"/>
        <path d="M104 29h31M93 136v-25a25 25 0 0125 25M152 93h24a24 24 0 01-24 24M47 52h33v15H47zM99 52h33v15H99zM47 92h33v15H47zM99 92h33v15H99zM166 41v31H177V41zM199 41v31h11V41z"/>
        <path stroke-width=".6" d="M18 29V136M13 29h10m-10 107h10M28 18H224M28 13V23M224 13V23"/>
        <g fill="#ccded9"><circle cx="56" cy="46" r="3.5"/><circle cx="71" cy="46" r="3.5"/><circle cx="107" cy="46" r="3.5"/><circle cx="122" cy="46" r="3.5"/><circle cx="56" cy="113" r="3.5"/><circle cx="71" cy="113" r="3.5"/><circle cx="107" cy="113" r="3.5"/><circle cx="122" cy="113" r="3.5"/></g>
       </g>
       <g stroke="#b2612f" fill="none" stroke-width="1.3"><circle cx="193" cy="109" r="13"/><path d="M171 109H215M193 87V131"/></g>
       <g fill="#315c67" font-family="monospace" font-size="8.5"><text x="114" y="16">12000</text><text x="26" y="151">01 / PLAN</text></g></g>
       <g transform="translate(294 101) rotate(5)"><rect width="85" height="61" rx="4" fill="#fff8e9" stroke="#c19b6c"/>
       <path d="M10 15h12m-12 11h12m-12 11h12m-12 11h12" stroke="#c87e33" stroke-width="2"/>
       <path d="M29 15H68m-39 11H56m-27 11H70m-41 11H61" stroke="#8d633a" stroke-width="1.2"/></g></svg>`,
    steps: [
      "先用阅览小亭样例试试拖动、滚轮缩放或双指缩放。",
      "点「打开图纸」选本机 DWG 或 DXF。点图层旁的「仅看」，或在「文字与标注」中定位文字。",
      "点「引用图纸到对话」确认摘要，再自行发送。要看局部细节，保存 PNG 后添加到对话。",
    ],
    boundary: "每份最多 32 MB，显示模型空间的二维示意。量距为估算。三维实体、外部参照、专有对象、加密和复杂图纸可能无法完整显示，请用原软件核对。",
  },
  {
    key: "curve",
    category: "pharm",
    name: "药时曲线复算",
    app: "Excel / WPS",
    suffix: "XLSX · CSV",
    lead: "调浓度看峰值和面积。导出公式工作簿或课堂汇报。",
    url: "@@studio#pharm/curve",
    accept: "xlsx csv tsv txt",
    search: "药动学 药时 曲线 药学 浓度 峰值 auc nca 剂型",
    steps: [
      "下载公式工作簿，在「输入数据」把第 2 小时的浓度从 8 改为 11。",
      "看「曲线与指标」和「分段复算」。示例区间面积会从 50.375 变到 53.375。",
      "把 XLSX 拖回工作台，选「恢复本站 Excel」。点「保存结果 → 课堂汇报」还能下载带可编辑图表的 PPTX。",
    ],
    boundary: "公式版需保持表名、单位和行数。只用于课堂虚构数据，请勿使用个人资料或用于诊疗。",
    related: [
      ["溶出曲线", "pharm/release"],
      ["标准曲线", "pharm/standard"],
    ],
  },
  {
    key: "slide",
    category: "clinic",
    name: "识图自测课件",
    app: "PowerPoint",
    suffix: "PPTX · JPG · PNG",
    lead: "用教学图做编号练习，题目和答案分开。改过的答案页能读回。",
    url: "@@studio#clinic/slide",
    accept: "pptx png jpeg jpg",
    search: "识图 临床 教学 切片 图片 解剖 标注 教学图 标记 题目",
    steps: [
      "先用内置示意图，或换成不含个人信息的教学图，点想考的位置写名称。",
      "导出识图 PPTX。在 PowerPoint 的答案页移动编号或修改名称和提示。",
      "保留底图和形状名称。保存后点「读回识图 PPTX」，确认标记再开始自测。",
    ],
    boundary:
      "只读回本站导出的识图 PPTX。普通 PPTX 请用「课件研读」。禁止使用真实病历、患者照片或医学影像，工具不作诊断。",
  },
  {
    key: "step",
    category: "power",
    name: "阶跃响应对照",
    app: "MWORKS.Syslab",
    suffix: "JL · CSV",
    lead: "拖动阻尼看超调，把脚本带到机房，再把仿真数据叠回来。",
    url: "@@studio#power/syslab",
    accept: "csv xlsx txt tsv",
    search: "二阶 阶跃 自动控制 mworks syslab julia .jl matlab 仿真 阻尼 控制系统",
    steps: [
      "改动阻尼比和固有角频率，点「下载 .jl 脚本」。",
      "在 MWORKS.Syslab 里运行脚本，根据脚本末尾的提示保存两列数。",
      "把时间（秒）和输出两列数据导回本页，与原曲线叠加。",
    ],
    boundary: "网页可导出 JL，不运行脚本。读回的是 CSV、TSV 或 XLSX 数值表。",
  },
  {
    key: "logic",
    category: "power",
    name: "数字逻辑与波形",
    app: "Quartus",
    suffix: "V · VCD · CSV",
    lead: "从真值表生成 Verilog，在仿真波形里找到第一处差异。",
    url: "@@studio#power/logic",
    filePath: "power/trace",
    accept: "vcd csv",
    search: "quartus 逻辑门 数电 verilog fpga 卡诺图 vcd testbench 计数器 .v",
    steps: [
      "选择输入位数，修改真值表。下载 ZIP，其中有设计源码、测试文件和 expected.csv。",
      "把设计 .v 放进 Quartus 工程，用测试文件在课程指定的仿真器里运行。",
      "切到「仿真回读」，先打开同一次的 expected.csv，再导入 .vcd 核对采样值。",
    ],
    boundary: "仅回读课堂练习的信号和采样规则。不能在网页编译 Quartus 工程。",
    related: [
      ["仿真回读", "power/trace"],
      ["计数器", "power/counter"],
    ],
  },
  {
    key: "plot",
    category: "chem",
    name: "实验数据作图",
    app: "Origin / WPS",
    suffix: "CSV · XLSX",
    lead: "把两列读数画成图，看拟合残差，导出可编辑的 PPTX。",
    url: "@@studio#chem/plot",
    accept: "xlsx tsv csv txt",
    search: "物理化学 origin excel 作图 拟合 坐标图 曲线 散点 线性 数据 平行 实验 表格 化工",
    steps: [
      "用样例先看横轴和纵轴。点「换成我的数据」粘贴两列，或在「图上取数」标定刻度。",
      "核对列名和单位，再选择拟合方式。图上读数会保留估读标记。",
      "导出 CSV 给 Origin 排版，改完读数可以导回。要展示结果，点「保存结果 → 课堂汇报」生成 PPTX。",
    ],
    boundary: "这里交换数据列，不打开 OPJ / OPJU 工程。仅有图片时，请先在图上标刻度。",
    related: [
      ["反应级数", "chem/rate"],
      ["谱峰积分", "chem/peak"],
    ],
  },
];

const picture = require("./model-art.cjs");
const data = require("./model-samples.cjs");
const icon = (d, size = 17) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" fill="none" stroke-width="1.8"><path d="${d}"/></svg>`;
const down = icon("M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5");
const book = icon("M3 5q4-2 9 1v14q-5-3-9-1zM21 5q-4-2-9 1v14q5-3 9-1z");
const transfer = icon("M4 8h15l-4-4m5 12H5l4 4");
const open = icon("M5 12h14m-6-6 6 6-6 6");
const themes = {
  study: ["#e1ede4", "#116050"],
  model: ["#f4e8d9", "#925022"],
  cad: ["#e3efee","#2c5e69"],
  circuit: ["#e3eaf5", "#385e89"],
  molecule: ["#e0efe7", "#136251"],
  curve: ["#e0eff1", "#236575"],
  slide: ["#eeebf7", "#665083"],
  step: ["#e9edf6", "#385e88"],
  logic: ["#e2efef", "#245e6b"],
  plot: ["#f5ebdc", "#8e511e"],
};
const help = {
  study: "没有课件时，选 52 页 PDF 样例或「试读药时曲线」。试试第一张幻灯片的「用图表数据」。",
  model: "下方的模型样例可以直接下载。",
  slide: "打开内置示意图，点「导出识图 PPTX」即可拿到可编辑的两页课件。",
};
function render(item, i) {
  const {
    key,
    category,
    name,
    app,
    lead,
    suffix,
    url,
    accept,
    search,
    art,
    steps,
    boundary,
    related,
    filePath,
  } = item;
  const [wash, hue] = themes[key];
  const files = Object.entries(data.sample[key] || {});
  const title = "model-" + key;
  return `<article class="modelCard" data-model="${key}" data-major="${category}" data-accept="${accept}" data-words="${search}" data-transfer="${
    filePath || ""
  }" aria-labelledby="${title}" style="--wash:${wash};--hue:${hue}">
    <a id="${key}" class="enterModel" href="${url}" aria-label="打开${name}">
      <div class="modelArt">${art || picture(key, data)}</div>
      <div class="modelCopy">
        <div class="modelTags"><span>${names[category]} · ${app}</span><small>${suffix}</small></div>
        <h3 id="${title}">${name}${open}</h3>
        <p>${lead}</p>
      </div>
    </a>
    <div class="modelOps"><a class="useModel" href="${url}">打开工具</a><button type="button" data-instructions="${key}" aria-haspopup="dialog">${book}样例与用法</button></div>
    <template><div class="modelStrip" style="--wash:${wash};--hue:${hue}">${
      names[category]
    } · ${app}　/　${suffix}</div>
      <h2 id="howTitle">${name}</h2>
      <ol>${steps.map((step) => `<li>${step}</li>`).join("")}</ol>
      <p class="finePrint">${boundary}</p>
      ${
        files.length
          ? `<h3>下载练习文件</h3><div class="sampleList">${files
              .map(
                ([name, source]) =>
                  `<button type="button" class="getSample" data-filename="${name}" data-content="${Buffer.from(
                    source,
                  ).toString("base64")}">${down}${name}</button>`,
              )
              .join("")}</div>`
          : ""
      }
      ${help[key] ? `<p>${help[key]}</p>` : ""}
      ${
        related
          ? `<nav aria-label="相关练习" class="alsoTry">${related
              .map(([name, target]) => `<a href="@@studio#${target}">${name}${open}</a>`)
              .join("")}</nav>`
          : ""
      }
      <a href="${url}" class="launchModel">打开${name}${open}</a>
    </template>
  </article>`;
}

module.exports = (web) => {
  const models = catalogue.filter((item) => web || item.key !== "cad");
  return `<section id="models" aria-labelledby="modelTitle">
    <div class="modelHeading">
      <div><h2 id="modelTitle">课件与模型</h2><p>选一个工具试用样例，或按你手里的文件找入口。@@chatModels</p></div>
      <div class="modelButtons">
        <label class="modelFilter">${icon(
          "M10 3a7 7 0 1 1 0 14 7 7 0 1 1 0-14m5 12 6 6",
        )}<input type="search" aria-label="搜索软件或文件格式" autocomplete="off" placeholder="软件名或后缀，如 .mol" id="modelFilter" maxlength="90"></label>
        <button type="button" id="openMaterial" hidden>${icon(
          "M2 6v13h16l4-10H8L4 19M2 6h8l2 3M13 3h7v6",
        )}打开文件</button>
        <input id="myMaterial" type="file" hidden accept=".pdf,.3dm,.dxf,.dwg,.cir,.ms14,.mol,.sdf,.xyz,.vcd,.csv,.tsv,.xlsx,.txt,.pptx,.jpg,.jpeg,.png">
      </div>
    </div>
    <div id="modelSelector" role="group" aria-label="按专业筛选">
      <button type="button" data-filter="all" aria-pressed="true">全部 <span>${
        models.length
      }</span></button>
      ${["space", "power", "chem", "pharm", "clinic", "pdf"]
        .map(
          (k) =>
            `<button type="button" data-filter="${k}" aria-pressed="false">${
              k === "pdf" ? "通用课件" : names[k]
            } <span>${models.filter((x) => x.category === k).length}</span></button>`,
        )
        .join("")}
      @@lessonPack
    </div>
    <nav id="modelRecent" aria-label="本次对话中最近打开的工具" hidden></nav>
    <div id="materialNote" role="status" hidden></div>
    <div id="modelEmpty" hidden><p>没找到匹配项。可以搜「电气」「波形」或文件名最后的后缀。</p><button type="button" id="resetFinder">查看全部工具</button></div>
    <div class="modelGrid">${models.map(render).join("\n")}</div>
    <p id="materialHelp" hidden>工具按文件格式交换数据。需要在电脑软件里操作的步骤，见各卡片的「样例与用法」。</p>
    <div id="fileVeil" hidden>${transfer}松开文件，选择打开方式</div>
    <dialog id="modelDialog" aria-labelledby="howTitle"><button type="button" class="modelClose" aria-label="关闭文件说明">${icon(
      "M6 6l12 12M18 6 6 18",
      20,
    )}</button><div id="modelBody"></div></dialog>
  </section>`;
};
