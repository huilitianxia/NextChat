// Some in-app browsers implement AbortController but not AbortSignal.throwIfAborted.
export function checkAbort(signal?: AbortSignal) {
  if (!signal) return;
  if (typeof signal.throwIfAborted === "function") {
    signal.throwIfAborted();
    return;
  }
  if (signal.aborted)
    throw signal.reason ?? new DOMException("操作已取消。", "AbortError");
}
