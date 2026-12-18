// Injected only on the two workbench HTTPS origins. Native messages always
// leave the top-level page, including for same-origin course iframes.
(function () {
  "use strict";
  if (window !== window.top) {
    try { window.top.CampusBindFrame(window); } catch (_) { /* isolated frame */ }
    return;
  }
  if (window.CampusSaveURL) return;

  let bridge, pending;
  let queue = Promise.resolve();
  const bound = new WeakSet();

  function connect(channel) {
    bridge = channel;
    channel.onmessage = function (event) {
      let reply;
      try { reply = JSON.parse(event.data); } catch (_) { return; }
      if (!pending || reply.id !== pending.id) return;
      const current = pending;
      pending = null;
      clearTimeout(current.timer);
      if (reply.ok) current.resolve();
      else current.reject(new Error("Save rejected"));
    };
  }
  if (window.CampusFileSink) connect(window.CampusFileSink);
  else window.addEventListener("message", function (event) {
    if (!bridge && !event.source && event.data === "campus-file-port" && event.ports.length === 1) {
      connect(event.ports[0]);
    }
  });

  function post(id, action, payload) {
    return new Promise(function (resolve, reject) {
      const timer = setTimeout(function () {
        pending = null;
        reject(new Error("Save timed out"));
      }, 120000);
      pending = {id, timer, resolve, reject};
      try { bridge.postMessage(JSON.stringify(Object.assign({id, action}, payload))); }
      catch (error) { clearTimeout(timer); pending = null; reject(error); }
    });
  }

  function chunk(part) {
    return new Promise(function (resolve, reject) {
      const reader = new FileReader();
      reader.onload = function () { resolve(String(reader.result).split(",")[1]); };
      reader.onerror = reader.onabort = function () { reject(new Error("Read failed")); };
      reader.readAsDataURL(part);
    });
  }

  function save(url, name, owned) {
    if (!bridge || !url) return false;
    const local = /^(blob:|data:)/i.test(url);
    if (!local && !/^https:\/\/(?:[a-z0-9-]+\.)*20060426\.xyz(?::443)?\//i.test(url)) return false;
    // Acquire the object before FileSaver revokes the temporary URL.
    const file = local && (owned || fetch(url).then(function (response) {
      if (!response.ok) throw new Error("Blob unavailable");
      return response.blob();
    }).catch(function () { return null; }));
    queue = queue.then(async function () {
      const id = Array.from(crypto.getRandomValues(new Uint32Array(3))).join("-");
      if (!local) return post(id, "url", {url, name});
      const blob = await file;
      if (!blob) {
        await post(id, "begin", {size: -1});
        return;
      }
      await post(id, "begin", {name, type: blob.type, size: blob.size});
      let seq = 0;
      const step = 96 * 1024;
      try {
        for (let pos = 0; pos < blob.size; pos += step) {
          const data = await chunk(blob.slice(pos, pos + step));
          await post(id, "chunk", {seq: seq++, data});
        }
        await post(id, "end", {seq});
      } catch (_) {
        await post(id, "abort", {});
      }
    }).catch(function () { /* Android reports failed or denied saves. */ });
    return true;
  }

  function install(win) {
    try {
      if (!win || win.location.origin !== location.origin ||
          (win !== window && !win.location.pathname.startsWith("/campus-lab/"))) return;
      const doc = win.document;
      if (bound.has(doc)) return;
      bound.add(doc);
      // Keep the object only for the lifetime of the page's own URL.
      const blobs = new Map();
      const create = win.URL.createObjectURL.bind(win.URL);
      const revoke = win.URL.revokeObjectURL.bind(win.URL);
      win.URL.createObjectURL = function (object) {
        const url = create(object);
        if (object instanceof win.Blob) blobs.set(url, object);
        return url;
      };
      win.URL.revokeObjectURL = function (url) {
        blobs.delete(url);
        return revoke(url);
      };
      function download(anchor) {
        return anchor && anchor.hasAttribute("download") && save(anchor.href, anchor.download, blobs.get(anchor.href));
      }
      const anchor = win.HTMLAnchorElement.prototype;
      const click = anchor.click, dispatch = anchor.dispatchEvent;
      // Exporters also click detached anchors, which never bubble to document.
      anchor.click = function () {
        if (!this.isConnected && download(this)) return;
        return click.apply(this, arguments);
      };
      anchor.dispatchEvent = function (event) {
        if (event.type === "click" && !this.isConnected && download(this)) return false;
        return dispatch.apply(this, arguments);
      };
      doc.addEventListener("click", function (event) {
        const link = event.target.closest && event.target.closest("a[download]");
        if (!event.defaultPrevented && download(link)) event.preventDefault();
      }, true);
      doc.addEventListener("load", function (event) {
        if (event.target.tagName === "IFRAME") install(event.target.contentWindow);
      }, true);
      doc.querySelectorAll("iframe").forEach(function (frame) { install(frame.contentWindow); });
    } catch (_) { /* Foreign or sandboxed frames have no access to this bridge. */ }
  }

  window.CampusSaveURL = save;
  window.CampusBindFrame = install;
  install(window);
})();
