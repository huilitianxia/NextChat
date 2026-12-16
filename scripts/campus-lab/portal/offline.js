const el = (id) => document.getElementById(id);
const { files, output } = JSON.parse(el("kit").textContent);
const checked = new Map();
const total = files.reduce((n, a) => n + a.size, 0);
const label = (size) => (size / 1e6).toFixed(1) + " MB";
let active, saved;
function progress(percent, text) {
  el("meter").value = percent;
  el("percent").textContent = Math.floor(percent) + "%";
  el("progress-text").textContent = text;
}
function showFetch() {
  let bytes = 0;
  for (const data of checked.values()) bytes += data.length;
  progress((70 * bytes) / total, `已核对 ${checked.size}/${files.length} 个文件 · ${label(bytes)}`);
}
async function request(file, signal) {
  const child = new AbortController();
  const cancel = () => child.abort();
  signal.addEventListener("abort", cancel, { once: true });
  const timeout = setTimeout(cancel, 30000);
  try {
    const response = await fetch("../" + file.name, {
      signal: child.signal,
      redirect: "error",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      cache: "no-cache",
    });
    if (!response.ok) throw Error("network");
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.byteLength !== file.size) throw Error("mismatch");
    const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    if (Array.from(hash, (x) => x.toString(16).padStart(2, "0")).join("") !== file.sha)
      throw Error("mismatch");
    return bytes;
  } finally {
    signal.removeEventListener("abort", cancel);
    clearTimeout(timeout);
  }
}
async function collect(signal) {
  const todo = files.filter((file) => !checked.has(file.name));
  async function next() {
    while (todo.length && !signal.aborted) {
      const file = todo.shift();
      for (let i = 0; i < 2; i++) {
        try {
          const bytes = await request(file, signal);
          if (signal.aborted) return;
          checked.set(file.name, bytes);
          showFetch();
          break;
        } catch (error) {
          if (signal.aborted) return;
          if (i === 1) throw error;
          await new Promise((resolve) => setTimeout(resolve, 680));
          if (signal.aborted) return;
        }
      }
    }
  }
  await Promise.all([next(), next(), next()]);
}
function pack(signal) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(
      new Blob([el("builder").textContent], { type: "text/javascript" }),
    );
    let worker, timer;
    function stop() {
      clearTimeout(timer);
      worker?.terminate();
      signal.removeEventListener("abort", cancel);
      URL.revokeObjectURL(url);
    }
    function cancel() {
      stop();
      reject(Error("pack"));
    }
    try {
      timer = setTimeout(cancel, 1000 * 120);
      worker = new Worker(url);
      signal.addEventListener("abort", cancel, { once: true });
      worker.onerror = worker.onmessageerror = cancel;
      worker.onmessage = ({ data: { stage, value, data } }) => {
        if (stage === "done") {
          stop();
          resolve(data);
        } else if (stage === "verify") {
          progress(70 + (10 * value) / output.length, `核对离线文件 · ${value}/${output.length}`);
        } else if (stage === "zip") {
          progress(80 + (19 * value) / 100, "正在打包，可留在本页等一会儿");
        } else cancel();
      };
      worker.postMessage({ input: checked, output });
    } catch {
      cancel();
    }
  });
}
function status(message, kind) {
  el("status").textContent = message;
  el("panel").dataset.phase = kind;
  el("prepare").hidden = kind === "busy" || kind === "ready";
  el("stop").hidden = kind !== "busy";
  el("save").hidden = kind !== "ready";
  el("track").hidden = kind === "idle";
  el("refresh").hidden = kind !== "error";
}
function interrupt() {
  if (!active) return;
  const old = active;
  active = null;
  old.abort();
  showFetch();
  el("prepare").textContent = "继续准备";
  status("已暂停。保留这个页面，就能从刚才的进度继续。", "paused");
}
async function start() {
  if (active || saved) return;
  const task = new AbortController();
  active = task;
  status("正在下载并核对文件，请保持这个页面打开。", "busy");
  showFetch();
  try {
    await collect(task.signal);
    if (task.signal.aborted) return;
    el("status").textContent = "全部下载完毕，正在这台设备上制作压缩包。";
    const bytes = await pack(task.signal);
    if (task.signal.aborted) return;
    saved = URL.createObjectURL(new Blob([bytes], { type: "application/zip" }));
    const save = el("save");
    save.href = saved;
    save.textContent = "保存 ZIP · " + label(bytes.length);
    el("traffic").textContent = output.length + " 个文件 · 已就绪";
    checked.clear();
    progress(100, "离线文件全部核对通过");
    status("准备好了。点「保存 ZIP」，下载后按下方步骤解压。", "ready");
    save.focus({ preventScroll: true });
    active = null;
  } catch (error) {
    if (task.signal.aborted) return;
    active = null;
    task.abort();
    showFetch();
    const message =
      error.message === "mismatch"
        ? "文件与当前版本不符，可能刚更新过。请刷新本页后重新准备。"
        : error.message === "pack"
        ? "这台设备暂时无法打包。请关闭其他大文件后重试，或改用电脑上的浏览器。"
        : "连接中断，已保留本页核对过的文件。网络恢复后点「继续准备」。";
    el("prepare").textContent = "继续准备";
    status(message, "error");
  }
}
el("prepare").onclick = start;
el("stop").onclick = interrupt;
el("save").onclick = () => {
  el("status").textContent = "下载完成后到「下载」文件夹找校园工作台压缩包。需要时可再次保存。";
};
el("refresh").onclick = () => location.reload();
if (globalThis.crypto?.subtle && globalThis.Worker) el("prepare").disabled = false;
else
  el("status").textContent =
    "浏览器暂时无法核对离线文件。请使用电脑上的新版浏览器，通过网站原地址打开。";
window.addEventListener("pagehide", (e) => {
  interrupt();
  if (!e.persisted && saved) URL.revokeObjectURL(saved);
});
