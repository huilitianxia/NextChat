import { goToTopic } from "../engine/host.js";
import { button, slider, choose, save, fmt, span } from "./base.js";
import { chart, clay, tint } from "./charts.js";
import { planRoom, roomView } from "./classroom.js";
import { playRoom, stopRoom, clip, renderRoom, wav } from "./room-audio.js";
import { downloadModel } from "./room-file.js";
import { shade } from "./shade.js";
import { projections } from "./views.js";
import { board, useClassroom } from "./board.js";
const areas = (p, plan) => {
  const { L, W, H } = plan,
    d = p.cover / 100;
  return [
    ["地面", L * W, p.floor, p.floor],
    ["墙面", 2 * (L + W) * H, p.wall, p.wall],
    ["未处理顶棚", L * W * (1 - d), p.bare, p.bare],
    ["拟改造顶棚", L * W * d, p.bare, p.pad],
  ];
};
export function acoustics(p) {
  const plan = planRoom(p),
    { L, W, H, source, listener } = plan;
  const surfaces = areas(p, plan),
    V = L * W * H,
    beforeA = surfaces.reduce((s, v) => s + v[1] * v[2], 0),
    afterA = surfaces.reduce((s, v) => s + v[1] * v[3], 0);
  const before = (0.161 * V) / beforeA,
    after = (0.161 * V) / afterA;
  const ray = (a) => Math.hypot(...a.map((v, i) => v - listener[i]));
  const direct = ray(source);
  const bounces = ["前墙", "后墙", "侧墙一", "侧墙二", "地面", "顶面"]
    .map((label, i) => {
      const dir = Math.floor(i / 2),
        v = source.slice(),
        edge = i % 2 ? [L, W, H][dir] : 0;
      v[dir] = 2 * edge - source[dir];
      const r = ray(v),
        a = i < 4 ? p.wall : i === 4 ? p.floor : p.bare,
        b = i < 5 ? a : a + ((p.pad - a) * p.cover) / 100;
      return { label, r, a, b, ms: ((r - direct) / 343) * 1000 };
    })
    .sort((a, b) => a.r - b.r);
  return { plan, surfaces, V, beforeA, afterA, before, after, direct, bounces };
}
const listen = (mode, name, style = "outline", symbol = "sound") =>
  button("listen", name, style, symbol, 'data-mode="' + mode + '"');
const sound = {
  id: "sound",
  title: "教室里的混响",
  short: "教室声学",
  section: "建筑物理 · 声学",
  settings: "空间和吸声条件",
  symbol: "room",
  intro: "先听同一次击掌在两间教室里的尾音，再调顶棚吸声板。平面尺寸、听音点和分层模型一起变化。",
  initial: () => ({
    p: {
      len: 10,
      wid: 7.2,
      high: 3.6,
      cover: 65,
      seat: 69,
      sample: "clap",
      floor: 0.08,
      wall: 0.07,
      bare: 0.05,
      pad: 0.78,
    },
    audio: null,
  }),
  controls: () => [
    slider("cover", "顶棚覆盖率", 0, 100, 1, "%", "绿色是新增吸声板。试试 0% 和 80%。"),
    slider("seat", "听音位置", 28, 90, 1, "%", "从讲台一端向后量，占房间长度的比例。"),
    slider("len", "进深", 5, 24, 0.1, "m"),
    slider("wid", "开间", 4, 16, 0.1, "m"),
    slider("high", "净高", 2.7, 9, 0.1, "m"),
    choose(
      "sample",
      "试听用的原声",
      [
        ["clap", "一次击掌"],
        ["keys", "四个音符"],
      ],
      "可换成自己的短音频。选另一种原声即恢复示例音。",
    ),
    slider(
      "pad",
      "吸声板系数",
      0.01,
      0.99,
      0.01,
      "",
      "以下为 500 Hz 假设值。手头有课程材料表时，可以逐项替换。",
    ),
    slider("floor", "地面系数", 0.01, 0.99, 0.01),
    slider("wall", "墙面系数", 0.01, 0.99, 0.01),
    slider("bare", "原顶棚系数", 0.01, 0.99, 0.01),
  ],
  guide: [
    [
      "先听改造前后",
      "把音量调低。点试听，先听原教室，停顿后是加了吸声板的效果。",
      "action:pair",
      "试听对比",
    ],
    [
      "自己做方案",
      "拖动顶棚覆盖率，听尾音能短多少。再移到后排，观察直达声时间。",
      "set-cover",
      "调覆盖率",
    ],
    [
      "带去 Rhino",
      "保存结果里有教室 3DM、两段对比音频和分析图。打开模型后先隐藏顶棚。",
      "export",
      "保存",
    ],
  ],
  refs: [
    [
      "https://www.montana.edu/rmaher/eele417_fl14/reverberation_time.pdf",
      "蒙大拿州立大学 · 混响时间",
    ],
    ["https://digitalcommons.unl.edu/archengfacpub/56/", "内布拉斯加大学 · 房间脉冲响应"],
    ["https://developer.rhino3d.com/guides/opennurbs/what-is-opennurbs/", "McNeel · 3DM 数据交换"],
  ],
  boundary:
    "课程演示取 500 Hz 的假设系数，忽略家具、人员、空气吸收和门窗差异。试听是合成示意，不能作为工程预测或验收结果。",
  tutorial: [
    "原教室和改造后只有吸声板覆盖区域的材料系数不同。尺寸按室内净尺寸输入。墙上窗格和课桌只画出空间关系，不另计吸声。",
    "试听包含直达声、六次一阶镜像反射和按估计混响时间衰减的合成尾音。最高保留约 6 秒尾音。音频只用于听差别。",
    "下载的 3DM 使用毫米。03_Ceiling 是顶棚，04_Treatment 是贴近顶棚的吸声板，07 和 08 是音源与听音点。请在「模型出图」打开，生成不同角度的图。修改教室参数请回到此页。",
  ],
  quiz: [
    "把听音点从前排移到后排，哪个量会在这个模型中改变？",
    ["房间体积", "直达声到达时间", "Sabine 混响时间"],
    1,
    "直达声路径随位置改变，Sabine 估算只用体积与等效吸声面积。",
  ],
  changed(k, ctx) {
    stopRoom();
    if (k === "sample") ctx.session.audio = null;
  },
  leave: stopRoom,
  mounted(ctx) {
    useClassroom(ctx.result.scene);
  },
  calc(s) {
    const p = s.p,
      scene = acoustics(p),
      { plan, surfaces, V, beforeA, afterA, before, after, direct, bounces } = scene;
    const fraction = ((after - before) * 100) / before,
      decay = (r) => span(0, r, 61).map((v) => [v, (-60 * v) / r]);
    const warnings = [];
    if (Math.max(before, after) > 6) warnings.push("混响估值超过 6 秒，试听尾声会截短。");
    if (afterA / (2 * (p.len * p.wid + (p.len + p.wid) * p.high)) > 0.35)
      warnings.push("平均吸声较强，Sabine 的低平均吸声假设偏弱，宜与课堂给出的其他模型对照。");
    const viz = roomView(plan);
    return {
      title: "讲台到听音点",
      hint: "500 Hz · 假设材料",
      scene,
      viz,
      actions:
        listen("both", "前后对比", "primary", "play") +
        listen("before", "改造前") +
        listen("after", "改造后") +
        button("stopRoom", "停止", "quiet", "stop") +
        '<small id="listening" class="audioStatus" role="status">请先调低音量 · ' +
        (s.audio ? "自己的音频，仅在本页使用" : p.sample === "clap" ? "模拟击掌" : "模拟音符") +
        "</small>",
      tail:
        '<div class="actions">' +
        button(
          "ownSound",
          s.audio ? "移除自选音频" : "换个声音",
          "outline",
          s.audio ? "close" : "up",
        ) +
        listen("dry", "听原声", "quiet") +
        '</div><p class="hint">可以选 6 MB 以内的音频，取开头最多 4 秒。请使用自己有权使用的素材。</p>',
      metrics: [
        ["原混响时间", before, "s"],
        ["改造后", after, "s"],
        ["吸声板面积", (p.len * p.wid * p.cover) / 100, "m²"],
        ["直达声时间", (direct / 343) * 1000, "ms"],
      ],
      insight:
        (Math.abs(fraction) < 0.001
          ? "两种方案的混响时间相同。"
          : "预计尾音" + (fraction < 0 ? "缩短 " : "延长 ") + fmt(Math.abs(fraction), 3) + "%。") +
        "换座位会改变你听到的直达声与早期反射，房间整体的混响估值保持不变。",
      warnings,
      after: `<section class="panel appendPlot"><div class="panelTitle"><b>声压级衰减示意</b><span>各自到 −60 dB</span></div>${chart(
        "理想衰减线",
        [
          { name: "改造前", p: decay(before), c: clay },
          { name: "改造后", p: decay(after), c: tint, dash: true },
        ],
        { x: "时间（s）", y: "相对声压级（dB）", h: 245 },
      )}<div class="actions">${button(
        "artifact",
        "下载教室 3DM",
        "primary",
        "down",
        'data-i="0"',
      )}${button("artifact", "保存对比音频", "outline", "sound", 'data-i="1"')}${button(
        "toBoard",
        "生成一页展板",
        "outline",
        "grid",
      )}<a class="linkLike" href="../model/index.html" target="_blank" rel="noopener">犀牛模型台 ↗</a></div><p class="hint">在 Rhino 的图层面板里关掉 03_Ceiling。想看室内，再隐藏 04_Treatment。讲台、座椅和两处测点都能单独选中。</p></section>`,
      steps: [
        [
          "算教室体积",
          "V = " + p.len + " × " + p.wid + " × " + p.high + " = " + fmt(V, 6) + " m³",
          "按房间内表面围合的长方体计算。",
        ],
        [
          "把各表面折成等效吸声面积",
          "A = Σ Sᵢ αᵢ，从 " + fmt(beforeA) + " 变为 " + fmt(afterA) + " m²",
          "覆盖区域的新材料替换原有系数，避免同一块顶棚重复计算。",
        ],
        [
          "代入 Sabine 公式",
          "T₆₀ = 0.161 V / A ≈ " + fmt(after) + " s",
          "采用米和秒，近似扩散声场。吸声材料集中在一面时，实际衰减可能与该估计有偏差。",
        ],
        [
          "对照反射路径",
          "直达声距离 " + fmt(direct) + " m，声速假设 343 m/s",
          "把音源对墙面作镜像，镜像到听音点的距离等于一次反射路径长度。",
        ],
      ],
      tables: [
        {
          name: "吸声面积",
          head: ["部位", "面积 (m²)", "原系数", "新系数", "原吸声 (m²)", "新吸声 (m²)"],
          rows: surfaces.map((r) => [...r, r[1] * r[2], r[1] * r[3]]),
        },
        {
          name: "一次反射",
          head: ["反射面", "路径长 (m)", "比直达声晚 (ms)"],
          rows: bounces.map((v) => [v.label, v.r, v.ms]),
        },
        {
          name: "模型坐标",
          head: ["对象", "X (m)", "Y (m)", "Z (m)"],
          rows: [
            ["音源", ...plan.source],
            ["听音点", ...plan.listener],
          ],
        },
      ],
    };
  },
  files: (s, r) => [
    [
      "Rhino 教室 · 3DM",
      "分层实体，毫米单位，按当前参数新建。打开后隐藏 03_Ceiling 查看室内。",
      (ctx) => downloadModel(r.scene.plan, ctx),
    ],
    [
      "前后试听 · WAV",
      "同一段声音，先原方案后新方案，中间有停顿。",
      async () =>
        save("教室混响-前后对比.wav", wav(await renderRoom(r.scene, s, "both")), "audio/wav"),
    ],
  ],
  async action(k, b, ctx) {
    const s = ctx.session;
    if (k === "listen" || k === "pair") return playRoom(k === "pair" ? "both" : b.dataset.mode, ctx);
    if (k === "stopRoom") {
      stopRoom();
      const e = document.getElementById("listening");
      if (e) e.textContent = "已停止试听";
      return;
    }
    if (k === "toBoard") {
      useClassroom(ctx.result.scene, true);
      goToTopic("space/board");
      return;
    }
    if (k === "ownSound") {
      stopRoom();
      if (s.audio) {
        s.audio = null;
        ctx.update(true);
        return;
      }
      return ctx.chooseFile("audio/wav,audio/mpeg,audio/mp4,.wav,.mp3,.m4a", async (f) => {
        const v = await clip(f);
        if (!ctx.current(s)) return;
        s.audio = v;
        ctx.change();
        ctx.update(true);
        ctx.notice("已换成选定的声音。回到图下对比试听。");
      });
    }
  },
};
useClassroom(acoustics(sound.initial().p));
export const space = [sound, projections, shade, board];
