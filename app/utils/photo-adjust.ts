export type PhotoPoint = { x: number; y: number };
export type PhotoBox = {
  left: number;
  top: number;
  width: number;
  height: number;
};
export function photoPoint(
  x: number,
  y: number,
  viewport: { left: number; top: number; width: number; height: number },
): PhotoPoint {
  const clamp = (n: number) => Math.min(1, Math.max(0, n));
  if (!(viewport.width > 0 && viewport.height > 0))
    throw new Error("请等预览加载完成。");
  return {
    x: clamp((x - viewport.left) / viewport.width),
    y: clamp((y - viewport.top) / viewport.height),
  };
}
export function photoBox(a: PhotoPoint, b: PhotoPoint): PhotoBox {
  return {
    left: Math.min(a.x, b.x),
    top: Math.min(a.y, b.y),
    width: Math.abs(a.x - b.x),
    height: Math.abs(a.y - b.y),
  };
}
export function pixelBox(
  box: PhotoBox,
  w: number,
  h: number,
  pad = 0,
): PhotoBox {
  const left = Math.max(0, Math.floor(box.left * w) - pad),
    top = Math.max(0, Math.floor(box.top * h) - pad);
  const right = Math.min(w, Math.ceil((box.left + box.width) * w) + pad);
  const bottom = Math.min(h, Math.ceil((box.top + box.height) * h) + pad);
  if (
    ![left, top, right, bottom].every(Number.isFinite) ||
    right <= left ||
    bottom <= top
  )
    throw new Error("选区为空，请重新框选。");
  return { left, top, width: right - left, height: bottom - top };
}

// Flatten redaction pixels before the edited file can be attached. No EXIF or original layer is copied.
export async function flattenPhoto(
  src: string,
  boxes: readonly PhotoBox[],
  crop: boolean,
) {
  if (!boxes.length) throw new Error("请先在照片上框出区域。");
  const image = new Image();
  image.src = src;
  await image.decode();
  const w = image.naturalWidth,
    h = image.naturalHeight;
  if (!w || !h || Math.max(w, h) > 2048) throw new Error("请重新选择图片。");
  const selected = crop
    ? pixelBox(boxes[0], w, h)
    : { left: 0, top: 0, width: w, height: h };
  const canvas = document.createElement("canvas");
  try {
    canvas.width = selected.width;
    canvas.height = selected.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("设备暂时无法处理图片。");
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(
      image,
      selected.left,
      selected.top,
      selected.width,
      selected.height,
      0,
      0,
      canvas.width,
      canvas.height,
    );
    if (!crop) {
      ctx.fillStyle = "#111820";
      for (const box of boxes) {
        const area = pixelBox(box, w, h, 2);
        ctx.fillRect(area.left, area.top, area.width, area.height);
      }
    }
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (b) =>
          b
            ? resolve(b)
            : reject(new Error("图片处理失败，请减少图片数量后重试。")),
        "image/jpeg",
        0.96,
      ),
    );
    return new File([blob], crop ? "题图-裁剪.jpg" : "题图-已遮挡.jpg", {
      type: blob.type,
    });
  } finally {
    canvas.width = canvas.height = 0;
  }
}
export function movePhoto<T>(
  items: readonly T[],
  start: number,
  change: -1 | 1,
) {
  const end = start + change;
  if (start < 0 || start >= items.length || end < 0 || end >= items.length)
    return [...items];
  const next = items.slice();
  [next[start], next[end]] = [next[end], next[start]];
  return next;
}
export const PHOTO_PURPOSES = {
  只加图片: "",
  解题讲解:
    "请按图片顺序核对题干、已知条件与所求。先讲解题思路，再分步推导并核对单位和结果。图片有看不清的数字或符号时，请指出具体位置并先向我核实。",
  提取文字:
    "请按图片顺序逐张转录原文，分图标明页序。保留表格、上下标和公式，模糊处写「待确认」，不要补写猜测内容。",
  实验报告:
    "请结合本次上传的全部图片写一份可导出的实验报告。按图编号把每张截图嵌入对应分析段落，保留单位和表格。区分实测值和推导值，读不出的数据写待核对，最后总结误差与局限。",
} as const;
