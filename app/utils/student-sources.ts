// Convert lecture and lab files to a reviewable text view. No notebook cell is executed.
const notebookProblem =
  "无法读取这个笔记本。请用 Jupyter 另存为 .ipynb（v4）或导出为源码后重试。";
const notebookExport =
  "当前只读取了笔记本的学习内容。要改源码，请另存为 .py 或文本后再修改。";
export function notebookView(raw: string) {
  let notebook: any;
  try {
    notebook = JSON.parse(raw.replace(/^\uFEFF/, ""));
  } catch {
    throw new Error(notebookProblem);
  }
  const cells = notebook?.cells;
  if (!Array.isArray(cells) || cells.length > 12000 || !cells.length)
    throw new Error(notebookProblem);
  const candidate =
    notebook.metadata?.language_info?.name ??
    notebook.metadata?.kernelspec?.language;
  const language =
    typeof candidate === "string" && /^[\w.+#-]{1,36}$/.test(candidate)
      ? " · " + candidate
      : "";
  const parts: string[] = [];
  let errors = 0,
    outputs = 0;
  for (const [i, cell] of cells.entries()) {
    const src = cell?.source;
    if (
      !["markdown", "code", "raw"].includes(cell?.cell_type) ||
      !(
        typeof src === "string" ||
        (Array.isArray(src) && src.every((x) => typeof x === "string"))
      )
    )
      throw new Error(notebookProblem);
    const block = typeof src === "string" ? src : src.join("");
    const kind =
      cell.cell_type === "code"
        ? "代码" + language
        : cell.cell_type === "markdown"
        ? "说明"
        : "原文";
    const rows: string[] = [block.replace(/\r\n?/g, "\n").trimEnd()];
    // Images, HTML, raw terminal output and environment metadata can be enormous
    // and can contain personal data. Keep the error class only, never the traceback.
    if (Array.isArray(cell.outputs))
      for (const output of cell.outputs) {
        if (
          output?.output_type === "error" &&
          typeof output.ename === "string" &&
          /^[\w.]{1,96}$/.test(output.ename)
        ) {
          rows.push("运行错误类型：" + output.ename);
          errors++;
        } else outputs++;
      }
    if (rows.some((r) => r.trim()))
      parts.push(
        "[单元 " +
          (i + 1) +
          " · " +
          kind +
          "]\n" +
          rows.filter(Boolean).join("\n"),
      );
  }
  if (!parts.length) throw new Error("笔记本里没有可供问答的代码或说明。");
  return {
    text: parts.join("\n\n"),
    notice:
      "已读取 " +
      parts.length +
      " 个非空单元、" +
      errors +
      " 处错误类型。未运行代码，已省略运行堆栈、附件、元数据及 " +
      outputs +
      " 项其他输出。发送前请检查代码中有无个人信息和密钥。",
    revisionUnavailable: notebookExport,
  };
}

const cue =
  /^((?:\d{1,3}:)?[0-5]\d:[0-5]\d[.,]\d{3})\s*-->\s*((?:\d{1,3}:)?[0-5]\d:[0-5]\d[.,]\d{3})(?:[ \t].*)?$/;
const seconds = (s: string) =>
  s
    .replace(",", ".")
    .split(":")
    .reduce((sum, p) => sum * 60 + Number(p), 0);

export function subtitleView(source: string, vtt: boolean) {
  const raw = source
    .replace(/^\uFEFF/, "")
    .replace(/\r\n?/g, "\n")
    .trim();
  const lines: string[] = [];
  const blocks = raw.split(/\n(?:[ \t]*\n)+/);
  let other = 0;
  for (const [i, block] of blocks.entries()) {
    const parts = block.split("\n");
    if (vtt && i === 0 && /^WEBVTT(?:\s|$)/.test(parts[0])) {
      if (parts.some((l) => l.includes("-->")))
        throw new Error("VTT 文件头和正文之间需要一个空行，请检查字幕格式。");
      continue;
    }
    if (vtt && /^(?:NOTE(?:\s|$)|STYLE$|REGION$)/.test(parts[0])) continue;
    const at = parts[0]?.includes("-->") ? 0 : 1;
    const match = cue.exec((parts[at] || "").trim());
    if (!match || seconds(match[2]) <= seconds(match[1])) {
      // Do not silently lose malformed cues or mislabel prose as a lecture segment.
      other++;
      lines.push(block);
      continue;
    }
    const text = parts
      .slice(at + 1)
      .join("\n")
      .replace(/<v(?:\.[^ <>]*)?\s+([^<>\n]{1,80})>/gi, "$1：")
      .replace(
        /<\/?(?:i|u|b|v|c(?:\.[\w-]+)*)>|<(?:\d+:)?\d\d:\d\d\.\d{3}>/gi,
        "",
      )
      .replace(/&lt;/gi, "<")
      .replace(/&gt;/gi, ">")
      .replace(/&amp;/gi, "&")
      .trim();
    if (text)
      lines.push(
        "[" +
          match[1].replace(",", ".") +
          " – " +
          match[2].replace(",", ".") +
          "] " +
          text,
      );
  }
  if (!lines.length || lines.length === other)
    throw new Error(
      "没有找到有效字幕时间轴，请检查 SRT / VTT 文件，或另存为纯文本。",
    );
  return {
    text: lines.join("\n"),
    notice:
      "保留了 " +
      (lines.length - other) +
      " 段字幕的起止时间。" +
      (other ? "另有 " + other + " 段未识别，已按原文保留。" : "") +
      (vtt ? "未载入样式、区域与注释块。" : ""),
    revisionUnavailable:
      "字幕已整理为带时间的阅读稿，可从预览保存 TXT 或 Word。",
  };
}
