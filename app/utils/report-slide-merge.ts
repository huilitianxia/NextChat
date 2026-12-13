import {
  parseSlides,
  type CampusDeck,
  type PresentationDraft,
} from "./deck-schema";
import type { ReportModel } from "./report-model";
import { reportSlides } from "./report-deck";
import { slideKey } from "./report-files";

const equal = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);
/** Three-way merge over validated deck data. A local edit and a report edit
 * may commute only if they change distinct fields, bullets or table cells.
 * Never guess where a removed/reordered element should go. */
export function mergeDeckChanges(
  before: CampusDeck,
  next: CampusDeck,
  local: CampusDeck,
): CampusDeck | undefined {
  const conflict = Symbol();
  function visit(a: unknown, b: unknown, c: unknown): unknown {
    if (equal(a, b) || equal(b, c)) return c;
    if (equal(a, c)) return b;
    if (Array.isArray(a) && Array.isArray(b) && Array.isArray(c)) {
      if (a.length !== b.length || a.length !== c.length) throw conflict;
      return a.map((item, i) => visit(item, b[i], c[i]));
    }
    if (
      a &&
      b &&
      c &&
      typeof a === "object" &&
      typeof b === "object" &&
      typeof c === "object" &&
      ![a, b, c].some(Array.isArray)
    ) {
      const left = a as Record<string, unknown>,
        right = b as Record<string, unknown>,
        mine = c as Record<string, unknown>;
      const keys = new Set([
        ...Object.keys(left),
        ...Object.keys(right),
        ...Object.keys(mine),
      ]);
      return Object.fromEntries(
        [...keys].map((k) => [k, visit(left[k], right[k], mine[k])]),
      );
    }
    throw conflict;
  }
  try {
    const deck = parseSlides(visit(before, next, local));
    return JSON.stringify(deck).length <= 200000 ? deck : undefined;
  } catch {
    return;
  }
}
export async function rebaseSlides(
  before: ReportModel,
  next: ReportModel,
  draft: PresentationDraft,
) {
  const previous = await reportSlides(before);
  const current = await reportSlides(next);
  const result = mergeDeckChanges(previous, current, draft.deck);
  return result
    ? { source: slideKey(next.draft), deck: result, theme: draft.theme }
    : undefined;
}
