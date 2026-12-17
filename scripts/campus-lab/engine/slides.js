import JSZip from "jszip";
import { digest } from "./box.js";
import { clean } from "./pdf.js";
import { drawLecture } from "./slide-drawing.js";

// Read only local PresentationML parts. Never follow hyperlinks, load a
// remote image, execute macros, or include the presenter notes by default.
const MB = 1024 * 1024;
const els = (el, name) => (el ? Array.from(el.getElementsByTagNameNS("*", name)) : []);
const one = (el, name) => el?.getElementsByTagNameNS("*", name)[0];
const own = (el, name) => Array.from(el?.children || []).find((x) => x.localName === name);
const att = (el, key) => el?.getAttribute(key) || "";
const number = (node, key, fallback = 0) => {
  const value = Number(att(node, key));
  return att(node, key) && Number.isFinite(value) ? value : fallback;
};
const relid = (el, key = "id") =>
  Array.from(el?.attributes || []).find(
    (a) => a.localName === key && a.namespaceURI?.endsWith("/relationships"),
  )?.value || "";
function ensure(ok, message) {
  if (!ok) throw Error(message || "这个演示文稿不完整，请用 PowerPoint 或 WPS 重新另存为 PPTX。");
}
function relPath(base, value) {
  if (!value || /[\\:?#\0]/.test(value) || value.startsWith("//")) return "";
  const dirs = value.startsWith("/") ? [] : base.split("/").slice(0, -1);
  for (const part of value.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") {
      if (!dirs.length) return "";
      dirs.pop();
    } else dirs.push(part);
  }
  const path = dirs.join("/");
  return /^ppt\/[\w ./\u0080-\uFFFF-]+$/u.test(path) ? path : "";
}
const numericBounds = (el, k = "off", v = "ext") => {
  const offset = own(el, k),
    dim = own(el, v);
  if (!offset || !dim) return;
  const x = number(offset, "x"),
    y = number(offset, "y"),
    w = number(dim, "cx"),
    h = number(dim, "cy");
  return w >= 0 && h >= 0 ? { x, y, w, h } : undefined;
};
function location(node) {
  const prop = own(node, "spPr") || own(node, "grpSpPr") || node;
  const xfrm = own(prop, "xfrm");
  return {
    area: numericBounds(xfrm),
    children: numericBounds(xfrm, "chOff", "chExt"),
    rotate: number(xfrm, "rot") / 60000,
    flipH: /^(1|true)$/.test(att(xfrm, "flipH")),
    flipV: /^(1|true)$/.test(att(xfrm, "flipV")),
  };
}
function placement(parent, bounds) {
  if (!bounds) return;
  return {
    x: parent.x + parent.a * bounds.x,
    y: parent.y + parent.b * bounds.y,
    w: parent.a * bounds.w,
    h: parent.b * bounds.h,
  };
}
function color(parent) {
  const fill = own(parent, "solidFill");
  if (!fill) return "";
  const rgb = att(own(fill, "srgbClr"), "val");
  if (/^[0-9a-f]{6}$/i.test(rgb)) return "#" + rgb;
  const scheme = att(own(fill, "schemeClr"), "val");
  return (
    new Map([
      ["dk1", "#15212B"],
      ["tx1", "#15212B"],
      ["bg1", "#FFFFFF"],
      ["lt1", "#FFFFFF"],
      ["accent1", "#346BAB"],
      ["accent2", "#BF643D"],
      ["accent3", "#648657"],
    ]).get(scheme) || ""
  );
}
function paragraphs(root) {
  if (!root) return [];
  // Match DrawingML paragraphs, not the presentation root or inline fields.
  const rows = [];
  for (const p of els(root, "p")) {
    const parts = [];
    for (const run of p.children) {
      if (run.localName === "br") {
        parts.push("\n");
        continue;
      }
      if (run.localName === "tab") {
        parts.push(" ");
        continue;
      }
      if (run.localName === "pPr" || run.localName === "endParaRPr") continue;
      const texts = els(run, "t");
      parts.push(texts.map((r) => r.textContent).join(""));
    }
    const s = clean(parts.join(""));
    if (s) rows.push(s);
  }
  return rows;
}
const placeholder = (node) => {
  const ph = one(node, "ph");
  if (!ph) return null;
  const id = att(ph, "idx") || "0";
  return { id, type: att(ph, "type") };
};
function placeholders(doc) {
  const map = new Map();
  for (const item of els(doc, "sp")) {
    const ph = placeholder(item);
    if (!ph) continue;
    const area = location(item).area;
    map.set(ph.id, { ...ph, area });
  }
  return map;
}
const unit = { x: 0, y: 0, a: 1, b: 1 };
const headType = (t) => t === "title" || t === "ctrTitle";
function cutTable(table) {
  const rows = els(table, "tr").map((row) =>
    Array.from(row.children)
      .filter((c) => c.localName === "tc")
      .map((cell) => paragraphs(cell).join(" ")),
  );
  return { table: rows, text: rows.map((r) => r.join(" ｜ ")).join("\n") };
}
function textStyle(sp, body, kind) {
  const run = one(body, "rPr") || one(body, "defRPr");
  const prop = own(sp, "spPr");
  const pen = own(prop, "ln");
  return {
    fill: color(prop),
    line: color(pen),
    ink: color(run),
    size: number(run, "sz") / 100,
    bold: headType(kind) || /^(1|true)$/.test(att(run, "b")),
    align: att(one(body, "pPr"), "algn"),
    anchor: att(own(body, "bodyPr"), "anchor"),
    shape: att(one(prop, "prstGeom"), "prst"),
  };
}
function collect(tree, layout, rels, dim) {
  const parts = [],
    warnings = new Set();
  let ordinal = 0;
  const warn = (s) => warnings.add(s);
  function visit(node, parent, level) {
    ensure(level <= 24 && ++ordinal <= 5000, "这页的对象层次较复杂，请导出 PDF 后核对。");
    const type = node.localName;
    if (type === "AlternateContent") {
      const child = own(node, "Choice") || own(node, "Fallback");
      if (child) for (const x of child.children) visit(x, parent, level + 1);
      return;
    }
    if (!["grpSp", "sp", "pic", "graphicFrame", "cxnSp"].includes(type)) return;
    const transform = location(node);
    const ph = placeholder(node);
    const inherited = ph && layout.get(ph.id);
    const kind = ph?.type || inherited?.type || "";
    if (["dt", "ftr", "hdr", "sldNum"].includes(kind)) return;
    const box = placement(parent, transform.area || inherited?.area);
    if (type === "grpSp") {
      const q = transform.children;
      let sub = parent;
      if (box && q && q.w && q.h) {
        const a = box.w / q.w,
          b = box.h / q.h;
        sub = { x: box.x - a * q.x, y: box.y - b * q.y, a, b };
        if (transform.rotate || transform.flipH || transform.flipV) warn("组合旋转");
      }
      for (const x of node.children) visit(x, sub, level + 1);
      return;
    }
    const body = own(node, "txBody");
    const o = { ...transform, kind, box, seq: ordinal, text: "", ...textStyle(node, body, kind) };
    if (type === "graphicFrame") {
      const table = one(node, "tbl");
      if (table) Object.assign(o, cutTable(table));
      else {
        const chart = rels.get(relid(one(node, "chart")));
        const smart = rels.get(relid(one(node, "relIds"), "dm"));
        if (chart?.kind === "chart") o.chart = chart.path;
        if (smart?.kind === "diagramData") o.smart = smart.path;
        o.extra = "图表或嵌入对象";
        warn(o.extra);
      }
    } else if (type === "pic") {
      const ref = rels.get(relid(one(node, "blip"), "embed"));
      const rect = one(node, "srcRect");
      if (ref?.kind === "image" && /^ppt\/media\/[^/]+\.(png|jpe?g|gif)$/i.test(ref.path)) {
        o.image = ref.path;
        o.crop = ["l", "t", "r", "b"].map((k) => Math.min(1, Math.max(0, number(rect, k) / 100000)));
      } else {
        o.extra = "外链或特殊格式图片";
        warn(o.extra);
      }
      if (one(node, "videoFile") || one(node, "audioFile")) warn("视频或音频");
    } else {
      o.text = paragraphs(body).join("\n");
      if (one(body, "oMath") || one(body, "m")) warn("数学公式");
    }
    if (!o.box && (o.text || o.extra || o.image)) {
      const title = headType(kind),
        wide = dim.w * 0.88;
      o.box = {
        x: dim.w * 0.06,
        y: dim.h * (title ? 0.04 : 0.26),
        w: wide,
        h: dim.h * (title ? 0.16 : 0.65),
      };
      warn("占位符布局");
    }
    if (o.box) parts.push(o);
  }
  for (const item of tree?.children || []) visit(item, unit, 0);
  return { parts, warnings };
}
// Only pair complete, single-series XY caches. Never treat a category
// index, missing point, date serial or external workbook as an X value.
function xyData(doc) {
  const area = one(doc, "plotArea"),
    chart = own(area, "scatterChart");
  if (!chart || els(area, "ser").length !== 1 || one(area, "logBase")) return;
  const values = (which) => {
    const cache =
      one(own(one(chart, "ser"), which), "numCache") || own(own(one(chart, "ser"), which), "numLit");
    const n = number(one(cache, "ptCount"), "val", 0),
      pts = els(cache, "pt");
    if (
      n < 2 ||
      n > 3999 ||
      pts.length !== n ||
      /[ymdh]/i.test(one(cache, "formatCode")?.textContent || "")
    )
      return;
    const out = new Map();
    for (const pt of pts) {
      const idx = number(pt, "idx", -1);
      const v = one(pt, "v")?.textContent?.trim();
      if (
        !Number.isInteger(idx) ||
        idx < 0 ||
        idx >= n ||
        out.has(idx) ||
        !v ||
        v.length > 36 ||
        !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(v) ||
        !Number.isFinite(+v) ||
        Math.abs(+v) > 1e100
      )
        return;
      out.set(idx, v);
    }
    return Array.from({ length: n }, (_, i) => out.get(i));
  };
  const x = values("xVal"),
    y = values("yVal");
  if (!x || !y || x.length !== y.length) return;
  const axis = (side, key) => {
    const item = els(area, "valAx").find((a) => side.includes(att(own(a, "axPos"), "val")));
    return (paragraphs(own(item, "title")).join(" ") || key).slice(0, 70);
  };
  const labels = [axis(["b", "t"], "X"), axis(["l", "r"], "Y")];
  const series = one(chart, "ser");
  const line = own(own(series, "spPr"), "ln");
  const join = /line/i.test(att(own(chart, "scatterStyle"), "val")) && !one(line, "noFill");
  return { labels, join, rows: x.map((v, i) => [v, y[i]]) };
}
function chartText(chart) {
  const result = [];
  const title = paragraphs(one(chart, "title")).join(" ");
  if (title) result.push(title);
  for (const series of els(chart, "ser").slice(0, 24)) {
    const label = one(own(series, "tx"), "v")?.textContent || "";
    const axis = own(series, "cat") || own(series, "xVal");
    const labels = new Map(els(axis, "pt").map((p) => [att(p, "idx"), one(p, "v")?.textContent]));
    const y = own(series, "val") || own(series, "yVal");
    const values = els(y, "pt").slice(0, 301);
    if (values.length > 300) continue;
    const pairs = values
      .map((p) => {
        const v = one(p, "v")?.textContent;
        const x = labels.get(att(p, "idx"));
        return v ? (x ? x + " = " : "") + v : "";
      })
      .filter(Boolean);
    if (pairs.length) result.push([label, pairs.join("、")].filter(Boolean).join("　"));
  }
  return result.join("\n");
}

export async function openPresentation(file, onPhase = () => {}) {
  ensure(
    /\.pptx$/i.test(file.name) && file.size > 0 && file.size <= 100 * MB,
    "请打开 100 MB 以内的 PPTX。旧版 .ppt 请先另存为 PPTX 或 PDF。",
  );
  const bytes = await file.arrayBuffer();
  onPhase("按放映顺序读取幻灯片");
  let [zip, hash] = await Promise.all([
    JSZip.loadAsync(bytes).catch(() => null),
    digest(bytes).catch(() => ""),
  ]);
  ensure(
    zip?.file("ppt/presentation.xml"),
    "打不开这份 PPTX。请检查文件是否完整、已解密，或另存为 PDF。",
  );
  const all = Object.values(zip.files);
  ensure(
    all.length <= 18000 && all.reduce((s, f) => s + (f._data?.uncompressedSize || 0), 0) <= 512 * MB,
    "解压后的课件较大。请按章节另存，或导出 PDF。",
  );
  const closed = () => ensure(!!zip, "课件已关闭");
  async function part(key, limit = 6 * MB) {
    closed();
    const f = zip.file(key);
    ensure(f && f._data?.uncompressedSize <= limit, "有一页丢失或单页过大。可将该页转为 PDF。");
    const raw = await f.async("uint8array");
    closed();
    ensure(raw.length <= limit);
    return raw;
  }
  async function xml(key) {
    const data = await part(key);
    const enc =
      data[0] === 255 && data[1] === 254
        ? "utf-16le"
        : data[0] === 254 && data[1] === 255
        ? "utf-16be"
        : "utf-8";
    const text = new TextDecoder(enc).decode(data);
    ensure(!/<!DOCTYPE|<!ENTITY/i.test(text), "课件含有无法识别的 XML 声明。请先另存 PDF。");
    const result = new DOMParser().parseFromString(text, "application/xml");
    ensure(!one(result, "parsererror"), "幻灯片结构异常，请使用原软件另存一份。");
    return result;
  }
  async function links(source) {
    const rels = new Map(),
      relFile = source.replace(/([^/]+)$/, "_rels/$1.rels");
    if (!zip?.file(relFile)) return rels;
    const doc = await xml(relFile);
    for (const el of els(doc, "Relationship")) {
      if (att(el, "TargetMode").toLowerCase() === "external") continue;
      const path = relPath(source, att(el, "Target"));
      const kind = att(el, "Type").split("/").at(-1);
      if (path) rels.set(att(el, "Id"), { kind, path });
    }
    return rels;
  }
  const documentPath = "ppt/presentation.xml";
  const pres = await xml(documentPath),
    rels = await links(documentPath);
  const list = els(one(pres, "sldIdLst"), "sldId").map((slide) => rels.get(relid(slide)));
  ensure(list.length > 0 && list.length <= 1000, "请选择 1 至 1,000 页的 PPTX 课件。");
  ensure(
    list.every((link) => link?.kind === "slide" && /^ppt\/slides\/[^/]+\.xml$/i.test(link.path)),
    "放映顺序中有缺失的幻灯片，请重新另存这份课件。",
  );
  const size = one(pres, "sldSz");
  const dim = { w: number(size, "cx", 12192000), h: number(size, "cy", 6858000) };
  ensure(
    dim.w > 0 && dim.h > 0 && dim.w / dim.h <= 16 && dim.h / dim.w <= 16,
    "幻灯片宽高异常。请先另存为 PDF。",
  );
  const cache = new Map(),
    layouts = new Map();
  async function readPage(n) {
    const path = list[n - 1]?.path;
    ensure(path);
    const doc = await xml(path),
      refs = await links(path);
    const layoutPath = Array.from(refs.values()).find(
      (r) => r.kind === "slideLayout" && /^ppt\/slideLayouts\/[^/]+\.xml$/.test(r.path),
    )?.path;
    const notes = Array.from(refs.values()).find(
      (r) => r.kind === "notesSlide" && /^ppt\/notesSlides\/[^/]+\.xml$/.test(r.path),
    )?.path;
    if (layoutPath && !layouts.has(layoutPath)) {
      if (layouts.size > 80) layouts.clear();
      layouts.set(
        layoutPath,
        xml(layoutPath)
          .then(placeholders)
          .catch(() => new Map()),
      );
    }
    const layout = layoutPath ? await layouts.get(layoutPath) : new Map();
    const { parts, warnings } = collect(one(doc, "spTree"), layout, refs, dim);
    const bg = one(doc, "bgPr");
    const bgPic = refs.get(relid(one(bg, "blip"), "embed"));
    if (bgPic?.kind === "image" && /^ppt\/media\/[^/]+\.(png|jpe?g|gif)$/i.test(bgPic.path)) {
      parts.unshift({ box: { x: 0, y: 0, ...dim }, image: bgPic.path, text: "", seq: 0 });
    }
    for (const item of parts) {
      if (!item.chart && !item.smart) continue;
      try {
        if (item.chart && /^ppt\/charts\/[^/]+\.xml$/.test(item.chart)) {
          const data = await xml(item.chart);
          item.xy = xyData(data);
          if (item.xy) {
            item.table = [item.xy.labels, ...item.xy.rows];
            item.text =
              item.xy.labels.join(" ｜ ") +
              "\n" +
              item.xy.rows
                .slice(0, 30)
                .map((row) => row.join(" ｜ "))
                .join("\n");
            if (item.xy.rows.length > 30)
              item.text += "\n共 " + item.xy.rows.length + " 个缓存点，正文摘录前 30 个。";
          } else item.text = clean(chartText(data));
        } else if (item.smart && /^ppt\/diagrams\/[^/]+\.xml$/.test(item.smart)) {
          item.text = paragraphs(await xml(item.smart)).join("\n");
        }
      } catch {
        warnings.add("复杂图表");
      }
    }
    const hidden = /^(0|false)$/.test(att(doc.documentElement, "show"));
    if (hidden) warnings.add("放映时隐藏的页");
    const textParts = parts
      .filter((s) => s.text)
      .sort(
        (a, b) =>
          Number(headType(b.kind)) - Number(headType(a.kind)) ||
          Math.round((a.box.y / dim.h) * 70) - Math.round((b.box.y / dim.h) * 70) ||
          a.box.x - b.box.x ||
          a.seq - b.seq,
      );
    const lead =
      textParts.find((s) => headType(s.kind)) ||
      textParts
        .filter(
          (s) =>
            !s.table &&
            !s.extra &&
            s.box.y < dim.h * 0.38 &&
            s.text.length < 100 &&
            /\p{L}/u.test(s.text),
        )
        .sort((a, b) => b.size - a.size || Number(b.bold) - Number(a.bold))[0];
    const text = clean(textParts.map((x) => x.text).join("\n"));
    ensure(text.length <= 250000, "本页文字过多，请拆分页面。");
    const images = parts.filter((o) => o.image);
    const visual = !!(
      images.length ||
      warnings.size ||
      parts.some((o) => o.table || (o.shape && !o.text)) ||
      one(doc, "oMath")
    );
    const needs = !text && images.length > 0;
    const info = {
      text,
      lead: lead?.text.split("\n")[0].slice(0, 90) || "",
      visual,
      needs,
      empty: !text && !needs,
      damaged: false,
    };
    return { parts, hidden, notes, info, warnings, background: color(bg) || "#ffffff", ...dim };
  }
  function get(n) {
    closed();
    if (!cache.has(n)) {
      if (cache.size >= 5) cache.delete(cache.keys().next().value);
      cache.set(
        n,
        readPage(n).catch((err) => {
          cache.delete(n);
          throw err;
        }),
      );
    }
    return cache.get(n);
  }
  async function extra(n) {
    const page = await get(n);
    return {
      hasNotes: !!page.notes,
      hidden: page.hidden,
      notes: [...page.warnings],
      tables: page.parts.filter((o) => o.table?.length).length,
      hasSeries: page.parts.some((o) => o.xy),
    };
  }
  async function readNotes(n) {
    const key = (await get(n)).notes;
    if (!key) return "";
    const doc = await xml(key);
    const lines = els(doc, "sp")
      .filter((s) => placeholder(s)?.type === "body")
      .flatMap((s) => paragraphs(own(s, "txBody")));
    return clean(lines.join("\n")).slice(0, 60000);
  }
  return {
    name: file.name,
    hash,
    size: file.size,
    count: list.length,
    kind: "pptx",
    outline: {},
    extra,
    notes: readNotes,
    tables: async (n) =>
      (await get(n)).parts
        .filter((o) => o.table?.length)
        .map((o) => ({ rows: o.table, isSeries: !!o.xy })),
    inspect: async (n) => (await get(n)).info,
    draw: async (n, side = 1640, rot = 0) =>
      drawLecture(await get(n), side, rot, (src) => part(src, 16 * MB)),
    async close() {
      cache.clear();
      layouts.clear();
      zip = null;
    },
  };
}
