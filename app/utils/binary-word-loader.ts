import { checkAbort } from "./check-abort";
import type { BinaryWord } from "./binary-word";

export async function readBinaryWord(
  bytes: ArrayBuffer,
  signal?: AbortSignal,
): Promise<BinaryWord> {
  checkAbort(signal);
  if (typeof Worker === "undefined") {
    const { binaryWord } = await import("./binary-word");
    checkAbort(signal);
    return binaryWord(bytes);
  }
  // A separate worker keeps large compound files off the UI thread and lets
  // switching conversations cancel the parse without retaining the original.
  return new Promise((resolve, reject) => {
    const worker = new Worker(
      new URL("../workers/word-worker.ts", import.meta.url),
    );
    const timer = setTimeout(
      () =>
        fail(
          new Error(
            "旧版 Word 读取超时，请重试或在 Word、WPS 中另存为 .docx 后添加。",
          ),
        ),
      30000,
    );
    function finish() {
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
      worker.terminate();
    }
    function fail(error: unknown) {
      finish();
      reject(error);
    }
    function abort() {
      fail(signal?.reason ?? new DOMException("操作已取消。", "AbortError"));
    }
    signal?.addEventListener("abort", abort, { once: true });
    worker.onerror = () =>
      fail(new Error("旧版 Word 读取组件加载失败，请刷新页面后重试。"));
    worker.onmessage = ({ data }) => {
      if (data.ready) {
        try {
          worker.postMessage(bytes, [bytes]);
        } catch (error) {
          fail(error);
        }
      } else if (data.error) fail(new Error(data.error));
      else {
        finish();
        resolve(data.value);
      }
    };
  });
}
