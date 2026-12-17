import PptxGenJS from "pptxgenjs";
import JSZip from "jszip";
import { need, neat, button, esc } from "./base.js";

const accent = "156355",
  ochre = "A04F2B",
  ink = "183934",
  dim = "48665E";
const theme = "Microsoft YaHei";
const label = (n) => String(n).padStart(2, "0");
const clean = (text, limit) => neat(text, limit).replace(/\s+/g, " ");
const id = "nc-atlas-v1-";
const maxPic = 8 * 1024 * 1024;
const pos = (x, y, w, h) => ({ x, y, w, h });

async function imageForLesson(source, picture) {
  const url =
    picture?.url || URL.createObjectURL(new Blob([source], { type: "image/svg+xml;charset=utf-8" }));
  const canvas = document.createElement("canvas");
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const width = picture?.w || 680,
      height = picture?.h || 350;
    const ratio = Math.min(1920 / width, 1550 / height, picture ? 1 : 3);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    need(canvas.width > 40 && canvas.height > 40, "教学图太窄，请选择清楚的局部截图。");
    const paint = canvas.getContext("2d");
    paint.fillStyle = "#FFFFFF";
    paint.fillRect(0, 0, canvas.width, canvas.height);
    paint.drawImage(img, 0, 0, canvas.width, canvas.height);
    // Draw a fresh copy with no original path, document properties or EXIF.
    let data = canvas.toDataURL("image/png");
    if (data.length > 1250000) data = canvas.toDataURL("image/jpeg", 0.93);
    need(data.length > 150 && data.length < maxPic, "图片太大，请缩小到一张课堂截图。");
    const scale = Math.min(7.5 / canvas.width, 5.07 / canvas.height);
    const w = canvas.width * scale,
      h = canvas.height * scale;
    return { data, x: 0.65 + (7.5 - w) / 2, y: 1.45 + (5.07 - h) / 2, w, h };
  } finally {
    canvas.width = canvas.height = 0;
    if (!picture) URL.revokeObjectURL(url);
  }
}

function addPair(ppt, image, part, from, count, total, isAnswer) {
  const s = ppt.addSlide();
  s.background = { color: "F8F8F1" };
  const add = (str, x, y, w, h, size, opts = {}) =>
    s.addText(str, {
      x,
      y,
      w,
      h,
      fontFace: theme,
      fontSize: size,
      color: ink,
      margin: 0,
      valign: "middle",
      paraSpaceAfter: 0,
      paraSpaceBefore: 0,
      align: "left",
      lang: "zh-CN",
      ...opts,
    });
  const color = isAnswer ? accent : ochre;
  const first = from + 1,
    last = from + part.length;
  const which = first === last ? label(first) : label(first) + " – " + label(last);
  add("课堂识图   /   " + (isAnswer ? "核对答案" : "先试一试"), 0.48, 0.14, 5.8, 0.3, 12, {
    bold: true,
    color,
  });
  add(isAnswer ? "核对名称和位置" : "说出图中各编号的名称", 0.46, 0.45, 10.9, 0.57, 27, {
    bold: true,
  });
  add(which + "   /   " + label(total), 10.02, 0.38, 2.78, 0.48, 15, {
    bold: true,
    align: "right",
    color,
  });
  s.addShape(ppt.ShapeType.rect, {
    ...pos(0.4, 1.18, 8.0, 5.61),
    line: { color: "D9E4DB", width: 0.8 },
    fill: { color: "FFFFFF" },
  });
  s.addImage({ ...image, altText: "课程识图底图", objectName: id + "image" });
  const slot = 5.49 / count;
  part.forEach((m, i) => {
    const num = first + i,
      y = 1.26 + i * slot;
    const r = 0.198;
    add(
      String(num),
      image.x + image.w * m.x - r,
      image.y + image.h * m.y - r,
      2 * r,
      2 * r,
      num > 9 ? 11 : 13,
      {
        shape: ppt.ShapeType.ellipse,
        objectName: id + "point-" + num,
        bold: true,
        color: "FFFFFF",
        align: "center",
        fill: { color },
        line: { color: "FFFFFF", width: 1.4 },
      },
    );
    add(label(num), 8.75, y + 0.05, 0.48, 0.32, 14, { color, bold: true });
    if (isAnswer) {
      const height = count === 2 ? 0.73 : 0.41;
      add(m.title, 9.27, y, 3.68, height, count === 2 ? 14.5 : 16, {
        objectName: id + "name-" + num,
        bold: true,
        fit: "shrink",
      });
      add(
        m.tip || " ",
        9.27,
        y + height + 0.03,
        3.66,
        slot - height - 0.19,
        count === 2 ? 12 : 12.8,
        { objectName: id + "hint-" + num, color: dim, valign: "top", fit: "shrink" },
      );
    } else {
      add("名称", 9.28, y + 0.04, 1.5, 0.33, 13, { color: dim });
      s.addShape(ppt.ShapeType.line, {
        ...pos(10.04, y + 0.38, 2.86, 0),
        line: { color: "90ADA3", width: 1.3 },
      });
    }
    if (i + 1 < part.length)
      s.addShape(ppt.ShapeType.line, {
        ...pos(8.73, y + slot - 0.08, 4.18, 0),
        line: { color: "D6E2DA", width: 0.8 },
      });
  });
  add(
    isAnswer ? "说一条辨认依据，再回到上一页自测。" : "先独立回想，再翻页核对。",
    0.5,
    6.94,
    8.88,
    0.34,
    12,
    { color: dim },
  );
  add("仅限课堂练习", 9.63, 6.94, 3.2, 0.34, 11, { align: "right", color: dim });
}

// PptxGenJS assigns media names per slide. This deck uses exactly one teaching
// picture on every slide. Keep one media part, even with many pages of marks.
async function singleMedia(ppt) {
  const bytes = await ppt.write({ outputType: "arraybuffer", compression: true });
  const archive = await JSZip.loadAsync(bytes);
  const pics = Object.keys(archive.files).filter((k) =>
    /^ppt\/media\/image[0-9-]+\.(png|jpeg|jpg)$/i.test(k),
  );
  if (pics.length <= 1) return new Uint8Array(bytes);
  const canonical = "../media/" + pics[0].split("/").at(-1);
  for (const item of Object.keys(archive.files).filter((k) =>
    /^ppt\/slides\/_rels\/slide\d+\.xml\.rels$/.test(k),
  )) {
    const xml = await archive.file(item).async("string");
    archive.file(item, xml.replace(/\.\.\/media\/image[0-9-]+\.(?:png|jpe?g)/gi, canonical));
  }
  for (const pic of pics.slice(1)) archive.remove(pic);
  return archive.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}

export async function atlasSlides(state, source) {
  const marks = state.marks.map((m) => ({ ...m }));
  need(marks.length > 0 && marks.length <= 35, "请先在图中放置至少一个标记。");
  const image = await imageForLesson(source, state.pic);
  const deck = new PptxGenJS();
  deck.layout = "LAYOUT_WIDE";
  deck.author = "校园工作台";
  deck.company = "";
  deck.subject = "教学识图与课堂自测";
  deck.title = "课堂识图";
  deck.theme = { headFontFace: theme, bodyFontFace: theme, lang: "zh-CN" };
  const size = marks.some((m) => m.title.length > 14 || m.tip?.length > 32) ? 2 : 4;
  for (let start = 0; start < marks.length; start += size) {
    const part = marks.slice(start, start + size);
    addPair(deck, image, part, start, size, marks.length, false);
    addPair(deck, image, part, start, size, marks.length, true);
  }
  return singleMedia(deck);
}

const elements = (node, name) => [...node.getElementsByTagNameNS("*", name)];
const one = (node, name) => elements(node, name)[0];
const shapeName = (node) => one(node, "cNvPr")?.getAttribute("name") || "";
function geometry(shape) {
  const xfrm = one(shape, "xfrm");
  need(
    xfrm &&
      !Number(xfrm.getAttribute("rot")) &&
      !["flipH", "flipV"].some((n) => ["true", "1"].includes(xfrm.getAttribute(n))),
    "底图或标记发生旋转，请先在幻灯片里还原方向。",
  );
  const off = one(xfrm, "off"),
    ext = one(xfrm, "ext");
  const nums = [
    off?.getAttribute("x"),
    off?.getAttribute("y"),
    ext?.getAttribute("cx"),
    ext?.getAttribute("cy"),
  ];
  need(
    nums.every((n) => n != null && /^-?\d{1,10}$/.test(n)) && +nums[2] > 0 && +nums[3] > 0,
    "无法读取标记坐标，请勿将底图、编号或文字组合。",
  );
  return pos(...nums.map(Number));
}
function readLabel(shape, limit) {
  if (!shape) return "";
  const body = elements(shape, "p")
    .map((p) =>
      elements(p, "t")
        .map((t) => t.textContent)
        .join(""),
    )
    .join(" ");
  const value = clean(body, limit + 1);
  need(value.length <= limit, "单个名称最多 36 字，提示最多 120 字，请修改后再读回。");
  return value;
}

export async function readAtlas(file) {
  need(
    file.size > 0 && file.size <= 16 * 1024 * 1024 && /\.pptx$/i.test(file.name),
    "请选择本工具导出的识图 PPTX，最大 16 MB。",
  );
  const book = await JSZip.loadAsync(await file.arrayBuffer()).catch(() => null);
  need(book?.file("ppt/presentation.xml"), "打不开这个课件，请选择未加密的识图 PPTX。");
  const all = Object.keys(book.files);
  const slides = all.filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n));
  need(
    all.length <= 650 &&
      slides.length <= 36 &&
      Object.values(book.files).reduce((n, f) => n + (f._data?.uncompressedSize || 0), 0) <=
        50 * 1024 * 1024,
    "这里只读本工作台生成的识图课件。普通 PPT 可导出 PDF 到「课件研读」。",
  );
  const loadXML = async (key) => {
    const f = book.file(key);
    need(f && f._data?.uncompressedSize <= 1200000, "课件页面缺失或过大。");
    const raw = await f.async("string");
    need(!/<!ENTITY|<!DOCTYPE/i.test(raw), "课件含有不支持的 XML 内容。");
    const doc = new DOMParser().parseFromString(raw, "application/xml");
    need(!doc.querySelector("parsererror"), "无法识别此课件的页面结构。");
    return doc;
  };
  let media = null,
    answers = 0;
  const points = new Map();
  for (const path of slides) {
    const page = await loadXML(path);
    const shapes = elements(page, "sp"),
      labels = shapes.filter((x) => shapeName(x).startsWith(id + "name-"));
    if (!labels.length) continue;
    answers++;
    need(!one(page, "grpSp"), "请先取消答案页上的形状组合。");
    const pic = elements(page, "pic").find((x) => shapeName(x) === id + "image");
    need(pic && !one(pic, "srcRect")?.attributes.length, "请保留答案页的原始底图，不要裁切或替换。");
    const rect = geometry(pic),
      blip = one(pic, "blip");
    const embed = blip?.getAttributeNS(
      "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
      "embed",
    );
    const rels = await loadXML(path.replace("slides/", "slides/_rels/") + ".rels");
    const image = elements(rels, "Relationship").find(
      (x) =>
        x.getAttribute("Id") === embed &&
        x.getAttribute("Type")?.endsWith("/image") &&
        x.getAttribute("TargetMode") !== "External",
    );
    const target = image?.getAttribute("Target") || "";
    need(
      /^\.\.\/media\/[A-Za-z0-9_-]+\.(png|jpe?g)$/i.test(target),
      "底图应保存在课件中，请不要使用外部链接。",
    );
    const part = book.file(target.replace("../", "ppt/"));
    need(part && part._data?.uncompressedSize <= maxPic, "教学图缺失，或超过了 8 MB。");
    if (media && media !== part) {
      const a = await media.async("uint8array"),
        b = await part.async("uint8array");
      need(
        a.length === b.length && a.every((v, i) => v === b[i]),
        "多个答案页使用了不同图片，请只保留同一教学图。",
      );
    } else media = part;
    const names = new Map(shapes.map((x) => [shapeName(x), x]));
    for (const item of labels) {
      const num = shapeName(item).slice((id + "name-").length);
      const marker = names.get(id + "point-" + num);
      need(
        /^[1-9]\d?$/.test(num) && +num <= 35 && !points.has(+num) && marker,
        "编号重复或缺失，请保留答案页的原始形状名称。",
      );
      const spot = geometry(marker);
      const x = (spot.x + spot.w / 2 - rect.x) / rect.w,
        y = (spot.y + spot.h / 2 - rect.y) / rect.h;
      const title = readLabel(item, 36),
        tip = readLabel(names.get(id + "hint-" + num), 120);
      need(
        title && x >= -0.0001 && x <= 1.0001 && y >= -0.0001 && y <= 1.0001,
        "请填写答案名称，把编号中心放在底图内。",
      );
      points.set(+num, {
        title,
        tip,
        x: Math.max(0, Math.min(1, x)),
        y: Math.max(0, Math.min(1, y)),
      });
    }
  }
  need(
    media && points.size && answers,
    "仅可读回本工具导出的识图 PPTX。普通 PPTX 请直接在「课件研读」中打开。",
  );
  const marks = Array.from({ length: points.size }, (_, i) => points.get(i + 1));
  need(marks.every(Boolean), "答案页编号不连续，请保留所有答案页和编号。");
  const bytes = await media.async("uint8array");
  const png = bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71;
  need(png || (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255), "教学图格式不支持。");
  const pic = new File([bytes], png ? "atlas.png" : "atlas.jpg", {
    type: png ? "image/png" : "image/jpeg",
  });
  return { marks, pic };
}

export async function restoreAtlas(ctx, file, load) {
  const s = ctx.session;
  const { marks, pic } = await readAtlas(file);
  if (!ctx.current(s)) return;
  ctx.modal(
    "pickPic",
    "读回识图课件",
    `<p>从答案页读到 ${
      marks.length
    } 个标记。确认底图为无个人信息的教学图。继续会替换当前图片和标记，自测记录也会重置。</p>
     <ol>${marks.map((m) => "<li>" + esc(m.title) + "</li>").join("")}</ol><div class="dlgFoot">${
       button("close", "取消", "quiet") + button("takeAtlas", "确认并打开", "primary", "check")
     }</div>`,
  );
  ctx.setHandler(async (key, el) => {
    if (key !== "takeAtlas" || !ctx.current(s)) return;
    el.disabled = true;
    try {
      await load(ctx, pic, false, marks);
    } finally {
      el.disabled = false;
    }
  });
}
