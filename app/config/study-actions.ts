import { studyPrompt } from "../utils/study-prompt";

export const INSPIRATIONS = [
  {
    kind: "writing",
    majors: ["medicine", "chemistry"],
    title: "医药精读与病例对比",
    subtitle: "临床医学 · 临床药学",
    prompt:
      "请基于我提供的教材或教学病例，梳理病理机制与鉴别诊断依据，再用表格对比同类药物的作用机制、不良反应和禁忌。标出材料页码、依据不足之处，最后给两条复习线索。\n\n",
  },
  {
    kind: "reasoning",
    majors: ["ee", "architecture"],
    title: "工程推导与实验报告",
    subtitle: "电气工程 · 智能建造",
    prompt:
      "请按实验目的、已知量与假设、公式推导、数据核验、误差分析组织报告。逐步核对量纲与单位，给出最短的 MATLAB 或 Python 验算代码。请使用我提供的电气或建造实验数据，缺失读数留空。\n\n",
  },
  {
    kind: "code",
    majors: ["cs", "security"],
    title: "代码排错与安全审计",
    subtitle: "计算机科学 · 网络安全",
    prompt:
      "请审查我提供的代码与运行日志。先定位报错行和触发条件，再检查输入校验、权限边界与数据处理，给出最小修复补丁、回归测试，以及修改前后的时间与空间复杂度。\n\n",
  },
  {
    kind: "document",
    majors: [],
    title: "课件划重点与自测",
    subtitle: "PPT / PDF · 期末复习",
    prompt: studyPrompt(),
  },
] as const;
