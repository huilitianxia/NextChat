import type { Major } from "./user-profiles";
import { studyPrompt } from "../utils/study-prompt";
type Example = {
  kind:
    | "document"
    | "writing"
    | "reasoning"
    | "code"
    | "slides"
    | "cards"
    | "wave";
  title: string;
  subtitle: string;
  prompt: string;
};
const course: Record<Major, Example> = {
  ee: {
    kind: "reasoning",
    title: "对比三组阶跃响应",
    subtitle: "参数表 · 选型依据",
    prompt:
      "课堂练习数据如下，(增益 KA, 峰值时间 s, 调节时间 s, 超调量 %) 分别是 (2, 1.42, 3.8, 5)、(4, 0.92, 3.1, 14)、(6, 0.74, 4.2, 33)。要求超调不超过 15%，再优先缩短调节时间。请用表格逐项筛选，解释为什么不能只按峰值时间选。最后给一个会让结论改变的新约束。不要编造缺失的波形。",
  },
  architecture: {
    kind: "reasoning",
    title: "算一笔施工进度账",
    subtitle: "工期 · 关键路径",
    prompt:
      "教学算例：准备 A 耗时 2 天；A 后开始基础 B（4 天）和预制 C（3 天）；二者完成后吊装 D（2 天），最后验收 E（1 天）。请用 Mermaid 绘制依赖图，推导最短工期和关键路径，再比较 C 延误 1 天、2 天的结果。只作课程推演。",
  },
  medicine: {
    kind: "writing",
    title: "看懂一张四格表",
    subtitle: "检验指标 · 判断依据",
    prompt:
      "用虚构的流行病学课堂样本做演算：1000 例中真阳性 90、假阳性 45、真阴性 855、假阴性 10。请先填四格表，再逐步计算敏感度、特异度和阳性预测值。用同一组数据指出一种常见的分母错误，最后出一道反向推断题。仅讨论统计学。",
  },
  chemistry: {
    kind: "writing",
    title: "读懂半衰期曲线",
    subtitle: "药动学 · 指数衰减",
    prompt:
      "虚构课堂数据，某物质浓度在 0、2、4、6 小时分别为 80、40、20、10 mg/L。请用半对数思路检验能否用一级消除模型描述，求半衰期、消除速率常数，画交互曲线并解释单位。仅作课本数学建模，不给任何用药建议。",
  },
  cs: {
    kind: "code",
    title: "找出循环里的漏项",
    subtitle: "最小修复 · 测试",
    prompt:
      "我想过滤 Python 列表里的负数。数据为 [-2,-1,0,2,-3]，原代码是 for x in a: 执行 if x < 0: a.remove(x)。请逐轮列出列表和下标的变化，解释为什么会漏删，给出保留原列表引用的最小改动，再写 4 个测试用例。",
  },
  security: {
    kind: "code",
    title: "给日志做隐私体检",
    subtitle: "数据脱敏 · 单元测试",
    prompt:
      "这是一行教学用的虚构应用日志：level=info user=demo@example.invalid session=EXAMPLE_ONLY action=read course=history。请按最少必要原则标记应保留与应脱敏的字段，输出示例和一段本地 Python 清洗函数，并写 3 个测试，确保敏感原值不会残留。",
  },
  research: {
    kind: "reasoning",
    title: "小样本能说明什么",
    subtitle: "数据汇总 · 局限",
    prompt:
      "一份虚构的课堂抽样里，A 组用时 31、33、30、34、29 分钟，B 组 26、29、30、25、27 分钟。把描述性统计汇成表格，解释哪些结论有依据，哪些因果判断证据不足。再给一个改进实验设计的建议。",
  },
};
export function studyExamples(major: Major = "research"): Example[] {
  return [
    course[major] || course.research,
    {
      kind: "slides",
      title: "做一份答辩 PPT",
      subtitle: "含逐页演讲备注",
      prompt:
        "帮我制作一份 5 页的可编辑 PPT，主题是校园图书馆节能试点。课堂模拟数据：试点前后各一周，日均用电从 680 降到 595 kWh，日均到馆人数从 1200 增至 1250。算出降幅、比较人均指标并说明两周样本的局限。面向同班同学，每页附 30 秒讲稿。",
    },
    {
      kind: "cards",
      title: "把一段话变成自测",
      subtitle: "翻卡 · 选择 · 挖空",
      prompt: studyPrompt().replace(
        "请根据我接下来上传的 PPT、PDF 或 Word 课件生成考点自测。",
        "请据这段文字生成考点自测：抽样误差来自随机变动，系统误差往往来自测量或抽样偏差。扩大样本可降低随机波动，却不能自动消除系统误差。检查量具和抽样方式有助于识别偏差。",
      ),
    },
    {
      kind: "wave",
      title: "画一张交互曲线",
      subtitle: "拖动参数观察变化",
      prompt:
        "请用一个独立的 html 代码块实现交互式小实验：展示 y=A·sin(2πft+φ)，有幅度、频率和初相三个滑块。要求实时更新曲线、网格和坐标轴，悬停读数，支持手机触摸和重置。再用两句话解释相位的作用。",
    },
  ];
}
