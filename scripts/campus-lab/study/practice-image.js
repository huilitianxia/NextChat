import { el as $ } from "../engine/box.js";
import { release } from "../engine/pdf.js";

// Prepare only the selected rectangle. Encoding finishes before the next user click so
// opening the destination tab is still part of a user gesture on mobile browsers.
export function installCrop(doc, n, rotation, ready) {
  const host = $("cropArea"),
    label = $("cropInfo"),
    full = $("wholePage");
  let closed = false,
    canvas = null,
    box = null,
    token = 0,
    start = null,
    pointer = null;
  full.disabled = true;
  ready(null);
  function select(rect) {
    const id = ++token;
    ready(null);
    if (!rect) {
      box.hidden = true;
      label.textContent = "请重新拖动框出范围，也可点「用整页」。";
      return;
    }
    const [x, y, w, h] = rect;
    box.hidden = false;
    Object.assign(box.style, {
      left: (100 * x) / canvas.width + "%",
      top: (100 * y) / canvas.height + "%",
      width: (100 * w) / canvas.width + "%",
      height: (100 * h) / canvas.height + "%",
    });
    if (w < 70 || h < 55) {
      label.textContent = "选区太小，请重新框出较大的区域。";
      return;
    }
    const frame = document.createElement("canvas");
    frame.width = w;
    frame.height = h;
    frame.getContext("2d", { alpha: false }).drawImage(canvas, x, y, w, h, 0, 0, w, h);
    label.textContent = "正在准备选区…";
    frame.toBlob((blob) => {
      release(frame);
      if (closed || id !== token) return;
      if (!blob || blob.size > 8 * 1024 * 1024) {
        label.textContent = "内容较大，请只框出需要的图或表。";
        return;
      }
      label.textContent = `已选 ${w} × ${h} 像素。重新拖动可以改范围。`;
      ready(new File([blob], "课件第" + n + "页-选图.png", { type: "image/png" }));
    }, "image/png");
  }
  doc
    .draw(n, 2200, rotation)
    .then((raw) => {
      if (closed) {
        release(raw);
        return;
      }
      canvas = raw;
      const frame = document.createElement("div");
      frame.className = "cropFrame";
      box = document.createElement("span");
      box.hidden = true;
      canvas.setAttribute(
        "aria-label",
        "第 " + n + " 页，可以用鼠标或手指框选需要的图表，也可选用整页。",
      );
      frame.append(canvas, box);
      host.replaceChildren(frame);
      full.disabled = false;
      full.onclick = () => select([0, 0, canvas.width, canvas.height]);
      const pos = (e) => {
        const rect = canvas.getBoundingClientRect();
        const clamp = (v) => Math.min(1, Math.max(0, v));
        return [
          Math.round(canvas.width * clamp((e.clientX - rect.left) / rect.width)),
          Math.round(canvas.height * clamp((e.clientY - rect.top) / rect.height)),
        ];
      };
      function region(e) {
        const [x, y] = start,
          [x2, y2] = pos(e);
        return [Math.min(x, x2), Math.min(y, y2), Math.abs(x2 - x), Math.abs(y2 - y)];
      }
      canvas.onpointerdown = (e) => {
        if (!e.isPrimary || e.button !== 0 || pointer !== null) return;
        e.preventDefault();
        canvas.setPointerCapture(e.pointerId);
        pointer = e.pointerId;
        start = pos(e);
        token++;
        ready(null);
        box.hidden = true;
        label.textContent = "松开即可选定。";
      };
      canvas.onpointermove = (e) => {
        if (e.pointerId !== pointer || !start) return;
        const [x, y, w, h] = region(e);
        box.hidden = false;
        Object.assign(box.style, {
          left: (100 * x) / canvas.width + "%",
          top: (100 * y) / canvas.height + "%",
          width: (100 * w) / canvas.width + "%",
          height: (100 * h) / canvas.height + "%",
        });
      };
      canvas.onpointerup = (e) => {
        if (e.pointerId !== pointer || !start) return;
        select(region(e));
        start = null;
        pointer = null;
      };
      canvas.onpointercancel = () => {
        start = null;
        pointer = null;
        select(null);
      };
    })
    .catch(() => {
      if (!closed) {
        host.replaceChildren();
        label.textContent = "这一页没有成功画出。请关闭后重试，或自行截取图片。";
      }
    });
  return () => {
    closed = true;
    token++;
    if (canvas) release(canvas);
  };
}
