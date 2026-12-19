// Keep the historic attachment cache accessible across app upgrades.
// Do not precache account pages, model responses, access codes or API traffic.
const CHATGPT_NEXT_WEB_FILE_CACHE = "chatgpt-next-web-file";
const nativeRecovery =
  new URL(self.location.href).searchParams.get("recovery") === "native";
function nanoid() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
}

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});
self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

// An inline recovery screen still works when CacheStorage is full. A WebView
// may display an intercepted 503 as a successful page, so it opts out below.
function offline() {
  return new Response(
    `<!doctype html><html lang="zh-CN"><head>
    <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover,interactive-widget=resizes-content">
    <meta name="theme-color" content="#fdfdfb"><title>校园工作台</title>
    <style>
      body{margin:0;min-height:100dvh;background:#fdfdfb;color:#183630;display:grid;place-items:center;font:16px/1.6 system-ui,sans-serif}
      main{margin:24px;text-align:center;max-width:25em}h1{font-size:23px}p{color:#566b73;margin-bottom:28px}
      button{border:none;border-radius:16px;background:#246f67;color:white;padding:13px 36px;font:inherit}
    </style></head><body><main><h1>暂时无法连接校园工作台</h1>
    <p>请检查网络，连接恢复后再试一次。</p>
    <form method="get"><button>重新加载</button></form></main>
    <script>
      // The share token or requested tool lives only in the browser fragment.
      // Never copy the URL into the response or send it to the server.
      document.querySelector("form").addEventListener("submit", function (e) {
        e.preventDefault();
        window.location.reload();
      });
    </script></body></html>`,
    {
      status: 503,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
      },
    },
  );
}

function jsonify(data) {
  return new Response(JSON.stringify(data), {
    headers: { "content-type": "application/json" },
  });
}

async function upload(request, url) {
  const formData = await request.formData();
  const file = formData.get("file");
  if (!(file instanceof Blob)) return jsonify({ code: 1, msg: "请选择文件" });
  const suffix = file.name?.split(".").pop();
  const offered =
    !suffix || suffix === "blob" ? file.type.split("/").pop() : suffix;
  const ext = /^[a-z0-9]{1,12}$/i.test(offered || "") ? offered : "bin";
  const fileUrl = `${url.origin}/api/cache/${nanoid()}.${ext}`;
  const cache = await caches.open(CHATGPT_NEXT_WEB_FILE_CACHE);
  await cache.put(
    new Request(fileUrl),
    new Response(file, {
      headers: {
        "content-type": file.type,
        "content-length": file.size,
        "cache-control": "no-cache", // file already store in disk
        server: "ServiceWorker",
        "Content-Security-Policy": "default-src 'none'; sandbox",
        "X-Content-Type-Options": "nosniff",
      },
    }),
  );
  return jsonify({ code: 0, data: fileUrl });
}

async function remove(request) {
  const cache = await caches.open(CHATGPT_NEXT_WEB_FILE_CACHE);
  await cache.delete(request.url);
  return jsonify({ code: 0 });
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (
    !nativeRecovery &&
    request.mode === "navigate" &&
    request.destination === "document" &&
    request.method === "GET" &&
    url.pathname === "/"
  ) {
    event.respondWith(
      fetch(request)
        .then((response) =>
          [502, 503, 504].includes(response.status) ? offline() : response,
        )
        .catch(offline),
    );
    return;
  }
  if (!url.pathname.startsWith("/api/cache/")) return;
  if (request.method === "GET") {
    event.respondWith(
      caches
        .open(CHATGPT_NEXT_WEB_FILE_CACHE)
        .then((cache) => cache.match(request))
        .then((file) => file || new Response(null, { status: 404 })),
    );
  } else if (
    request.method === "POST" &&
    url.pathname === "/api/cache/upload"
  ) {
    event.respondWith(upload(request, url));
  } else if (request.method === "DELETE") {
    event.respondWith(remove(request));
  }
});
