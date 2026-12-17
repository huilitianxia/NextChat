// Downloadable class materials only. The offline app has its own manifest.
// Include only known public fixtures and data from the same lesson generators.
const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const JSZip = require("jszip");
const circuits = require("../circuits.cjs");
const { sample, sourceCode, csv } = require("./model-samples.cjs");

const start = `校园工作台 · 课堂样例包

先把整个压缩包解压到一个新文件夹。保留原件，练习时另存一份。
在问答里打开「工作台 → 课件与模型」，手机顶部显示「模型」。
也可以直接打开工作台网页，先选工具，再在工具里选文件。
第一次使用，建议只试自己专业的第一项。

01  课件
打开药时曲线 PPTX，点第 1 页的「用图表数据」。核对 10 个坐标，带到工作室选「药时曲线」，对照计算的区间面积。第 2、3 页则可以分别取出原生表格。
在「课件研读」打开建筑声学基础 PDF。试试从提纲跳回第 26 页，核对公式和图示。

02  电气
滤波电路　先试 filter.cir，确认 R 和 C 后调整阻值，下载网表再读回。
每种电路的 .ms14 是 Multisim 初始工程，旁边的扫频表可在「对照扫频」里选频率和增益 dB。
网页只认这三份未改动的工程和课堂接线的 CIR。改过的工程请保留在 Multisim。
阶跃响应　先打开 class_step.csv 对照曲线。需要改参数时，在 MWORKS.Syslab 里查看并运行 .jl。
数字逻辑　进入「仿真回读」，先选 expected.csv，再选示例波形.vcd。
class_logic.v 是设计文件，带 _tb 的文件仅用于仿真。运行前先读同一目录里的说明。
没有安装这些软件也能用网页版的样例练习。网页不会代替你运行桌面程序。

03  化学与化工
在「分子结构与键角」打开 water.mol，按 H2、O1、H3 的顺序选点。
试着改为 120° 后保存坐标。这里只移动一个原子演示几何关系，不作能量优化。
在「实验数据作图」打开两列 CSV，核对单位后拟合。也可以把 CSV 交给 Origin 排版。

04  药学
用 Excel 打开药时曲线工作簿，在「输入数据」将第 2 小时的浓度从 8 改成 11。
回到「曲线与指标」，区间面积应由 50.375 变为 53.375。核对「分段复算」。
保留表名、单位和行数另存 XLSX。用工作台的「打开文件 → 恢复本站 Excel」重新画图。
若使用普通两列表，请改选「药时曲线复算」，核对时间、浓度和单位。

05  临床
打开课堂识图 PPTX，先看题目页，再翻到答案页。
在答案页改一个名称或拖动编号，保留底图和形状名称，另存 PPTX。
回到「识图自测课件」点「读回识图 PPTX」，核对标记后练习。
仅限课堂示意图，勿使用患者图片、病历或个人资料。示例不用于诊疗。

06  建筑
在「犀牛模型台」打开 01 廊架。把长度从 16.40 米调至 18.60 米，再导出 3DM。
试试 02 的完整调整方案，或用 03 和 04 比较看台图层。复杂文件请回 Rhino 核对。

这些材料是课堂示例，不能充当自己的实验实测记录。
只下载了这份样例包时，网页工具仍需联网打开。机房断网前请另取「电脑离线包」。`;

// Browser-exported, unedited exercise templates. Pin only their pristine
// versions, never the files saved by Office during compatibility checks.
const fixtures = [
  [
    "curve-report.pptx",
    "01-课件/药时曲线-可编辑图表.pptx",
    "724201f8fac9ed3bc2a2df288c5cbd295f7d5ff77a8fa51f5c9ff325cf95cb3c",
  ],
  [
    "curve.xlsx",
    "04-药学/药时曲线-公式工作簿.xlsx",
    "66de4630c2eca130bf5a781ff277585a1ae5723fc3d7f2710ead6757c6cf23e1",
  ],
  [
    "atlas.pptx",
    "05-临床/课堂识图.pptx",
    "931af6988d0d5685077821550f1a8ce9404a16e71f97aed08a660324d554c57a",
  ],
];

module.exports = async function lessonPack(site, models) {
  const archive = new JSZip();
  const add = (name, bytes) => {
    assert(!archive.file(name) && bytes?.length && !name.includes(".."));
    archive.file(name, bytes, { date: new Date("2026-12-17T00:00:00Z"), createFolders: false });
  };
  add("00-从这里开始.txt", "\uFEFF" + start.replace(/\r?\n/g, "\r\n") + "\r\n");
  add("01-课件/建筑声学基础.pdf", fs.readFileSync(path.join(__dirname, "../build/sample.pdf")));
  const group = {
    circuit: "02-电气/滤波电路",
    step: "02-电气/阶跃响应",
    logic: "02-电气/数字逻辑",
    plot: "03-化学与化工",
    molecule: "03-化学与化工",
    curve: "04-药学",
  };
  for (const [type, examples] of Object.entries(sample)) {
    assert(Object.hasOwn(group, type));
    for (const [name, data] of Object.entries(examples)) add(group[type] + "/" + name, data);
  }
  for (const name of ["class_logic_tb.v", "先读我.txt"])
    add(group.logic + "/" + name, sourceCode[name]);
  for (const item of circuits.items) {
    const bytes = fs.readFileSync(path.join(site, "studio/assets", item.file));
    circuits.validate(item, bytes);
    const { board, sweep } = JSON.parse(zlib.gunzipSync(bytes).toString("utf8"));
    const title = { low: "RC低通", high: "RC高通", band: "RLC带通" }[item.kind];
    add(group.circuit + "/" + title + ".ms14", Buffer.from(board, "base64"));
    add(
      group.circuit + "/" + title + "-扫频.csv",
      csv([
        ["frequency (Hz)", "magnitude", "gain (dB)"],
        ...sweep.map(([f, a]) => [f, a, 20 * Math.log10(a)]),
      ]),
    );
  }
  for (const [src, name, sha] of fixtures) {
    const bytes = fs.readFileSync(path.join(__dirname, "fixtures", src));
    assert.equal(createHash("sha256").update(bytes).digest("hex"), sha, src);
    add(name, bytes);
  }
  for (const [label, stem] of models)
    add("06-建筑/" + label + ".3dm", fs.readFileSync(path.join(site, "examples", stem + ".3dm")));
  const buffer = await archive.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  });
  const checked = await JSZip.loadAsync(buffer, { checkCRC32: true });
  assert.equal(Object.keys(checked.files).length, 27);
  fs.writeFileSync(path.join(site, "examples/lesson-pack.zip"), buffer);
  console.log(
    "Verified classroom kit",
    Object.keys(checked.files).length,
    "files",
    buffer.length,
    "bytes",
  );
};
