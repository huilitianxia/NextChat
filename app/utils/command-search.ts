type NamedAction = { title: string; keywords: string };

const normalize = (text: string) =>
  text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s·._-]+/g, "");

// Exact names (including “做 PPT” / “做ppt”) lead lists of aliases. A
// multi-word query may mix discipline, software and exercise name.
export function commandMatches<T extends NamedAction>(
  actions: readonly T[],
  query: string,
): T[] {
  const whole = normalize(query);
  if (!whole) return query.trim() ? [] : actions.slice();
  const parts = query.trim().split(/\s+/).map(normalize).filter(Boolean);
  const hits: { action: T; rank: number }[] = [];
  for (const action of actions) {
    const title = normalize(action.title);
    const aliases = action.keywords.split(/\s+/).map(normalize);
    const rank =
      title === whole
        ? 0
        : title.startsWith(whole)
        ? 1
        : title.includes(whole)
        ? 2
        : aliases.includes(whole)
        ? 3
        : aliases.some((word) => word.includes(whole))
        ? 4
        : parts.length > 1 &&
          parts.every(
            (token) =>
              title.includes(token) ||
              aliases.some((word) => word.includes(token)),
          )
        ? 5
        : -1;
    if (rank >= 0) hits.push({ action, rank });
  }
  return hits.sort((a, b) => a.rank - b.rank).map(({ action }) => action);
}
