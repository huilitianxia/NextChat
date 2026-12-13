export type FileFormat = "docx" | "pdf" | "xlsx" | "pptx";

const names: Record<FileFormat, RegExp> = {
  docx: /(?:\bdocx?\b|word(?![a-z])|\.docx?|文档成品)/i,
  pdf: /pdf(?![a-z])/i,
  xlsx: /(?:xlsx?|excel|电子表格|工作簿)(?![a-z])/i,
  pptx: /(?:pptx?|powerpoint|演示文稿|幻灯片)(?![a-z])/i,
};
const deliver =
  /(?:来[一份个张]|给[个一份]|生成|整理|撰写|编写|做成|制作|做[个一份张]|输出|导出|打印|下载|写一|写个|给我|出一份|交付|制成|出个|转为|转成|排成|打包|generate|create|export|make (?:me )?a)/i;
const reportWord = /实验(?:报告|记录)|报告|综述|报告书|报告正文|\breport\b/i;

export function fileRequest(request: string) {
  const text = request
    .split(/^(?:\[附件：|> |\x60\x60\x60|~~~)/m, 1)[0]
    .normalize("NFKC")
    .slice(0, 4000);
  const order = new Map<FileFormat, number>();
  for (const key of Object.keys(names) as FileFormat[]) {
    const match = names[key].exec(text);
    if (!match) continue;
    const before = text.slice(0, match.index);
    const after = text.slice(match.index + match[0].length);
    if (
      /^\s*(?:文件|课件)?\s*(?:转成|转为|转|换成|转换为|改成|做成|制成|导入|变成)\s*(?:[一份个]*\s*)?(?:word|docx?|pdf|xlsx?|excel|pptx?|powerpoint)/i.test(
        after,
      ) &&
      !names[key].test(after)
    )
      continue;
    if (
      /(?:不要|不需要|无需|别|不用|只读|不做|不生成|不导出)(?:再|制作|生成|附上|给我|导出)?\s*$/i.test(
        before,
      )
    )
      continue;
    // Do not mistake a source file for an output request.
    if (
      /(?:阅读|解析|提取|读取|读完|根据|参考|结合|根据这份|按这份|根据上传的|基于|用上传的|这[份个张])\s*$/i.test(
        before,
      ) &&
      !/^\s*(?:和|与|文件下载|成品|交付)/.test(after) &&
      !names[key].test(after)
    )
      continue;
    if (
      /^(?:文件)?(?:里|中|课件|的内容|的知识点|内容|大纲|讲稿|笔记|题目)/.test(
        after,
      ) &&
      !names[key].test(after)
    )
      continue;
    order.set(key, match.index);
  }
  const formats = [...order.keys()].sort(
    (a, b) => order.get(a)! - order.get(b)!,
  );
  const assignment =
    /(?:实验|作业|课程设计|课设|期末)/.test(text) &&
    /(?:分析|总结|截图|图片|规律|共同呈现|增益|数据)/.test(text);
  const wanted =
    !/(?:为什么|为何|怎么解决|如何修复|什么是|如何生成|怎么生成|不需要(?:任何)?文件|只要纯文本|why (?:is|can))/i.test(
      text,
    ) &&
    (deliver.test(text) || /成品|请写|要一份|要个/.test(text)) &&
    (formats.length > 0 || reportWord.test(text));
  const mixed =
    wanted &&
    formats.includes("pptx") &&
    (formats.length > 1 ||
      /(?:报告|综述)\s*(?:、|和|与|及|加|并|同时|\+|再)/.test(text));
  return { formats, wanted, mixed, assignment, text };
}

export function fileGuidance(request: string) {
  const { wanted, formats, mixed, assignment } = fileRequest(request);
  if (
    !wanted &&
    (!assignment ||
      !/(?:共同呈现|提交|整理成|作业要求|完成作业|个人分析|撰写)/.test(request))
  )
    return "";
  const lines = [
    "按用户的资料和要求直接给出完整交付正文。应用会在本机从同一份底稿生成文件，不要写虚构下载链接，不要重复输出多份相同正文。报告标题用纯文字，变量放入正文公式。每张原图使用独立一行的上传图片引用，不加粗、不用文字占位。不能推断的数值注明待测。",
  ];
  if (mixed)
    lines.push(
      "用户同时要不同文件。只输出一个 export_doc 报告，按标题和小节组织，保留表格与图片，网站会从该版本自动排版成答辩 PPT。不要只输出 slides JSON。",
    );
  if (formats.includes("xlsx") || formats.length >= 3)
    lines.push(
      "每个工作表用小节标题和标准 Markdown 表格表示。列名包含单位，单元格保留可计算的数值和必要精度，编号保留前导零。缺少数据时用已知信息做清单，不要编造读数，不要提供自动运行的公式或脚本。",
    );
  return lines.join("\n");
}
