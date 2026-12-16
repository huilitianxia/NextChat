import { ungzip } from "pako";
import { asset, digest, deadline } from "../engine/box.js";
// Fetch only assets emitted by the existing site build. No document or entered data is sent.
const loading = new Map();
async function read(name) {
  if (document.getElementById("file-" + name)) return asset(name);
  const address = __VENDOR_PATHS__[name],
    hash = address?.match(/^\.\.\/(?:model|study)\/assets\/[a-z]+\.([a-f0-9]{12})\.bin$/)?.[1];
  if (!hash) throw Error("这个版本缺少本机工具资源。请刷新后再试。");
  const r = await fetch(address, {
    credentials: "omit",
    redirect: "error",
    referrerPolicy: "no-referrer",
  });
  if (!r.ok) throw Error("工具未能加载。请联网后再试，或使用离线包。");
  const data = new Uint8Array(await r.arrayBuffer());
  const actual = await digest(data);
  if (actual && actual.slice(0, 12) !== hash) throw Error("所需的组件不完整。请刷新后重试。");
  return ungzip(data);
}
export function readResource(name) {
  if (!loading.has(name)) {
    const promise = deadline(read(name), 45000, "组件加载较慢。可稍后重试，或先手动填写。").catch(
      (e) => {
        loading.delete(name);
        throw e;
      },
    );
    loading.set(name, promise);
  }
  return loading.get(name);
}
