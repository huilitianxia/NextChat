import { chartTable, checkChart, type LessonChart } from "./lesson-chart";
export type SlideLayout =
  | "title"
  | "bullets"
  | "two-column"
  | "steps"
  | "focus";
export type CampusSlide = {
  title: string;
  subtitle: string;
  bullets: string[];
  notes: string;
  image?: string;
  grid?: string[][];
  chart?: LessonChart;
  layout: SlideLayout;
};
export type CampusDeck = { title: string; slides: CampusSlide[] };
export type SlideTheme = "academic" | "tech" | "clay" | "iris";
const string = (value: unknown, max = 4000) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";
export function parseSlides(value: unknown): CampusDeck {
  const raw = Array.isArray(value) ? value : (value as any)?.slides;
  if (!Array.isArray(raw) || !raw.length || raw.length > 40)
    throw new Error("演示文稿需要 1–40 张幻灯片。");
  const slides = raw.map((slide: any, index: number): CampusSlide => {
    if (!slide || typeof slide.title !== "string" || !slide.title.trim())
      throw new Error(`第 ${index + 1} 页缺少标题。`);
    if (slide.grid !== undefined) {
      const cells = slide.grid;
      if (
        !Array.isArray(cells) ||
        !cells.length ||
        cells.length > 6 ||
        !Array.isArray(cells[0]) ||
        !cells[0].length ||
        cells[0].length > 6 ||
        cells.some(
          (r: unknown) =>
            !Array.isArray(r) ||
            r.length !== cells[0].length ||
            r.some((c) => typeof c !== "string" || c.length > 240),
        ) ||
        slide.chart ||
        slide.image ||
        slide.bullets?.length
      )
        throw new Error("表格页只接受最多 6 行 6 列的短数据，请拆分后再试。");
    }
    if (slide.chart && slide.image)
      throw new Error("请将图表与照片安排在不同的页。");
    const bullets = slide.bullets ?? slide.bullet_points ?? [];
    if (
      !Array.isArray(bullets) ||
      bullets.some((item: unknown) => typeof item !== "string") ||
      bullets.length > 40
    )
      throw new Error(`第 ${index + 1} 页要点格式无效。`);
    if (
      slide.image &&
      (typeof slide.image !== "string" ||
        !/^upload:\/\/img_[1-9]\d{0,8}$/.test(slide.image))
    )
      throw new Error("第 " + (index + 1) + " 页的图片编号无效。");
    if (
      slide.title.length > 200 ||
      (typeof slide.subtitle === "string" && slide.subtitle.length > 800) ||
      String(slide.notes ?? slide.speaker_notes ?? "").length > 20000 ||
      bullets.some((item: string) => item.length > 4000)
    )
      throw new Error("单页文字过长，请拆分内容。");
    return {
      title: slide.title.trim(),
      ...(slide.grid
        ? { grid: slide.grid.map((r: string[]) => r.slice()) }
        : {}),
      ...(slide.image ? { image: slide.image } : {}),
      ...(slide.chart ? { chart: checkChart(slide.chart) } : {}),
      subtitle: string(slide.subtitle, 800),
      bullets: bullets.map((item: string) => item.trim()).filter(Boolean),
      notes: string(slide.notes ?? slide.speaker_notes, 20000),
      layout: ["title", "bullets", "two-column", "steps", "focus"].includes(
        slide.layout ?? slide.layout_hint,
      )
        ? slide.layout ?? slide.layout_hint
        : "bullets",
    };
  });
  return {
    title: string((value as any)?.title, 160) || slides[0].title,
    slides,
  };
}

export type PresentationDraft = {
  theme: SlideTheme;
  deck: CampusDeck;
  source: string;
};
export function presentationKey(input: string) {
  let value = 2166136261;
  for (let i = 0; i < input.length; i++)
    value = Math.imul(value ^ input.charCodeAt(i), 16777619);
  return input.length + "-" + (value >>> 0).toString(36);
}
export function readDraft(value: unknown): PresentationDraft | undefined {
  if (!value || typeof value !== "object") return;
  const v = value as Record<string, unknown>;
  if (
    typeof v.source !== "string" ||
    !/^\d{1,8}-[a-z\d]{1,10}$/.test(v.source) ||
    !["academic", "tech", "clay", "iris"].includes(String(v.theme)) ||
    typeof v.theme !== "string"
  )
    return;
  try {
    const deck = parseSlides(v.deck);
    if (JSON.stringify(deck).length > 200000) return;
    return { source: v.source, theme: v.theme as SlideTheme, deck };
  } catch {
    return;
  }
}
export type DeckBinding = {
  draft?: PresentationDraft;
  onSave?: (value?: PresentationDraft) => void;
  getImages?: () => ReadonlyMap<string, string>;
};

// Do not expose incremental JSON as chat prose. A malformed completed reply stays readable as code.
export function readSlideReply(text: string, streaming = false) {
  if (text.length > 200000 || !/slides/i.test(text)) return;
  const start = /^ {0,3}(\x60{3,}|~{3,})(slides|json)[ \t]*\r?\n/im.exec(text);
  if (!start) return;
  const rest = text.slice(start.index + start[0].length);
  if (
    start[2].toLowerCase() !== "slides" &&
    !/^\s*\{[\s\S]{0,350}?"slides"\s*:\s*\[/i.test(rest)
  )
    return;
  const intro = text.slice(0, start.index).trim();
  const end = new RegExp(
    "^ {0,3}" + start[1][0] + "{" + start[1].length + ",}[ \\t]*\\r?$",
    "m",
  ).exec(rest);
  if (streaming) return { note: intro, loading: true };
  try {
    const deck = parseSlides(JSON.parse(end ? rest.slice(0, end.index) : rest));
    const tail = end ? rest.slice(end.index + end[0].length).trim() : "";
    // A second slide block is not safe to conceal or merge automatically.
    if (/^(?:\x60{3,}|~{3,})slides/im.test(tail)) return;
    return {
      note: [intro, tail].filter(Boolean).join("\n\n"),
      deck,
      loading: false,
    };
  } catch {
    return;
  }
}

// If the model still responded with just a slide deck to a multi-format
// request, recover the actual text and chart data without another paid turn.
export function reportFromDeck(deck: CampusDeck) {
  return deck.slides
    .map((s, i) =>
      [
        !i && s.title === deck.title ? "" : "## " + s.title,
        s.subtitle,
        s.image ? "![配图 " + (i + 1) + "](" + s.image + ")" : "",
        s.bullets.map((p) => "- " + p).join("\n"),
        s.chart ? chartTable(s.chart) : "",
        s.notes,
      ]
        .filter(Boolean)
        .join("\n\n"),
    )
    .filter(Boolean)
    .join("\n\n");
}
