// Inspect only the student's request. A lecture or pasted source must never select a tool.
const instruction = (text: string) =>
  text
    .split(/^(?:\[附件：|> )/m, 1)[0]
    .trim()
    .slice(0, 1500);

export const DECK_GUIDANCE = [
  "用户要做演示文稿。本站可以直接预览、编辑和下载 PowerPoint。除非要求仅写大纲或讲稿，否则请输出简短说明和一个标注为 slides 的代码围栏。围栏内是合法 JSON，格式如下。",
  '{"title":"标题","slides":[{"layout":"title","title":"标题","subtitle":"副标题","bullets":[],"notes":"开场讲解"},{"title":"一句结论","layout":"bullets","bullets":["关键依据","验证思路"],"notes":"口头讲解"}]}',
  '有明确的同一指标数值时，可在一张正文页加 chart 字段 {"type":"bar","name":"指标（单位）","labels":["项目甲","项目乙"],"values":[1,2]}，也可选 line。必须使用原材料实数，2 至 12 个点，禁止把这里的示例值当结果。同一页不同时使用 chart 与 image。',
  "首张是封面，后续按逻辑选择 bullets（要点）、two-column（两组对照）、steps（过程）或 focus（核心结论）。每页 2–4 个精简要点，每项约 22 字，避免重复，讲解细节放入 notes。步骤页每个要点用“动作：具体做法”。涉及公式优先用简洁的数学符号，JSON 字符串中的 LaTeX 反斜线要转义。需要配图时只可按实际收到的编号加 image 字段，值为 upload://img_N，有图才加。不要虚构引用、读数、图号或校名。不能用表格、Python 代码或 export_doc 包裹 slides。",
].join("\n");

export function wantsDeck(text: string) {
  const lead = instruction(text);
  if (
    /\x60\x60\x60|(?:不要|无需|不需要|不用|别)(?:做|写|生成|制作|给我)?(?:成|一份|一个)?\s*(?:ppt|演示|幻灯)|(?:只要|只写|仅需|仅给|只用)(?:大纲|提纲|讲稿|思路)/i.test(
      lead,
    )
  )
    return false;
  if (
    /(?:pptx?|幻灯片|演示文稿|powerpoint)\s*的?\s*(?:学习|复习|考试|期末|重点|知识点|考点|内容|讲解|文字|文本|课件)?\s*(?:要点|思维导图|重点|提纲|大纲|讲稿|笔记|自测|总结|摘要|复习题|选择题|讲义|概括|考点)|(?:依据|根据|参照|阅读|对照|根据我上传的)\s*(?:这[份个张]|所附)?\s*(?:pptx?|幻灯片)(?!.*(?:转为|转成|重做|做成|制作|生成).*(?:ppt|幻灯片|演示文稿))/i.test(
      lead,
    )
  )
    return false;
  return /(?:做|生成|制作|创建|整理成|转成|改成|输出|给我|设计|导出|做成|制成|写一份).{0,28}?(?:pptx?\b|pptx?(?=[\u4e00-\u9fff])|演示文稿|幻灯片|powerpoint)|(?:pptx?|演示文稿|幻灯片).{0,8}(?:成品|文件下载|可编辑|共\s*\d+\s*页)|(?:make|build|generate|create) .{0,28}(?:slides|presentation|deck|powerpoint)/i.test(
    lead,
  );
}

export function suggestsArt(text: string) {
  const lead = instruction(text);
  if (
    !lead ||
    lead.length > 800 ||
    /代码|流程图|架构图|电路|相量|函数|波形|示波器|波特图|散点|折线|拟合|求解|mermaid|ppt|怎么|如何|提示词|不要|不用|不需要|分析|表格|改图|修改|修图/i.test(
      lead,
    )
  )
    return false;
  return /(?:画|绘制|生成|创作|制作|设计|做|出)\s*(?:一张|一幅|个|一个|一版|一个)?[^\n]{0,45}(?:插图|图像|配图|插画|壁纸|海报|封面|头像|照片|图片|景观图|效果图)|(?:帮我|请|给我)?画(?:张|一幅|一张)|\b(?:draw|illustrate|generate a picture|generate an image)\b/i.test(
    lead,
  );
}

// Only guide explicit requests to the confirmation panel. Never start a paid job here.
export function pictureRequest(
  text: string,
  imageCount: number,
): "create" | "edit" | undefined {
  const ask = text.trim();
  if (
    !ask ||
    ask.length > 650 ||
    imageCount > 1 ||
    /\n\[附件：|\x60|https?:\/\/|方案|方法|思路|提示词|文案|灵感|教学|报告|怎么|如何|帮我写|教我|概念图|结构图|示意图|图表|实验图|折线|曲线|电路|时序|数据图|趋势|饼图|柱状|坐标|通路图|模型图|地图|流程|思维导图|关系图|因果图|原理图|受力图|矢量图|统计图|框图|visio|word\b|pdf\b|svg|plot|html|python|mermaid|latex|[？?]|(?:不要|别|不需要|不用)(?:帮我|给我)?(?:生成|出图|画|改|修|调用)/i.test(
      ask,
    )
  )
    return;
  if (imageCount === 1) {
    if (
      /(?:给|把|将|帮我|请)?(?:这张|该|上面这张)?(?:图片|照片|图|相片|背景|图像).{0,14}(?:变为|修成|改为|转成|改成|换成|换为|换背景|提亮|调色|变成)|(?:去掉|擦除|抹去|删除|移除|更换|调整|替换|清理|美化|修改)(?:掉|一下)?(?:这张)?(?:图片|照片|图上|图中|画面|相片|背景|天空)|(?:抠图|修图|换背景|图片精修)|\b(?:retouch|edit (?:this|the) (?:picture|photo)|remove (?:the )?background)\b/i.test(
        ask,
      )
    )
      return "edit";
    return;
  }
  if (!suggestsArt(ask)) return;
  if (
    /^(?:能不能|可以|麻烦|来|想|想要|我想|我需要|请|给我|帮我|帮忙|你|直接|现在|试着|然后|再|AI|\s|[，,])*?(?:(?:生成|创作|画|绘制|出|做|设计|制作|来)(?:一下)?\s*(?:一[张幅个版]|张|幅|个)|(?:生成|绘制|设计|创作|画)(?:海报|插画|头像|封面|壁纸)|(?:draw|illustrate|generate (?:a picture|an image))\b)/i.test(
      ask,
    )
  )
    return "create";
}

export type Pitch = "课程汇报" | "实验答辩" | "读书分享" | "项目展示";
export const PITCHES: Record<Pitch, string> = {
  课程汇报: "引入问题、重点概念、案例分析、结论与讨论",
  实验答辩: "研究目的、实验原理、方法、结果、误差与改进",
  读书分享: "背景与作者、核心观点、证据、质疑与个人思考",
  项目展示: "场景与需求、设计方案、关键实现、验证与下一步",
};
export function deckRequest(
  theme: string,
  kind: Pitch,
  count: number,
  notes: boolean,
  files: string[],
) {
  const source = files.length ? "基于本次所附资料" : "结合当前对话";
  return (
    source +
    "，帮我制作一份可编辑的 PPT，用于" +
    kind +
    "，共 " +
    count +
    " 页（含封面）。" +
    (theme.trim() ? "主题为「" + theme.trim() + "」。" : "请据资料提炼标题。") +
    "按" +
    PITCHES[kind] +
    "展开。" +
    (notes ? "每页附口语化演讲备注。" : "无需演讲备注。") +
    "每页突出一个结论，资料不足的地方标明待补充。"
  );
}
