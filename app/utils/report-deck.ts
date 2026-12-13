import { parseSlides, type CampusDeck, type CampusSlide } from "./deck-schema";
import { textWidth } from "./deck-scene";
import { workbookRows, type Piece, type ReportModel } from "./report-model";

// Keep the full explanation in speaker notes when only the lead sentence
// fits beside an image. No model call or invented reading is involved.
function excerpt(value: string, limit: number) {
  if (textWidth(value) <= limit) return value;
  const sentences = value.split(/(?<=[。！？；])\s*/u);
  let first = "";
  for (const sentence of sentences) {
    if (textWidth(first + sentence) > limit) break;
    first += sentence;
  }
  return first || value;
}
function phrase(p: Piece) {
  return p.runs
    .map((r) => (r.math ? "$" + r.text + "$" : r.text))
    .join("")
    .replace(/\s*\n\s*/g, " ")
    .trim();
}

export async function reportSlides(model: ReportModel): Promise<CampusDeck> {
  const slides: CampusSlide[] = [];
  const title = model.draft.title;
  let heading = title,
    points: string[] = [],
    image = "",
    part = 0;
  function append(values: Partial<CampusSlide>) {
    if (slides.length >= 40)
      throw new Error(
        "内容超过 40 张原稿，请按章节拆开制作 PPT。Word、PDF 与 Excel 可单独下载。",
      );
    slides.push({
      title: heading + (part ? " · 续 " + (part + 1) : ""),
      subtitle: "",
      notes: "",
      layout: "bullets",
      bullets: [],
      ...values,
    });
    part++;
  }
  append({ layout: "title" });
  part = 0;
  function flush() {
    if (!image && !points.length) return;
    const text = points.map((p) => excerpt(p, image ? 53 : 78));
    const notes = text.some((s, i) => s !== points[i])
      ? points.join("\n\n")
      : "";
    append({
      bullets: text,
      notes,
      ...(image ? { image } : {}),
      layout:
        text.length === 1 && textWidth(text[0]) <= 48 ? "focus" : "bullets",
    });
    points = [];
    image = "";
  }
  const matrices = model.tables.length ? await workbookRows(model) : [];
  for (const b of model.blocks) {
    if ("rows" in b) {
      const rows = matrices[b.sheet];
      if (!rows.length) continue;
      // A line naming the table belongs on the slide with its measurements.
      const caption =
        points.length &&
        /^表\s*[0-9一二三四五六七八九十]/.test(points[points.length - 1])
          ? points.pop()
          : "";
      flush();
      const cols = rows.reduce((m, r) => Math.max(m, r.length), 0);
      for (let col = 1; col < cols || col === 1; col += 5) {
        const subset = rows.map((r) => [
          r[0] ?? "",
          ...Array.from(
            { length: Math.min(5, cols - col) },
            (_, i) => r[col + i] ?? "",
          ),
        ]);
        const long = subset.some((row) => row.some((s) => textWidth(s) > 24));
        if (subset.some((row) => row.some((s) => textWidth(s) > 90))) {
          for (const r of subset.slice(1)) {
            points = r.map((s, i) => [subset[0][i], s].join(" · "));
            flush();
          }
          continue;
        }
        const count = long ? 2 : 5;
        for (let i = 1; i < subset.length || i === 1; i += count)
          append({
            grid: [subset[0], ...subset.slice(i, i + count)],
            subtitle: caption || "",
          });
      }
      continue;
    }
    if (b.part.kind === "title") continue;
    const value = phrase(b);
    if (b.part.kind === "heading") {
      flush();
      heading = value || title;
      part = 0;
      continue;
    }
    if (b.part.image) {
      flush();
      image = b.part.image;
      if (value && !/^图\s*\d+(?:\s*·\s*上传图片)?$/.test(value))
        points.push(value);
      continue;
    }
    if (!value) continue;
    if (
      !points.length &&
      !image &&
      slides.length === 1 &&
      /^(姓名|班级|学号).{0,135}$/.test(value)
    ) {
      slides[0].subtitle = value;
      continue;
    }
    if (/^图\s*\d+\s*/.test(value) && points[points.length - 1] === value)
      continue;
    if (points.length >= (image ? 3 : 4)) flush();
    points.push(value);
  }
  flush();
  if (slides.length === 1 && !slides[0].subtitle)
    throw new Error("还没有可排版的正文，请补充要点后重试。");
  return parseSlides({ title, slides });
}
