import { $, button, choose, fmt, esc, need, neat, save, safeFilename } from "./base.js";
import { boardArt, boardPdf, media } from "./board-art.js";
let shared = null,
  queued = null;
export function useModelViews(images, text, kind = "model") {
  queued = { kind, images: images.slice(), text: { ...text, labels: [...text.labels] } };
}
function selectContent(s, kind) {
  if (s.active !== kind) {
    if (s.active !== "room") s.stash[s.active] = { text: s.text, images: s.images };
    if (kind !== "room" && s.stash[kind]) Object.assign(s, s.stash[kind]);
  }
  s.p.content = s.active = kind;
  s.origin = kind === "room" ? "adjusted" : s.images.some(Boolean) ? "imported" : "entered";
}
export function useClassroom(scene, direct = false) {
  const { plan, before, after, beforeA, afterA, V } = scene;
  shared = {
    plan,
    text: {
      title: "光与声之间 · 教室改造",
      author: "课堂方案  /  声学练习",
      labels: ["轴测与声线示意", "课桌与测点平面示意", "教室纵向投影"],
      note:
        "房间净尺寸 " +
        plan.L +
        " × " +
        plan.W +
        " × " +
        plan.H +
        " m，体积 " +
        fmt(V, 6) +
        " m³。顶棚局部增加吸声材料，等效吸声面积由 " +
        fmt(beforeA) +
        " m² 变为 " +
        fmt(afterA) +
        " m²。按 Sabine 公式估计，混响时间由 " +
        fmt(before) +
        " s 变为 " +
        fmt(after) +
        " s。此处忽略人员与家具吸声。",
    },
  };
  if (direct) queued = { kind: "room" };
}
const starter = () => ({
  title: "我的建筑方案",
  author: "",
  labels: ["空间效果", "平面设计", "剖面与分析"],
  note: "",
});
async function loadPicture(f) {
  need(
    f.size > 0 &&
      f.size <= 14 * 1024 * 1024 &&
      ["image/jpeg", "image/png", "image/webp"].includes(f.type),
    "请选择 14 MB 以内的 JPG、PNG 或 WebP。",
  );
  const u = URL.createObjectURL(f),
    img = new Image();
  try {
    img.src = u;
    await img.decode();
    const a = img.naturalWidth,
      b = img.naturalHeight;
    need(
      a * b <= 40000000 && Math.min(a, b) > 30,
      "图片尺寸过大或过小。请先将原图长边缩至 3,000 像素左右。",
    );
    const k = Math.min(1, 3000 / Math.max(a, b));
    const c = document.createElement("canvas"),
      w = (c.width = Math.round(k * a)),
      h = (c.height = Math.round(k * b)),
      g = c.getContext("2d");
    need(g, "内存不足，请换小一点的图片。");
    g.fillStyle = "#fff";
    g.fillRect(0, 0, w, h);
    g.drawImage(img, 0, 0, w, h);
    const src = c.toDataURL("image/jpeg", 0.94);
    c.width = c.height = 0;
    need(src.startsWith("data:image/jpeg;base64,"), "图片读取失败，请换较小的文件。");
    return { w, h, src };
  } finally {
    URL.revokeObjectURL(u);
  }
}
function inputs(text) {
  const f = (i, key, a, limit, ph) =>
    `<label class="stack">${a}<input id="board${i}" type="text" maxlength="${limit}" value="${esc(
      key,
    )}" placeholder="${ph}"></label>`;
  return (
    f("Title", text.title, "展板标题", 26, "例如　静园 · 社区图书馆") +
    f("By", text.author, "作者或课程（可不填）", 22, "例如　建筑设计课") +
    text.labels
      .map((name, i) => f(i, name, "图 " + (i + 1) + " 的图名", 18, "例如　南立面"))
      .join("") +
    `<label class="stack">方案说明（最多 150 字）<textarea id="boardText" maxlength="150" rows="4" placeholder="写清场地限制、改动和希望达到的效果。">${esc(
      text.note,
    )}</textarea></label>`
  );
}
function missing(s) {
  const notes = [];
  if (s.p.content === "room") return notes;
  const absent = s.images.map((x, i) => (x ? null : "图 " + (i + 1))).filter(Boolean);
  if (absent.length) notes.push(absent.join("、") + " 还没放图。");
  if (!s.text.note.trim()) notes.push("方案说明还空着。");
  if (s.text.title === starter().title) notes.push("标题还没有改。");
  return notes;
}
export const board = {
  id: "board",
  section: "建筑表达",
  title: "三图一页展板",
  short: "建筑展板",
  settings: "调整图面",
  symbol: "photo",
  intro: "直接使用刚调好的教室，也可以放入自己的三张图。选好纸张、补上文字，就能带走一页展板。",
  initial: () => ({
    p: { content: "room", paper: "A2", orient: "landscape", palette: "sage", fit: "meet" },
    images: [null, null, null],
    active: "room",
    stash: { mine: { text: starter(), images: [null, null, null] } },
    text: starter(),
  }),
  controls: (s) => [
    choose(
      "content",
      "图面来源",
      [
        ["room", "课堂教室 · 跟着声学页更新"],
        ["mine", "自己的图片与文字"],
        ...(s.stash.model ? [["model", "从 3DM 生成的图"]] : []),
        ...(s.stash.shade ? [["shade", "三时刻日影图"]] : []),
      ],
      "可随时切换，本页保留已选的图片。",
    ),
    choose(
      "paper",
      "纸张",
      Object.keys(media).map((k) => [k, k]),
    ),
    choose("orient", "方向", [
      ["landscape", "横版"],
      ["portrait", "竖版"],
    ]),
    choose("palette", "配色", [
      ["sage", "墨绿与陶土"],
      ["soil", "陶土与灰绿"],
      ["ink", "靛蓝与米白"],
    ]),
    ...(s.p.content !== "room"
      ? [
          choose("fit", "图片放置方式", [
            ["meet", "看全图 · 保留白边"],
            ["slice", "铺满画面 · 裁切边缘"],
          ]),
        ]
      : []),
  ],
  panel(s) {
    if (s.p.content === "room")
      return (
        '<div class="actions">' +
        button("myBoard", "换成我的方案", "primary full", "photo") +
        '<a href="#space/sound" class="linkLike">去改教室参数 ↗</a><a class="linkLike" href="#space/views">用 3DM 生成三张图 ↗</a></div>'
      );
    return (
      '<div class="boardList">' +
      s.images
        .map(
          (v, i) =>
            `<div><button class="outline" data-act="putPicture" data-i="${i}">${
              v ? '<img alt="" src="' + v.src + '">' : "<span>＋</span>"
            }图 ${i + 1} · ${v ? "换图" : "选图"}</button>${
              v && i ? button("upPic", "设为主图", "quiet", "swap", 'data-i="' + i + '"') : ""
            }${
              v
                ? button(
                    "delPic",
                    "",
                    "iconText",
                    "close",
                    'data-i="' + i + '" aria-label="移除图 ' + (i + 1) + '"',
                  )
                : ""
            }</div>`,
        )
        .join("") +
      button("boardText", "写标题、图名和说明", "outline full", "edit") +
      "</div>"
    );
  },
  guide: [
    [
      "先看成图",
      "点大图检查图名和数字。默认展板来自「教室声学」里的方案。",
      "action:zoomBoard",
      "放大看",
    ],
    [
      "如果有自己的图",
      "点「换成我的方案」，选三张图。图 1 是主图，图 2、图 3 用来解释设计。",
      "action:myBoard",
      "换图",
    ],
    [
      "准备出图",
      "写好图名和方案说明。检查横竖方向和纸张，保存 PDF 预览或 SVG 矢量版。",
      "export",
      "保存",
    ],
  ],
  boundary: "教学排版。示意图无出图比例。PDF 为单页图像版，正式印刷请检查图源、精度与纸张设置。",
  tutorial: [
    "3DM 可用「模型出图」直接带入。其他图纸请先导出 JPG 或 PNG，再从此页选图。请先去掉不想展示的个人资料。",
    "试排时优先看全图。线稿和带尺寸的图请检查是否裁掉边缘。只想用教室方案时，到声学页调好参数即可。",
    "建议先用 SVG 留一份可缩放版。PDF 按所选纸张建立页面，整张长边 4,000 像素。打印前先试打一小块。",
  ],
  quiz: [
    "线稿四周有必须保留的尺寸线时，应该选哪一种放图方式？",
    ["铺满画面", "看全图"],
    1,
    "铺满会裁切图片的边缘，可能漏掉标注。",
  ],
  calc(s) {
    if (queued) {
      const item = queued;
      queued = null;
      if (["model", "shade"].includes(item.kind)) {
        s.stash[item.kind] = { images: item.images, text: item.text };
        if (s.active === item.kind) Object.assign(s, s.stash[item.kind]);
      }
      selectContent(s, item.kind);
    }
    const art = boardArt(s, shared),
      { graphic, wmm, hmm, text, own } = art,
      errors = missing(s);
    const count = own ? s.images.filter(Boolean).length : 3;
    return {
      title: text.title,
      hint: s.p.paper + " · 点击放大",
      art,
      viz: `<div class="posterBox" data-act="zoomBoard" role="button" tabindex="0" aria-label="放大查看展板">${graphic}</div>`,
      actions:
        button("zoomBoard", "放大看", "outline", "search") +
        (own
          ? button("boardText", "编辑文字", "outline", "edit")
          : button("myBoard", "换成我的方案", "outline", "photo")) +
        button("artifact", "导出 PDF", "primary", "down", 'data-i="0"'),
      metrics: [
        ["纸张", s.p.paper],
        ["宽 × 高", wmm + " × " + hmm, "mm"],
        ["放入图片", count, "/ 3"],
      ],
      warnings: errors,
      insight:
        s.active === "shade"
          ? "三张图采用同一投影比例，按 09:00、12:00、15:00 排序。检查模型真北、基准面和被隐藏的图层。"
          : own
          ? "主图先说明空间特点，两张小图交代平面和剖面。建议放大检查每一处图名。"
          : "这三幅图来自教室参数。声学页调整后，再回到这里，图和数字会一起更新。",
      steps: [
        ["确定阅读顺序", "先看 01，再看 02 和 03。", "把最能体现方案特点的图片设成主图。"],
        [
          "核对出图方式",
          "纸张 " + s.p.paper + "，" + wmm + " × " + hmm + " mm。",
          "页边距及图片原有留白都会影响可视尺寸。请检查比例尺和文字大小。",
        ],
      ],
      tables: [
        {
          name: "图面清单",
          head: ["序号", "图名", "说明"],
          rows: text.labels.map((a, i) => [
            i + 1,
            a,
            own
              ? s.images[i]
                ? s.images[i].w + " × " + s.images[i].h + " px"
                : "未放图"
              : "教学示意",
          ]),
        },
        {
          name: "展板文字",
          head: ["栏目", "文字"],
          rows: [
            ["标题", text.title],
            ["署名", text.author],
            ["说明", text.note],
          ],
        },
      ],
    };
  },
  mounted(ctx) {
    document.querySelector(".posterBox").onkeydown = (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        this.action("zoomBoard", null, ctx);
      }
    };
  },
  files: (s, r) => {
    const art = r.art,
      name = safeFilename(art.text.title) + "-" + s.p.paper;
    return [
      [
        "整页展板 · PDF",
        "按选定纸张尺寸输出，单页图像版，适合预览和分享。",
        async () => save(name + ".pdf", await boardPdf(art), "application/pdf"),
      ],
      [
        "排版源图 · SVG",
        "保留矢量文字和内嵌图片。",
        () => save(name + ".svg", art.graphic, "image/svg+xml;charset=utf-8"),
      ],
    ];
  },
  changed(k, { session: s }) {
    if (k === "content") selectContent(s, s.p.content);
  },
  action(k, b, ctx) {
    const s = ctx.session,
      i = Number(b?.dataset.i);
    if (k === "myBoard") {
      selectContent(s, "mine");
      ctx.update(true);
      ctx.focusTo("controls");
      return;
    }
    if (k === "zoomBoard")
      return ctx.modal(
        "poster",
        "展板预览",
        `<div class="bigBoard">${ctx.result.art.graphic}</div><div class="dlgFoot">${
          button("close", "返回") + button("artifact", "导出 PDF", "primary", "down", 'data-i="0"')
        }</div>`,
        "roomy boardModal",
      );
    if (k === "putPicture") {
      return ctx.chooseFile("image/jpeg,image/png,image/webp", async (f) => {
        const item = await loadPicture(f);
        if (!ctx.current(s)) return;
        s.images[i] = item;
        s.origin = "imported";
        ctx.update(true);
        ctx.notice("图 " + (i + 1) + " 已放入展板。");
      });
    }
    if (k === "delPic") {
      s.images[i] = null;
      ctx.update(true);
      return;
    }
    if (k === "upPic") {
      for (const list of [s.images, s.text.labels]) [list[0], list[i]] = [list[i], list[0]];
      ctx.update(true);
      return;
    }
    if (k === "boardText") {
      ctx.modal(
        "boardText",
        "展板文字",
        inputs(s.text) +
          '<p class="hint">不要填真实学号、电话和住址。图名会跟着图片一起换位。</p><div class="dlgFoot">' +
          button("close", "暂不改") +
          button("acceptBoard", "放到展板上", "primary", "check") +
          "</div>",
      );
      ctx.setHandler((k) => {
        if (k !== "acceptBoard") return;
        const v = (key, len) => neat($("board" + key).value, len),
          t = {
            title: v("Title", 26),
            author: v("By", 22),
            note: v("Text", 150),
            labels: [0, 1, 2].map((i) => v(i, 18)),
          };
        need(t.title && t.labels.every(Boolean), "请写一个展板标题，三处图名也要填好。");
        s.text = t;
        ctx.close();
        ctx.update(true);
        ctx.focusTo("figure");
      });
    }
  },
};
