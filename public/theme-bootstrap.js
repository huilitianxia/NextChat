// Apply the last verified identity's appearance before the first paint.
(function () {
  // Only initial same-origin app scripts can reveal the recovery form early.
  // A delayed CSS fallback also works when this script itself is unavailable.
  var retriedRuntime = false;
  function failed(event) {
    var script = event.target;
    if (
      !script ||
      script.tagName !== "SCRIPT" ||
      !script.src.startsWith(location.origin + "/_next/static/chunks/")
    )
      return;
    var url = new URL(script.src);
    // WebKit can reuse a failed preload after a manual reload. Retry only
    // the build's same-origin runtime, once, with a distinct cache key.
    if (
      !retriedRuntime &&
      /^\/_next\/static\/chunks\/webpack-[a-f0-9]+\.js$/.test(url.pathname)
    ) {
      retriedRuntime = true;
      url.searchParams.set("campus-retry", "1");
      var retry = document.createElement("script");
      retry.src = url.href;
      if (script.crossOrigin !== null) retry.crossOrigin = script.crossOrigin;
      if (script.integrity) retry.integrity = script.integrity;
      if (script.nonce) retry.nonce = script.nonce;
      document.head.appendChild(retry);
      return;
    }
    document.documentElement.setAttribute("data-boot-failed", "");
  }
  window.addEventListener("error", failed, true);
  window.addEventListener(
    "load",
    function () {
      window.removeEventListener("error", failed, true);
    },
    { once: true },
  );
  var value = {};
  try {
    var id = localStorage.getItem("nextchat:appearance:identity");
    if (id && /^[a-zA-Z0-9_-]{1,100}$/.test(id))
      value =
        JSON.parse(
          localStorage.getItem(
            "nextchat:user:" + id + ":workspace-preferences",
          ) || "{}",
        ) || {};
  } catch (_) {}
  var mode = ["light", "dark"].includes(value.mode) ? value.mode : "auto";
  var dark =
    mode === "dark" ||
    (mode === "auto" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  document.documentElement.dataset.palette = [
    "green",
    "blue",
    "purple",
    "paper",
  ].includes(value.palette)
    ? value.palette
    : "green";
  document.documentElement.style.colorScheme = dark ? "dark" : "light";
})();
