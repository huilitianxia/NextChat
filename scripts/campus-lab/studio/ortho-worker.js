import { drawShadows } from "./sun-raster.js";
import { renderSurface } from "./ortho-render.js";
self.onmessage = ({ data }) => {
  try {
    const { job, pixels } = data;
    const views = data.shadows
      ? drawShadows(job)
      : pixels.map(([w, h], i) => renderSurface(job, i, w, h));
    self.postMessage(
      { views },
      views.map((v) => v.pixels.buffer),
    );
  } catch (err) {
    if (data.shadows)
      return self.postMessage({ error: err.message || "日影图绘制失败，请减少可见图层后再试。" });
    self.postMessage({ error: "这个模型暂时无法生成三张图，请减少可见图层或换小一些的文件。" });
  }
};
