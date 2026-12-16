import { asset, getPacked } from "../engine/box.js";
const loading = new Map();
// Keep one copy per page, with failures evicted for retry.
export function readResource(name, progress) {
  if (!loading.has(name)) {
    const job = document.getElementById("file-" + name)
      ? asset(name)
      : getPacked(__VENDOR_PATHS__[name], progress);
    loading.set(
      name,
      job.catch((error) => {
        loading.delete(name);
        throw error;
      }),
    );
  }
  return loading.get(name);
}
