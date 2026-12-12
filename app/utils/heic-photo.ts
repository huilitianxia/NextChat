import { checkAbort } from "./check-abort";
export const isHeic = (file: Blob & { name?: string }) =>
  /^image\/hei[cf](?:-sequence)?$/i.test(file.type) ||
  /\.hei[cf]$/i.test(file.name ?? "");

// Native image decoding comes first. Bound the older JS/WASM fallback so that
// one 48 MP phone picture cannot create several full-size canvas copies.
export function heicPixelCount(header: Uint8Array) {
  let largest = 0;
  const data = new DataView(
    header.buffer,
    header.byteOffset,
    header.byteLength,
  );
  for (let i = 4; i + 16 <= header.byteLength; i++) {
    if (header[i] !== 105 || data.getUint32(i) !== 0x69737065) continue;
    if (data.getUint32(i - 4) < 20) continue;
    const width = data.getUint32(i + 8),
      height = data.getUint32(i + 12);
    if (width > 0 && height > 0) largest = Math.max(largest, width * height);
  }
  return largest;
}
export async function heicJpeg(file: Blob, signal?: AbortSignal) {
  checkAbort(signal);
  if (file.size > 16 * 1024 * 1024)
    throw new Error("请先在相册中将大幅 HEIC 照片导出为 JPEG。");
  const head = new Uint8Array(await file.slice(0, 512 * 1024).arrayBuffer());
  const pixels = heicPixelCount(head);
  if (!pixels || pixels > 18_000_000)
    throw new Error("当前浏览器无法安全转换这张 HEIC 照片，请另存为 JPEG。");
  checkAbort(signal);
  const { default: convert } = await import("heic2any");
  checkAbort(signal);
  const result = await convert({
    blob: file,
    toType: "image/jpeg",
    quality: 0.94,
  });
  checkAbort(signal);
  const jpeg = Array.isArray(result) ? result[0] : result;
  if (!jpeg || !jpeg.size || jpeg.type !== "image/jpeg")
    throw new Error("照片转换失败，请改用 JPEG。");
  return jpeg;
}
