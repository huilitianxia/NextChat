import type { WordPicture } from "./doc-io";
import { documentName, type ReportDraft } from "./report-draft";
import { CACHE_URL_PREFIX } from "../constant";

export async function loadPicture(
  reference: string,
  images: ReadonlyMap<string, string>,
): Promise<WordPicture> {
  const source = images.get(reference);
  if (!source || !/^upload:\/\/img_[1-9]\d*$/.test(reference))
    throw new Error(
      "报告中的图片 " + reference + " 未关联到这段对话，请核对图片编号。",
    );
  // The upload index is local browser state. Never follow a model-supplied URL.
  const target = new URL(source, location.origin);
  if (
    !/^data:image\/(?:png|jpeg|webp|gif);base64,/i.test(source) &&
    !(
      target.origin === location.origin &&
      (target.protocol === "blob:" ||
        target.pathname.startsWith(CACHE_URL_PREFIX + "/"))
    )
  )
    throw new Error("无法读取本机保存的图片 " + reference);
  const response = await fetch(source);
  if (!response.ok)
    throw new Error("无法读取图片 " + reference + "，请重新上传。");
  const blob = await response.blob();
  if (!/^image\/(?:png|jpeg|webp|gif)$/i.test(blob.type))
    throw new Error("图片格式无法导出：" + reference);
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const width = image.naturalWidth,
      height = image.naturalHeight;
    if (!width || !height) throw new Error("无法读取图片尺寸：" + reference);
    if (blob.type === "image/png" || blob.type === "image/jpeg")
      return {
        data: new Uint8Array(await blob.arrayBuffer()),
        type: blob.type === "image/png" ? "png" : "jpg",
        width,
        height,
      };
    // Word clients vary in their WebP support. Freeze WebP/animated GIF to a portable PNG.
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("浏览器无法转换图片格式。");
    context.drawImage(image, 0, 0);
    const png = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (value) =>
          value ? resolve(value) : reject(new Error("图片转码失败。")),
        "image/png",
      ),
    );
    return {
      data: new Uint8Array(await png.arrayBuffer()),
      type: "png",
      width,
      height,
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function reportWordBlob(
  body: string,
  title: string,
  images: ReadonlyMap<string, string>,
  layout?: Pick<ReportDraft, "breaks" | "spacing">,
) {
  const { wordBlob } = await import("./doc-io");
  const firstHeading = body
    .trimStart()
    .match(/^#\s+([^\n]+)/)?.[1]
    .trim();
  const safeTitle = title
    .replace(/[\r\n]+/g, " ")
    .replace(/[<>]/g, (s) => (s === "<" ? "&lt;" : "&gt;"));
  const prefix = firstHeading === title ? "" : "# " + safeTitle + "\n\n";
  return wordBlob(
    prefix + body,
    documentName(title),
    undefined,
    (reference) => loadPicture(reference, images),
    layout
      ? {
          spacing: layout.spacing,
          breaks: layout.breaks.map((n) => n + prefix.length),
        }
      : undefined,
  );
}

const printStyles = `
@page {size:A4 portrait; margin:18mm 20mm;}
html, body#report-paper {height:auto!important; min-height:0!important; width:auto!important; margin:0!important; padding:0!important; overflow:visible!important; display:block!important; background:white!important; color:#17221f!important; color-scheme:light}
#report-paper article {width:auto; max-width:none; color:inherit; background:white;font:11pt/1.65 Arial,"Microsoft YaHei",ReportHan,sans-serif; overflow-wrap:anywhere}
#report-paper h1 {font-size:20pt} #report-paper h2 {font-size:15pt} #report-paper h3 {font-size:12pt}
#report-paper h1,#report-paper h2,#report-paper h3 {break-after:avoid;margin:.75em 0 .3em;color:#183e34}
#report-paper p {margin:0 0 .65em;orphans:2;widows:2}
#report-paper table {border-collapse:collapse;width:100%;display:table;table-layout:fixed;overflow:visible}
#report-paper th,#report-paper td {padding:5pt 7pt;border:1px solid #899b94;vertical-align:top;overflow-wrap:anywhere;text-align:start}
#report-paper th {background:#e8eeeb;font-weight:bold} #report-paper thead {display:table-header-group}
#report-paper tr,#report-paper figure {break-inside:avoid}
#report-paper figure {margin:.75em 0;text-align:center}
#report-paper img {display:block;margin:.4em auto;max-width:100%!important;max-height:210mm;height:auto;object-fit:contain;break-inside:avoid}
#report-paper figcaption {text-align:center;font-size:10pt;color:#38463e}
#report-paper span:has(>img) {display:block;text-align:center;break-inside:avoid} #report-paper span:has(>img)>span {display:block;font-size:10pt}
#report-paper pre,#report-paper code {white-space:pre-wrap;max-height:none!important;overflow:visible!important;font-family:Consolas,monospace}
#report-paper pre {border:1px solid #cad3d0;background:#f4f6f5;padding:8pt}
#report-paper .katex-display {overflow:visible;max-width:100%;margin:.6em 0;break-inside:avoid}
#report-paper [class*="scroll"] {overflow:visible!important}
#report-paper {print-color-adjust:exact;-webkit-print-color-adjust:exact}
`;

function dataUrl(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("无法读取打印字体。"));
    reader.onload = () => resolve(String(reader.result));
    reader.readAsDataURL(blob);
  });
}

// An about:blank popup does not reliably re-request application styles in mobile
// browsers. Copy the already-parsed math rules and embed fonts via the opener.
export async function mathPrintCss(source: Document) {
  const styles: string[] = [];
  const faces = new Map<string, Promise<string>>();
  for (const sheet of Array.from(source.styleSheets)) {
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      continue;
    }
    for (const rule of Array.from(rules)) {
      if (
        rule.type === CSSRule.STYLE_RULE &&
        (rule as CSSStyleRule).selectorText.includes(".katex")
      )
        styles.push(rule.cssText);
      if (rule.type !== CSSRule.FONT_FACE_RULE || !/KaTeX_/i.test(rule.cssText))
        continue;
      const face = (rule as CSSFontFaceRule).style;
      const src = face
        .getPropertyValue("src")
        .match(/url\(\s*["']?([^"'()]+?\.woff2)["']?\s*\)/i)?.[1];
      if (!src) continue;
      const absolute = new URL(src, sheet.href || source.baseURI);
      if (absolute.origin !== location.origin) continue;
      const key =
        face.getPropertyValue("font-family") +
        " " +
        face.getPropertyValue("font-weight") +
        " " +
        face.getPropertyValue("font-style");
      if (!faces.has(key))
        faces.set(
          key,
          (async () => {
            const response = await fetch(absolute.href);
            if (!response.ok) throw new Error("未能加载公式打印字体。");
            const embedded = await dataUrl(await response.blob());
            return (
              "@font-face{font-family:" +
              face.getPropertyValue("font-family") +
              ";font-weight:" +
              (face.getPropertyValue("font-weight") || "normal") +
              ";font-style:" +
              (face.getPropertyValue("font-style") || "normal") +
              ";src:url(" +
              embedded +
              ") format('woff2');}"
            );
          })(),
        );
    }
  }
  if (!styles.length || !faces.size)
    throw new Error("未能读取公式排版样式，请刷新页面后重试。");
  return [...(await Promise.all(faces.values())), ...styles].join("\n");
}

// Open synchronously on the click gesture, before any dynamic import or image decode.
export async function printReport(title: string, preview: HTMLElement) {
  if (preview.querySelector("[data-report-image-error]"))
    throw new Error("报告中有缺失的图片，请核对后再导出。");
  const popup = window.open("", "_blank");
  if (!popup)
    throw new Error(
      "浏览器拦截了打印窗口，请允许弹窗后重试，或在系统浏览器中打开。",
    );
  let timer: number | undefined;
  try {
    popup.opener = null;
    const doc = popup.document;
    doc.title = documentName(title);
    doc.documentElement.lang = "zh-CN";
    // about:blank inherits the opener URL, but use an explicit base for packaged fonts.
    const base = doc.createElement("base");
    base.href = location.origin + "/";
    doc.head.append(base);
    const style = doc.createElement("style");
    style.textContent = printStyles;
    doc.head.append(style);
    doc.body.id = "report-paper";
    const paper = doc.createElement("article");
    // Clone the rendered report alone. Never copy listeners, chat controls or a live frame.
    const copy = preview.cloneNode(true) as HTMLElement;
    copy
      .querySelectorAll(
        "script,style,link,iframe,object,embed,form,button,input,textarea,select,video,audio,[data-export-hide],[hidden],.code-block-header",
      )
      .forEach((n) => n.remove());
    for (const element of copy.querySelectorAll("*"))
      for (const attr of Array.from(element.attributes))
        if (attr.name.startsWith("on")) element.removeAttribute(attr.name);
    if (!copy.querySelector("h1")) {
      const heading = doc.createElement("h1");
      heading.textContent = title;
      paper.append(heading);
    }
    while (copy.firstChild) paper.append(copy.firstChild);
    doc.body.append(paper);
    async function prepare() {
      doc.documentElement.dataset.reportStage = "styles";
      if (paper.querySelector(".katex"))
        style.textContent =
          (await mathPrintCss(preview.ownerDocument)) + "\n" + printStyles;
      const han = paper.textContent?.match(/\p{Script=Han}+/gu);
      if (han) {
        const { documentTypeface } = await import("./document-typeface");
        const font = await documentTypeface(han);
        const embedded = await dataUrl(
          new Blob([font.bytes], { type: "font/ttf" }),
        );
        style.textContent +=
          "\n@font-face{font-family:ReportHan;src:url(" +
          embedded +
          ") format('truetype');}";
      }
      for (const node of paper.querySelectorAll<HTMLElement>(".katex-error")) {
        const { readableEquation } = await import("./word-math");
        node.textContent = await readableEquation(node.textContent ?? "");
      }
      doc.documentElement.dataset.reportStage = "images";
      await Promise.all(
        Array.from(doc.images, async (image) => {
          image.loading = "eager";
          await image.decode();
          if (!image.naturalWidth) throw new Error("报告图片未加载完成。");
        }),
      );
      paper.getBoundingClientRect(); // Trigger layout and the corresponding font requests.
      doc.documentElement.dataset.reportStage = "fonts";
      await doc.fonts.ready;
    }
    await Promise.race([
      prepare(),
      new Promise<never>((_, reject) => {
        timer = window.setTimeout(
          () => reject(new Error("报告图片或字体加载超时，请重新导出。")),
          45000,
        );
      }),
    ]);
    if (popup.closed) throw new Error("打印窗口已关闭。");
    doc.documentElement.dataset.reportReady = "true";
    popup.focus();
    popup.print();
  } catch (error) {
    popup.close();
    throw error;
  } finally {
    window.clearTimeout(timer);
  }
}
