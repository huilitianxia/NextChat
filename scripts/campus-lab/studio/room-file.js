import { readResource } from "./dependencies.js";
import { deadline } from "../engine/box.js";
import { save } from "./base.js";
let engine;
async function callModel(payload) {
  const [lib, wasm] = await (engine ??= Promise.all(["module", "rhino"].map(readResource)).catch(
    (e) => {
      engine = null;
      throw e;
    },
  ));
  const uri = URL.createObjectURL(
    new Blob([lib, "\n;\n", __ROOM_WORKER__], { type: "text/javascript" }),
  );
  let worker;
  try {
    worker = new Worker(uri);
    const reply = await deadline(
      new Promise((resolve, reject) => {
        worker.onerror = (e) => {
          e.preventDefault();
          reject(Error("读取 3DM 时遇到问题，请用新版浏览器或在 Rhino 中另存小模型。"));
        };
        worker.onmessage = (e) => (e.data?.error ? reject(Error(e.data.error)) : resolve(e.data));
        worker.postMessage({ wasm, ...payload }, payload.source ? [payload.source.buffer] : []);
      }),
      45000,
      "模型生成超时，请使用电脑浏览器重试。",
    );
    return reply;
  } finally {
    worker?.terminate();
    URL.revokeObjectURL(uri);
  }
}
export async function readModel(file) {
  const source = new Uint8Array(await file.arrayBuffer());
  return (await callModel({ source })).info;
}
export async function downloadModel(plan, ctx) {
  ctx.notice("正在准备教室模型，首次使用需要加载 3DM 工具…");
  const { bin } = await callModel({ plan });
  if (!ctx.current(ctx.session)) return;
  save("声学教室-" + plan.L + "x" + plan.W + "x" + plan.H + "m.3dm", bin);
  ctx.notice("已校验 " + plan.boxes.length + " 个实体。请在 Rhino 中隐藏 03_Ceiling 图层查看室内。");
}
