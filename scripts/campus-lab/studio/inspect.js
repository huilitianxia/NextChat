import { button, esc, fmt, $, bound } from "./base.js";
import { dot, line } from "./charts.js";
const selector =
  "#figure svg.chart,#figure svg.exportable,#explain svg.chart,#compareBlock svg.exportable,#more svg.exportable";
export function diagrams() {
  return [...document.querySelectorAll(selector)].slice(0, 4);
}
export function addInspector() {
  if (document.body.dataset.tool === "board") return;
  const art = diagrams();
  if (!art.length) return;
  const heading = $("figure").querySelector(".panelTitle");
  const a = document.createElement("div");
  a.className = "inspectLaunch";
  const note = heading.querySelector("span");
  if (note) a.append(note);
  a.insertAdjacentHTML("beforeend", button("enlarge", "放大读图", "miniInspect", "search"));
  heading.append(a);
}
export function inspectGraph(ctx) {
  const imgs = diagrams();
  if (!imgs.length) return;
  let current = 0;
  const create = () => {
    const el = imgs[current];
    const original = el.cloneNode(true);
    const data = ctx.result.graphs?.[+el.dataset.series];
    original.removeAttribute("id");
    original.querySelectorAll("[data-act],[tabindex]").forEach((t) => {
      t.removeAttribute("data-act");
      t.removeAttribute("tabindex");
      t.style.pointerEvents = "none";
    });
    let curves = (data?.series || []).filter((q) => q.p?.length > 1 && q.name && q.p.length > 2);
    if (!curves.length && data) curves.push(...data.series.filter((q) => q.name && q.p.length));
    const html = `<div class="spread magBar"><div class="actions">${
      imgs.length > 1
        ? imgs
            .map((_, i) =>
              button(
                "seeChart",
                "图 " + (i + 1),
                i === current ? "tight" : "outline",
                "",
                'data-i="' + i + '"',
              ),
            )
            .join("")
        : ""
    }</div>
   <div class="actions">${
     button("shrink", "适合屏幕", "quiet") + button("zoom2", "放大 2 倍", "outline")
   }</div></div>
   <div class="zoomArea"><div id="inspectArt"></div></div>
   ${
     curves.length
       ? `<div class="probe"><div class="probeTop">${
           curves.length > 1
             ? '<label>读哪条线<select id="pickLine">' +
               curves
                 .map((q, i) => '<option value="' + i + '">' + esc(q.name) + "</option>")
                 .join("") +
               "</select></label>"
             : "<b>" + esc(curves[0].name) + "</b>"
         }<div id="xy" role="status"></div></div>
    <div class="probeNav">${button(
      "lessPoint",
      "",
      "outline",
      "back",
      'aria-label="上一个数据点"',
    )}<input type="range" aria-label="按序读数" min="0" step="1" id="probeScroll">${button(
      "morePoint",
      "",
      "outline",
      "next",
      'aria-label="下一个数据点"',
    )}</div>
    <div class="spread"><small id="pointNumber"></small><small>点按图中位置，或拖动滑杆逐点看。</small></div></div>`
       : '<p class="hint">放大后可拖动查看局部。要调整内容请回到原图。</p>'
   }
   <div class="dlgFoot">${button("close", "回到本题", "primary", "back")}</div>`;
    ctx.modal("zoom", "放大读图", html, "roomy magnifier");
    const box = $("inspectArt");
    box.append(original);
    let series = curves[0],
      idx = 0,
      marker,
      scaleFactor = 1;
    const zoom = (large) => {
      const size = original.viewBox.baseVal;
      scaleFactor = large ? 2 : 1;
      const target = Math.max(200, box.parentNode.clientWidth);
      box.style.width = large ? Math.max(680, target * scaleFactor) + "px" : "100%";
      box.style.aspectRatio = size.width + " / " + size.height;
    };
    const mark = (j, scroll = false) => {
      if (!series) return;
      const n = series.p.length;
      idx = bound(Math.round(j), 0, n - 1);
      const [x, y] = series.p[idx],
        a = data.x(x),
        b = data.y(y);
      if (marker) marker.remove();
      marker = document.createElementNS("http://www.w3.org/2000/svg", "g");
      marker.innerHTML =
        line(a, data.t, a, data.b, "#7e4123", 1.5, 'stroke-dasharray="4 4"') +
        dot(a, b, 10, "#db772d29") +
        dot(a, b, 5, "#ac491e", 'stroke="white" stroke-width="2"');
      original.append(marker);
      $("xy").innerHTML = `<span>${esc(data.xlabel)} <strong>${esc(
        fmt(x, 7),
      )}</strong></span><span>${esc(data.ylabel)} <strong>${esc(fmt(y, 7))}</strong></span>`;
      const slider = $("probeScroll");
      slider.max = n - 1;
      slider.value = idx;
      $("pointNumber").textContent = "第 " + (idx + 1) + " / " + n + " 点";
      if (scroll && scaleFactor > 1) {
        const area = box.parentElement,
          unit = box.clientWidth / original.viewBox.baseVal.width;
        area.scrollLeft = a * unit - area.clientWidth / 2;
        area.scrollTop = b * unit - area.clientHeight / 2;
      }
    };
    zoom(window.innerWidth <= 620);
    if (curves.length) {
      original.style.cursor = "crosshair";
      if ($("pickLine"))
        $("pickLine").onchange = () => {
          series = curves[+$("pickLine").value];
          mark(0, true);
        };
      $("probeScroll").oninput = (e) => mark(+e.target.value, true);
      original.addEventListener("click", (e) => {
        const point = original.createSVGPoint();
        point.x = e.clientX;
        point.y = e.clientY;
        const mouse = point.matrixTransform(original.getScreenCTM().inverse());
        let dist = Infinity,
          j = 0;
        series.p.forEach(([x, y], i) => {
          const dx = data.x(x) - mouse.x,
            dy = data.y(y) - mouse.y;
          const d = dx * dx + dy * dy * 0.15;
          if (d < dist) {
            dist = d;
            j = i;
          }
        });
        mark(j);
      });
      mark(Math.floor((series.p.length - 1) * 0.5), true);
    }
    ctx.setHandler((k, b) => {
      if (k === "seeChart") {
        current = +b.dataset.i;
        return create();
      }
      if (k === "shrink" || k === "zoom2") {
        zoom(k === "zoom2");
        mark(idx, true);
      }
      if (k === "lessPoint" || k === "morePoint") mark(idx + (k === "lessPoint" ? -1 : 1), true);
    });
  };
  create();
}
