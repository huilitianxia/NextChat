import type { CampusSlide } from "./deck-schema";
import type { PartChange, PartTarget } from "./report-draft";

export function slideTargets(slide: CampusSlide) {
  const fields: PartTarget[] = [
    { id: "title", label: "本页标题", original: slide.title },
  ];
  if (slide.subtitle)
    fields.push({ id: "subtitle", label: "副标题", original: slide.subtitle });
  slide.bullets.forEach((original, i) =>
    fields.push({ id: "b" + i, label: "要点 " + (i + 1), original }),
  );
  slide.grid?.forEach((row, r) =>
    row.forEach((original, c) =>
      fields.push({
        id: "r" + r + "c" + c,
        label: "表格 " + String.fromCharCode(65 + c) + (r + 1),
        original,
      }),
    ),
  );
  if (slide.notes)
    fields.push({ id: "notes", label: "演讲备注", original: slide.notes });
  return fields;
}

export function reviseSlide(
  slide: CampusSlide,
  targets: PartTarget[],
  edits: PartChange[],
): CampusSlide {
  const current = slideTargets(slide);
  const copy = {
    ...slide,
    bullets: slide.bullets.slice(),
    grid: slide.grid?.map((r) => r.slice()),
  };
  const applied = new Set<string>();
  for (const { id, before, after } of edits) {
    if (
      applied.has(id) ||
      !targets.some((p) => p.id === id && p.original === before) ||
      !current.some((p) => p.id === id && p.original === before)
    )
      throw new Error("未能核对指定的要点，请重新选择。");
    applied.add(id);
    const limit =
      id === "notes"
        ? 20000
        : id === "title"
        ? 200
        : id === "subtitle"
        ? 800
        : id.startsWith("r")
        ? 120
        : 4000;
    if (
      typeof after !== "string" ||
      !after.trim() ||
      after.length > limit ||
      /[\x00-\x08\x0b-\x1f]|upload:\/\/|!\[|<\/?export_doc/i.test(after) ||
      (id !== "notes" && after.includes("\n"))
    )
      throw new Error("请保留原有结构，单个要点需在长度范围内。");
    if (id === "title" || id === "subtitle" || id === "notes")
      copy[id] = after.trim();
    else if (id.startsWith("b"))
      copy.bullets[Number(id.slice(1))] = after.trim();
    else {
      const [r, c] = id.slice(1).split("c").map(Number);
      copy.grid![r][c] = after.trim();
    }
  }
  return copy;
}
