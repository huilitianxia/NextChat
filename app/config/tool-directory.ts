import { STUDY_TOOLS } from "./quick-tools";
import type { Major } from "./user-profiles";
import {
  campusTitles,
  type CampusPage,
  type CampusRequest,
} from "../utils/studio-bridge";

export const TOOL_GROUPS = [
  "全部",
  "通用",
  "建筑",
  "电气",
  "化学",
  "药学",
  "临床",
] as const;
export type ToolGroup = (typeof TOOL_GROUPS)[number];
type Group = Exclude<ToolGroup, "全部">;
type Topic = (typeof STUDY_TOOLS)[number][0];
const subjects: Record<string, Group> = {
  power: "电气",
  space: "建筑",
  chem: "化学",
  pharm: "药学",
  clinic: "临床",
};
// The descriptions are also keywords. A student can search for what they
// have in hand even if they don't know the course software's name.
const tips: Record<Topic, string> = {
  "power/cards": "用翻卡练习回忆电气知识点",
  "chem/cards": "翻卡自测物化和化工基础",
  "pharm/cards": "先回忆药理知识，再翻卡核对",
  "pharm/plot": "用表格里的两列数画实验曲线",
  "pharm/overlay": "比较两组实验曲线的异同",
  "pharm/repeat": "用重复测量结果画误差棒",
  "clinic/cards": "按课堂知识点做翻卡练习",
  "space/cards": "翻卡回顾建筑课重点",
  "power/filter": "选低通或高通，观察频率变化",
  "power/syslab": "对照 MWORKS 的阶跃响应曲线",
  "power/logic": "从真值表开始，对照 Quartus 波形",
  "power/trace": "导入 VCD，检查数字时序",
  "power/scope": "比较两路信号的幅度和频率",
  "power/counter": "试试时钟、使能和复位的关系",
  "power/spectrum": "用 FFT 找出信号里的频率分量",
  "chem/plot": "粘贴两列数据，做散点图和拟合",
  "chem/mol": "打开分子模型，查看键长和夹角",
  "chem/rate": "用浓度和时间数据判断反应级数",
  "chem/vle": "读气液平衡曲线，比较两相组成",
  "chem/heat": "对比并流与逆流的温差",
  "chem/trays": "跟着图解数理论板",
  "chem/overlay": "把两组实验结果放在同一张图上",
  "chem/repeat": "整理重复测量，给图加误差棒",
  "chem/standard": "用吸光度和标准曲线反算浓度",
  "chem/pipe": "对照流量和沿程压降",
  "chem/vapor": "用温度和蒸气压数据作图",
  "chem/peak": "选取一段色谱曲线计算积分",
  "pharm/curve": "输入时间和浓度，复算 AUC",
  "pharm/release": "对照各时间点的累计溶出度",
  "pharm/effect": "观察课堂样例的浓度与效应关系",
  "pharm/standard": "用标准样品的数据反算未知浓度",
  "clinic/slide": "遮住图片上的标注，自己猜答案",
  "clinic/consult": "用虚拟病例练习采集病史",
  "clinic/present": "按要点组织一次教学病例汇报",
  "clinic/partner": "两人分角色，练习提问与记录",
  "space/board": "从一页画布开始排图和说明",
  "space/sound": "调整材料，比较混响时间",
  "space/shade": "调整日照条件，查看建筑投影",
  "space/views": "从 3DM 中查看剖面和三视图",
};

type Entry = {
  key: string;
  target: CampusRequest;
  group: Group;
  title: string;
  keywords: string;
  tip: string;
};
const pages: [CampusPage, Group, string, string][] = [
  [
    "study",
    "通用",
    "导入 PDF，按章节做提纲和自测",
    "课件 期末 复习 扫描 OCR 大文件",
  ],
  [
    "models",
    "通用",
    "按软件找样例，试试导入和导出",
    "模型 样例 数据 文件 课件",
  ],
  [
    "model",
    "建筑",
    "调整格栅参数，导出 Rhino 3DM",
    "Rhino 犀牛 3dm 参数化 曲面",
  ],
  ["vault", "通用", "回看收藏，整理知识点", "笔记 Anki 收藏 卡片"],
  [
    "cad",
    "建筑",
    "打开 DWG 或 DXF，查看图层、文字和标注",
    "AutoCAD CAD DWG DXF 制图 建筑 平面图 图纸 图层 量距",
  ],
  ["citations", "通用", "整理参考文献和引用格式", "论文 文献 DOI APA arXiv"],
  ["toolbox", "通用", "打开专业计算与实用小工具", "计算器 百宝箱"],
  ["macros", "通用", "保存自己常用的提问方式", "自定义 指令 模板 提示词"],
  ["encoder", "通用", "在当前浏览器转换文本编码", "Base64 编码转换"],
  [
    "guide",
    "通用",
    "先试一份示例，再换成自己的文件",
    "教程 第一次 帮助 怎么用",
  ],
  ["offline", "通用", "在电脑上保存离线学习工具", "下载 本地 离线包"],
];

export const directory: Entry[] = [
  ...pages.map(([page, group, tip, words]) => ({
    key: page,
    group,
    tip,
    title: campusTitles[page],
    keywords: words + " " + tip,
    target: { page },
  })),
  ...STUDY_TOOLS.map(([topic, title, terms]): Entry => {
    const group = subjects[topic.split("/")[0]],
      tip = tips[topic];
    return {
      key: topic,
      group,
      tip,
      title,
      keywords: group + " " + terms + " " + tip,
      target: { page: "studio", topic },
    };
  }),
];

const starters = [
  "study",
  "clinic/slide",
  "chem/plot",
  "pharm/curve",
  "power/logic",
  "model",
  "guide",
  "citations",
];
const courseFirst: Partial<Record<Major, string[]>> = {
  ee: ["power/filter", "power/logic", "power/syslab"],
  architecture: ["model", "cad", "space/board", "space/sound"],
  chemistry: ["chem/plot", "chem/rate", "chem/vapor"],
  medicine: ["clinic/slide", "pharm/curve", "clinic/consult"],
};

export function listTools(
  filter: ToolGroup,
  history: readonly string[],
  major?: Major,
) {
  const matches = directory.filter(
    (item) =>
      filter === "全部" ||
      item.group === filter ||
      (filter === "药学" &&
        item.key.startsWith("chem/") &&
        item.keywords.includes("药学")),
  );
  const priority =
    filter === "全部"
      ? [...history, ...((major && courseFirst[major]) || []), ...starters]
      : history;
  const order = (key: string) => {
    const i = priority.indexOf(key);
    return i < 0 ? priority.length : i;
  };
  return matches.sort((a, b) => order(a.key) - order(b.key));
}
