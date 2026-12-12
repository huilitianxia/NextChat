"use client";

import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { DeckStage } from "./deck-stage";
import {
  deckPictures,
  paginateSlides,
  type CampusDeck,
  type SlideTheme,
} from "../utils/slides";
import { displayDeck } from "../utils/deck-math";
import { svgPng } from "../utils/client-runtime";

type Source = {
  deck: CampusDeck;
  theme: SlideTheme;
  uploads: ReadonlyMap<string, string>;
};

// The same scene drives previews, handouts and the image the student saves to their phone.
// Build detached, clone just the SVG and release the React root and all event handlers.
async function scenes({ deck, theme, uploads }: Source, only?: number) {
  const { title, slides } = paginateSlides(await displayDeck(deck));
  const picture = deckPictures(uploads);
  const images = new Map<string, string>();
  const records: { svg: SVGSVGElement; notes: string }[] = [];
  const container = document.createElement("div");
  const root = createRoot(container);
  try {
    for (const [index, page] of slides.entries()) {
      if (only !== undefined && only !== index) continue;
      if (page.image && !images.has(page.image))
        images.set(page.image, (await picture(page.image)).data);
      flushSync(() =>
        root.render(
          <DeckStage
            page={page}
            index={index}
            total={slides.length}
            title={title}
            theme={theme}
            images={images}
            onChange={() => {}}
          />,
        ),
      );
      const svg = container.querySelector("svg")?.cloneNode(true) as
        | SVGSVGElement
        | undefined;
      if (!svg) throw new Error("第 " + (index + 1) + " 页未排版完成。");
      svg.removeAttribute("class");
      svg.setAttribute("width", "1280");
      svg.setAttribute("height", "720");
      records.push({ svg, notes: page.notes });
    }
  } finally {
    root.unmount();
  }
  if (!records.length) throw new Error("没有可保存的幻灯片。");
  return records;
}
export async function slidePicture(source: Source, index: number) {
  const [item] = await scenes(source, index);
  return svgPng(new XMLSerializer().serializeToString(item.svg), 2);
}
const sheetStyle = `
 *{box-sizing:border-box}body{margin:0;color:#1d3336;font:11pt/1.6 "Microsoft YaHei","PingFang SC",sans-serif;background:#fff}
 svg{display:block;width:100%;height:auto}
 figure{margin:0;break-inside:avoid;page-break-inside:avoid}
 figcaption{white-space:pre-wrap;overflow-wrap:anywhere;padding:2mm 0 5mm;orphans:2;widows:2}
 nav{position:sticky;top:0;background:#fff;padding:14px;text-align:center}button{font:inherit;padding:8px 20px;background:#1a7065;color:white;border:0;border-radius:14px}
 @media screen{body{background:#e9f2f1}figure{max-width:1000px;margin:12px auto;background:white}figcaption{padding:20px}}
 @media print{nav{display:none}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
`;
export async function printSlides(
  popup: Window,
  source: Source,
  handout: boolean,
) {
  try {
    popup.opener = null;
    const doc = popup.document;
    doc.title = source.deck.title + (handout ? " · 演讲讲义" : " · 幻灯片");
    doc.documentElement.lang = "zh-CN";
    const style = doc.createElement("style");
    style.textContent =
      sheetStyle +
      (handout
        ? "@page{size:A4 portrait;margin:13mm 16mm}@media print{figure{margin-bottom:4mm}figure>svg{max-width:172mm;margin:auto}}"
        : "@page{size:320mm 180mm;margin:0}@media print{figure{break-after:page}figure:last-child{break-after:auto}figure>svg{width:320mm;height:179.85mm}}");
    doc.head.append(style);
    const nav = doc.createElement("nav");
    nav.textContent = "正在准备配图和文字…";
    doc.body.append(nav);
    const records = await scenes(source);
    if (popup.closed) throw new Error("打印窗口已关闭。");
    for (const item of records) {
      const figure = doc.createElement("figure");
      figure.append(doc.importNode(item.svg, true));
      if (handout && item.notes) {
        const caption = doc.createElement("figcaption");
        caption.textContent = item.notes;
        figure.append(caption);
      }
      doc.body.append(figure);
    }
    // Printing before fonts or SVG images resolve produces blank frames on mobile.
    const seen = new Set<string>();
    for (const image of doc.querySelectorAll("svg image")) {
      const src = image.getAttribute("href");
      if (!src || seen.has(src)) continue;
      seen.add(src);
      const file = doc.createElement("img");
      file.src = src;
      await file.decode();
    }
    await doc.fonts.ready;
    await new Promise((resolve) => setTimeout(resolve, 90));
    if (popup.closed) throw new Error("打印窗口已关闭。");
    const print = doc.createElement("button");
    print.textContent = handout
      ? "打印讲义 / 存为 PDF"
      : "打印幻灯片 / 存为 PDF";
    print.onclick = () => popup.print();
    nav.replaceChildren(print);
    doc.documentElement.dataset.slidesReady = "true";
    if (typeof popup.print === "function") popup.print();
  } catch (e) {
    if (!popup.closed) popup.close();
    throw e;
  }
}
