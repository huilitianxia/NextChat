import { fileRequest } from "./file-request";
export const REPORT_PROMPT = [
  "本应用原生支持预览并导出 Word (.docx)、PDF、Excel (.xlsx) 和 PowerPoint (.pptx)，也能打包下载。用户要求文件时，直接撰写内容并使用下列协议；不要声称无法生成或附上文件，不要求手动复制到 Word，不虚构下载链接。",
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
  /^(?:(?:好的|当然可以|没问题)[，。！! ]*)?(?:以下是|下面是|这是为你|这是为您).{0,60}(?:报告|报告正文|实验记录)(?:[，,]\s*请查收)?[：:，。！! ]*$/u;
const refusalPattern =
  /(?:无法|不能|不支持|没法|不能够|没有办法|不具备).{0,35}(?:生成|附上|提供|创建|发送|下载|上传|导出|附件).{0,42}(?:文件|附件|Word|PDF|docx|Excel|xlsx|PPT|报告)/iu;
function isDeliveryLine(raw: string) {
  const s = raw.trim().replace(/[*_\x60]/g, "");
  return (
    deliveryBoilerplate.test(s) ||
    (/^(?:抱歉[，,。 ]*)?(?:我|这里|当前|本平台|作为.{1,16}模型|很遗憾|无法|不能|不支持)/u.test(
      s,
    ) &&
      refusalPattern.test(s)) ||
    /^(?:以下|下面|这(?:是|里)|请|可以|你可|您可).{0,80}(?:复制|粘贴).{0,20}(?:Word|WPS|文档|另存为)/i.test(
      s,
    ) ||
    /^(?:请|你可|您可|复制后|粘贴后).{0,24}(?:另存为|原图插入|将图片插入).{0,32}(?:docx|Word|pdf|位置|即可)/i.test(
      s,
    )
  );
}
function cleanNote(note: string) {
  return note
    .split(/\r?\n/)
    .filter((line) => !isDeliveryLine(line))
    .join("\n")
    .trim()
    .replace(/^(?:-{3,}|\*{3,})\s*$/, "")
    .trim();
}

export function needsReportRetry(answer: string, request: string) {
  const intent = fileRequest(request);
  return (
    (intent.wanted || intent.assignment) &&
    refusalPattern.test(answer) &&
    !/^(?:#{1,3}\s|\|.+\||[一二三四五六七八九十]、)/m.test(answer) &&
    answer.length < 650
  );
}

function fallbackReport(
  answer: string,
  request: string,
): ExportReport | undefined {
  const { wanted, assignment, formats } = fileRequest(request);
  const explicit = wanted && (!formats.includes("pptx") || formats.length > 1);
  if (explicit) {
    const enclosed =
      /^(?:\x60{3,}|~{3,})(?:markdown|md)[ \t]*\r?\n([\s\S]*?)\n(?:\x60{3,}|~{3,})$/i.exec(
        answer.trim(),
      );
    if (enclosed) answer = enclosed[1].trim();
  }
  const headings =
    /^(?:#{1,4}\s+|\*{2})?(?:[一二三四五六七八九十\d]+[、.．]\s*)?(?:实验目的|实验条件|研究背景|摘要|实验设置|参数设置|实验步骤|结果分析|个人分析|实验结论|实验结果|数据分析|实验原理|实验器材|实验数据|研究方法|仿真截图)/gm;
  const outline = [...answer.matchAll(headings)];
  const recognizable =
    outline.length >= 2 &&
    (assignment ||
      /(?:截图|实验|作业|MWorks|仿真|课程设计)/i.test(request) ||
      /(?:在此插入|可直接复制到 Word)/i.test(answer));
  if (/^ {0,3}(?:\x60{3,}|~{3,})(?:quiz|slides|mermaid)\s*$/im.test(answer))
    return;
  const named = reportHeading.exec(answer);
  // A heading about writing or revising a report can be ordinary study
  // advice. An explicit export request or a structured report still wins.
  if (
    !explicit &&
    !recognizable &&
    named &&
    (/[?？]\s*(?:#+)?$/.test(named[1].trim()) ||
      /(?:报告|综述|实验记录)(?:的)?(?:写作方法|写作技巧|怎么写|怎么复习|如何复习|常见问题|写作指南)$/.test(
        named[1].trim(),
      ) ||
      /^(?:如何|怎样|怎么)(?:写|复习|准备|整理|完成|修改)/.test(
        named[1].trim(),
      ))
  )
    return;
  const h =
    (explicit || recognizable
      ? /^#[ \t]+([^\n]{1,180})$/m.exec(answer)
      : undefined) ?? named;
  if (h) {
    if (
      !explicit &&
      !recognizable &&
      (!named || named.index !== 0 || !answer.slice(h[0].length).trim()) &&
      !/(?:报告|实验记录|综述|report|docx|word|pdf)/i.test(request)
    )
      return;
    const intro = answer.slice(0, h.index);
    // A code example is not an actual report. Keep substantive pre-heading content.
    if (/^\s*(?:\x60{3,}|~{3,})/m.test(intro)) return;
    const body = answer.slice(h.index + h[0].length).trim();
    if (!body) return;
    return { title: h[1].trim(), body, note: cleanNote(intro), complete: true };
  }
  if (!explicit && !recognizable) return;
  // Never turn a short question, a refusal or an ordinary code answer into a finished file.
  const cleaned = answer
    .split("\n")
    .filter((l) => !isDeliveryLine(l))
    .join("\n")
    .trim()
    .replace(/^-{3,}\s*\n/, "")
    .trim();
  if (!cleaned || needsReportRetry(cleaned, request)) return;
  const table = /^(?:[^\n|]*\|[^\n]+)\n[ \t|:]*-{2,}[-|: \t]*$/m.test(cleaned);
  const csv = /^\s*(?:\x60{3,}|~{3,})(?:csv|tsv)\s*$/im.test(cleaned);
  if (
    !outline.length &&
    !table &&
    !csv &&
    !/^#{2,3}\s+/m.test(cleaned) &&
    (cleaned.length < 140 || /^(?:\x60{3,}|~{3,})/m.test(cleaned))
  )
    return;
  const fileTitle =
    formats.includes("xlsx") && !outline.length
      ? "数据表"
      : outline.length
      ? "实验报告"
      : "课程报告";
  return { title: fileTitle, body: cleaned, note: "", complete: true };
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
  const wantsReport =
    /(?:报告|实验记录|综述|report|docx|word|pdf|excel|xlsx|作业)/i.test(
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
  if (!answer.toLowerCase().includes("<export_doc"))
    return fallbackReport(answer, userText);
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
    note: cleanNote(note.join("\n")),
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
    /(只(?:要|用|放|能|需)?|仅(?:需|用)?|排除|不(?:需要|必|想|要|用|含|放)|无需|去掉|删除|忽略)\s*(?:在报告中)?\s*(?:插入|放入|保留|包含|使用|展示|添加|附上|放)?\s*/gu,
  )) {
    const tail = text.slice(m.index! + m[0].length);
    const negative = !/^[只仅]/.test(m[1]);
    if (
      negative &&
      /^(?:任何|所有|全部)?(?:图片|截图|照片|附图|图像)(?!\s*(?:[0-9一二三四五六七八九十]|的?占位|用?文字|用?说明|转成文字))/u.test(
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
        // Drop a verification caption only when immediately followed by a
        // discarded script. Never remove numerical caveats or raw observations.
        const label = (output.at(-1) ?? "").replace(/[*_\x60]/g, "").trim();
        if (
          /^(?:#{1,6}\s*)?(?:(?:附录|表\s*\d+|附)[\s：:、.-]*)?(?:计算复核|计算校验|验算|代码校验|校验代码|Python\s*代码|复核代码|复核脚本)(?:\s*[（(][^）)\n]{0,55}[）)])?[\s：:]*?(?:(?:以下|下面|该段|本段|使用|这段|该|可用|用).{0,180})?$/i.test(
            label,
          )
        ) {
          output.pop();
          while (output.length && !output.at(-1)?.trim()) output.pop();
          if (/^[-*]{3,}$/.test(output.at(-1)?.trim() ?? "")) output.pop();
        }
      }
      continue;
    }
    if (
      isDeliveryLine(line) ||
      /^(?:以上就是(?:全部内容|本次报告)[，,。 ]*)?希望(?:这份报告|以上内容)?对(?:你|您)有(?:所)?帮助[。！!]?$/.test(
        line.trim(),
      ) ||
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
    // Normalize a standalone bold or quoted image to one canonical Markdown
    // image. The slide, Word and PDF exporters all use this representation.
    line = line.replace(
      /^\s*(?:\*\*|__)?\s*(!\[[^\]\n]*\]\(upload:\/\/img_[1-9]\d*\))\s*(?:\*\*|__)?\s*$/,
      "$1",
    );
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
  // A complete set of unique numbered captions locates photographs more
  // precisely than an appendix. Ignore quoted text, tables and code fences.
  let assembled = body;
  if (
    !actual.size &&
    wanted.length &&
    wanted.length === currentImageIds.length
  ) {
    const lines = body.split("\n"),
      positions = new Map<number, number[]>();
    let inside = "";
    lines.forEach((line, i) => {
      if (inside) {
        if (closes(line, inside)) inside = "";
        return;
      }
      const f = marker.exec(line);
      if (f) {
        inside = f[1];
        return;
      }
      const cap = /^(?:\*\*|__)?图\s*(\d+)(?=[ \t　.．:：、—]|$)/.exec(
        line.trim(),
      );
      if (cap) positions.set(+cap[1], [...(positions.get(+cap[1]) ?? []), i]);
    });
    if (
      positions.size === wanted.length &&
      wanted.every((_, i) => positions.get(i + 1)?.length === 1)
    ) {
      wanted.forEach((id, i) => {
        const at = positions.get(i + 1)![0];
        lines[at] = "![图" + (i + 1) + "](" + id + ")\n\n" + lines[at];
      });
      assembled = lines.join("\n");
      for (const url of readFigures(assembled)) actual.add(url);
    }
  }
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
    body: [assembled, ...(appendix.length ? ["## 附图", ...appendix] : [])]
      .filter(Boolean)
      .join("\n\n"),
    problem,
  };
}
