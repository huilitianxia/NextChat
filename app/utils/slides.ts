import { displayDeck } from "./deck-math";
import { chartTable, chartLimits } from "./lesson-chart";
import { codeBlocks } from "./doc-io";
import {
  composeSlide,
  THEMES,
  containImage,
  textWidth,
  type SlideLayer,
} from "./deck-scene";
import {
  parseSlides,
  type CampusSlide,
  type CampusDeck,
  type SlideTheme,
} from "./deck-schema";
export { parseSlides } from "./deck-schema";
export type {
  SlideLayout,
  CampusDeck,
  CampusSlide,
  SlideTheme,
} from "./deck-schema";
export function detectSlides(markdown: string): CampusDeck | null {
  if (markdown.length > 200000) return null;
  const fences = codeBlocks(markdown);
  const block = fences.find(
    (item) =>
      item.language === "slides" ||
      (item.language === "json" && /"slides"\s*:\s*\[/.test(item.code)),
  );
  if (block) {
    try {
      return parseSlides(JSON.parse(block.code.trim().replace(/^\uFEFF/, "")));
    } catch {
      return null;
    }
  }
  if (fences.length || !/^\s*---\s*$/m.test(markdown)) return null;
  const parts = markdown
    .split(/^\s*---\s*$/m)
    .map((part) => part.trim())
    .filter(Boolean);
  if (
    parts.length < 2 ||
    parts.length > 40 ||
    parts.some((part) => !/^#{1,3}\s+\S/.test(part))
  )
    return null;
  try {
    return parseSlides(
      parts.map((part) => {
        const [heading, ...lines] = part.split("\n");
        const noteIndex = lines.findIndex((line) =>
          /^(?:notes?|备注|演讲备注)\s*[:：]/i.test(line),
        );
        const content = noteIndex < 0 ? lines : lines.slice(0, noteIndex);
        return {
          title: heading.replace(/^#+\s*/, ""),
          bullets: content
            .map((line) => line.replace(/^\s*(?:[-*+] |\d+\. )/, "").trim())
            .filter(Boolean),
          notes:
            noteIndex < 0
              ? ""
              : lines
                  .slice(noteIndex)
                  .join("\n")
                  .replace(/^[^:：]*[:：]\s*/, ""),
        };
      }),
    );
  } catch {
    return null;
  }
}
export type DeckPage = CampusSlide & { origin: number };
export function paginateSlides(deck: CampusDeck): {
  title: string;
  slides: DeckPage[];
} {
  const slides: DeckPage[] = [];
  for (const [origin, slide] of deck.slides.entries()) {
    const narrow =
      !!slide.chart ||
      !!slide.image ||
      slide.layout === "two-column" ||
      slide.layout === "steps";
    const limit =
      slide.layout === "steps" && !slide.image ? 36 : narrow ? 56 : 84;
    const longSubtitle =
      !slide.grid &&
      textWidth(slide.subtitle) > (slide.layout === "title" ? 108 : 86);
    const lines = [...(longSubtitle ? [slide.subtitle] : []), ...slide.bullets];
    let group: string[] = [],
      weight = 0,
      part = 0;
    function flush() {
      if (slides.length >= 160)
        throw new Error("内容过长，请拆成多份演示文稿。");
      slides.push({
        ...slide,
        origin,
        subtitle: longSubtitle ? "" : slide.subtitle,
        title: slide.title + (part ? " · 续 " + (part + 1) : ""),
        bullets: group,
        layout:
          slide.layout === "title" && group.length ? "bullets" : slide.layout,
      });
      part++;
      group = [];
      weight = 0;
    }
    for (const raw of lines) {
      let segment = "",
        width = 0;
      function append() {
        if (!segment) return;
        const cost = Math.ceil(width / (narrow ? 19 : 36)) + 0.45;
        if (
          group.length &&
          (weight + cost > (narrow ? 7.8 : 8.5) ||
            group.length >=
              (slide.layout === "steps" || slide.layout === "two-column"
                ? 4
                : 5))
        )
          flush();
        weight += cost;
        group.push(segment);
        segment = "";
        width = 0;
      }
      for (const c of raw) {
        const w = textWidth(c);
        if (width + w > limit) append();
        segment += c;
        width += w;
      }
      append();
    }
    if (group.length || !part) flush();
  }
  return { title: deck.title, slides };
}

export function deckOutline(deck: CampusDeck) {
  return deck.slides
    .map((s) =>
      [
        "# " + s.title,
        s.subtitle,
        s.bullets.map((b) => "- " + b).join("\n"),
        s.chart ? chartTable(s.chart) : "",
        s.grid
          ? [s.grid[0], s.grid[0].map(() => "---"), ...s.grid.slice(1)]
              .map(
                (row) =>
                  "| " +
                  row.map((cell) => cell.replace(/\|/g, "\\|")).join(" | ") +
                  " |",
              )
              .join("\n")
          : "",
        s.image ? "![配图](" + s.image + ")" : "",
        s.notes ? "演讲备注：" + s.notes : "",
      ]
        .filter(Boolean)
        .join("\n\n"),
    )
    .join("\n\n---\n\n");
}

export function shortSlideText(source: string) {
  return source
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^(?:>{1,3}\s*|[-*+]\s+|\d+[.)、]\s*)/, "")
    .replace(/\*\*|__|\x60/g, "")
    .trim();
}

// A deterministic local conversion for any reply. Never invent measurements or add citations.
export function fromReply(markdown: string, titleHint = ""): CampusDeck {
  const slides: CampusSlide[] = [];
  let heading = "",
    points: string[] = [],
    page = 0,
    image = "";
  const header = markdown.match(/^#{1,2}\s+(.+)$/m)?.[1];
  const title = shortSlideText(titleHint || header || "课堂汇报").slice(0, 100);
  const push = (force = false) => {
    if (!points.length && !image && !force) return;
    const layout =
      points.length === 1 && textWidth(points[0]) < 55
        ? "focus"
        : points.length === 2 && points.every((x) => textWidth(x) < 37)
        ? "two-column"
        : "bullets";
    slides.push({
      title: (heading || title) + (page ? " · 续 " + (page + 1) : ""),
      subtitle: "",
      bullets: points,
      notes: "",
      layout,
      ...(image ? { image } : {}),
    });
    if (slides.length > 39)
      throw new Error("内容超过 40 张幻灯片，请先选取重点或按章节分别制作。");
    points = [];
    image = "";
    page++;
  };
  let code = false;
  // Keep a display equation together when turning a multi-line reply into bullets.
  const source = markdown
    .replace(/\r\n?/g, "\n")
    .replace(
      /^(?:\x60{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^(?:\x60{3,}|~{3,})[ \t]*$|(?![\s\S]))|\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]/gm,
      (block) =>
        /^(?:\$\$|\\\[)/.test(block) ? block.replace(/\s*\n\s*/g, " ") : block,
    );
  for (const line of source.split("\n")) {
    let value = line.trim();
    if (
      !value ||
      /^([-*_=])\1{2,}$/.test(value) ||
      /^\|?[\s\-:|]+\|$/.test(value)
    )
      continue;
    if (/^(?:\x60{3,}|~{3,})/.test(value)) {
      code = !code;
      continue;
    }
    const next = !code && /^#{1,6}\s+(.+)$/.exec(value);
    if (next) {
      push(!!heading && !page && heading !== title);
      heading = shortSlideText(next[1]).slice(0, 145);
      page = 0;
      continue;
    }
    if (!code && value.includes("![")) {
      // A model may wrap a figure in emphasis or put two beside a paragraph.
      value = value
        .replace(
          /\x60[^\x60]*\x60|(?:\*\*|__)?!\[([^\]\n]*)\]\((upload:\/\/img_[1-9]\d*)\)(?:\*\*|__)?/g,
          (all, alt, id) => {
            if (!id) return all;
            if (image) push();
            image = id;
            if (
              alt &&
              !/^图\s*\d+(?:\s*·\s*上传图片)?$/.test(alt) &&
              !/^配图$/.test(alt)
            )
              points.push(shortSlideText(alt));
            return "";
          },
        )
        .trim();
      if (!value) continue;
    }
    const text = code
      ? line
      : shortSlideText(value)
          .replace(/^\||\|$/g, "")
          .replace(/\s*\|\s*/g, " · ");
    if (!text) continue;
    if (text.length > 4000)
      throw new Error("一段文字过长，请先按章节精简后排版。");
    if (points.length >= 4) push();
    points.push(text);
  }
  push(!!heading && !page && heading !== title);
  if (!slides.length)
    throw new Error("没有可排版的正文，请先生成包含要点的回复。");
  return parseSlides({
    title,
    slides: [{ title, layout: "title", subtitle: "" }, ...slides],
  });
}
export function deckPictures(uploads: ReadonlyMap<string, string>) {
  const assets = new Map<
    string,
    { data: string; width: number; height: number }
  >();
  async function picture(id: string) {
    const cached = assets.get(id);
    if (cached) return cached;
    const { loadPicture } = await import("./report-export");
    const p = await loadPicture(id, uploads);
    const contents = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error("幻灯片配图读取失败。"));
      reader.readAsDataURL(
        new Blob([new Uint8Array(p.data)], {
          type: p.type === "jpg" ? "image/jpeg" : "image/png",
        }),
      );
    });
    const result = { data: contents, width: p.width, height: p.height };
    assets.set(id, result);
    return result;
  }
  return picture;
}

export async function createPresentation(title: string) {
  if (typeof window === "undefined") throw new Error("请在浏览器中导出 PPT。");
  const runtime = window as unknown as {
    PptxGenJS?: typeof import("pptxgenjs").default;
  };
  if (!runtime.PptxGenJS) {
    const { loadClientScript } = await import("./client-runtime");
    await loadClientScript("/toolkit/pptxgen.bundle.js");
  }
  const PptxGenJS = runtime.PptxGenJS;
  if (!PptxGenJS) throw new Error("PPT 工具未能加载，请重试。");
  const pptx = new PptxGenJS();
  pptx.layout = "LAYOUT_WIDE";
  pptx.author = "Campus Workspace";
  pptx.subject = title;
  pptx.title = title;
  pptx.theme = {
    headFontFace: "Microsoft YaHei",
    bodyFontFace: "Microsoft YaHei",
  };
  return pptx;
}
export async function presentationBlob(
  input: CampusDeck,
  theme: SlideTheme = "academic",
  uploads: ReadonlyMap<string, string> = new Map(),
): Promise<Blob> {
  const deck = paginateSlides(await displayDeck(parseSlides(input)));
  const pptx = await createPresentation(deck.title);
  const picture = deckPictures(uploads);
  const position = ({
    x,
    y,
    w,
    h,
  }: Pick<SlideLayer, "x" | "y" | "w" | "h">) => ({
    x: x / 96,
    y: y / 96,
    w: w / 96,
    h: h / 96,
  });
  for (const [index, item] of deck.slides.entries()) {
    const slide = pptx.addSlide();
    const layers = composeSlide(
      item,
      index,
      deck.slides.length,
      deck.title,
      theme,
    );
    for (const layer of layers) {
      if (layer.kind === "chart") {
        const chart = layer.data;
        const colors = THEMES[theme];
        const limits = chartLimits(chart.values);
        const labels = chart.labels.map((l) =>
          l.replace(/[\u0000-\u001f]/g, " "),
        );
        slide.addChart(
          pptx.ChartType[chart.type],
          [{ name: chart.name, labels, values: chart.values }],
          {
            ...position(layer),
            showLegend: false,
            barDir: "col",
            showTitle: true,
            title: chart.name,
            titleFontFace: "Microsoft YaHei",
            titleFontSize: 16,
            titleColor: colors.ink,
            chartColors: [colors.accent],
            catAxisLabelColor: colors.muted,
            catAxisLabelFontFace: "Microsoft YaHei",
            catAxisLabelFontSize: chart.labels.length > 10 ? 9 : 11,
            catAxisLabelPos: "low",
            catAxisLineColor: colors.soft,
            valAxisLabelColor: colors.muted,
            valAxisLabelFontSize: 10,
            valAxisMinVal: limits.min,
            valAxisMaxVal: limits.max,
            valAxisMajorUnit: limits.step,
            valGridLine: { color: colors.soft, size: 0.7 },
            showValue: chart.labels.length <= 10,
            dataLabelColor: colors.ink,
            dataLabelFontSize: 10,
            dataLabelPosition: chart.type === "line" ? "t" : "outEnd",
            lineSize: 3,
          },
        );
      } else if (layer.kind === "image") {
        const img = await picture(layer.id);
        slide.addImage({
          ...position(containImage(layer, img.width, img.height)),
          data: img.data,
          altText: "配图 " + layer.id.slice(9),
        });
      } else if (layer.kind === "text") {
        slide.addText(layer.text, {
          ...position(layer),
          fontSize: layer.size * 0.75,
          color: layer.color,
          bold: layer.bold,
          fontFace: "Microsoft YaHei",
          lang: "zh-CN",
          margin: 0,
          paraSpaceBefore: 0,
          paraSpaceAfter: 0,
          align: layer.align,
          fit: "shrink",
          valign: "middle",
          wrap: true,
          objectName: "可编辑文字",
        });
      } else {
        slide.addShape(
          layer.kind === "rect" ? pptx.ShapeType.rect : pptx.ShapeType.ellipse,
          {
            ...position(layer),
            line: { transparency: 100 },
            fill: { color: layer.color },
            objectName: "版式",
          },
        );
      }
    }
    slide.addNotes(item.notes || "");
  }
  return (await pptx.write({ outputType: "blob", compression: true })) as Blob;
}
