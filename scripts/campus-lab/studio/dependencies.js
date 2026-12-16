import { ungzip } from "pako";
import { asset, digest, deadline } from "../engine/box.js";
// Fetch only assets emitted by the existing site build. No document or entered data is sent.
const loading = new Map();
async function read(name) {
  if (document.getElementById("file-" + name)) return asset(name);
  const address = __VENDOR_PATHS__[name],
    hash = address?.match(/^\.\.\/(?:model|study|studio)\/assets\/[a-z]+\.([a-f0-9]{12})\.bin$/)?.[1];
  if (!hash) throw Error("这个版本缺少本机工具资源。请刷新后再试。");
  // Retry once, bypassing any truncated response cached by a browser or proxy.
  // Leave a failed entry out of the shared cache so the user can resume on this page.
  for (let attempt = 0; attempt < 2; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 21000);
    let downloaded = false;
    try {
      const r = await fetch(address, {
        signal: ctrl.signal,
        credentials: "omit",
        redirect: "error",
        referrerPolicy: "no-referrer",
        cache: attempt ? "reload" : "default",
      });
      if (!r.ok) throw Error("network");
      const data = new Uint8Array(await r.arrayBuffer());
      downloaded = true;
      const actual = await digest(data);
      if (actual && actual.slice(0, 12) !== hash) throw Error("integrity");
      return ungzip(data);
    } catch {
      if (attempt)
        throw Error(
          downloaded
            ? "组件下载不完整。请刷新后再试，或在校园工作台首页准备电脑离线包。"
            : "暂时连不上工具站。请检查网络后再试，或在校园工作台首页准备电脑离线包。",
        );
    } finally {
      clearTimeout(timer);
    }
    await new Promise((resolve) => setTimeout(resolve, 450));
  }
}
export function readResource(name) {
  if (!loading.has(name)) {
    const promise = deadline(read(name), 45000, "组件加载较慢。可稍后重试，或使用电脑离线包。").catch(
      (e) => {
        loading.delete(name);
        throw e;
      },
    );
    loading.set(name, promise);
  }
  return loading.get(name);
}
