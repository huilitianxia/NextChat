import { goToTopic } from "../engine/host.js";
import { $, button, choose, slider, field, need, fmt, esc, save } from "./base.js";
import { raster, zipFiles, csv } from "./office.js";
import { useModelViews } from "./board.js";
import { sampleGeometry, geometricData, drawingRange } from "./ortho-data.js";
import { takeSunModel, options, load, layers, draw, cancelJob } from "./views.js";
import {
  clockLabel,
  dates,
  slots,
  solar,
  frameKey,
  unitLength as unitLengthKnown,
} from "./sun-math.js";
import { chooseSpots, probeTimes, probeOutput, probeSummary } from "./sun-probes.js";
import { solarSheet, units } from "./sun-drawing.js";

let cancelTimeout = 0,
  generation = 0;
function cancel() {
  generation++;
  clearTimeout(cancelTimeout);
  cancelJob();
}
function summary(r) {
  const three = r.comparison.map(
    (q) =>
      q.time + " " + (q.area === null ? q.reason : fmt(units(q, r.unit).area, 4) + " " + r.m.square),
  );
  const p = r.job.p;
  return `${r.pos.date}，UTC+8。北纬 ${p.lat}°，东经 ${p.lon}°，真北从模型 +Y 顺时针偏转 ${
    p.north
  }°。水平基准面 Z = ${fmt(r.job.z, 6)} ${r.unit}。三时刻投影面积约为 ${three.join(
    "、",
  )}。按可见网格估算，包含建筑投影，仅供课堂比选。${probeSummary(r.display?.series)}`;
}
function boardNote(r) {
  const { p, z } = r.job;
  const area = r.comparison.map((q) => (q.active ? fmt(units(q, r.unit).area, 4) : "—")).join("、");
  const main = `${r.pos.date}，UTC+8。模型 +Y 顺时针 ${fmt(p.north)}° 为真北，Z = ${fmt(z, 5)} ${
    r.unit
  }。三图阴影面积依次约为 ${area} ${r.m.square}。`;
  const series = r.display?.series;
  const limit = "包含建筑投影，仅供课堂比选。";
  if (series?.length) {
    const n = series[0].filter((q) => q !== -1).length;
    const hits = series.map((t) => t.filter((q) => q === 1).length);
    const extra = `08 至 16 时每半小时取样，${n} 次有效，A、B 遮挡各 ${hits.join("、")} 次。`;
    if (n && (main + extra + limit).length <= 150) return main + extra + limit;
  }
  return main + limit;
}
async function sheets(r, board = false) {
  const images = [];
  for (const scene of r.comparison) {
    const markup = solarSheet(scene, r.job.p, r.unit);
    const img = await raster(markup, board ? 1.88 : 2.48);
    images.push({
      w: Math.round(img.w * (board ? 1.88 : 2.48)),
      h: Math.round(img.h * (board ? 1.88 : 2.48)),
      data: img.data,
    });
  }
  return images;
}
async function boardImage(img) {
  const src = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(Error("图像未能放入展板，请重试。"));
    reader.readAsDataURL(new Blob([img.data], { type: "image/png" }));
  });
  return { w: img.w, h: img.h, src };
}
function display(a, k = 4) {
  return a == null ? "—" : fmt(a, k);
}
function strip(s, r) {
  return `<div class="shadowTime" role="group" aria-label="三个参照时刻">${r.comparison
    .map(
      (f) =>
        `<button data-act="timeSlot" data-h="${f.hour}" aria-pressed="${s.p.hour === f.hour}">
   <b>${f.time}</b><small>${
     f.active
       ? display(units(f, r.unit).area) + " " + r.m.square
       : f.altitude <= 0
       ? "无直射"
       : "太阳过低"
   }</small>
   </button>`,
    )
    .join("")}</div>`;
}
function plan(s) {
  const p = { ...s.p };
  const groups = s.geometry.groups.filter((g) => !s.hidden.includes(g.id) && g.mesh.length);
  need(groups.length, "日影需要可见实体网格。请选择相应图层，或在 Rhino 保存时保留渲染网格。");
  const meshes = groups.map((g) => g.mesh);
  const range = drawingRange(meshes.map((mesh) => ({ mesh, lines: [], points: [] })));
  need(range.size[2] > range.span * 1e-9, "当前可见图层没有高度。请启用屋顶或构件等立体图层。");
  const z = range.lo[2] + (range.size[2] * p.plane) / 100;
  const frames = [...new Set([...slots, p.hour])].map((h) => solar(p, h));
  return {
    p,
    meshes,
    range,
    z,
    frames,
    fixedFrames: slots.length,
    spots: s.spots || [],
    times: s.spots?.length ? probeTimes(p) : [],
  };
}
function mapRow(v, unit) {
  const m = units(v, unit);
  return [
    v.time,
    v.altitude,
    v.azimuth ?? "—",
    m.length ?? "—",
    m.area ?? "—",
    v.reason || "投影并集",
  ];
}
const boundary =
  "课堂日影估算，平面投影包含建筑占地，重叠部分只计一次。未考虑地形、天气、透明度、折射和未建模遮挡，不能据此判定日照合规。";
export const shade = {
  id: "shade",
  section: "场地与光影",
  title: "一张模型，看三时刻日影",
  short: "日影对照",
  symbol: "light",
  settings: "场地、真北和时刻",
  intro:
    "先点 09:00、12:00 和 15:00 看日影移动。打开自己的 3DM 后，检查场地经纬度和真北，再把三张图排成展板。",
  initial: () => ({
    p: { day: "winter", hour: 9, lat: 30, lon: 120, north: 0, plane: 0 },
    geometry: geometricData(sampleGeometry()),
    hidden: [0, 4],
    spots: [],
    file: false,
  }),
  panel: (s) =>
    options(s) +
    (!s.file && s.hidden.includes(0)
      ? '<p class="hint">示例已隐去石材台基，便于观察格栅。可在图层中打开。</p>'
      : ""),
  controls: () => [
    choose(
      "day",
      "日期（平年示例）",
      dates.map(([k, v]) => [k, v]),
      "用四个代表日观察季节差异。",
    ),
    slider(
      "hour",
      "北京时间",
      6,
      19,
      0.25,
      "时",
      "每格 15 分钟。9.5 表示 09:30，三时刻对照固定为 9、12、15 时。",
    ),
    slider("north", "模型真北方向", 0, 359, 1, "°", "从模型 +Y 顺时针量。真北沿 +X 时填 90°。"),
    field("lat", "北纬", 0, 60, "°", "用课堂题目的场地坐标，初始值为示例。"),
    field("lon", "东经", 70, 150, "°", "全程采用 UTC+8 钟表时间，不需要定位。"),
    slider(
      "plane",
      "基准面上移",
      0,
      95,
      1,
      "%",
      "按可见实体高度，从最低点上移。可在图层里关掉地形与底座。",
    ),
  ],
  guide: [
    [
      "先比较两个时间",
      "从 09:00 切换到 15:00，看看哪边的地面被遮住。点「放大读图」细看。",
      "figure",
      "看移动",
    ],
    [
      "让模型对准场地",
      "确认场地经纬度。若真北指向图面右侧，把「模型真北方向」设为 90°。",
      "set-north",
      "设真北",
    ],
    [
      "把结果带走",
      "三个固定时刻共用图面范围，适合比较。可保存成 PNG 和表格，或放进 A2 展板。",
      "action:sunBoard",
      "排一页",
    ],
  ],
  tutorial: [
    "没有 3DM 时直接看示例。在「模型出图」点「看三时刻日影」，本页会沿用那一份模型和选中的图层。几何按实际位置计算，忽略轴测分解的错层。",
    "真北以模型的 +Y 为起点，顺时针为正。太阳方位角本身从真北量起，右上角的太阳轨迹已跟着北向旋转。太阳接近天顶时方位不稳定。",
    "深色为平行光线投到基准面形成的阴影，薄绿色为模型俯视范围。立柱、格栅等空隙由可见三角网格决定。框线与点不单独投影。",
    "点「比较两个位置」，把 A、B 放到你关心的地方。每半小时按当时的太阳方向判断是否被可见实体遮住。采样点只代表这个位置和这个时刻。",
    "如果整张图都是阴影，先关掉整块地形或底板，检查是否开着屋面，再看是否弄错场地和北向。高度低于 4° 暂停投影。晴天几何演示不包含周边未建模的物体。",
  ],
  refs: [["https://gml.noaa.gov/grad/solcalc/solareqns.PDF", "NOAA · 太阳位置的近似计算"]],
  boundary,
  quiz: [
    "同一根竖直立柱，太阳高度角增大时，柱顶在水平面上的位移会怎样？",
    ["变短", "变长", "与高度角无关"],
    0,
    "高度固定时，水平投影位移等于高度除以太阳高度角的正切。",
  ],
  calc(s) {
    const pending = takeSunModel();
    if (pending) Object.assign(s, pending);
    const job = plan(s),
      key = frameKey(s),
      unit = s.geometry.unit;
    const frames = s.render?.key === key ? s.render.frames : null;
    const pos = job.frames.find((f) => f.hour === s.p.hour);
    const result = frames?.find((f) => f.hour === s.p.hour);
    const comparison = slots.map((h) => frames?.find((f) => f.hour === h)).filter(Boolean);
    const m = units(result, unit);
    const probes = probeOutput(result, unit, s.spots);
    const failed = s.failed?.key === key ? s.failed.msg : null;
    const warnings = [];
    if (!pos.active) warnings.push(pos.reason + "。切到白天，或检查经纬度和时区。");
    if (s.geometry.lost || s.geometry.approx || s.geometry.wire)
      warnings.push("部分对象简化或仅有边线。阴影只使用可读网格，复杂曲面和块请在 Rhino 中核对。");
    if (s.noVisible) warnings.push("原图所有层均已关闭，为便于查看先展示可读的层。");
    if (!unitLengthKnown(unit)) warnings.push("原模型单位未识别，面积按模型单位的平方显示。");
    if (result?.active && !(m.area > 0))
      warnings.push("未得到有效阴影区域，请检查模型层、网格尺寸和基准面。");
    const d = job.range.hi[2] - job.z;
    const r = {
      title: (s.file ? "本机模型" : "廊架示例") + " · " + pos.time,
      hint: job.meshes.length + " 个实体图层",
      key,
      job,
      unit,
      m,
      pos,
      comparison,
      display: result,
      pending: !result,
      failed,
      warnings,
      metrics: [
        ["太阳高度", pos.altitude, "°"],
        ["太阳方位角", pos.azimuth, "°"],
        ["最高点位移", m.length, m.linear],
        ["投影面积约", m.area, m.square],
      ],
      insight:
        pos.azimuth === null && pos.active
          ? "太阳几乎在天顶，方位不确定，阴影接近垂直投影。"
          : pos.active
          ? "太阳从真北顺时针约 " +
            display(pos.azimuth) +
            "° 的方向照来。阴影在相反方向。移动时刻或改变北向，读数会跟着更新。"
          : pos.reason + "，图中只保留模型的俯视位置。",
      steps: [
        [
          "找到直射方向",
          pos.date + "，北京时间 " + pos.time + "。北纬 " + s.p.lat + "°，东经 " + s.p.lon + "°。",
          "按平年和 UTC+8，利用时差与经度估算当地太阳时，再求高度角和方位角。",
        ],
        [
          "估计最高点位移",
          "可见最高点到基准面的距离 " + fmt(d * m.factor, 6) + " " + m.linear + "。",
          "位移 = 高度差 ÷ tan(太阳高度角)。方向与太阳在模型平面上的方向相反。",
        ],
        [
          "合并阴影",
          "在水平面上统计被可见三角网投影覆盖的网格单元。",
          "超出基准面的部分做平行投影，重叠部分只计一次。薄构件会受像素分辨率影响，包含建筑自身的投影。",
        ],
      ],
      tables: [
        {
          name: "日影对照",
          head: [
            "北京时间",
            "高度角 °",
            "方位角 °",
            "顶点位移 " + m.linear,
            "投影面积约 " + m.square,
            "备注",
          ],
          rows: (frames || []).map((v) => mapRow(v, unit)),
        },
        {
          name: "可见实体图层",
          head: ["图层", "三角面数"],
          rows: s.geometry.groups
            .filter((g) => !s.hidden.includes(g.id) && g.mesh.length)
            .map((g) => [g.name, g.mesh.length / 9]),
        },
      ],
    };
    if (probes) {
      r.tables.push(...probes.tables);
      r.insight += " " + probes.summary;
      r.after = probes.view;
    }
    r.viz = `<div id="sunPlan">${
      result
        ? solarSheet(result, s.p, unit) + strip(s, r)
        : `<div class="drawingWait" role="status">${esc(failed || "正在按可见图层计算日影…")}${
            failed ? button("retrySun", "重试", "outline", "undo") : ""
          }</div>`
    }</div>`;
    r.actions = result
      ? button("sunBoard", "把日影放进展板", "primary", "grid") +
        button("artifact", "下载三时刻", "outline", "down", 'data-i="0"') +
        button("sunPoints", s.spots?.length ? "调整两个位置" : "比较两个位置", "outline", "feature")
      : "";
    return r;
  },
  leave() {
    cancel();
  },
  mounted(ctx) {
    cancel();
    const r = ctx.result,
      s = ctx.session,
      id = generation;
    const host = $("sunPlan");
    host.ondragover = (e) => {
      e.preventDefault();
      host.classList.add("dropFile");
    };
    host.ondragleave = () => host.classList.remove("dropFile");
    host.ondrop = (e) => {
      e.preventDefault();
      host.classList.remove("dropFile");
      load(e.dataTransfer.files[0], ctx).catch((error) => ctx.notice(error.message, true));
    };
    if (!r.pending || r.failed) return;
    const active = () => generation === id && ctx.current(s) && frameKey(s) === r.key;
    cancelTimeout = setTimeout(async () => {
      try {
        const frames = await draw(r.job, false, true);
        if (!frames || !active()) return;
        s.render = { key: r.key, frames: frames.map((a) => ({ ...a, plane: r.job.z })) };
        s.failed = null;
      } catch (e) {
        if (!active()) return;
        s.failed = { key: r.key, msg: e.message };
      }
      ctx.update();
    }, 75);
  },
  files: (s, r) =>
    !r.pending
      ? [
          [
            "三时刻日影 · ZIP",
            "带比例尺的三张 PNG，附时刻、面积和图层。有测点时也会导出遮挡表。",
            async (ctx) => {
              ctx.notice("正在制作三张同一比例的日影图…");
              const items = await sheets(r);
              const files = Object.fromEntries(
                items.map((img, i) => [
                  "日影-" + clockLabel(slots[i]).replace(":", "") + ".png",
                  img.data,
                ]),
              );
              const t = r.tables[0];
              files["日影对照.csv"] = "\uFEFF" + csv([t.head, ...t.rows.slice(0, 3)]);
              for (const table of r.tables.slice(1))
                files[table.name + ".csv"] = "\uFEFF" + csv([table.head, ...table.rows]);
              files["场地说明.txt"] = "\uFEFF" + summary(r) + "\r\n" + boundary;
              save("三时刻日影.zip", await zipFiles(files), "application/zip");
            },
          ],
        ]
      : [],
  async action(k, b, ctx) {
    const r = ctx.result,
      s = ctx.session;
    if (k === "input3dm") return ctx.chooseFile(".3dm", (f) => load(f, ctx));
    if (k === "showLayers") return layers(ctx);
    if (k === "sunPoints") return chooseSpots(ctx);
    if (k === "retrySun") {
      s.failed = null;
      ctx.update();
      return;
    }
    if (k === "timeSlot") {
      s.p.hour = +b.dataset.h;
      ctx.change();
      ctx.update(true);
      if (b.closest(".probeReport")) ctx.focusTo("figure");
      return;
    }
    if (k === "sunBoard") {
      need(r && !r.pending, "请等待日影图绘制完毕。");
      ctx.notice("正在把三幅日影放入展板…");
      const images = await Promise.all((await sheets(r, true)).map(boardImage));
      if (
        !ctx.current(s) ||
        frameKey(s) !== r.key ||
        r.job.meshes.some((m) => !s.geometry.groups.some((g) => g.mesh === m))
      )
        return;
      useModelViews(
        images,
        {
          title: s.file ? "建筑方案 · 三时刻日影" : "廊下 · 一日光影",
          author: "建筑设计  /  场地分析",
          labels: r.comparison.map(
            (f) => f.time + "  " + (f.active ? "高度角 " + display(f.altitude) + "°" : "无有效投影"),
          ),
          note: boardNote(r),
        },
        "shade",
      );
      goToTopic("space/board");
    }
  },
};
