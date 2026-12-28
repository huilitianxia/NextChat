import type { DocumentAttachment } from "./attachments";
import { checkAbort } from "./check-abort";
import { hideCredentials } from "./local-privacy";

type Options = {
  maxCharacters: number;
  maxImages: number;
  supportsVision: boolean;
  signal?: AbortSignal;
};

export const CAD_LIMIT = 32 * 1024 * 1024;
export function readCadAttachment(
  file: File,
  options: Options,
): Promise<DocumentAttachment> {
  const { signal, maxCharacters, maxImages, supportsVision } = options;
  checkAbort(signal);
  if (file.size < 1 || file.size > CAD_LIMIT)
    throw new Error("CAD 单份最多 32 MB，请按楼层或所需区域另存。");
  if (maxCharacters < 600)
    throw new Error("本次剩余文字空间不足，请移除部分附件后再读图。");
  return new Promise((resolve, reject) => {
    const worker = new Worker("/campus-lab/cad/reader.mjs", { type: "module" });
    const timer = setTimeout(
      () => fail("读图超过 45 秒。请绑定外部参照并分区另存，或导出平面 PDF。"),
      45000,
    );
    const cancel = () => {
      stop();
      reject(signal?.reason ?? new DOMException("已取消", "AbortError"));
    };
    function stop() {
      clearTimeout(timer);
      signal?.removeEventListener("abort", cancel);
      worker.terminate();
    }
    function fail(message: string) {
      stop();
      reject(new Error(message));
    }
    signal?.addEventListener("abort", cancel, { once: true });
    worker.onerror = (event) => {
      event.preventDefault();
      fail("无法加载 CAD 读图组件，请联网刷新后重试，或从原软件导出 PDF。");
    };
    worker.onmessageerror = () => fail("图纸解析结果过大，请分区另存后重试。");
    worker.onmessage = ({ data }) => {
      stop();
      if (signal?.aborted) return cancel();
      if (
        data?.error ||
        typeof data?.summary !== "string" ||
        !data.summary.trim() ||
        data.summary.length > maxCharacters
      )
        return reject(
          new Error(
            data?.error || "未读到有效的 CAD 摘要，请尝试导出二维 DXF。",
          ),
        );
      const safe = hideCredentials(data.summary) === data.summary;
      const preview =
        safe &&
        supportsVision &&
        maxImages > 0 &&
        typeof data.image === "string" &&
        data.image.length < 350000 &&
        /^data:image\/jpeg;base64,[a-zA-Z0-9+/]+={0,2}$/.test(data.image);
      resolve({
        text: data.summary,
        images: preview ? [data.image] : [],
        notice:
          "本机读到 " +
          data.layers +
          " 个图层、" +
          data.count +
          " 个图元。" +
          (preview
            ? "发送时附摘要与可见图层预览，可移除预览。"
            : "仅附文字摘要。") +
          "不上传 CAD 原件。" +
          (data.partial ? "部分图元未绘制，请对照原图。" : ""),
        revisionUnavailable:
          "请在 CAD 读图中查看图层，原始尺寸和构件请回制图软件修改。",
      });
    };
    try {
      worker.postMessage({
        mode: "chat",
        file,
        max: maxCharacters,
        preview: supportsVision && maxImages > 0,
      });
    } catch {
      fail("浏览器未能读取文件，请重新选择图纸。");
    }
  });
}
