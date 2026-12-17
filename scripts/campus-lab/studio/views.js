import { goToTopic } from "../engine/host.js";
import { bytes, deadline } from "../engine/box.js";
import { button, choose, slider, fmt, need, esc, save, $ } from "./base.js";
import { rect, txt, svg } from "./charts.js";
import { zipFiles } from "./office.js";
import {
  sampleGeometry,
  geometricData,
  drawingRange,
  viewNames,
  sliceLevel,
  elevations,
  sectionDxf,
} from "./ortho-data.js";
import { readModel } from "./room-file.js";
import { useModelViews } from "./board.js";
const themes = [
  ["layers", "图层色"],
  ["paper", "白模线稿"],
  ["ink", "青灰单色"],
];
const paperSizes = [
  [1440, 892],
  [1100, 500],
  [1100, 500],
];
let stopped = null,
  readTicket = 0;
export function cancelJob() {
  stopped?.();
  stopped = null;
}
export function draw(job, hd = false, shadows = false) {
  const uri = URL.createObjectURL(new Blob([__DRAW_WORKER__], { type: "text/javascript" }));
  const task = new Worker(uri);
  const running = new Promise((resolve, reject) => {
    const finish = () => {
      task.terminate();
      URL.revokeObjectURL(uri);
    };
    if (!hd)
      stopped = () => {
        finish();
        resolve(null);
      };
    task.onerror = (e) => {
      e.preventDefault();
      reject(Error("本机出图遇到问题，请尝试使用新版浏览器。"));
    };
    task.onmessage = (e) => (e.data?.error ? reject(Error(e.data.error)) : resolve(e.data?.views));
    task.postMessage({
      job,
      shadows,
      pixels: hd
        ? [
            [2550, 1550],
            [2016, 952],
            [2016, 952],
          ]
        : paperSizes,
    });
  });
  return deadline(running, 35000, "模型出图超时。可在 Rhino 仅选需要的对象另存后再打开。")
    .then((views) => {
      if (!views) return null;
      return views.map(({ width, height, pixels, ...detail }) => {
        const w = shadows ? detail.w : width,
          h = shadows ? detail.h : height;
        const c = document.createElement("canvas");
        c.width = w;
        c.height = h;
        const ctx = c.getContext("2d");
        need(ctx, "当前设备内存不足，请重试。");
        ctx.putImageData(new ImageData(pixels, w, h), 0, 0);
        const src = c.toDataURL("image/png");
        c.width = c.height = 1;
        need(src.startsWith("data:image/png;base64,"), "导出图片失败，请换小一些的模型。");
        return { ...detail, w, h, src };
      });
    })
    .finally(() => {
      task.terminate();
      URL.revokeObjectURL(uri);
    });
}
function compose(p, imgs) {
  const names = viewNames(p),
    parts = [
      [12, 14, 659, 409],
      [687, 14, 364, 180],
      [687, 243, 364, 180],
    ];
  let g = rect(0, 0, 1064, 478, "#f5f5ef", 15);
  parts.forEach(([x, y, w, h], i) => {
    g +=
      rect(x, y, w, h, "#fbfaf6", 5) +
      `<image href="${imgs[i].src}" width="${w}" height="${h}" x="${x}" y="${y}" preserveAspectRatio="xMidYMid meet"/>`;
    g += txt(x + 5, y + h + 27, "0" + (i + 1) + "    " + names[i], 17, "#414e44", "start", 620);
  });
  return svg(1064, 478, g, "三张模型正投影示意");
}
const fmtX = (x) => fmt(x, 6);
function modelInfo(s) {
  const data = s.geometry,
    groups = data.groups.filter((g) => !s.hidden.includes(g.id));
  const range = drawingRange(groups),
    p = s.p;
  const segments = p.cut === "cut" ? elevations(groups, range, p) : [];
  return { groups, range, p: { ...p }, segments };
}
function modelIntro(s, r) {
  const f = s.geometry,
    unit = f.unit,
    dim = r.job.range.size.map(fmtX).join(" × ");
  return (
    (s.file ? "本机模型" : "课堂廊架") +
    "。显示 " +
    r.job.groups.length +
    " 个图层，按可见几何估得范围 " +
    dim +
    " " +
    unit +
    "。" +
    (s.p.cut === "cut"
      ? "剖切位置 Y = " + fmtX(sliceLevel(r.job.range, s.p)) + " " + unit + "。"
      : "") +
    "轴测按图层错开的距离只用于表达。图面各自适配画框，不能据此量尺寸。" +
    (f.approx || f.lost || f.wire ? "部分对象简化、跳过或只显示轮廓。" : "")
  );
}
export async function load(f, ctx) {
  const s = ctx.session,
    k = ++readTicket;
  need(
    f && /\.3dm$/i.test(f.name) && f.size > 128 && f.size <= 32 * 1024 * 1024,
    "请选一份 32 MB 以内的 .3dm。大模型可在 Rhino 中选中主体后另存。",
  );
  ctx.notice("正在本机打开 3DM，首次使用需要加载模型工具…");
  const info = await readModel(f);
  if (!ctx.current(s) || k !== readTicket) return;
  const geometry = geometricData(info);
  drawingRange(geometry.groups);
  const hidden = geometry.groups.filter((g) => !g.shown).map((g) => g.id);
  s.hidden = hidden.length === geometry.groups.length ? [] : hidden;
  s.geometry = geometry;
  if (ctx.def.id === "shade") s.spots = [];
  s.file = true;
  s.origin = "imported";
  s.render = null;
  s.failed = null;
  s.noVisible = hidden.length === geometry.groups.length;
  ctx.update(true);
  ctx.focusTo("figure");
  ctx.notice("已在本机打开，读取到 " + info.count + " 个对象。");
}
export function options(s) {
  const geo = s.geometry;
  return `<div class="actions viewOptions">${button(
    "input3dm",
    "打开自己的 3DM",
    "primary full",
    "up",
  )}${button("showLayers", "选择要显示的图层", "outline full", "grid")}</div>
 <p class="hint">${
   s.file ? "本地 3DM · " + geo.count + " 个对象" : "示例 · 波形格栅廊架"
 }　·　<a class="linkLike" href="../model/index.html" target="_blank" rel="noopener">犀牛模型台 ↗</a></p>`;
}
export function layers(ctx) {
  const s = ctx.session,
    g = s.geometry.groups;
  const active = g.map((x) => !s.hidden.includes(x.id));
  ctx.modal(
    "select3dm",
    "选择图层",
    `<p class="hint">只影响本页出图，原始文件保持不变。重新显示所有层能找回刚才隐藏的部分。</p>
 <div class="actions">${
   button("allOn", "全部显示", "outline", "check") + button("allOff", "清空选择", "quiet", "close")
 }</div><div class="toggles">
 ${g
   .map(
     (v, i) =>
       `<label><input type="checkbox" data-layer="${i}" ${
         active[i] ? "checked" : ""
       }><i style="background:${v.color}"></i><span>${esc(v.name)}</span><small>${
         v.count
       } 件</small></label>`,
   )
   .join("")}</div><div class="dlgFoot">${
   button("close", "返回") + button("useLayers", "按这些图层出图", "primary", "check")
 }</div>`,
    "roomy",
  );
  ctx.setHandler((k) => {
    const controls = [...document.querySelectorAll("[data-layer]")];
    if (k === "allOn" || k === "allOff") controls.forEach((t) => (t.checked = k === "allOn"));
    if (k === "useLayers") {
      const v = g.filter((o, i) => controls[i]?.checked);
      need(v.length > 0, "请至少保留一个图层。");
      drawingRange(v);
      s.hidden = g.filter((o, i) => !controls[i]?.checked).map((o) => o.id);
      s.noVisible = false;
      ctx.close();
      ctx.change();
      ctx.update(true);
    }
  });
}
const boundary =
  "课堂方案投影，按当前可见图层独立缩放。曲面可能只保留轮廓，未计入的对象会提示。剖线来自三角网格，不能代替施工图或精确几何。";
const ready = (s) => JSON.stringify([s.p, s.hidden]);
let waitingForSun = null;
export function takeSunModel() {
  const pending = waitingForSun;
  waitingForSun = null;
  return pending;
}
const notBusy = (r) => need(r?.images, "三张图还在生成，请稍候。");
export const projections = {
  id: "views",
  section: "建筑表达",
  title: "把 3DM 变成一组分析图",
  short: "模型出图",
  settings: "视角与图层",
  symbol: "room",
  intro: "打开 Rhino 模型，选想展示的图层。轴测、顶视和立面可以一起放进展板，也能单独保存。",
  initial: () => ({
    p: { turn: 34, raise: 23, spread: 0, cut: "front", position: 50, palette: "layers" },
    hidden: [],
    geometry: geometricData(sampleGeometry()),
    file: false,
  }),
  panel: options,
  controls: (s) => [
    choose(
      "cut",
      "第三幅图",
      [
        ["front", "正立面"],
        ["end", "侧立面"],
        ["cut", "纵剖投影"],
      ],
      "正立面沿 +Y 方向看，侧立面从 +X 方向看。",
    ),
    ...(s.p.cut === "cut"
      ? [
          slider(
            "position",
            "剖切线位置",
            1,
            99,
            1,
            "%",
            "以可见范围为准，从 Y 最小的一侧起算。顶视图虚线标出位置。",
          ),
        ]
      : []),
    slider("spread", "轴测图层分解", 0, 100, 1, "%", "把不同图层竖向错开，顶视和立面仍保持原位。"),
    slider("turn", "轴测水平旋转", -155, 155, 1, "°"),
    slider("raise", "俯视角度", 9, 76, 1, "°"),
    choose("palette", "图面效果", themes),
  ],
  guide: [
    [
      "先拆解示例",
      "把「轴测图层分解」拖高一点。观察格栅、支撑和底座的相对位置。",
      "set-spread",
      "拆开看",
    ],
    [
      "再用自己的模型",
      "打开 .3dm，可以在「选择要显示的图层」里关掉多余内容。没有模型可继续用示例。",
      "action:input3dm",
      "选模型",
    ],
    [
      "看见内部",
      "把第三幅图换成纵剖投影，移动剖切位置。红色的线来自剖面和可用网格的交线。",
      "set-cut",
      "换视图",
    ],
    [
      "去排版",
      "点「把三张图放进展板」。补充标题、图名和方案说明，再导出 PDF。",
      "action:toPlate",
      "生成展板",
    ],
  ],
  tutorial: [
    "请用 .3dm，建议在 Rhino 中另存副本并保留渲染网格。块实例、复杂曲面或大场景可以先在原软件中选出主体，另存简化版。",
    "图层分解按各层可见几何的中间高度从下向上排序。",
    "模型在当前设备读取。出图页不改源文件。如需调整原有模型图层名或颜色，请打开「犀牛模型台」。",
    "选择纵剖投影时，可以保存剖线 DXF。按源模型数值输出二维 X、Z，导入时请选择原来的模型单位。轮廓线、点和无法取网格的对象不参与剖线。",
  ],
  boundary,
  refs: [
    [
      "https://developer.rhino3d.com/en/guides/opennurbs/reading-render-meshes/",
      "McNeel · 3DM 渲染网格",
    ],
    [
      "https://docs.mcneel.com/rhino/9/help/en-us/fileio/rhino_3dm_import_export.htm",
      "Rhino · 模型保存选项",
    ],
  ],
  quiz: [
    "拖动图层分解后，顶视图和立面会改变位置吗？",
    ["会一起变", "不会，仅轴测图拆开"],
    1,
    "分层轴测用来解释构件关系。另两幅图从模型原位投影。",
  ],
  calc(s) {
    const key = ready(s),
      job = modelInfo(s),
      geo = s.geometry,
      { p, groups, range, segments } = job,
      warnings = [];
    const images = s.render?.key === key ? s.render.images : null;
    const failed = s.failed?.key === key ? s.failed.msg : "";
    if (geo.lost || geo.approx || geo.wire)
      warnings.push(
        "原文件中 " +
          geo.lost +
          " 件未预览，" +
          geo.approx +
          " 件用外接框代替，" +
          geo.wire +
          " 件用边线代替。示意图和剖线可能不完整。",
      );
    if (s.noVisible) warnings.push("原来所有层都关闭了。本页暂时显示可读取的图层，可自行筛选。");
    if (p.cut === "cut" && !segments.length)
      warnings.push("此处没有剖到可用的网格。可移动剖切线或重新保存带渲染网格的模型。");
    const title = s.file ? "本地模型" : "廊架示例",
      hint = groups.length + " 个可见图层";
    const data = groups.map((g, i) => [
      "SECTION_" + String(i + 1).padStart(3, "0"),
      g.name,
      g.count,
      g.mesh.length / 9,
      g.lines.length / 6,
    ]);
    const raw = images
      ? compose(p, images)
      : `<div class="drawingWait" role="status">${esc(failed || "正在本机绘制三张图…")}${
          failed ? button("retryDraw", "重试", "outline", "undo") : ""
        }</div>`;
    return {
      title,
      hint,
      job,
      key,
      images,
      failed,
      pending: !images,
      warnings,
      viz: '<div id="viewDrop">' + raw + "</div>",
      actions: images
        ? button("toPlate", "把三张图放进展板", "primary", "grid") +
          button("artifact", "保存三张图", "outline", "down", 'data-i="0"') +
          button("sunModel", "看三时刻日影", "outline", "light") +
          button("showLayers", "筛选图层", "quiet", "gear")
        : "",
      metrics: [
        ["可见 X 范围", range.size[0], geo.unit],
        ["可见 Y 范围", range.size[1], geo.unit],
        ["可见高度", range.size[2], geo.unit],
        p.cut === "cut" ? ["剖线段", segments.length, "条"] : ["原模型对象", geo.count, "件"],
      ],
      insight:
        p.cut === "cut"
          ? "顶视图虚线表示 Y = " +
            fmtX(sliceLevel(range, p)) +
            " " +
            geo.unit +
            "。下方红线表示保留部分与剖切平面的交线。"
          : "同一份几何从三个方向观察。转动轴测时，只会改变第一张图。电脑上可以把 3DM 直接拖到主图。",
      steps: [
        [
          "决定显示哪些层",
          "共 " + geo.groups.length + " 个有内容的图层，当前显示 " + groups.length + " 个。",
          "范围取当前可见预览的坐标极值。",
        ],
        ["从正交方向投影", viewNames(p).join(" / "), "各视图单独缩放，深度缓冲用于隐藏后方的面。"],
        [
          "剖面说明",
          p.cut === "cut"
            ? "每条红线连接三角形中与剖切平面相交的两点。"
            : "选择纵剖投影可获取网格截线。",
          "真实曲面与网格有离散误差。剖线导入后请按原模型复核。",
        ],
      ],
      tables: [
        {
          name: "当前图层",
          head: ["剖线图层", "名称", "原对象数", "三角面数", "预览边段数"],
          rows: data,
        },
      ],
    };
  },
  leave(s) {
    cancelJob();
    readTicket++;
  },
  mounted(ctx) {
    const s = ctx.session,
      r = ctx.result,
      pane = $("viewDrop");
    pane.ondragover = (e) => {
      e.preventDefault();
      pane.classList.add("dropFile");
    };
    pane.ondragleave = () => pane.classList.remove("dropFile");
    pane.ondrop = (e) => {
      e.preventDefault();
      pane.classList.remove("dropFile");
      load(e.dataTransfer.files[0], ctx).catch((e) => ctx.notice(e.message, true));
    };
    cancelJob();
    if (r.images || r.failed) return;
    const token = setTimeout(async () => {
      try {
        const images = await draw(r.job);
        if (
          !images ||
          !ctx.current(s) ||
          ready(s) !== r.key ||
          s.geometry.groups.indexOf(r.job.groups[0]) < 0
        )
          return;
        s.render = { key: r.key, images };
        s.failed = null;
      } catch (e) {
        if (!ctx.current(s) || ready(s) !== r.key) return;
        s.failed = { key: r.key, msg: e.message };
      }
      ctx.update();
    }, 80);
    stopped = () => clearTimeout(token);
  },
  files(s, r) {
    if (!r.images) return [];
    const unit = s.geometry.unit;
    return [
      [
        "三视图 · ZIP",
        "三张独立 PNG、图层表和视图说明。" + (r.job.segments.length ? "另附二维剖线 DXF。" : ""),
        async (ctx) => {
          ctx.notice("正在提高出图分辨率…");
          const pictures = await draw(r.job, true);
          const captions = viewNames(r.job.p),
            out = {};
          for (const [i, im] of pictures.entries())
            out["0" + (i + 1) + "-" + captions[i] + ".png"] = bytes(im.src.split(",")[1]);
          out["图面说明.txt"] =
            modelIntro(s, r) +
            "\r\n" +
            boundary +
            "\r\nDXF 的单位请选择 " +
            unit +
            "，纵剖投影以原始 X 作为水平轴，Z 作为竖轴。\r\n" +
            r.tables[0].rows.map((v) => v[0] + " · " + v[1]).join("\r\n");
          if (r.job.segments.length)
            out["section-" + unit + ".dxf"] = sectionDxf(r.job, r.job.segments);
          save("模型分析图.zip", await zipFiles(out), "application/zip");
        },
      ],
      ...(r.job.segments.length
        ? [
            [
              "剖面交线 · DXF",
              "只有可用网格的截线，导入单位选 " + unit + "。",
              () =>
                save(
                  "section-" + unit + ".dxf",
                  sectionDxf(r.job, r.job.segments),
                  "application/dxf",
                ),
            ],
          ]
        : []),
    ];
  },
  action(k, b, ctx) {
    if (k === "input3dm") return ctx.chooseFile(".3dm", (f) => load(f, ctx));
    if (k === "retryDraw") {
      ctx.session.failed = null;
      ctx.update();
      return;
    }
    if (k === "showLayers") return layers(ctx);
    if (k === "sunModel") {
      const s = ctx.session;
      need(
        ctx.result.job.groups.some((g) => g.mesh.length),
        "日影需要带网格的实体，先在图层里选中相应内容。",
      );
      waitingForSun = {
        geometry: s.geometry,
        spots: [],
        hidden: s.hidden.slice(),
        file: s.file,
        noVisible: s.noVisible,
        origin: s.origin,
        render: null,
        failed: null,
      };
      goToTopic("space/shade");
      return;
    }
    if (k === "toPlate") {
      notBusy(ctx.result);
      const s = ctx.session,
        r = ctx.result;
      useModelViews(r.images, {
        title: s.file ? "建筑方案 · 模型分析" : "廊下 · 空间构成",
        author: "建筑设计  /  模型分析",
        labels: viewNames(s.p),
        note: modelIntro(s, r),
      });
      goToTopic("space/board");
    }
  },
};
