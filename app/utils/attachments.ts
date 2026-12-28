import { checkAbort } from "./check-abort";
import {
  wordBody,
  wordExcerptOptions,
  type WordExcerpt,
  type WordHeading,
  type WordTemplateInfo,
} from "./word-excerpt";
import type { PDFPageProxy } from "pdfjs-dist";
import {
  AttachmentTextBuffer,
  attachmentCharacterCount,
  characterPrefix,
  MAX_ATTACHMENT_BYTES,
  STANDARD_ATTACHMENT_CHARACTERS,
  fileSizeLabel,
  numberLabel,
} from "./attachment-policy";

export { MAX_ATTACHMENT_BYTES } from "./attachment-policy";

export type TextAttachment = {
  id: string;
  name: string;
  text: string;
  imageUrls?: string[];
  pageCount?: number;
  notice?: string;
  labFile?: File;
  cadFile?: File;
  revision?: {
    isPdf: boolean;
    pageCount?: number;
    text?: string;
    wordSource?: File;
    presentationSource?: File;
    selectedText?: string;
    selectedPages?: number;
    unavailable?: string;
  };
};
export type DocumentAttachment = {
  text: string;
  images: string[];
  imagePageNumbers?: number[];
  pageCount?: number;
  notice?: string;
  revisionUnavailable?: string;
  revisionText?: string;
  revisionPages?: number;
  selectedText?: string;
  wordExcerpt?: boolean;
};

export type PdfPageRange = { start: number; end: number };

export class AttachmentTextLimitError extends Error {
  readonly word?: WordExcerpt;
  constructor(
    readonly characterCount: number,
    readonly available: number,
    readonly prefix: string,
    readonly pdf?: {
      pages: number;
      range?: PdfPageRange;
      maxPages?: number;
      pageStarts?: number[];
    },
    readonly revisionText?: string,
    readonly revisionPages?: number,
  ) {
    super(
      `当前文字 ${numberLabel(characterCount)} 字符，可用上限为 ${numberLabel(
        available,
      )} 字符。`,
    );
    this.name = "AttachmentTextLimitError";
  }
}

// Some small Word files contain several independent forms. They can use the
// same choice flow without claiming that a size or page limit was exceeded.
class WordSelectionRequired extends AttachmentTextLimitError {
  constructor(
    readonly word: WordExcerpt,
    available: number,
  ) {
    super(word.characters, available, "");
    this.name = "WordSelectionRequired";
    this.message = "请选择要添加的 Word 文字。";
  }
}

// A confirmed excerpt is a new plain-text attachment, not an approximate
// page range. Do not retain the original binary or unrelated text for revision.
export function importWordExcerpt(
  overflow: AttachmentTextLimitError,
  value: string,
): DocumentAttachment {
  const text = validateAttachmentText(value.trim());
  if (!overflow.word || attachmentCharacterCount(text) > overflow.available)
    throw new Error(
      `请选择不超过 ${numberLabel(overflow.available)} 字符的 Word 摘录。`,
    );
  return {
    text,
    images: [],
    wordExcerpt: true,
    revisionText: text,
    notice: `已添加纯文字摘录${
      overflow.word.sourcePages > 1
        ? `（原 Word 记录为 ${overflow.word.sourcePages} 页）`
        : ""
    }。${
      overflow.word.template
        ? "旧版 DOC 中的 [空] 表示空白单元格。" +
          (overflow.word.template.incompleteTables
            ? "部分表格需对照原件。"
            : "")
        : ""
    }不含图片、嵌入公式和排版。${
      overflow.word.redacted ? "疑似密钥已在本机隐藏。" : ""
    }`,
  };
}

export class AttachmentFileSizeError extends Error {
  constructor(size: number) {
    super(`当前文件 ${fileSizeLabel(size)}，单份文档的本地解析上限为 100 MB。`);
    this.name = "AttachmentFileSizeError";
  }
}

export type ScanOptions = {
  pages: number;
  range: PdfPageRange;
  maxPages: number;
};

type DocumentOptions = {
  supportsVision: boolean;
  maxImages: number;
  maxCharacters: number;
  pdfRange?: PdfPageRange;
  signal?: AbortSignal;
  maxPages?: number;
  maxRevisionCharacters?: number;
  chooseWordForms?: boolean;
  onScannedPdf?: (options: ScanOptions) => Promise<PdfPageRange | boolean>;
};

export const MAX_DOCUMENTS = 5;
export const MAX_IMAGES = 8;
export const MAX_FILES = 8;
export const PDF_SPARSE_TEXT_THRESHOLD = 40;
export const PDF_SCAN_CHARACTERS_PER_PAGE = 20;
export const PDF_SCAN_NOTICE =
  "检测到扫描版 PDF 或不可用的文字层。请选择少量页面转为图片识别，也可以改传含可编辑正文的 Word 或文本文件。";

export class ScannedPdfError extends Error {
  constructor() {
    super(PDF_SCAN_NOTICE);
    this.name = "ScannedPdfError";
  }
}
export const MAX_PDF_IMAGE_PAGES = 5;
export const MAX_PDF_IMAGE_DATA_URL_LENGTH = 480 * 1024;
export const LEGACY_BINARY_DOC_ERROR =
  "这份旧版 .doc 文件不完整。请重新下载原文件，或用 Word、WPS 另存为 .docx 或 PDF 后重试。";
const WORD_READ_ERROR =
  "无法读取此 Word 文档，请确认文件未损坏或加密，并在 Word 或 WPS 中另存为 .docx 或 .pdf 后重试。";
const WORD_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const SHEET_MIME =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const SLIDES_MIME =
  "application/vnd.openxmlformats-officedocument.presentationml.presentation";
const TEXT_EXTENSIONS = new Set(
  "txt md mdx tex bib ipynb srt vtt csv tsv json jsonl js jsx ts tsx py java c cpp h hpp cs go rs rb php html css scss sql sh bash ps1 yaml yml toml xml svg log ini conf vue svelte kt swift r m dockerfile gitignore".split(
    " ",
  ),
);

export function attachmentLanguage(filename: string) {
  // Legacy or imported display names may contain line breaks; label them as plain text.
  if (/[\r\n]/.test(filename)) return "text";
  const ext = filename.split(".").pop()?.toLowerCase() ?? "";
  if (ext === "csv") return "text"; // Uploaded CSV is represented as a numbered sheet preview.
  if (!TEXT_EXTENSIONS.has(ext)) return undefined;
  const aliases: Record<string, string> = {
    py: "python",
    ipynb: "text",
    tex: "latex",
    bib: "bibtex",
    srt: "text",
    vtt: "text",
    h: "c",
    hpp: "cpp",
    js: "javascript",
    ts: "typescript",
    rs: "rust",
    sh: "bash",
    yml: "yaml",
    md: "markdown",
    txt: "text",
    m: "matlab",
    cs: "csharp",
    rb: "ruby",
    ps1: "powershell",
  };
  return aliases[ext] ?? ext;
}

export const ATTACHMENT_ACCEPT =
  ".dwg,.dxf," +
  `image/png,image/jpeg,image/webp,image/gif,image/avif,image/heic,image/heif,.png,.jpg,.jpeg,.webp,.gif,.heif,.heic,.avif,application/pdf,.pdf,.docx,.doc,.xlsx,.xls,.pptx,.ppt,${SHEET_MIME},${SLIDES_MIME},${WORD_MIME},application/msword,application/vnd.ms-powerpoint,application/vnd.ms-excel,text/plain,text/markdown,text/csv,application/json,` +
  Array.from(TEXT_EXTENSIONS, (extension) => `.${extension}`).join(",");

export function attachmentKind(file: Pick<File, "name" | "type" | "size">) {
  if (!file.size) throw new Error("文件为空，无法读取。");
  const extension = file.name.split(".").at(-1)?.toLowerCase() ?? "";
  if (extension === "dxf" || extension === "dwg") return "cad" as const;
  if (
    /^image\/(png|jpeg|webp|gif|avif|heif|heic)$/.test(file.type) ||
    /^(png|jpe?g|webp|gif|avif|heif|heic)$/.test(extension)
  )
    return "image" as const;
  if (file.size > MAX_ATTACHMENT_BYTES)
    throw new AttachmentFileSizeError(file.size);
  if (
    extension === "xlsx" ||
    extension === "xls" ||
    file.type === SHEET_MIME ||
    (file.type === "application/vnd.ms-excel" &&
      !TEXT_EXTENSIONS.has(extension))
  )
    return "xlsx" as const;
  // Word extensions take precedence over generic text MIME labels used by some pickers.
  if (extension === "docx") return "docx" as const;
  if (extension === "doc") return "doc" as const;
  if (file.type === WORD_MIME) return "docx" as const;
  if (file.type === "application/msword") return "doc" as const;
  if (extension === "pptx" || file.type === SLIDES_MIME) return "pptx" as const;
  if (extension === "ppt" || file.type === "application/vnd.ms-powerpoint")
    return "ppt" as const;
  if (extension === "pdf" || file.type === "application/pdf")
    return "pdf" as const;
  if (TEXT_EXTENSIONS.has(extension) || file.type.startsWith("text/")) {
    return "text" as const;
  }
  throw new Error(
    "请选择图片、PDF、Word、PPTX、Excel、DXF、DWG、文本或代码文件。",
  );
}

export function validateAttachmentText(text: string) {
  if (!text.trim())
    throw new Error(
      "未找到可读取的文字，请检查文件内容；图片文档可另存为 PDF 后上传。",
    );
  if (/[\u0000-\u0008\u000b\u000e-\u001f\u007f]/.test(text))
    throw new Error("文件包含二进制内容，请选择 UTF-8 或 GBK 文本文件。");
  return text;
}

export function decodeAttachmentText(bytes: ArrayBuffer): string {
  const data = new Uint8Array(bytes);
  // Word XML exports often carry a UTF-16 BOM. Never treat their NUL bytes as GBK.
  if (
    (data[0] === 0xff && data[1] === 0xfe) ||
    (data[0] === 0xfe && data[1] === 0xff)
  ) {
    try {
      return new TextDecoder(data[0] === 0xff ? "utf-16le" : "utf-16be", {
        fatal: true,
      }).decode(bytes);
    } catch {
      throw new Error("文件编码无法读取，请另存为 UTF-8 或 GBK 文本后重试。");
    }
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    try {
      // Strict decoding avoids silently replacing invalid bytes with replacement characters.
      return new TextDecoder("gbk", { fatal: true }).decode(bytes);
    } catch {
      throw new Error("文件编码无法读取，请另存为 UTF-8 或 GBK 文本后重试。");
    }
  }
}

function startsWithBytes(bytes: ArrayBuffer, signature: number[]) {
  const data = new Uint8Array(bytes);
  return signature.every((value, index) => data[index] === value);
}

async function readWordAttachment(
  bytes: ArrayBuffer,
  kind: "doc" | "docx",
  signal?: AbortSignal,
): Promise<
  DocumentAttachment & { headings?: WordHeading[]; binary?: WordTemplateInfo }
> {
  if (
    startsWithBytes(bytes, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])
  ) {
    if (kind !== "doc") throw new Error(WORD_READ_ERROR);
    if (bytes.byteLength < 512) throw new Error(LEGACY_BINARY_DOC_ERROR);
    const { readBinaryWord } = await import("./binary-word-loader");
    const { text, pages, headings, objects, forms, incompleteTables } =
      await readBinaryWord(bytes, signal);
    return {
      text: validateAttachmentText(text),
      images: [],
      headings,
      pageCount: pages,
      binary: { forms, objects, incompleteTables },
      notice:
        "已在本机读取旧版 DOC 正文和表格文字。[空] 表示空白单元格。" +
        (incompleteTables ? "部分表格缺少行标记，请对照原件核对。" : "") +
        (objects
          ? `${objects} 处图片或嵌入对象请另附截图。`
          : "不含图片与原始排版。"),
    };
  }
  // Also accept DOCX packages that have merely been renamed to .doc.
  if (kind === "docx" || startsWithBytes(bytes, [0x50, 0x4b, 0x03, 0x04])) {
    let text: string;
    let headings: WordHeading[] = [];
    try {
      // Parse in an inert document; never insert converted Word HTML into the page.
      const mammoth = await import("mammoth");
      const structured = typeof DOMParser !== "undefined";
      const result = structured
        ? await mammoth.convertToHtml(
            { arrayBuffer: bytes },
            {
              includeDefaultStyleMap: true,
              includeEmbeddedStyleMap: false,
              externalFileAccess: false,
              convertImage: mammoth.images.imgElement(() =>
                Promise.resolve({ src: "" }),
              ),
            },
          )
        : await mammoth.extractRawText({ arrayBuffer: bytes });
      if (result.messages.some((message) => message.type === "error")) {
        throw new Error(WORD_READ_ERROR);
      }
      if (structured) {
        const doc = new DOMParser().parseFromString(result.value, "text/html");
        ({ text, headings } = wordBody(doc.body));
      } else text = result.value.replace(/\r\n?/g, "\n").trim();
    } catch {
      throw new Error(WORD_READ_ERROR);
    }
    return {
      text: validateAttachmentText(text),
      images: [],
      headings,
      notice: "已提取 Word 段落和表格文字；图片与原始排版不包含在内。",
    };
  }
  const { extractLegacyWordText } = await import("./legacy-word");
  const text = extractLegacyWordText(decodeAttachmentText(bytes));
  return { text: validateAttachmentText(text), images: [] };
}

async function renderPdfPage(page: PDFPageProxy): Promise<string> {
  const viewport = page.getViewport({ scale: 1 });
  if (
    !Number.isFinite(viewport.width) ||
    !Number.isFinite(viewport.height) ||
    viewport.width <= 0 ||
    viewport.height <= 0
  ) {
    throw new Error("PDF 页面尺寸无效，无法转为图片。");
  }
  const originalEdge = Math.max(viewport.width, viewport.height);
  let scale = Math.min(2.5, 2200 / originalEdge);
  const minimumEdge = Math.min(1200, originalEdge * scale);
  const canvas = document.createElement("canvas");
  try {
    const context = canvas.getContext("2d");
    if (!context) throw new Error("浏览器无法创建图片，请重试或更换浏览器。");
    while (true) {
      const target = page.getViewport({ scale });
      canvas.width = Math.max(1, Math.floor(target.width));
      canvas.height = Math.max(1, Math.floor(target.height));
      await page.render({
        canvasContext: context,
        viewport: target,
        background: "rgb(255,255,255)",
      }).promise;
      // Prefer readable dimensions; lower JPEG quality before reducing scale.
      for (const quality of [0.9, 0.82, 0.74, 0.65]) {
        const image = canvas.toDataURL("image/jpeg", quality);
        if (!image.startsWith("data:image/jpeg;base64,")) {
          throw new Error("浏览器无法导出 PDF 页面图片，请重试。");
        }
        if (image.length <= MAX_PDF_IMAGE_DATA_URL_LENGTH) return image;
      }
      const edge = originalEdge * scale;
      if (edge <= minimumEdge + 1) {
        throw new Error(
          "PDF 页面图片过大，无法在保持清晰度的同时添加；请裁剪页面后重试。",
        );
      }
      scale = Math.max(minimumEdge, edge * 0.85) / originalEdge;
    }
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

export async function readDocumentAttachment(
  file: File,
  options: DocumentOptions,
): Promise<DocumentAttachment> {
  const kind = attachmentKind(file);
  if (kind === "image") throw new Error("图片应通过图片附件添加。");
  if (kind === "ppt")
    throw new Error("旧版 .ppt 请另存为 .pptx 或 PDF 后添加。");
  checkAbort(options.signal);
  if (kind === "pdf") return readPdfAttachment(file, options);
  if (kind === "cad") {
    const { readCadAttachment } = await import("./cad-attachment");
    return readCadAttachment(file, options);
  }
  const classroom =
    kind === "text" &&
    /\.(ipynb|srt|vtt)$/i.exec(file.name)?.[1]?.toLowerCase();
  if (classroom === "ipynb" && file.size > 24 * 1024 * 1024)
    throw new Error(
      "当前笔记本 " +
        fileSizeLabel(file.size) +
        "，手机端笔记本解析上限为 24 MB。请在 Jupyter 中清除输出并另存副本后重试。",
    );
  const bytes = await file.arrayBuffer();
  checkAbort(options.signal);
  const text = new AttachmentTextBuffer(
    Math.max(options.maxCharacters, options.maxRevisionCharacters ?? 0),
  );
  let notice: string | undefined;
  let pages: number | undefined;
  let pageStarts: number[] | undefined;
  let revisionText: string | undefined;
  let revisionPages: number | undefined;
  let revisionUnavailable: string | undefined;
  const csv =
    kind === "text" &&
    !classroom &&
    (/\.csv$/i.test(file.name) || file.type === "text/csv");
  if (csv || kind === "xlsx") {
    const input = csv
      ? validateAttachmentText(decodeAttachmentText(bytes))
      : bytes;
    // A CSV with a single plain field is already a complete representation.
    if (
      typeof input === "string" &&
      /^[^,;"\t\r\n]+(?:\r\n|\r|\n)?$/.test(input) &&
      attachmentCharacterCount(input) <= options.maxCharacters
    ) {
      text.append(input);
    } else {
      const { spreadsheetText } = await import("./spreadsheet-attachment");
      notice = await spreadsheetText(
        input,
        text,
        options.signal,
        options.maxCharacters,
        csv ? file.name : undefined,
      );
    }
    if (csv && typeof input === "string") {
      // Preserve the authored CSV for revision; the Q&A view labels and samples rows.
      if (
        attachmentCharacterCount(input) <=
        (options.maxRevisionCharacters ?? options.maxCharacters)
      )
        revisionText = input;
      else
        revisionUnavailable =
          "原 CSV 超过本地完整修订上限，请另存需要修改的行后上传。";
    }
  } else if (kind === "text") {
    const input = validateAttachmentText(decodeAttachmentText(bytes));
    if (classroom) {
      const { notebookView, subtitleView } = await import("./student-sources");
      const result =
        classroom === "ipynb"
          ? notebookView(input)
          : subtitleView(input, classroom === "vtt");
      notice = result.notice;
      revisionUnavailable = result.revisionUnavailable;
      text.append(validateAttachmentText(result.text));
    } else text.append(input);
  } else if (kind === "pptx") {
    const { extractPresentationText } = await import(
      "./presentation-attachment"
    );
    ({ pages, pageStarts } = await extractPresentationText(
      bytes,
      text,
      options.signal,
      options.pdfRange,
    ));
    revisionPages = pages;
    if (
      !options.pdfRange &&
      text.characterCount <= (options.maxRevisionCharacters ?? 0)
    )
      revisionText = text.text;
  } else {
    const result = await readWordAttachment(bytes, kind, options.signal);
    let selected = result.text;
    if (result.headings && options.maxPages !== undefined) {
      const layout = result.binary
        ? { pages: result.pageCount!, pageTexts: undefined }
        : await (await import("./word-pagination")).wordPagination(bytes);
      pages = revisionPages = layout.pages;
      const count = attachmentCharacterCount(result.text);
      if (!layout.pageTexts && options.pdfRange)
        throw new Error(
          "没有可靠的分页位置，请按章节摘录文字。需要准确页码时，请另存为 PDF。",
        );
      if (
        (!layout.pageTexts || pages === 1) &&
        !options.pdfRange &&
        options.maxPages > 0 &&
        (pages > options.maxPages ||
          count > options.maxCharacters ||
          (options.chooseWordForms && (result.binary?.forms ?? 0) > 1))
      ) {
        checkAbort(options.signal);
        throw new WordSelectionRequired(
          wordExcerptOptions(
            result.text,
            result.headings,
            pages,
            options.maxPages,
            options.maxCharacters,
            result.binary,
          ),
          options.maxCharacters,
        );
      }
      if (layout.pageTexts && (options.pdfRange || pages > options.maxPages)) {
        const range = options.pdfRange ?? { start: 1, end: pages };
        if (!validPdfRange(range, pages))
          throw new Error("请输入有效的 Word 起止页码。");
        const parts = layout.pageTexts.slice(range.start - 1, range.end);
        let offset = 0;
        pageStarts = parts.map((part, index) => {
          const start = offset;
          offset +=
            attachmentCharacterCount(part) + (index < parts.length - 1 ? 2 : 0);
          return start;
        });
        selected = parts.join("\n\n");
      }
      if (count <= (options.maxRevisionCharacters ?? 0))
        revisionText = result.text;
    }
    text.append(selected);
    notice = result.notice;
  }
  checkAbort(options.signal);
  const pageCount = options.pdfRange
    ? options.pdfRange.end - options.pdfRange.start + 1
    : pages;
  if (pageCount && options.maxPages === 0)
    throw new Error("本次已选满 25 页，请先移除其他文档或在新消息中添加。");
  if (
    text.characterCount > options.maxCharacters ||
    (pageCount ?? 0) > (options.maxPages ?? Infinity)
  ) {
    const pageEnd = pageStarts?.[options.maxPages ?? Infinity];
    throw new AttachmentTextLimitError(
      text.characterCount,
      options.maxCharacters,
      characterPrefix(
        text.text,
        Math.min(pageEnd ?? Infinity, options.maxCharacters),
      ),
      pages && pageStarts
        ? {
            pages,
            range: options.pdfRange,
            maxPages: options.maxPages,
            pageStarts: pageStarts.slice(0, options.maxPages),
          }
        : undefined,
      revisionText ??
        (kind === "text" &&
        !classroom &&
        text.characterCount <= (options.maxRevisionCharacters ?? 0)
          ? text.text
          : undefined),
      revisionPages,
    );
  }
  if (options.pdfRange)
    notice = `共 ${pages} 页，问答已选${pdfPageLabel(options.pdfRange)}。`;
  return {
    text: validateAttachmentText(text.text),
    images: [],
    pageCount,
    revisionPages,
    revisionText,
    revisionUnavailable:
      options.pdfRange && kind === "pptx"
        ? "此附件只保留了部分幻灯片，请另存为完整章节后修改并导出。"
        : revisionUnavailable,
    ...(notice ? { notice } : {}),
  };
}

export function validPdfRange({ start, end }: PdfPageRange, pages: number) {
  return (
    Number.isInteger(start) &&
    Number.isInteger(end) &&
    start >= 1 &&
    end >= start &&
    end <= pages
  );
}

// Broken ToUnicode maps commonly yield replacement, control or private-use glyphs.
export function usablePdfPageText(text: string) {
  const compact = text.replace(/\s/g, "");
  const damaged =
    compact.match(/[\u0000-\u001f\u007f-\u009f\uFFFD\uE000-\uF8FF]/g)?.length ??
    0;
  return damaged && damaged / compact.length >= 0.03
    ? ""
    : text.replace(
        /[\u0000-\u0008\u000b\u000e-\u001f\u007f-\u009f\uFFFD\uE000-\uF8FF]/g,
        "",
      );
}

export function validPdfSelection(
  range: PdfPageRange,
  within: PdfPageRange,
  maxPages: number,
) {
  return (
    validPdfRange(range, within.end) &&
    range.start >= within.start &&
    range.end - range.start + 1 <= maxPages
  );
}

export function pdfPageLabel({ start, end }: PdfPageRange) {
  return start === end ? `第 ${start} 页` : `第 ${start}–${end} 页`;
}

async function readPdfAttachment(
  file: File,
  options: DocumentOptions,
): Promise<DocumentAttachment> {
  // Loaded only in the browser when a PDF is selected. No upload or server storage.
  const pdfjs = await import("pdfjs-dist");
  const assets = `/pdfjs/${pdfjs.version}/`;
  pdfjs.GlobalWorkerOptions.workerSrc = `${assets}pdf.worker.min.mjs`;
  const data = new Uint8Array(await file.arrayBuffer());
  checkAbort(options.signal);
  const task = pdfjs.getDocument({
    data,
    isEvalSupported: false,
    useSystemFonts: true,
    cMapUrl: `${assets}cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${assets}standard_fonts/`,
  });
  try {
    const pdf = await task.promise;
    const range = options.pdfRange ?? { start: 1, end: pdf.numPages };
    if (!validPdfRange(range, pdf.numPages))
      throw new Error(`请输入 1 至 ${pdf.numPages} 的有效起止页码。`);
    const pageCount = range.end - range.start + 1;
    const textBuffer = new AttachmentTextBuffer(
      Math.max(options.maxCharacters, options.maxRevisionCharacters ?? 0),
    );
    const pageBudget = options.maxPages ?? pageCount;
    const prefixStarts: number[] = [];
    let prefixEnd: number | undefined;
    const sparseThreshold = PDF_SPARSE_TEXT_THRESHOLD * pageCount;
    let readableCharacters = 0;
    let damagedText = false;
    let allShortPagesHaveTextOnly = true;
    let incompletePage: number | undefined;
    const ops = pdfjs.OPS;
    const nonTextPaint = new Set(
      Object.entries(ops ?? {})
        .filter(([name]) =>
          /paint.*Image|constructPath|shadingFill/i.test(name),
        )
        .map(([, value]) => value),
    );
    let revisionUnavailable =
      range.start !== 1 || range.end !== pdf.numPages
        ? "当前只导入了部分页码。请添加完整文档后再修改并导出。"
        : undefined;
    for (let i = range.start; i <= range.end; i++) {
      checkAbort(options.signal);
      const page = await pdf.getPage(i);
      try {
        const content = await page.getTextContent();
        const rawText = content.items
          .map((item) =>
            "str" in item ? item.str + (item.hasEOL ? "\n" : " ") : "",
          )
          .join("");
        const text = usablePdfPageText(rawText);
        if (rawText.trim() && !text.trim()) damagedText = true;
        if (rawText !== text)
          revisionUnavailable ??= `第 ${i} 页文字编码异常，请先识别并校对原文，再导出完整稿。`;
        if (i - range.start < pageBudget) {
          prefixStarts.push(textBuffer.characterCount);
        } else {
          prefixEnd ??= textBuffer.text.length;
        }
        const density = attachmentCharacterCount(text.replace(/\s/g, ""));
        if (density < PDF_SCAN_CHARACTERS_PER_PAGE) {
          // A short circular or signature page can be genuinely all text.
          // Distinguish it from a bitmap with an incidental OCR footer.
          let textOnly = false;
          if (ops && /[a-zA-Z\u3400-\u9fff]/.test(text)) {
            const operators = await page
              .getOperatorList()
              .catch(() => undefined);
            textOnly =
              !!operators &&
              operators.fnArray.includes(ops.showText) &&
              !operators.fnArray.some((op) => nonTextPaint.has(op));
          }
          if (!textOnly) {
            allShortPagesHaveTextOnly = false;
            incompletePage ??= i;
            if (text.trim())
              revisionUnavailable ??= `第 ${i} 页文字稀少，无法确认已保留完整页面；请先核对该页或识别后再导出。`;
          }
        }
        if (!text.trim()) {
          revisionUnavailable ??= `第 ${i} 页缺少可提取的文字。请检查原件或先识别扫描页，再导出完整稿。`;
        } else if (/^\[第 [1-9]\d* 页\][ \t]*\r?$/m.test(text)) {
          revisionUnavailable ??= `第 ${i} 页的原文含有与分页标记相同的文字，无法安全定位修改。`;
        }
        if (text.trim()) {
          validateAttachmentText(text);
          if (textBuffer.characterCount) textBuffer.append("\n\n");
          textBuffer.append(`[第 ${i} 页]\n${text}`);
          if (readableCharacters < sparseThreshold)
            readableCharacters += density;
        }
      } finally {
        page.cleanup();
      }
    }
    checkAbort(options.signal);
    const lowDensity =
      readableCharacters < PDF_SCAN_CHARACTERS_PER_PAGE * pageCount;
    const scanned = damagedText || (lowDensity && !allShortPagesHaveTextOnly);
    let imageRange = range;
    if (scanned && options.onScannedPdf) {
      const maxPages = Math.min(
        MAX_PDF_IMAGE_PAGES,
        options.maxImages,
        pageBudget,
      );
      const selected = await options.onScannedPdf({
        pages: pdf.numPages,
        range,
        maxPages: options.supportsVision ? maxPages : 0,
      });
      checkAbort(options.signal);
      if (!selected || !options.supportsVision || maxPages < 1)
        throw new ScannedPdfError();
      imageRange =
        selected === true
          ? {
              start: range.start,
              end: Math.min(range.start + maxPages - 1, range.end),
            }
          : selected;
      if (!validPdfSelection(imageRange, range, maxPages)) {
        throw new Error(`本次最多可识别 ${maxPages} 页，请重新选择有效页码。`);
      }
    }
    const text = scanned && options.onScannedPdf ? "" : textBuffer.text;
    if (
      (!scanned || !options.onScannedPdf) &&
      (textBuffer.characterCount > options.maxCharacters ||
        pageCount > pageBudget)
    ) {
      throw new AttachmentTextLimitError(
        textBuffer.characterCount,
        options.maxCharacters,
        characterPrefix(text.slice(0, prefixEnd), options.maxCharacters),
        {
          pages: pdf.numPages,
          range: options.pdfRange,
          maxPages: options.maxPages,
          pageStarts: options.maxPages !== undefined ? prefixStarts : undefined,
        },
        !revisionUnavailable &&
        !scanned &&
        textBuffer.characterCount <= (options.maxRevisionCharacters ?? 0)
          ? text
          : undefined,
      );
    }
    const sparse =
      scanned || (!lowDensity && readableCharacters < sparseThreshold);
    const incompleteNotice = incompletePage
      ? `第 ${incompletePage} 页等页面缺少可靠正文，问答只涵盖可读取的内容。需要核对这些页面时，请改传页面图片。`
      : "";
    if (!sparse || !options.supportsVision) {
      if (!text) {
        throw new Error(
          "扫描版 PDF 未找到可读取的文字，请切换支持图片的模型后重新添加。",
        );
      }
      return {
        text,
        images: [],
        pageCount,
        ...(revisionUnavailable ? { revisionUnavailable } : {}),
        notice:
          [
            options.pdfRange &&
              `PDF 共 ${pdf.numPages} 页，已导入${pdfPageLabel(range)}的文字。`,
            incompleteNotice,
          ]
            .filter(Boolean)
            .join(" ") || undefined,
      };
    }

    const imageCount = Math.min(
      imageRange.end - imageRange.start + 1,
      MAX_PDF_IMAGE_PAGES,
    );
    if (
      !Number.isFinite(options.maxImages) ||
      Math.floor(options.maxImages) < imageCount
    ) {
      throw new Error(
        `此 PDF 需要 ${imageCount} 个图片位置，请先移除其他图片后重新添加。`,
      );
    }
    const images: string[] = [];
    const imagePageNumbers = Array.from(
      { length: imageCount },
      (_, index) => imageRange.start + index,
    );
    for (const i of imagePageNumbers) {
      checkAbort(options.signal);
      const page = await pdf.getPage(i);
      try {
        images.push(await renderPdfPage(page));
      } finally {
        page.cleanup();
      }
    }
    const scope = pdfPageLabel({
      start: imageRange.start,
      end: imagePageNumbers.at(-1)!,
    });
    const notice =
      scanned && options.onScannedPdf
        ? `PDF 共 ${pdf.numPages} 页，仅将所选${scope}转为图片，文字问答将基于这些页面。`
        : pageCount > imageCount
        ? `PDF 共 ${pdf.numPages} 页，${
            options.pdfRange ? "所选范围" : ""
          }文字较少，已将前 ${imageCount} 页（${scope}）转为图片；其余页面未转为图片。`
        : `PDF 共 ${pdf.numPages} 页，文字较少，已将${scope}转为图片。`;
    const visionPrompt = [
      `PDF「${file.name.replace(/[\r\n]/g, " ")}」共 ${
        pdf.numPages
      } 页。已提供${scope}的页面图片，按页码顺序排列。${
        pdf.numPages > imageCount ? "其余页面未提供图片。" : ""
      }`,
      text
        ? `以下为提取到的少量文字：\n${text}`
        : "此 PDF 无可提取文字，请根据页面图片阅读。",
    ].join("\n\n");
    if (attachmentCharacterCount(visionPrompt) > options.maxCharacters) {
      if (!scanned && text)
        return { text, images: [], pageCount, revisionUnavailable };
      throw new Error(
        "已添加的附件占满了本次文字预算，请移除一份后重新添加扫描页。",
      );
    }
    return {
      text: visionPrompt,
      images,
      imagePageNumbers,
      pageCount: scanned && options.onScannedPdf ? imageCount : pageCount,
      notice:
        !scanned && incompletePage && !imagePageNumbers.includes(incompletePage)
          ? `${notice} ${incompleteNotice}`
          : notice,
      // Q&A adds visual context to sparse PDFs, including short digital
      // notices. Keep the unadorned text separately for whole-document edits.
      ...(revisionUnavailable || scanned
        ? {
            revisionUnavailable:
              revisionUnavailable ??
              "此附件以页面图片供问答。请先识别并校对文字，再添加为可编辑文档。",
          }
        : { revisionText: text }),
    };
  } catch (error) {
    if (error instanceof Error && error.name === "PasswordException") {
      throw new Error("请先解除 PDF 的密码保护，再添加文件。");
    }
    throw error;
  } finally {
    await task.destroy();
  }
}

export async function readTextAttachment(
  file: File,
  maxCharacters = STANDARD_ATTACHMENT_CHARACTERS,
): Promise<string> {
  return (
    await readDocumentAttachment(file, {
      supportsVision: false,
      maxImages: 0,
      maxCharacters,
    })
  ).text;
}

export function messageWithAttachments(
  input: string,
  attachments: TextAttachment[],
) {
  const blocks = attachments.map(({ name, text, notice }) => {
    let longestFence = 2;
    for (const run of text.matchAll(/`+/g))
      longestFence = Math.max(longestFence, run[0].length);
    const fence = "`".repeat(longestFence + 1);
    return `[附件：${name.replace(/[\r\n]/g, " ")}]${
      notice ? `\n[导入说明：${notice}]` : ""
    }\n${fence}${attachmentLanguage(name) ?? "text"}\n${text}\n${fence}`;
  });
  return [input.trim(), ...blocks].filter(Boolean).join("\n\n");
}
