// Limit requests to local, static resources. Only content-addressed files may use a stale
// HTTP cache entry. The caller verifies its hash and retries once with a fresh response.
export async function downloadStatic(
  path,
  { signal, progress, reload = false, limit = 12 * 1024 * 1024 } = {},
) {
  const ac = new AbortController();
  const abort = () => ac.abort();
  let quiet;
  const ping = () => {
    clearTimeout(quiet);
    quiet = setTimeout(abort, 32000);
  };
  const budget = setTimeout(abort, 150000);
  if (signal?.aborted) abort();
  signal?.addEventListener("abort", abort, { once: true });
  ping();
  try {
    const response = await fetch(path, {
      credentials: "omit",
      redirect: "error",
      referrerPolicy: "no-referrer",
      mode: "same-origin",
      cache: reload ? "reload" : /\.[0-9a-f]{12}\.bin$/.test(path) ? "force-cache" : "no-cache",
      signal: ac.signal,
    });
    if (!response.ok) throw Error("network");
    ping();
    if (!response.body?.getReader) {
      const file = new Uint8Array(await response.arrayBuffer());
      if (file.length > limit) throw Error("mismatch");
      progress?.(file.length);
      return file;
    }
    const reader = response.body.getReader();
    let received = 0,
      last = -1;
    const chunks = [];
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value?.length) continue;
        ping();
        received += value.length;
        if (received > limit) throw Error("mismatch");
        chunks.push(value);
        if (received - last >= 65536 || last === -1) {
          progress?.(received);
          last = received;
        }
      }
    } finally {
      reader.releaseLock();
    }
    progress?.(received);
    if (chunks.length === 1) return chunks[0];
    const joined = new Uint8Array(received);
    let offset = 0;
    for (const part of chunks) {
      joined.set(part, offset);
      offset += part.length;
    }
    return joined;
  } catch (e) {
    abort();
    throw e;
  } finally {
    clearTimeout(quiet);
    clearTimeout(budget);
    signal?.removeEventListener("abort", abort);
  }
}
