import { $, button, esc, need, neat, slider, save } from "./base.js";
import { svg, rect, polygon, txt, pathLine, clay, blue } from "./charts.js";
import { atlasSlides, restoreAtlas } from "./atlas-ppt.js";
const demo = () => [
  { x: 0.178, y: 0.49, title: "右心房", tip: "接收从全身返回的血液。" },
  { x: 0.4, y: 0.74, title: "右心室", tip: "把血液送往肺。" },
  { x: 0.59, y: 0.29, title: "左心房", tip: "接收从肺返回的血液。" },
  { x: 0.827, y: 0.505, title: "左心室", tip: "把血液送入主动脉并送往全身。" },
];
function graphic(s) {
  const c = blue,
    d = clay;
  const edges = [
    [
      [40, 171],
      [77, 171],
    ],
    [
      [155, 171],
      [190, 171],
      [190, 259],
      [230, 259],
    ],
    [
      [312, 259],
      [349, 259],
      [349, 177],
    ],
    [
      [349, 130],
      [349, 101],
      [366, 101],
    ],
    [
      [433, 101],
      [493, 101],
      [493, 177],
      [520, 177],
    ],
    [
      [605, 177],
      [641, 177],
    ],
  ];
  let content =
    rect(0, 0, 680, 350, "#f1f5f1", 18) +
    txt(21, 30, "循环路线示意  /  不代表解剖位置", 14, "#64736c") +
    txt(42, 148, "全身", 16, "#4c5b54", "middle") +
    txt(639, 153, "全身", 16, "#4c5b54", "middle") +
    rect(310, 130, 78, 48, "#fff", 13, 'stroke="#92aa9c"') +
    txt(349, 160, "肺", 18, "#274b45", "middle", 650);
  for (const [i, p] of edges.entries()) {
    const col = i < 3 ? c : d;
    content += pathLine(p, col, 3);
    const [x, y] = p.at(-1);
    content += polygon(
      i === 2
        ? [
            [x, y],
            [x - 6, y + 9],
            [x + 6, y + 9],
          ]
        : [
            [x, y],
            [x - 8, y - 5],
            [x - 8, y + 5],
          ],
      col,
    );
  }
  for (const [i, a] of demo().entries()) {
    const x = a.x * 680,
      y = a.y * 350;
    content += rect(
      x - 46,
      y - 32,
      92,
      64,
      i < 2 ? "#e0ebfb" : "#f7e3d4",
      15,
      'stroke="' + (i < 2 ? c : d) + '" stroke-width="1.8"',
    );
  }
  content += txt(343, 325, "按流动顺序回想四个心腔的名称", 15, "#5e756a", "middle");
  return svg(680, 350, content, "血流方向示意图", "diagram");
}
function clear(s) {
  s.marks = [];
  s.mode = "add";
  s.active = 0;
  s.shown = false;
  s.grades = {};
  s.p.zoom = 100;
}
function checkCard(s, i) {
  s.active = i;
  s.shown = false;
  s.mode = "quiz";
}
export async function openAtlasFile(ctx, file, fromCourse, marks = null) {
  const s = ctx.session;
  need(
    file.size > 0 && file.size < 8388609 && ["image/png", "image/jpeg"].includes(file.type),
    "请选择 8 MB 内的 JPG 或 PNG 图片。",
  );
  const url = URL.createObjectURL(file),
    img = new Image();
  try {
    img.src = url;
    await img.decode();
    if (!ctx.current(s) || !ctx.dialogIs(fromCourse ? "courseImage" : "pickPic")) {
      URL.revokeObjectURL(url);
      return;
    }
    need(
      img.naturalWidth * img.naturalHeight < 26000000 &&
        Math.min(img.naturalWidth, img.naturalHeight) > 40,
      "图片太小或过大，请截取要看的区域。",
    );
    if (s.pic) URL.revokeObjectURL(s.pic.url);
    clear(s);
    s.pic = { url, w: img.naturalWidth, h: img.naturalHeight };
    if (marks) {
      s.marks = marks;
      s.mode = "quiz";
    }
    s.scroll = [0, 0];
    s.origin = "imported";
    ctx.close();
    ctx.update(true);
    ctx.focusTo("lens");
  } catch (e) {
    URL.revokeObjectURL(url);
    throw e;
  }
}
export const atlas = {
  id: "slide",
  title: "看图认结构",
  short: "切片与识图",
  section: "形态学",
  settings: "读图工具",
  symbol: "photo",
  intro: "用内置图先练一次。换成教材图片后，放大、标记结构，再隐藏自己的标注考一考。",
  initial: () => ({
    marks: demo(),
    pic: null,
    p: { zoom: 100 },
    mode: "quiz",
    active: 0,
    shown: false,
    grades: {},
    scroll: [0, 0],
  }),
  controls: () => [
    slider(
      "zoom",
      "放大查看",
      100,
      400,
      10,
      "%",
      "放大后可上下左右滚动。点击数字可选择要练习的位置。",
    ),
  ],
  guide: [
    ["先猜数字 1", "从全身回来的血液先进入哪个心腔？猜完点「看答案」。", "sceneActions", "看按钮"],
    [
      "换成教材图",
      "用已经去除个人信息、没有答案文字的教学图片。点图上的位置，输入名称。",
      "action:picture",
      "选图片",
    ],
    [
      "隐藏标记自测",
      "标好后点「开始识图」。用「保存结果」下载标注图，原图文件不会被改动。",
      "export",
      "去保存",
    ],
  ],
  refs: [["https://www.nhlbi.nih.gov/health/heart/blood-flow", "NHLBI · 心脏内的血流方向"]],
  boundary:
    "仅作教材图片标注与主动回忆，不检测病变。请勿导入真实病历或患者影像。支持 JPG 和 PNG，不解析 DICOM 或整张全切片工程。",
  panel(s) {
    return `<div class="actions">${
      button("picture", "换成教材图片", "outline full", "photo") +
      button(
        "addTag",
        s.mode === "add" ? "正在标注，点图片定位" : "继续标注",
        "lookBtn full",
        "plus",
      ) +
      button("beginTag", "开始识图", "outline full", "book", !s.marks.length ? "disabled" : "")
    }</div>`;
  },
  calc(s) {
    const m = s.marks,
      quiz = s.mode === "quiz",
      a = m[s.active],
      reveal = quiz && s.shown,
      ok = m.filter((_, i) => s.grades[i] === 1).length;
    const media = s.pic
      ? `<img draggable="false" alt="本机教学图片" src="${s.pic.url}">`
      : graphic(s);
    const pins = m
      .map(
        (k, i) =>
          `<button class="mapPin ${
            i === s.active ? "target" : ""
          }" data-act="pin" data-i="${i}" style="left:${100 * k.x}%;top:${
            100 * k.y
          }%" aria-label="第 ${i + 1} 个标记">${i + 1}</button>`,
      )
      .join("");
    const body = `<div id="lens" tabindex="0" aria-label="可滚动的教学图片"><div id="photoArea" style="width:${
      s.p.zoom
    }%">${media}${pins}</div></div>
   <div class="spotAnswer">${
     !m.length
       ? "还没有标记。点图片上的结构，为第一个标记取名。"
       : quiz
       ? `<strong>${s.active + 1} 号位置　${reveal ? esc(a.title) : "这里叫什么？"}</strong><p>${
           reveal ? esc(a.tip || "对照教材确认名称。") : "先回想名称和特点，再看答案。"
         }</p>`
       : `<b>已放置 ${m.length} 个标记</b><p>点击空白处增加标记，点数字修改名称。</p>`
   }</div>`;
    const actions =
      quiz && a
        ? (reveal
            ? button("againSpot", "还要练", "outline", "undo") +
              button("okSpot", "记住了", "primary", "check")
            : button("showSpot", "看答案", "primary", "book")) +
          button("nextSpot", "换一处", "outline", "next")
        : button("beginTag", "开始识图", "primary", "play", !m.length ? "disabled" : "") +
          button("picture", "选张图", "outline", "photo");
    return {
      title: s.pic ? "我的教学图" : "心脏血流示意",
      hint: quiz ? "自测模式" : "标注模式",
      viz: body,
      actions:
        actions +
        (m.length ? button("artifact", "导出识图 PPTX", "outline", "down", 'data-i="1"') : "") +
        button("restoreAtlas", "读回识图 PPTX", "quiet", "up"),
      metrics: [
        ["标记", m.length, "处"],
        ["已记住", ok, "处"],
        ["还要练", m.filter((_, i) => s.grades[i] === -1).length, "处"],
      ],
      tail: `<p class="hint">在 PowerPoint 的答案页移动编号、修改名称或提示，再读回本页。请保留底图和形状名称。底图原有文字仍可见。</p>`,
      insight:
        "把一张没有标注的切片截图变成自己的练习卡。导出图片时会保留图上内容和数字，导出识图 PPTX 可得到题目页与答案页。",
      tables: [
        {
          name: "标记答案",
          head: ["序号", "名称", "提示", "自评"],
          rows: m.map((v, i) => [
            i + 1,
            v.title,
            v.tip,
            s.grades[i] === 1 ? "记住" : s.grades[i] === -1 ? "重练" : "未评",
          ]),
        },
      ],
    };
  },
  mounted(ctx) {
    const s = ctx.session,
      lens = $("lens"),
      container = $("photoArea");
    const sync = () => {
      lens.scrollLeft = s.scroll[0];
      lens.scrollTop = s.scroll[1];
    };
    sync();
    const image = container.querySelector("img");
    if (image) image.onload = sync;
    lens.onscroll = () => {
      s.scroll = [lens.scrollLeft, lens.scrollTop];
    };
    container.onclick = (e) => {
      if (e.target.closest("button") || s.mode !== "add") return;
      const pos = container.getBoundingClientRect();
      this.marker(
        ctx,
        {
          x: (e.clientX - pos.x) / pos.width,
          y: (e.clientY - pos.y) / pos.height,
          title: "",
          tip: "",
        },
        -1,
      );
    };
  },
  marker(ctx, item, idx) {
    const s = ctx.session;
    ctx.modal(
      "spot",
      idx < 0 ? "标出这个位置" : "修改第 " + (idx + 1) + " 处",
      `<label class="stack">名称<input id="spotName" maxlength="36" value="${esc(
        item.title,
      )}" placeholder="例如，左心房"></label><label class="stack">给自己的提示（选填）<input id="spotHint" value="${esc(
        item.tip,
      )}" maxlength="120"></label><div class="dlgFoot">${
        idx < 0 ? "" : button("delSpot", "移除此点", "quiet warn", "trash")
      }${button("saveSpot", "保存标记", "primary", "check")}</div>`,
    );
    $("spotName").focus();
    ctx.setHandler((k) => {
      if (k === "delSpot") s.marks.splice(idx, 1);
      else if (k === "saveSpot") {
        const title = neat($("spotName").value, 36);
        need(title, "请填一个名称，方便之后对答案。");
        if (idx < 0) need(s.marks.length < 35, "每张图最多放 35 个标记。");
        const next = { ...item, title, tip: neat($("spotHint").value, 120) };
        if (idx < 0) s.marks.push(next);
        else s.marks[idx] = next;
      } else return;
      s.grades = {};
      s.active = 0;
      ctx.change();
      ctx.close();
      ctx.update(true);
    });
  },
  files(s) {
    return [
      [
        "编号练习图 · PNG",
        "图上只标数字。答案请另存 Excel 或 Word。",
        async () => {
          let url = s.pic?.url;
          if (!url) url = URL.createObjectURL(new Blob([graphic(s)], { type: "image/svg+xml" }));
          const img = new Image();
          try {
            img.src = url;
            await img.decode();
            const canvas = document.createElement("canvas"),
              w = s.pic ? s.pic.w : 680,
              h = s.pic ? s.pic.h : 350,
              r = Math.min(2600 / w, 2600 / h);
            canvas.width = w * r;
            canvas.height = h * r;
            const ctx = canvas.getContext("2d"),
              size = Math.max(14, Math.min(canvas.width, canvas.height) * 0.022);
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.font = "bold " + size + "px Arial";
            for (const [i, m] of s.marks.entries()) {
              const x = m.x * canvas.width,
                y = m.y * canvas.height;
              ctx.beginPath();
              ctx.arc(x, y, size, 0, Math.PI * 2);
              ctx.fillStyle = "#174c48";
              ctx.strokeStyle = "#fff";
              ctx.lineWidth = 3;
              ctx.fill();
              ctx.stroke();
              ctx.fillStyle = "#fff";
              ctx.fillText(i + 1, x, y);
            }
            const png = await new Promise((ok) => canvas.toBlob(ok, "image/png"));
            need(png, "图片较大，请尝试较小的截图。");
            save("课堂识图-编号练习.png", png);
          } finally {
            if (!s.pic) URL.revokeObjectURL(url);
          }
        },
      ],
      ...(s.marks.length
        ? [
            [
              "识图自测 · PowerPoint",
              "题目和答案分开。可在答案页改名称、提示、编号位置，再读回。底图会一起保存，请先去掉个人信息。",
              async () =>
                save(
                  "识图自测-课堂练习.pptx",
                  await atlasSlides(s, graphic(s)),
                  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
                ),
            ],
          ]
        : []),
    ];
  },
  action(k, b, ctx) {
    const s = ctx.session;
    if (k === "restoreAtlas")
      return ctx.chooseFile(".pptx", (file) => restoreAtlas(ctx, file, openAtlasFile));
    if (k === "picture") {
      ctx.modal(
        "pickPic",
        "打开一张教学图",
        `<p>选择课件截图或去掉个人信息的教材图片。请用 JPG 或 PNG，单张不超过 8 MB。对当前图做过标注时，请先保存。</p><div class="dlgFoot">${
          button("close", "先不换", "outline") + button("confirmPic", "选择图片", "primary", "photo")
        }</div>`,
      );
      ctx.setHandler((a) => {
        if (a !== "confirmPic") return;
        ctx.chooseFile("image/jpeg,image/png", (file) => openAtlasFile(ctx, file, false));
      });
      return;
    }
    if (k === "pin") {
      if (s.mode === "add") return this.marker(ctx, s.marks[+b.dataset.i], +b.dataset.i);
      checkCard(s, +b.dataset.i);
    } else if (k === "beginTag" && s.marks.length) checkCard(s, 0);
    else if (k === "addTag") s.mode = "add";
    else if (k === "showSpot") s.shown = true;
    else if (["okSpot", "againSpot", "nextSpot"].includes(k)) {
      if (k !== "nextSpot") s.grades[s.active] = k === "okSpot" ? 1 : -1;
      checkCard(s, (s.active + 1) % s.marks.length);
    } else return;
    ctx.update(true);
    if (["addTag", "beginTag"].includes(k)) ctx.focusTo("lens");
  },
};
