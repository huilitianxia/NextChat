import { bounds, defaults, num, MAX_FILE } from "./units.mjs";
import { describe, render, fit, shown } from "./drawing.mjs";
const $ = (id) => document.getElementById(id);
const canvas = $("plan"),
  ctx = canvas.getContext("2d");
const embedded =
  window.frameElement?.getAttribute("data-campus-tool") === "cad";
if (embedded) document.documentElement.dataset.hosted = "true";
let drawing,
  visible = new Set(),
  base,
  view,
  task,
  filename = "",
  mode = "layers",
  selected = -1;
let requestFrame = 0,
  generation = 0,
  ruler = false,
  points = [],
  highlight = null;
const pointers = new Map();
const item = (tag, str, cls) => {
  const e = document.createElement(tag);
  if (str != null) e.textContent = str;
  if (cls) e.className = cls;
  return e;
};
const say = (s, bad = false) => {
  $("notice").textContent = s;
  $("notice").classList.toggle("warn", bad);
};
const visibleRange = () => drawing && bounds(drawing, visible);
const size = () => [canvas.clientWidth, canvas.clientHeight];
function redraw() {
  if (requestFrame) return;
  requestFrame = requestAnimationFrame(() => {
    requestFrame = 0;
    const [w, h] = size();
    if (!drawing || !w || !h || !view) return;
    const ratio = Math.min(
      2,
      window.devicePixelRatio || 1,
      4096 / Math.max(w, h),
    );
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    render(ctx, drawing, visible, view, w, h, selected);
    $("zoom").textContent = Math.round((view.k / base.k) * 100) + "%";
    const markers = highlight ? [highlight] : points;
    if (markers.length) {
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = "#c75819";
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      markers.forEach(([x, y], i) =>
        ctx[i ? "lineTo" : "moveTo"](view.x + view.k * x, view.y - view.k * y),
      );
      ctx.stroke();
      for (const [x, y] of markers) {
        ctx.beginPath();
        ctx.arc(
          view.x + view.k * x,
          view.y - view.k * y,
          highlight ? 13 : 4,
          0,
          2 * Math.PI,
        );
        if (!highlight) ctx.fill();
        ctx.stroke();
      }
    }
  });
}
function updateSize() {
  if (!drawing) return;
  const rect = visibleRange();
  const [w, h] = size();
  if (!w || !h) return;
  base = fit(rect, w, h, 22);
  view = { ...base };
  $("empty").hidden = !!rect;
  $("empty").textContent = "未显示图形。请勾选一个图层，或恢复原始显示。";
  const count = drawing.layers.filter(
    (l, i) => visible.has(i) && l.drawn,
  ).length;
  const originalSpan =
    drawing.ext &&
    Math.max(drawing.ext[2] - drawing.ext[0], drawing.ext[3] - drawing.ext[1]);
  const separated =
    rect &&
    originalSpan &&
    Math.max(rect[2] - rect[0], rect[3] - rect[1]) > originalSpan * 10;
  $("extent").textContent = rect
    ? "当前显示 " +
      count +
      " 个有内容的图层  ·  预览范围约 " +
      num(rect[2] - rect[0]) +
      " × " +
      num(rect[3] - rect[1]) +
      "（" +
      drawing.unit +
      "）  ·  仅供读图，请以原图标注为准。"
    : "可在下方或右侧选择图层。";
  if (separated)
    $("extent").textContent +=
      " 图层之间距离很远。若主体变小，请点「原始显示」或「仅看」。";
  for (const id of ["fit", "minus", "plus", "save", "ruler", "ask", "summary"])
    $(id).disabled = !rect;
  redraw();
}
function refreshLayers() {
  highlight = null;
  points = [];
  selected = -1;
  measureHint();
  updateSize();
  fillList();
}
function fillList() {
  const list = $("list");
  list.replaceChildren();
  if (!drawing) return;
  const typed = $("filter").value.trim().toLocaleLowerCase();
  const matches = (s) => s.toLocaleLowerCase().includes(typed);
  let items = [];
  if (mode === "layers") {
    drawing.layers.forEach((l, i) => {
      if (matches(l.name) && (l.count || l.drawn || typed))
        items.push({ l, i });
    });
    items.sort((a, b) => b.l.count - a.l.count || b.l.drawn - a.l.drawn);
  } else
    items = drawing.texts.filter(
      (t) => shown(t, visible) && matches(t.s + " " + drawing.layers[t.l].name),
    );
  let offset = 0;
  function more() {
    const piece = document.createDocumentFragment();
    for (const entry of items.slice(offset, offset + 80)) {
      if (mode === "words") {
        const btn = item("button", entry.s, "word");
        btn.append(
          item(
            "small",
            drawing.layers[entry.l].name +
              " · " +
              num(entry.x) +
              ", " +
              num(entry.y),
          ),
        );
        btn.onclick = () => {
          const [w, h] = size();
          const k = base.k * 4;
          view = { k, x: w / 2 - k * entry.x, y: h / 2 + k * entry.y };
          highlight = [entry.x, entry.y];
          selected = entry.l;
          points = [];
          measureHint();
          redraw();
          if (matchMedia("(max-width:850px)").matches)
            canvas.scrollIntoView({ block: "center" });
        };
        piece.append(btn);
      } else {
        const { l, i } = entry,
          row = item("div"),
          label = item("label"),
          check = item("input"),
          only = item("button", "仅看");
        check.type = "checkbox";
        check.checked = visible.has(i);
        check.onchange = () => {
          if (check.checked) visible.add(i);
          else visible.delete(i);
          highlight = null;
          points = [];
          selected = -1;
          measureHint();
          updateSize();
        };
        label.append(check, item("span", l.name));
        only.setAttribute("aria-label", "仅看 " + l.name);
        only.onclick = () => {
          visible = new Set([i]);
          // Geometry on a block's layer 0 inherits the insert layer. A nested
          // element can also depend on one or more parent layer switches.
          for (const p of drawing.paths)
            if (p.l === i) p.parent?.forEach((id) => visible.add(id));
          refreshLayers();
        };
        row.append(label, item("small", String(l.count)), only);
        piece.append(row);
      }
    }
    offset += 80;
    if (offset < items.length) {
      const inc = item(
        "button",
        "继续显示（还剩 " + (items.length - offset) + " 项）",
      );
      inc.onclick = () => {
        inc.remove();
        more();
      };
      piece.append(inc);
    }
    list.append(piece);
  }
  if (!items.length)
    list.append(
      item(
        "p",
        mode === "words" ? "可见图层中没有匹配文字。" : "没有匹配的图层。",
      ),
    );
  else more();
}
function tab(name) {
  mode = name;
  document
    .querySelectorAll("[data-mode]")
    .forEach((t) =>
      t.setAttribute("aria-pressed", String(t.dataset.mode === mode)),
    );
  $("toggles").hidden = mode !== "layers";
  $("filter").value = "";
  $("filter").placeholder =
    mode === "layers" ? "搜索图层" : "搜索可见文字与标注";
  fillList();
}
function cancel() {
  generation++;
  if (task) {
    clearTimeout(task.timer);
    task.worker.terminate();
    task = null;
  }
  $("busy").hidden = true;
}
function load(file, sample = false) {
  cancel();
  const version = generation;
  const fail = (s) => {
    if (version === generation) {
      cancel();
      say(s + (drawing ? " 上一份图仍在。" : ""), true);
    }
  };
  if (!file || !/\.(dxf|dwg)$/i.test(file.name))
    return fail("请选择 DWG 或 DXF 文件，图纸不能靠改名转换格式。");
  if (!file.size || file.size > MAX_FILE)
    return fail("请选择非空且不超过 32 MB 的图纸。");
  $("busy").hidden = false;
  try {
    const worker = new Worker("./reader.mjs", { type: "module" });
    task = {
      worker,
      timer: setTimeout(
        () => fail("解析超过 45 秒，建议按楼层或区域另存。"),
        45000,
      ),
    };
    worker.onerror = (e) => {
      e.preventDefault();
      fail("读图组件无法启动，请刷新后重试，或用浏览器打开。");
    };
    worker.onmessageerror = () => fail("图形过多，请仅保留需要的图层。");
    worker.onmessage = ({ data }) => {
      if (version !== generation) return;
      if (!data.drawing) return fail(data.error || "没有读到图纸。");
      cancel();
      filename = file.name;
      drawing = data.drawing;
      visible = defaults(drawing);
      $("eyebrow").textContent =
        (sample ? "内置样例  /  " : "") +
        drawing.kind +
        "  ·  " +
        drawing.version +
        "  ·  " +
        drawing.unit;
      $("filename").textContent = filename;
      const info = drawing.limited
        ? "已达预览上限，图形仅显示一部分。"
        : drawing.skipped.length
        ? "部分图元未绘制（" +
          drawing.skipped
            .slice(0, 4)
            .map(([k]) => k)
            .join("、") +
          "）。"
        : "";
      say(
        drawing.entities.toLocaleString("zh-CN") +
          " 个图元  ·  " +
          drawing.layers.length +
          " 个图层  ·  " +
          drawing.texts.length +
          " 条文字与标注。" +
          info +
          (sample
            ? " 拖入自己的图纸或点「打开图纸」。"
            : " 可按图层筛选，点文字定位。"),
        !!info,
      );
      ruler = false;
      canvas.classList.remove("measuring");
      $("ruler").setAttribute("aria-pressed", "false");
      $("coord").textContent = "";
      tab("layers");
      refreshLayers();
    };
    worker.postMessage({ file, mode: "view" });
  } catch {
    fail("浏览器未能打开文件，请刷新后重新选择。");
  }
}
async function demo() {
  cancel();
  const version = generation;
  say("正在打开样例…");
  try {
    const r = await fetch("./example.dxf");
    if (!r.ok) throw Error();
    const bytes = await r.arrayBuffer();
    if (version === generation) load(new File([bytes], "阅览小亭.dxf"), true);
  } catch {
    if (version === generation)
      say("样例暂时无法打开，可以直接选择自己的图纸。", true);
  }
}
function local(p) {
  return [(p[0] - view.x) / view.k, (view.y - p[1]) / view.k];
}
function zoom(factor, from = size().map((i) => i / 2), to = from) {
  if (!drawing || !view) return;
  const [x, y] = local(from),
    k = Math.max(base.k * 0.08, Math.min(base.k * 1000, view.k * factor));
  view = { x: to[0] - k * x, y: to[1] + k * y, k };
  redraw();
}
function measureHint() {
  let msg = "拖动平移，滚轮或双指缩放";
  if (ruler) {
    msg = points.length ? "再选一个点" : "依次点选两个位置";
    if (points.length === 2) {
      const [[x, y], [a, b]] = points;
      msg =
        "约 " +
        num(Math.hypot(x - a, y - b)) +
        " " +
        drawing.unit +
        " · 点选估算，未换算图签比例";
    }
  }
  $("measure").classList.toggle("live", ruler);
  $("measure").textContent = msg;
}
function pointer(e) {
  const r = canvas.getBoundingClientRect();
  return [e.clientX - r.left, e.clientY - r.top];
}
const between = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
const distance = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
let click;
canvas.onpointerdown = (e) => {
  if (!view || e.button !== 0) return;
  const p = pointer(e);
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, p);
  click = pointers.size === 1 ? p : null;
};
canvas.onpointermove = (e) => {
  if (!view) return;
  const p = pointer(e);
  const [xx, yy] = local(p);
  $("coord").textContent = num(xx) + " , " + num(yy);
  const prev = pointers.get(e.pointerId);
  if (!prev) return;
  if (click && distance(click, p) > 5) click = null;
  const other = [...pointers].find(([id]) => id !== e.pointerId)?.[1];
  pointers.set(e.pointerId, p);
  if (other)
    zoom(
      distance(other, p) / Math.max(1, distance(other, prev)),
      between(other, prev),
      between(other, p),
    );
  else if (!ruler || !click) {
    view.x += p[0] - prev[0];
    view.y += p[1] - prev[1];
    redraw();
  }
};
canvas.onpointerup = (e) => {
  if (!pointers.delete(e.pointerId)) return;
  if (click && ruler) {
    highlight = null;
    if (points.length >= 2) points = [];
    points.push(local(pointer(e)));
    measureHint();
    redraw();
  }
  click = null;
};
canvas.onpointercancel = canvas.onlostpointercapture = (e) => {
  pointers.delete(e.pointerId);
  click = null;
};
canvas.addEventListener(
  "wheel",
  (e) => {
    if (!view) return;
    e.preventDefault();
    zoom(Math.exp(-Math.sign(e.deltaY) * 0.2), pointer(e));
  },
  { passive: false },
);
canvas.onkeydown = (e) => {
  if (!view) return;
  const by = {
    ArrowUp: [0, 40],
    ArrowDown: [0, -40],
    ArrowLeft: [40, 0],
    ArrowRight: [-40, 0],
  };
  if (Object.hasOwn(by, e.key)) {
    e.preventDefault();
    view.x += by[e.key][0];
    view.y += by[e.key][1];
    redraw();
  }
  if (e.key === "+" || e.key === "=") zoom(1.25);
  if (e.key === "-") zoom(0.8);
  if (e.key === "0") updateSize();
};
function download(blob, suffix) {
  if (!blob) return say("暂时无法保存，请尝试用电脑浏览器打开。", true);
  const a = item("a");
  a.download = filename.replace(/\.(?:dxf|dwg)$/i, "") + suffix;
  a.href = URL.createObjectURL(blob);
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 45000);
}
$("save").onclick = () =>
  canvas.toBlob((b) => download(b, "-当前视图.png"), "image/png");
$("summary").onclick = () =>
  download(
    new Blob(["\uFEFF", describe(drawing, visible, 50000)], {
      type: "text/plain;charset=utf-8",
    }),
    "-读图摘要.txt",
  );
$("fit").onclick = () => {
  selected = -1;
  highlight = null;
  updateSize();
};
$("plus").onclick = () => zoom(1.4);
$("minus").onclick = () => zoom(1 / 1.4);
$("ruler").onclick = () => {
  ruler = !ruler;
  points = [];
  highlight = null;
  canvas.classList.toggle("measuring", ruler);
  $("ruler").setAttribute("aria-pressed", String(ruler));
  measureHint();
  redraw();
};
$("original").onclick = () => {
  if (drawing) {
    visible = defaults(drawing);
    refreshLayers();
  }
};
$("none").onclick = () => {
  if (drawing) {
    visible.clear();
    refreshLayers();
  }
};
$("all").onclick = () => {
  if (drawing) {
    visible = new Set(drawing.layers.map((_, i) => i));
    refreshLayers();
  }
};
document
  .querySelectorAll("[data-mode]")
  .forEach((b) => (b.onclick = () => tab(b.dataset.mode)));
$("filter").oninput = fillList;
$("cancel").onclick = () => {
  cancel();
  say("已取消，没有替换图纸。");
};
$("example").onclick = demo;
$("open").onclick = () => $("file").click();
$("file").onchange = () => {
  const f = $("file").files[0];
  $("file").value = "";
  if (f) load(f);
};
document.addEventListener("dragover", (e) => {
  if (e.dataTransfer?.types.includes("Files")) {
    e.preventDefault();
    document.body.classList.add("drag");
  }
});
document.addEventListener("dragleave", (e) => {
  if (!e.relatedTarget) document.body.classList.remove("drag");
});
document.addEventListener("drop", (e) => {
  e.preventDefault();
  document.body.classList.remove("drag");
  if (e.dataTransfer?.files.length === 1) load(e.dataTransfer.files[0]);
  else say("一次打开一份图纸。", true);
});
function review() {
  if (!drawing || !visibleRange() || task || $("review").open) return false;
  $("draft").value =
    describe(drawing, visible, 7400) +
    (points.length === 2 ? "\n" + $("measure").textContent : "") +
    "\n\n请结合上述可见图层，说明读图要点和需要回原图核实的内容。";
  $("reviewNote").textContent = "";
  $("review").showModal();
  return true;
}
$("ask").onclick = review;
$("cancelAsk").onclick = () => $("review").close();
$("confirm").onclick = () => {
  const text = $("draft").value.trim();
  if (!text || text.length > 8000) {
    $("reviewNote").textContent = "请保留 1 到 8,000 个字符。";
    return;
  }
  if (
    embedded &&
    !window.frameElement.dispatchEvent(
      new CustomEvent("campus:from-tool", {
        cancelable: true,
        detail: { type: "draft", text },
      }),
    )
  )
    $("review").close();
  else $("reviewNote").textContent = "对话未接收，可以先复制内容。";
};
document.addEventListener("campus:tool", (event) => {
  if (!embedded || event.target !== document || $("review").open) return;
  if (event.detail?.file) {
    let f;
    try {
      f = structuredClone(event.detail.file);
    } catch {
      return;
    }
    if (!(f instanceof File) || !/\.(dwg|dxf)$/i.test(f.name)) return;
    event.preventDefault();
    load(f);
  } else if (event.detail?.ask && review()) event.preventDefault();
});
new ResizeObserver(updateSize).observe(canvas);
window.addEventListener("pagehide", cancel);
demo();
