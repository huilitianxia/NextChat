import { checkAbort } from "./check-abort";
// These files never leave the browser and do not enter the model context.
export const MAX_LOCAL_PAGES = 300;
export const MAX_LOCAL_FILES = 20;
export const MAX_LOCAL_BYTES = 100 * 1024 * 1024;
export type PaperPart = {
  id: string;
  file: File;
  kind: "pdf" | "image";
  pages: number;
  range: string;
  turns: number;
  thumbnail?: string;
};
export function selectedPages(input: string, pages: number) {
  if (!Number.isInteger(pages) || pages < 1)
    throw new Error("这份文件没有可选页面。");
  const text = input
    .trim()
    .replace(/[，、]/g, ",")
    .replace(/[—–~～至]/g, "-");
  if (!text) {
    if (pages > MAX_LOCAL_PAGES)
      throw new Error("请指定最多 " + MAX_LOCAL_PAGES + " 页。");
    return Array.from({ length: pages }, (_, i) => i);
  }
  if (text.length > 320)
    throw new Error("页码列表太长，请用 1-5 这样的连续范围。");
  const selected = new Set<number>();
  for (const group of text.split(",")) {
    const match = /^\s*([1-9]\d{0,6})(?:\s*-\s*([1-9]\d{0,6}))?\s*$/.exec(
      group,
    );
    if (!match) throw new Error("请输入页码，例如 1、3-5，留空取全部。");
    const start = Number(match[1]),
      end = Number(match[2] || match[1]);
    if (start > end || end > pages)
      throw new Error("有效页码为 1 到 " + pages + "，起始页不能大于结束页。");
    if (end - start + 1 + selected.size > MAX_LOCAL_PAGES)
      throw new Error("本次最多整理 " + MAX_LOCAL_PAGES + " 页。");
    for (let n = start; n <= end; n++) {
      if (selected.has(n - 1))
        throw new Error("第 " + n + " 页重复，请核对范围。");
      selected.add(n - 1);
    }
  }
  return [...selected];
}

export function inspectPaperQueue(parts: readonly PaperPart[]) {
  if (!parts.length) throw new Error("请先选择照片或 PDF。");
  if (
    parts.length > MAX_LOCAL_FILES ||
    parts.reduce((n, p) => n + p.file.size, 0) > MAX_LOCAL_BYTES
  )
    throw new Error("为保护手机内存，单次最多 20 个文件，合计不超过 100 MB。");
  const ranges = parts.map((p) => {
    try {
      return p.kind === "image" ? [0] : selectedPages(p.range, p.pages);
    } catch (e) {
      throw new Error(p.file.name + " · " + (e as Error).message);
    }
  });
  const count = ranges.reduce((n, p) => n + p.length, 0);
  if (count > MAX_LOCAL_PAGES)
    throw new Error(
      "已选 " +
        count +
        " 页，单次最多 " +
        MAX_LOCAL_PAGES +
        " 页，请拆分导出。",
    );
  return { ranges, count };
}
export function reorder<T>(list: readonly T[], index: number, by: number): T[] {
  const result = list.slice();
  const to = index + by;
  if (index >= 0 && index < list.length && to >= 0 && to < list.length)
    [result[index], result[to]] = [result[to], result[index]];
  return result;
}
async function pdfFile(file: File) {
  const { PDFDocument } = await import("pdf-lib");
  try {
    const source = await PDFDocument.load(await file.arrayBuffer(), {
      updateMetadata: false,
    });
    if (!source.getPageCount()) throw new Error();
    return source;
  } catch {
    throw new Error(file.name + " 无法打开。请换用未加密、未损坏的 PDF。");
  }
}
export async function readPaperPart(
  file: File,
  id: string,
  signal: AbortSignal,
): Promise<PaperPart> {
  if (!file.size) throw new Error(file.name + " 是空文件。");
  if (file.size > MAX_LOCAL_BYTES)
    throw new Error(file.name + " 超过本地整理上限 100 MB。");
  const base = { id, file, range: "", turns: 0 };
  checkAbort(signal);
  if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) {
    const pdf = await pdfFile(file);
    checkAbort(signal);
    return { ...base, kind: "pdf", pages: pdf.getPageCount() };
  }
  if (
    !/^image\/(?:png|jpeg|webp)$/.test(file.type) &&
    !/(?:\.jpe?g|\.png|\.webp)$/i.test(file.name)
  )
    throw new Error("请使用 PDF、JPEG、PNG 或 WebP。");
  const { prepareImageAttachment } = await import("./image-attachment");
  const thumbnail = await prepareImageAttachment(file, signal);
  return { ...base, kind: "image", pages: 1, thumbnail };
}

async function imageAsJpeg(url: string) {
  const photo = new Image();
  photo.src = url;
  await photo.decode();
  const canvas = document.createElement("canvas");
  try {
    canvas.width = photo.naturalWidth;
    canvas.height = photo.naturalHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx || !canvas.width || !canvas.height)
      throw new Error("手机内存不足，请减少照片。");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(photo, 0, 0);
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (value) =>
          value
            ? resolve(value)
            : reject(new Error("图片转换失败，请减少照片后重试。")),
        "image/jpeg",
        0.94,
      ),
    );
    return blob.arrayBuffer();
  } finally {
    canvas.width = canvas.height = 0;
  }
}
export async function assemblePaper(
  parts: readonly PaperPart[],
  title: string,
  signal: AbortSignal,
  onProgress?: (count: number, total: number) => void,
) {
  const { ranges, count } = inspectPaperQueue(parts);
  const { PDFDocument, degrees } = await import("pdf-lib");
  const output = await PDFDocument.create();
  output.setTitle(title.trim().slice(0, 90) || "课程材料");
  output.setCreator("NextChat");
  let done = 0;
  for (const [i, part] of parts.entries()) {
    checkAbort(signal);
    if (part.kind === "pdf") {
      const donor = await pdfFile(part.file);
      const pages = await output.copyPages(donor, ranges[i]);
      for (const page of pages) {
        if (part.turns)
          page.setRotation(
            degrees((page.getRotation().angle + 90 * part.turns) % 360),
          );
        output.addPage(page);
      }
    } else {
      if (!part.thumbnail?.startsWith("data:image/"))
        throw new Error("请重新选择图片 " + part.file.name);
      const jpg = await output.embedJpg(await imageAsJpeg(part.thumbnail));
      const portrait = jpg.height >= jpg.width;
      const width = portrait ? 595.28 : 841.89,
        height = portrait ? 841.89 : 595.28;
      const page = output.addPage([width, height]);
      const fit = jpg.scaleToFit(width - 36, height - 36);
      page.drawImage(jpg, {
        ...fit,
        x: (width - fit.width) / 2,
        y: (height - fit.height) / 2,
      });
      if (part.turns) page.setRotation(degrees(part.turns * 90));
    }
    done += ranges[i].length;
    onProgress?.(done, count);
  }
  checkAbort(signal);
  if (output.getPageCount() !== count)
    throw new Error("页数核对失败，原始文件未改动。");
  const buffer = await output.save();
  checkAbort(signal);
  return new Blob([new Uint8Array(buffer)], { type: "application/pdf" });
}
