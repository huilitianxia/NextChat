export const REPORT_PROMPT = [
  "本应用原生支持将报告一键下载为 Word (.docx) 或导出 PDF。用户要求文件时，直接撰写内容并使用下列协议；不要声称无法生成或附上文件，不要求手动复制到 Word，不虚构下载链接。",
  '报告使用单独的 <export_doc title="报告标题"> 和 </export_doc> 两行包裹，标签内为 Markdown 正文。简短交付说明放在标签外。正文直接从实质内容开始，不写对话开场白、通用免责声明、导出操作说明或自检过程。除非用户明确要源码，不附 Python、MATLAB 或任何计算复核脚本。',
  "按本次请求中各图片前的 [上传图片 upload://img_N] 标记引用真实图片。整合上传图片时，在相关段落下单独写一行 ![图N 具体图注](upload://img_N)，每张所需图都要引用。不要用文字占位、虚构图号、链接或读数。图片不足以判读的数据，标明待补测。",
  "正文表格使用 Markdown 表格，公式使用行内 $...$ 和块级 $$...$$。不要把整个报告或公式包在代码围栏中。",
  "如果用户同时需要互动自测或 Mermaid 图，把 quiz、mermaid 代码块放在报告结束标签之后。",
].join("\n");

export type ExportReport = {
  title: string;
  body: string;
  note: string;
  complete: boolean;
};
const openTag =
  /^ {0,3}<export_doc(?:\s+title\s*=\s*(?:"([^"<>\r\n]{1,180})"|'([^'<>\r\n]{1,180})'))?\s*>[ \t]*/i;
const closeTag = /<\/export_doc>[ \t]*$/i;
const marker = /^ {0,3}(\x60{3,}|~{3,})(.*)$/;
const reportHeading =
  /^#{1,2}[ \t]+([^\n]{0,100}(?:报告|实验记录|研究综述|Report)[^\n]{0,80})$/im;
const deliveryBoilerplate =
  /^(?:(?:好的|当然可以|没问题)[，。！! ]*)?(?:以下是|下面是|这是为你|这是为您).{0,50}(?:报告|报告正文)(?:[，,]\s*请查收)?[：:，。！! ]*$/u;
const fileRefusal =
  /^(?:抱歉[，,。 ]*)?(?:我|当前平台|作为.{1,16}模型).{0,20}(?:无法|不能|不支持).{0,25}(?:生成|附件|提供|附上).{0,25}(?:文件|附件|Word|PDF|docx)[^。！\n]*[。！]?$/iu;
export function needsReportRetry(answer: string, request: string) {
  return (
    /(?:生成|整理|撰写|输出|导出|下载|给我|制作|创建|create|generate|export)/i.test(
      request,
    ) &&
    !/(?:为什么|为何|如何修复|怎么解决|why (?:is|can))/i.test(request) &&
    /(?:报告|docx|word|pdf)/i.test(request) &&
    /(?:无法|不能|不支持).{0,20}(?:生成|附上|提供|下载|发送).{0,24}(?:文件|附件|docx|word|pdf)/i.test(
      answer,
    ) &&
    !/^(?:#{1,3}\s|\|.+\||[一二三四五六七八九十]、)/m.test(answer) &&
    answer.length < 650
  );
}

function closes(line: string, fence: string) {
  const m = line.match(marker);
  return (
    !!m && m[1][0] === fence[0] && m[1].length >= fence.length && !m[2].trim()
  );
}

// Parse envelopes only outside Markdown fences. Never offer a partially streamed file.
export function readExportReport(
  answer: string,
  userText = "",
): ExportReport | undefined {
  const wantsReport = /(?:报告|实验记录|综述|report|docx|word|pdf)/i.test(
    userText,
  );
  if (wantsReport) {
    // Some providers wrap the entire requested envelope as a Markdown example.
    const wrapped = answer
      .trim()
      .match(
        /^(\x60{3,}|~{3,})(?:markdown|md|xml|html)?[ \t]*\n(<export_doc\b[\s\S]*<\/export_doc>)\s*\n\1$/i,
      );
    if (wrapped) answer = wrapped[2];
  }
  if (!answer.toLowerCase().includes("<export_doc")) {
    // A heading like “实验记录” can also introduce an interactive study answer.
    // Keep its quiz and diagram renderers unless the student requested a file.
    if (
      /^ {0,3}(?:`{3,}|~{3,})(?:quiz|mermaid)\s*$/im.test(answer) &&
      !/(?:下载|导出|文件|docx|word|pdf)/i.test(userText)
    )
      return;
    const named = reportHeading.exec(answer);
    if (
      !wantsReport &&
      (!named || named.index !== 0 || !answer.slice(named[0].length).trim())
    )
      return;
    const requestedFile =
      /(?:生成|整理|撰写|编写|写一|导出|制作|输出|给我|generate|create|export)/i.test(
        userText,
      ) && /(?:报告|实验记录|综述|report|docx|word|pdf)/i.test(userText);
    const h =
      named ?? (requestedFile ? /^#[ \t]+([^\n]{1,180})$/m.exec(answer) : null);
    if (!h) {
      if (
        requestedFile &&
        /^(?:#{2,3}\s+|[一二三四五六七八九十]+、)(?:实验目的|实验条件|研究背景|摘要|方法|参数设置|实验步骤|结果分析)/m.test(
          answer,
        )
      ) {
        const start = answer.search(
          /^(?:#{2,3}\s+|[一二三四五六七八九十]+、)/m,
        );
        return {
          title: "实验报告",
          body: answer.slice(start).trim(),
          note: "",
          complete: true,
        };
      }
      return;
    }
    if (answer.slice(0, h.index).includes("\x60\x60\x60")) return;
    return {
      title: h[1].trim(),
      body: answer.slice(h.index + h[0].length).trim(),
      note: answer
        .slice(0, h.index)
        .trim()
        .split("\n")
        .filter((line) => !fileRefusal.test(line.trim()))
        .join("\n"),
      complete: true,
    };
  }
  const body: string[] = [],
    note: string[] = [];
  let title = "",
    complete = false,
    fence = "";
  for (let line of answer.split(/\r?\n/)) {
    const target = title && !complete ? body : note;
    if (fence) {
      target.push(line);
      if (closes(line, fence)) fence = "";
      continue;
    }
    const block = line.match(marker);
    if (block) {
      fence = block[1];
      target.push(line);
      continue;
    }
    const open = line.match(openTag);
    if (open) {
      if (title)
        return {
          title,
          body: body.join("\n"),
          note: note.join("\n"),
          complete: false,
        };
      title = (open[1] ?? open[2])?.trim() || "报告";
      line = line.slice(open[0].length);
    }
    if (title && !complete && closeTag.test(line)) {
      body.push(line.replace(closeTag, ""));
      complete = true;
    } else (title && !complete ? body : note).push(line);
  }
  if (!title) return;
  return {
    title,
    body: body.join("\n").trim(),
    note: note
      .filter((line) => !fileRefusal.test(line.trim()))
      .join("\n")
      .trim(),
    complete,
  };
}

// Scope ordinal phrases ("第2张") to the referenced batch. A labelled "图4"
// refers to stable figure 4 when present. Only explicit inclusion/exclusion
// changes the default of retaining every image in the batch.
function selectedFigures(request: string, batch: readonly string[]) {
  const positive = new Set<string>(),
    excluded = new Set<string>();
  const number = "[0-9零一二两三四五六七八九十]+";
  const unit = "(?:张|幅)?(?:截图|图片|照片|图像|图)?";
  const item = "(?:第|图)?\\s*" + number + "\\s*" + unit;
  const list = new RegExp(
    "^(" +
      item +
      "(?:\\s*(?:和|与|及|、|,|，|到|至|~|～|[-–—])\\s*" +
      item +
      ")*)",
    "u",
  );
  const digits = "零一二三四五六七八九";
  function ordinal(value: string) {
    if (/^\d+$/.test(value)) return Number(value);
    value = value.replace(/两/g, "二");
    const tens = value.indexOf("十");
    if (tens < 0) return digits.indexOf(value);
    return (
      (tens === 0 ? 1 : digits.indexOf(value.slice(0, tens))) * 10 +
      (value.endsWith("十") ? 0 : digits.indexOf(value.slice(tens + 1)))
    );
  }
  let restrictPositive = false,
    invalid = false,
    excludeAll = false;
  const text = request.normalize("NFKC");
  for (const m of text.matchAll(
    /(只(?:要|用|放|能|需)?|仅(?:需|用)?|排除|不(?:想|要|用|含|放)|无需|去掉|删除|忽略)\s*(?:在报告中)?\s*(?:插入|放入|保留|包含|使用|展示|添加|附上|放)?\s*/gu,
  )) {
    const tail = text.slice(m.index! + m[0].length);
    const negative = !/^[只仅]/.test(m[1]);
    if (
      negative &&
      /^(?:任何|所有|全部)?(?:图片|截图|照片|附图|图像)(?!\s*[0-9一二三四五六七八九十])/u.test(
        tail,
      )
    ) {
      excludeAll = true;
      continue;
    }
    if (!new RegExp("^(?:第|(?:截图|图))\\s*" + number, "u").test(tail))
      continue;
    const match = list.exec(tail.replace(/^截图/, "图"));
    if (!match || !/[图张幅]/u.test(match[0])) continue;
    if (!negative) restrictPositive = true;
    const target = negative ? excluded : positive;
    let end = 0,
      previous = -1;
    for (const ref of match[0].matchAll(
      new RegExp("(第|图)?\\s*(" + number + ")", "gu"),
    )) {
      const n = ordinal(ref[2]),
        absolute = "upload://img_" + n;
      const index =
        ref[1] === "图" && batch.includes(absolute)
          ? batch.indexOf(absolute)
          : n - 1;
      if (index < 0 || index >= batch.length || !Number.isInteger(index)) {
        invalid = true;
        continue;
      }
      const range =
        previous >= 0 && /[至到~～–—-]/.test(match[0].slice(end, ref.index));
      if (range && previous > index) invalid = true;
      for (let i = range ? previous : index; i <= index; i++)
        target.add(batch[i]);
      previous = index;
      end = ref.index! + ref[0].length;
    }
  }
  const wanted = excludeAll
    ? []
    : batch.filter(
        (key) => (!restrictPositive || positive.has(key)) && !excluded.has(key),
      );
  return {
    wanted,
    invalid,
    restricted: restrictPositive || excludeAll || excluded.size > 0,
  };
}

function wantsCode(request: string) {
  if (
    /(?:不要|不需要|无需|去掉|删掉|不含|禁止).{0,12}(?:代码|脚本|源码)/i.test(
      request,
    )
  )
    return false;
  return /(?:附上?|包含|保留|列出|给出|提供|展示|含).{0,14}(?:代码|脚本|源码)|(?:include|show|keep|provide).{0,20}(?:code|script)/i.test(
    request,
  );
}

export function prepareReportBody(
  report: ExportReport,
  request: string,
  currentImageIds: readonly string[],
  readFigures: (body: string) => readonly string[],
) {
  const output: string[] = [];
  let fence = "",
    keep = false,
    problem = "";
  const codeRequested = wantsCode(request);
  const bodyEnvelope = report.body.match(
    /^(\x60{3,}|~{3,})(?:markdown|md)[ \t]*\n([\s\S]*)\n\1$/i,
  );
  let mathLines: string[] | undefined;
  for (let line of (bodyEnvelope?.[2] ?? report.body).split("\n")) {
    if (fence) {
      if (mathLines) {
        if (closes(line, fence)) {
          const value = mathLines.join("\n").trim();
          const delimited =
            value.match(/^\$\$([\s\S]*)\$\$$/) ??
            value.match(/^\\\[([\s\S]*)\\\]$/);
          output.push("", "$$", (delimited?.[1] ?? value).trim(), "$$", "");
          fence = "";
          mathLines = undefined;
        } else mathLines.push(line);
        continue;
      }
      if (keep) output.push(line);
      if (closes(line, fence)) fence = "";
      continue;
    }
    const block = line.match(marker);
    if (block) {
      fence = block[1];
      if (/^(?:math|tex|latex)$/i.test(block[2].trim())) {
        mathLines = [];
        continue;
      }
      // Plain measurement data, logs and CSV are evidence, even without a request for code.
      keep =
        codeRequested ||
        /^(?:text|plain|plaintext|log|csv|tsv)$/i.test(block[2].trim());
      if (keep) output.push(line);
      else {
        while (output.length && !output.at(-1)?.trim()) output.pop();
        if (
          /^(?:#{1,6}\s*|[*]*)(?:(?:附录|表\s*\d+|附)[\s：:、.-]*)?(?:计算复核|验算|代码校验|校验代码|Python\s*代码|复核代码|复核脚本)[\s：:*]*$/i.test(
            output.at(-1) ?? "",
          )
        )
          output.pop();
      }
      continue;
    }
    if (
      deliveryBoilerplate.test(line.trim()) ||
      /^(?:以上就是(?:全部内容|本次报告)[，,。 ]*)?希望(?:这份报告|以上内容)?对(?:你|您)有(?:所)?帮助[。！!]?$/.test(
        line.trim(),
      ) ||
      fileRefusal.test(line.trim()) ||
      /^(?:通用)?免责声明[：:]\s*(?:本报告|本文|以上内容)仅供(?:学习|参考)[，。！\s]*$/.test(
        line.trim(),
      )
    )
      continue;
    line = line.replace(
      /[【\[]\s*(?:请)?(?:在此|此处)?(?:插入|放置|粘贴|添加)\s*第?\s*(\d+)\s*(?:张|幅)?\s*(?:图片|截图|图像|照片)\s*[】\]]/gu,
      (placeholder, n: string) => {
        const key = currentImageIds[Number(n) - 1];
        if (!key) {
          problem =
            "图片占位无法对应到上传原图，请重新生成报告并引用图片编号。";
          return placeholder;
        }
        return "![" + "图" + n + "](" + key + ")";
      },
    );
    if (
      /[【\[][^】\]\n]{0,35}(?:插入|占位|粘贴)[^】\]\n]{0,35}(?:图|截图)[^】\]\n]{0,20}[】\]]/u.test(
        line,
      )
    )
      problem ||= "报告仍有未关联的图片占位，请重新生成并引用上传图片。";
    output.push(line);
  }
  const body = output.join("\n").trim();
  if (mathLines) problem = "公式代码块尚未闭合，请重新生成完整报告。";
  if (!body || !report.complete) return { body, problem };
  const { wanted, restricted, invalid } = selectedFigures(
    request,
    currentImageIds,
  );
  if (invalid)
    problem ||= "指定的图片编号不在本次可用图片中，请核对后重新生成。";
  if (!currentImageIds.length && !restricted && !body.includes("!["))
    return { body, problem };
  const actual = new Set(readFigures(body));
  if (actual.has("reference-style"))
    problem ||=
      "请使用 ![图注](upload://img_N) 的行内图片语法重新生成，以便 Word 和 PDF 都能嵌入原图。";
  if (restricted && [...actual].some((key) => !wanted.includes(key)))
    problem ||= "正文引用的图片与指定范围不一致，请核对后重新生成。";
  const missing = wanted.filter((key) => !actual.has(key));
  const appendix = missing.map(
    (key) =>
      "![" +
      "图 " +
      key.slice("upload://img_".length) +
      " · 上传图片](" +
      key +
      ")",
  );
  return {
    body: [body, ...(appendix.length ? ["## 附图", ...appendix] : [])]
      .filter(Boolean)
      .join("\n\n"),
    problem,
  };
}
