import { esc, icon, button } from "./base.js";
export const jobs = {
  rate: ["我有不同时间的浓度", "比较零级、一级和二级，找哪条曲线更接近实验点。"],
  vapor: ["我测了温度和饱和蒸气压", "把摄氏温度换成绝对温度，拟合后读出汽化焓。"],
  vle: ["我分不清哪个是泡点、哪个是露点", "拖动压强，在恒温气液相图上读两相组成与比例。"],
  trays: ["我想看看精馏理论板怎么算", "先走一级，再从塔顶数到塔底。对照每一步的坐标。"],
  pipe: ["我记录了流量和压降", "求流速、雷诺数和阻力系数，看清达西与范宁的区别。"],
  heat: ["我有冷热两边的进出口温度", "对照并流、逆流图，检查换热量、温差和传热系数。"],
  overlay: ["同一个横轴，有两组读数", "三列数据放在一张图上，比较每一行的差值。"],
  repeat: ["每个条件重复测了好几次", "把平行读数合成均值，查看标准差和误差棒。可一次展开多列读数。"],
  plot: [
    "我有两列数，或者只有一张曲线图",
    "粘贴两列数字画图，或用「图上取数」按坐标刻度估读。可选散点、拟合或连线。",
  ],
  peak: ["我有一张谱图的数据表", "用两条边界选一座峰，扣除基线后看面积。需要原始数值。"],
  mol: ["我看不懂分子在空间里的样子", "直接拖动水或甲烷模型，按顺序点三个原子量角度。"],
  curve: ["我有时间和药物浓度", "找观测峰值、达峰时间，看看每一个梯形如何加成 AUC。"],
  release: [
    "每次取样后，题目说要补液或不补液",
    "把样品中先前取走的量加回来，复算教材里的累计溶出曲线。",
  ],
  standard: ["我有标准液和一个未知样品", "用标准液作图，未知吸光度单独填，检查稀释倍数。"],
  effect: ["我总弄混效价和最大效应", "移动半高点，再改变曲线高度，比较两种变化。"],
  cards: ["我想考前背几张药理卡", "先想再翻，没记住的题可以单独再练。"],
  syslab: ["作业指定 MWORKS.Syslab", "调阻尼和频率，下载二阶阶跃 Julia 脚本，回读结果对照。"],
  logic: ["老师给了真值表，要用 Quartus", "点格子改逻辑，下载 Verilog、仿真文件和参考真值表。"],
  trace: ["仿真结果跟预期对不上", "打开参考 CSV 和仿真 VCD，定位第一处输入或输出差异。"],
  counter: ["我想看计数器何时回零", "按拍切换复位与使能，检查波形和自测代码。"],
  filter: ["我想在 Multisim 验证滤波器", "查看波形、下载可编辑的 .ms14 初始工程，放回扫频表核对。"],
  spectrum: ["我想从一段信号找出主要频率", "打开两列波形，读频谱主峰，导出可复算的 MWORKS 脚本。"],
  scope: ["我导出了示波器的三列数据", "填写时间和两路电压，估计频率和相位差。"],
  sound: ["我想听吸声板的效果", "听改造前后，调净尺寸和覆盖面积，下载教室模型或生成展板。"],
  shade: [
    "我想比较场地早中晚的阴影",
    "直接使用廊架或自己的 3DM，设定真北，导出三时刻日影对照与展板。",
  ],
  views: ["我有 3DM，希望直接出几张分析图", "生成分层轴测、俯视和立面，能剖切网格并带入展板。"],
  board: ["我有主图、平面和剖面", "选三张图片，改标题和说明，生成指定尺寸的 PDF 展板。"],
  partner: [
    "我和同学想轮流练问诊",
    "共用一台设备。扮演者看剧本并记录话题，结束后互评，可分两页打印。",
  ],
  consult: ["我想练一次课堂问诊", "选择虚构病例，通过文字提问。需要时用五分钟计时，结束查看漏问项。"],
  present: ["问完了，我不会汇报", "按患者原话归类线索，辨认没有依据的说法，做一次一分钟口述。"],
  slide: ["我有一张去掉个人信息的教学图", "在图上标出要记的地方，再遮住名字逐个练习。"],
};
export function pickTool({ def, track, modal }) {
  const n = ["chem", "pharm"].includes(track.id);
  const options = track.list
    .map((d) => {
      const [q, a] =
        d.id === "cards" && track.id !== "pharm"
          ? ["我想拿自己的笔记自测", "一行一个概念，做成翻卡或三选一配对练习。"]
          : jobs[d.id];
      return `<a class="pickTool" href="#${track.id}/${d.id}" ${
        def === d ? 'data-act="selectCurrent"' : ""
      }><div><b>${esc(q)}</b><p>${esc(a)}</p></div><small>${def === d ? "当前 · " : ""}${esc(
        d.short,
      )}</small>${icon("right")}</a>`;
    })
    .join("");
  modal(
    "pickTool",
    track.title + " · 你手边有什么？",
    `<p class="hint">${
      n
        ? "不用先装软件。没有数据也可以选一项，直接用例题跟着做。"
        : "选一件现在想做的事，打开就有可用的示例。"
    }</p>
 ${
   n || track.id === "power"
     ? button("fromTable", "还没选好？先放表格，看能算什么", "outline full", "grid")
     : ""
 }
 <div class="pickList">${options}
 <a class="pickTool" href="../study/index.html#${
   track.id
 }" target="_blank" rel="noopener"><div><b>我只有一份课件或扫描 PDF</b><p>先用研读页按章查找、对照原页，整理复习材料。</p></div><small>课件研读</small>${icon(
   "right",
 )}</a>
 ${
   track.id === "space"
     ? '<a class="pickTool" href="../model/index.html" target="_blank" rel="noopener"><div><b>我有一份 Rhino 模型</b><p>打开 3DM，检查构件、图层和尺寸。</p></div><small>模型台</small>' +
       icon("right") +
       "</a>"
     : ""
 }</div>
 <div class="dlgFoot">${
   button("subjects", "换专业", "quiet", "swap") + button("close", "回到本题", "primary")
 }</div>`,
  );
}

const clues = {
  rate: "物化 速率常数 半衰期 零级 一级 二级 反应动力学",
  pipe: "压差 沿程 摩擦系数 达西 范宁 雷诺数 流量",
  heat: "LMTD 平均温差 化原 传热 热流率",
  vapor: "物化 压强 温度 克劳修斯 克拉佩龙 Clausius",
  vle: "物化 泡点 露点 组成 杠杆规则 拉乌尔 相平衡",
  trays: "化原 塔板 精馏 q线 操作线 回流 mccabethiele",
  peak: "积分 色谱 高效液相 HPLC 基线",
  mol: "ChemDraw Chem3D 分子式 MOL SDF XYZ 原子 旋转 键长 键角",
  plot: "Origin Excel 折线 回归 最小二乘 拟合 斜率 截距 散点 两列 表格 画图 曲线 图片 截图 图上取数 读图 估读 图像数字化 曲线提取 坐标图",
  overlay: "三列 叠图 双曲线 差值 对照 两组 折线 趋势 比较 Origin",
  repeat: "Origin 偏差 SD RSD SEM 标准差 误差线 误差棒 均值 平行数据",
  standard: "标准品 样品 线性 标准曲线 校准 吸光度 反算 稀释",
  curve: "AUC 峰值 Tmax Cmax 药动学 药代 时间 浓度 半衰期 梯形",
  release: "药分 累计 溶出度 补液 取样",
  effect: "Emax EC50 药效学 浓度比较 效价",
  cards: "药效 药动 药代 记忆 默写 抽背 Anki 药理学 试卷 打印 离线 自测 错题",
  present: "OSCE 病史 汇报 复述 归纳 病史采集",
  partner: "临床 OSCE 面对面 角色卡 搭档 双人 对练 问诊 交接 打印 模拟病人 角色扮演",
  consult: "OSCE 问诊 见习 患者 标准化病人 病史采集",
  slide: "遮挡识图 图谱 组织 切片 标注 图片",
  syslab: "MWORKS Syslab Julia jl MATLAB 国产 自动控制原理 自控 阶跃响应 阻尼",
  logic: "Verilog 组合逻辑 数字电路 真值表 化简 卡诺图 逻辑门 FPGA",
  counter: "Verilog 数字电路 时序 仿真 使能 同步 模值 FPGA",
  trace: "Verilog VCD Quartus 对照 仿真 预期 波形 调试",
  filter:
    "模拟电路 模电 波特图 RC RLC 正弦 高通 低通 带通 SPICE 电路 ms14 Multisim 扫频 增益 截止频率 机房包",
  scope: "波形 相位 示波器 峰峰值 有效值 频率 RMS",
  spectrum: "频谱 频率 FFT MWORKS Julia 采样 信号 窗函数",
  sound: "混响 吸声板 试听 Rhino 犀牛 声学 T60",
  shade: "日影 日照 阴影 朝向 太阳方位 遮阳 光照 太阳轨迹 真北 3DM Rhino 光影 建筑",
  views: "3DM Rhino 三视图 剖切 立面 顶视图 爆炸图 犀牛 轴测 DXF",
  board: "PDF A1 A2 A3 排版 图纸 模型方案 展板",
};
const normal = (s) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s_+×·./()（）-]/g, "");
export function findTask(track, d) {
  const general = d.id === "cards" && track.id !== "pharm";
  return normal(
    [
      d.title,
      d.short,
      d.section,
      d.intro,
      track.title,
      ...(general
        ? ["自测 错题 复习 抽背 笔记 翻卡 记忆 Anki 打印 试卷 离线 课间五题"]
        : [...jobs[d.id], clues[d.id] || ""]),
    ].join(" "),
  );
}
export function listenToSearch(root) {
  const form = root.querySelector("#topicSearch"),
    groups = [...root.querySelectorAll(".trackBlock")],
    none = root.querySelector("#noneFound");
  function filter() {
    const queries = form.value.trim().split(/\s+/).map(normal);
    let count = 0;
    for (const box of groups) {
      const list = [...box.querySelectorAll("a[data-q]")];
      let visible = 0;
      for (const row of list) {
        const show = queries.every((q) => row.dataset.q.includes(q));
        row.hidden = !show;
        if (show) visible++;
      }
      box.hidden = visible === 0;
      count += visible;
    }
    none.hidden = count > 0;
    root.querySelector("#foundCount").textContent = form.value ? "找到 " + count + " 个入口" : "";
  }
  form.oninput = filter;
  form.onkeydown = (e) => {
    if (e.key === "Enter" && !e.isComposing) {
      e.preventDefault();
      root.querySelector(".trackLinks a:not([hidden])")?.click();
    }
  };
  for (const b of root.querySelectorAll("[data-term]"))
    b.onclick = () => {
      form.value = b.dataset.term;
      filter();
    };
}
