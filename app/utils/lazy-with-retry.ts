export function isChunkLoadError(error: unknown) {
  const e = error as { name?: string; message?: string };
  return /ChunkLoadError|Loading (?:CSS )?chunk .+ failed|Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i.test(
    `${e?.name || ""} ${e?.message || ""}`,
  );
}
// A failed import must never reload the page. Users can retry the component
// without losing in-memory attachments, tool progress or an active answer.
export function lazyWithRetry<T>(
  loader: () => Promise<T>,
  onExhausted?: () => void,
) {
  return async () => {
    try {
      return await loader();
    } catch (first) {
      if (!isChunkLoadError(first)) throw first;
      try {
        return await loader();
      } catch (last) {
        if (isChunkLoadError(last)) onExhausted?.();
        throw last;
      }
    }
  };
}
