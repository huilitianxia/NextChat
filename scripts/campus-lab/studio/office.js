import JSZip from "jszip";
import { esc, neat, fmt, need, number } from "./base.js";
export const wordType = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
export const dataType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const pkg = "http://schemas.openxmlformats.org/package/2006/relationships",
  rr = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const wordNS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main",
  sheetNS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const clean = (t) => esc(neat(t, 28000));
const links = (ls) =>
  xml +
  '<Relationships xmlns="' +
  pkg +
  '">' +
  ls
    .map(
      ([role, path], i) => `<Relationship Id="rId${i + 1}" Type="${rr}/${role}" Target="${path}"/>`,
    )
    .join("") +
  "</Relationships>";
const types = (ls, images = false) =>
  xml +
  '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
  (images ? '<Default Extension="png" ContentType="image/png"/>' : "") +
  ls
    .map(
      ([path, kind]) =>
        `<Override PartName="/${path}" ContentType="application/vnd.openxmlformats-officedocument.${kind}+xml"/>`,
    )
    .join("") +
  "</Types>";
export function colIndex(i) {
  let c = "";
  for (++i; i > 0; i = Math.floor((i - 1) / 26)) c = String.fromCharCode(65 + ((i - 1) % 26)) + c;
  return c;
}
function colNumber(s) {
  return [...s].reduce((v, c) => v * 26 + c.charCodeAt(0) - 64, 0) - 1;
}
const xCell = (x, j, i) => {
  const n = typeof x === "number" && Number.isFinite(x),
    val = clean(x ?? "");
  return `<c r="${colIndex(j)}${i + 1}" s="${i === 0 ? 1 : i % 2 ? 2 : 0}" t="${
    n ? "n" : "inlineStr"
  }">${n ? "<v>" + val + "</v>" : '<is><t xml:space="preserve">' + val + "</t></is>"}</c>`;
};
const sheetStyle =
  xml +
  `<styleSheet xmlns="${sheetNS}"><fonts count="2"><font><sz val="11"/><name val="Microsoft YaHei"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Microsoft YaHei"/></font></fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF145E54"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEEF5F0"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf><xf fontId="1" fillId="2" borderId="0" xfId="0" numFmtId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf><xf fontId="0" fillId="3" borderId="0" xfId="0" numFmtId="0" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
export const sheetParts = { xml, sheetNS, xCell, sheetStyle, links, types };
export async function xlsx(sheets) {
  const zip = new JSZip(),
    ref = (i) => "xl/worksheets/sheet" + (i + 1) + ".xml";
  zip.file("_rels/.rels", links([["officeDocument", "xl/workbook.xml"]]));
  zip.file(
    "[Content_Types].xml",
    types([
      ["xl/workbook.xml", "spreadsheetml.sheet.main"],
      ["xl/styles.xml", "spreadsheetml.styles"],
      ...sheets.map((_, i) => [ref(i), "spreadsheetml.worksheet"]),
    ]),
  );
  zip.file(
    "xl/_rels/workbook.xml.rels",
    links([...sheets.map((_, i) => ["worksheet", ref(i).slice(3)]), ["styles", "styles.xml"]]),
  );
  zip.file(
    "xl/workbook.xml",
    xml +
      `<workbook xmlns="${sheetNS}" xmlns:r="${rr}"><sheets>` +
      sheets
        .map((s, i) => `<sheet name="${clean(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
        .join("") +
      "</sheets></workbook>",
  );
  zip.file("xl/styles.xml", sheetStyle);
  for (const [i, s] of sheets.entries()) {
    const cells = [s.head, ...s.rows],
      cols = s.head
        .map((_, j) => {
          const wide =
            s.widths?.[j] ||
            Math.max(
              19,
              Math.min(
                55,
                Math.max(
                  ...cells
                    .slice(0, 120)
                    .map((r) => String(r[j] ?? "").replace(/[^\x00-\x7f]/g, "xx").length),
                ) + 6,
              ),
            );
          return `<col min="${j + 1}" max="${j + 1}" width="${wide}" customWidth="1"/>`;
        })
        .join("");
    const data = cells
      .map(
        (r, k) =>
          `<row r="${k + 1}" ${!k ? 'ht="30" customHeight="1"' : ""}>${s.head
            .map((_, j) => xCell(r[j], j, k))
            .join("")}</row>`,
      )
      .join("");
    zip.file(
      ref(i),
      xml +
        `<worksheet xmlns="${sheetNS}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="20"/><cols>${cols}</cols><sheetData>${data}</sheetData></worksheet>`,
    );
  }
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}
export async function zipFiles(entries) {
  const z = new JSZip();
  for (const [k, v] of Object.entries(entries)) z.file(k, await v);
  return z.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}
export function csv(rows) {
  return (
    rows
      .map((r) =>
        r
          .map((v) => {
            let s = String(v ?? "");
            if (typeof v === "string" && /^\s*[+=@\x2d]/.test(s) && !Number.isFinite(number(s)))
              s = "'" + s;
            return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
          })
          .join(","),
      )
      .join("\r\n") + "\r\n"
  );
}
export function textRows(t) {
  t = t.replace(/^\ufeff/, "").trim();
  need(t.length < 4000000, "表格较长，请先复制需要的列和行。");
  const lines = t.split(/\r\n?|\n/).filter((x) => x.trim() !== "");
  need(lines.length > 0, "请先复制表格，再粘贴到框里。");
  need(lines.length <= 16000, "一次最多读取 16,000 行，请先截取一个实验。");
  const first = lines.slice(0, 6).join("\n");
  const delim = first.includes("\t")
    ? "\t"
    : first.includes(";")
    ? ";"
    : /[,，]/.test(first)
    ? ","
    : " ";
  return lines.map((line, i) => {
    if (delim === " ") return line.trim().split(/\s+/);
    const row = [];
    let value = "",
      quote = false;
    for (let j = 0; j < line.length; j++) {
      const c = line[j];
      if (c === '"') {
        if (quote && line[j + 1] === '"') {
          value += '"';
          j++;
        } else quote = !quote;
      } else if (!quote && (c === delim || (delim === "," && c === "，"))) {
        row.push(value.trim());
        value = "";
      } else value += c;
    }
    need(!quote, "第 " + (i + 1) + " 行的引号没有配对。可直接从 Excel 复制两列粘贴。");
    row.push(value.trim());
    need(row.length <= 90, "列数过多。请复制需要的列，保留表头和数值。");
    return row;
  });
}
export async function loadTable(file) {
  need(file && file.size > 0 && file.size <= 8 * 1024 * 1024, "请选择 8 MB 以内的非空数据表。");
  if (!/\.xlsx$/i.test(file.name)) {
    need(/\.(?:txt|csv|tsv)$/i.test(file.name), "请将工作簿另存为 .xlsx，或打开后直接复制数据粘贴。");
    const buf = await file.arrayBuffer();
    let txt = new TextDecoder().decode(buf);
    if (txt.includes("\ufffd"))
      try {
        txt = new TextDecoder("gb18030").decode(buf);
      } catch {}
    return [{ name: "数据表", rows: () => textRows(txt) }];
  }
  const zip = await JSZip.loadAsync(await file.arrayBuffer()).catch(() => null);
  need(
    zip && zip.file("xl/workbook.xml"),
    "工作簿无法打开，请用 Excel 或 WPS 另存为未加密的 .xlsx。",
  );
  const files = Object.values(zip.files);
  need(
    files.length <= 1800 &&
      files.reduce((v, f) => v + (f._data?.uncompressedSize || 0), 0) < 55 * 1024 * 1024,
    "表格解压后较大。请仅复制实验数据。",
  );
  const parse = async (key) => {
    const f = zip.file(key);
    need(f && f._data?.uncompressedSize < 16 * 1024 * 1024, "工作表缺失或过大，可复制数值粘贴。");
    const str = await f.async("string");
    need(
      str.length < 16000000 && !/<!DOCTYPE|<!ENTITY/i.test(str),
      "文件格式不受支持，请只粘贴表格数据。",
    );
    const xml = new DOMParser().parseFromString(str, "application/xml");
    need(!xml.querySelector("parsererror"), "工作表不能解析，请复制数据粘贴。");
    return xml;
  };
  const tags = (el, k) => [...el.getElementsByTagNameNS("*", k)];
  const text = (el) =>
    tags(el, "t")
      .map((v) => v.textContent)
      .join("");
  const book = await parse("xl/workbook.xml"),
    rels = await parse("xl/_rels/workbook.xml.rels");
  const rel = new Map(
    tags(rels, "Relationship").map((x) => [x.getAttribute("Id"), x.getAttribute("Target")]),
  );
  const shared = zip.file("xl/sharedStrings.xml")
    ? tags(await parse("xl/sharedStrings.xml"), "si").map(text)
    : [];
  const sheets = tags(book, "sheet")
    .map((item) => {
      const id = item.getAttributeNS(rr, "id") || item.getAttribute("r:id");
      const target = (rel.get(id) || "").replace(/^\/?xl\//, "");
      if (!/^worksheets\/[A-Za-z0-9_.-]+\.xml$/.test(target)) return null;
      return {
        name: neat(item.getAttribute("name"), 70),
        rows: async () => {
          const raw = await parse("xl/" + target),
            rrs = tags(raw, "row");
          need(rrs.length <= 16000, "工作表超过 16,000 行，请先复制需要的区间。");
          let n = 0;
          return rrs
            .map((row) => {
              const cells = tags(row, "c"),
                vals = [];
              for (const c of cells) {
                need(++n <= 160000, "工作表过大。请只复制输入列。");
                const t = c.getAttribute("t"),
                  idx = c.getAttribute("r")?.match(/^([A-Z]+)/)?.[1];
                const j = idx ? colNumber(idx) : vals.length;
                if (j >= 90) continue;
                const v = tags(c, "v")[0]?.textContent ?? "";
                const cell =
                  t === "s"
                    ? shared[Number(v)] || ""
                    : t === "inlineStr"
                    ? text(c)
                    : t === "e"
                    ? "错误值"
                    : tags(c, "f").length && !v
                    ? "公式无缓存"
                    : v;
                vals[j] = String(cell).trim();
              }
              return vals;
            })
            .filter((a) => a.some((v) => v !== ""));
        },
      };
    })
    .filter(Boolean);
  need(sheets.length > 0, "没有可读取的工作表，请改用复制粘贴。");
  return sheets;
}
export async function raster(source, scale = 2) {
  const uri = URL.createObjectURL(new Blob([source], { type: "image/svg+xml;charset=utf-8" }));
  const img = new Image();
  try {
    await new Promise((ok, no) => {
      img.onload = ok;
      img.onerror = () => no(Error("图表图片未能生成，请单独保存 SVG。"));
      img.src = uri;
    });
    const m = source.match(/viewBox="0 0 ([.\d]+) ([.\d]+)"/);
    need(m, "图表尺寸异常。");
    const w = Number(m[1]),
      h = Number(m[2]),
      canvas = document.createElement("canvas");
    scale = Math.min(scale, 3600 / w, 3600 / h);
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    const c = canvas.getContext("2d");
    c.fillStyle = "#fff";
    c.fillRect(0, 0, canvas.width, canvas.height);
    c.drawImage(img, 0, 0, canvas.width, canvas.height);
    const bytes = await new Promise((ok, no) =>
      canvas.toBlob(
        (blob) => (blob ? ok(blob.arrayBuffer()) : no(Error("图表图片未能生成。"))),
        "image/png",
      ),
    );
    canvas.width = canvas.height = 0;
    return { data: new Uint8Array(bytes), w, h };
  } finally {
    URL.revokeObjectURL(uri);
  }
}
const tones = {
  title: [39, "163D37", true, 40, 70],
  sub: [20, "31705F", true, 30, 135],
  h: [27, "155F53", true, 185, 95],
  q: [22, "233F3C", true, 115, 38],
  p: [21, "334642", false, 40, 62],
  rule: [19, "874524", false, 62, 80],
  th: [18, "FFFFFF", true, 58, 58],
  td: [18, "233D38", false, 56, 56],
  small: [18, "616E69", false, 35, 40],
};
function para(s, k = "p") {
  const [sz, color, bold, above, after] = tones[k];
  return `<w:p><w:pPr>${
    bold && k !== "th" ? "<w:keepNext/>" : ""
  }<w:keepLines/><w:spacing w:before="${above}" w:after="${after}" w:line="320" w:lineRule="auto"/>${
    k === "h" ? '<w:outlineLvl w:val="0"/>' : ""
  }</w:pPr><w:r><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Microsoft YaHei"/>${
    bold ? "<w:b/>" : ""
  }<w:color w:val="${color}"/><w:sz w:val="${sz}"/></w:rPr><w:t xml:space="preserve">${clean(
    s,
  )}</w:t></w:r></w:p>`;
}
function wtable({ head, rows }, limit = 80) {
  const size = Math.floor(9450 / head.length);
  const grid = head.map(() => '<w:gridCol w:w="' + size + '"/>').join("");
  const body = [head, ...rows.slice(0, limit)]
    .map((r, i) => {
      const bg = i === 0 ? "176054" : i % 2 ? "F1F6F2" : "FBFBF8";
      return (
        "<w:tr><w:trPr><w:cantSplit/>" +
        (i === 0 ? "<w:tblHeader/>" : "") +
        "</w:trPr>" +
        head
          .map(
            (_, j) =>
              `<w:tc><w:tcPr><w:tcW w:w="${size}" w:type="dxa"/><w:shd w:fill="${bg}"/></w:tcPr>${para(
                fmt(r[j], 6),
                i ? "td" : "th",
              )}</w:tc>`,
          )
          .join("") +
        "</w:tr>"
      );
    })
    .join("");
  return (
    '<w:tbl><w:tblPr><w:tblW w:w="9450" w:type="dxa"/><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>' +
    grid +
    "</w:tblGrid>" +
    body +
    "</w:tbl>" +
    para(
      rows.length > limit
        ? "为便于阅读只列出前 " + limit + " 行。请另存 Excel 查看全部 " + rows.length + " 行。"
        : "",
      "small",
    )
  );
}
function wimage(img, i) {
  const k = Math.min(5660000 / img.w, 3700000 / img.h),
    x = Math.round(k * img.w),
    y = Math.round(k * img.h);
  return `<w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${x}" cy="${y}"/><wp:docPr id="${i}" name="图 ${i}"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${i}" name="chart-${i}.png"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rId${
    i + 1
  }"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${x}" cy="${y}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
}
export async function docx({
  title,
  source,
  params,
  result: r,
  figures,
  inputs,
  boundary,
  compare,
  writing,
}) {
  const z = new JSZip(),
    refs = [["footer", "footer1.xml"]];
  z.file(
    "[Content_Types].xml",
    types(
      [
        ["word/document.xml", "wordprocessingml.document.main"],
        ["word/footer1.xml", "wordprocessingml.footer"],
      ],
      true,
    ),
  );
  z.file("_rels/.rels", links([["officeDocument", "word/document.xml"]]));
  let body =
    para(writing?.title || title, "title") +
    para((writing?.title ? title + "　·　" : "") + source, "sub") +
    para(boundary, "small");
  if (writing?.purpose) body += para("练习目的", "h") + para(writing.purpose);
  body +=
    para("结果速览", "h") +
    para(r.insight) +
    wtable({
      head: ["项目", "结果", "单位 / 说明"],
      rows: r.metrics.map(([k, v, u, n]) => [k, fmt(v, 7), [u, n].filter(Boolean).join(" · ")]),
    });
  for (const s of r.warnings || []) body += para(s, "rule");
  if (figures.length) {
    body += para("图示", "h");
    for (const [idx, s] of figures.entries()) {
      const img = await raster(s, 2.7);
      z.file("word/media/chart-" + (idx + 1) + ".png", img.data);
      refs.push(["image", "media/chart-" + (idx + 1) + ".png"]);
      body += wimage(img, idx + 1);
    }
  }
  if (compare) {
    body +=
      para("两组结果对照", "h") +
      para("之前 A 的来源为" + compare.source + "，本次为 B。" + compare.note, "small");
    for (const q of compare.tables) if (q.rows.length) body += wtable(q);
  }
  if (params.length)
    body += para("设置与单位", "h") + para(params.map((v) => v.join("  ")).join("　·　"));
  if (r.steps?.length) body += para("过程和依据", "h");
  r.steps?.forEach(([a, b, c], i) => {
    body += para(i + 1 + ". " + a, "q") + para(b);
    if (c) body += para(c, "small");
  });
  for (const tab of [...(inputs ? [inputs] : []), ...(r.tables || [])])
    if (tab.rows.length) body += para(tab.name, "h") + wtable(tab);
  if (r.takeaway) body += para("再想一步", "h") + para(r.takeaway);
  if (writing?.observation || writing?.check) {
    if (writing.observation) body += para("我的观察", "h") + para(writing.observation);
    if (writing.check) body += para("复核与讨论", "h") + para(writing.check);
  } else body += para("我的观察与误差讨论", "h") + para("请结合自己的题目和真实记录补充。", "small");
  z.file("word/_rels/document.xml.rels", links(refs));
  z.file(
    "word/footer1.xml",
    xml +
      `<w:ftr xmlns:w="${wordNS}"><w:p><w:pPr><w:jc w:val="right"/></w:pPr><w:r><w:rPr><w:color w:val="607069"/></w:rPr><w:t xml:space="preserve">${clean(
        source,
      )}　 /　 </w:t></w:r><w:fldSimple w:instr="PAGE"/></w:p></w:ftr>`,
  );
  z.file(
    "word/document.xml",
    xml +
      `<w:document xmlns:w="${wordNS}" xmlns:r="${rr}" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:body>${body}<w:sectPr><w:footerReference w:type="default" r:id="rId1"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1060" w:right="1160" w:bottom="1170" w:left="1160" w:header="620" w:footer="560" w:gutter="0"/></w:sectPr></w:body></w:document>`,
  );
  return z.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}
