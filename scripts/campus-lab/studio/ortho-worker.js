import { renderSurface } from "./ortho-render.js";
self.onmessage = ({ data }) => {
  try {
    const { job, pixels } = data;
    const views = pixels.map(([w, h], i) => renderSurface(job, i, w, h));
    self.postMessage(
      { views },
      views.map((v) => v.pixels.buffer),
    );
  } catch {
    self.postMessage({ error: "这个模型暂时无法生成三张图，请减少可见图层或换小一些的文件。" });
  }
};
