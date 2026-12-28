import { parseCad, DrawingError, MAX_FILE, defaults } from "./core.mjs";
import { describe, thumbnail } from "./drawing.mjs";
self.onmessage = async ({ data }) => {
  try {
    const file = data?.file;
    if (!(file instanceof File) || !file.size || file.size > MAX_FILE)
      throw new DrawingError("请选一份不超过 32 MB 的 DXF 或 DWG。");
    const ext = file.name.split(".").pop().toLowerCase();
    const d = parseCad(new Uint8Array(await file.arrayBuffer()), ext);
    if (data.mode === "view") {
      self.postMessage({ drawing: d });
      return;
    }
    const v = defaults(d);
    if (!d.ext)
      throw new DrawingError(
        "所有可读内容都在关闭的图层。请到工作台的 CAD 读图，手动勾选图层后再引用。",
      );
    const summary = describe(d, v, Math.min(data.max || 16000, 16000));
    const image = data.preview
      ? await thumbnail(d, v).catch(() => undefined)
      : undefined;
    self.postMessage({
      summary,
      image,
      unit: d.unit,
      count: d.entities,
      layers: d.layers.length,
      partial: d.limited || !!d.skipped.length,
    });
  } catch (error) {
    self.postMessage({
      error:
        error instanceof DrawingError
          ? error.message
          : "无法解析这份 CAD 图纸。请排除损坏或加密，绑定外部参照，再另存为标准二维 DXF。",
    });
  }
};
