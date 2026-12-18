// Updates do not reload active conversations; the worker claims clients.
if ("serviceWorker" in navigator) {
  const start = async () => {
    try {
      // The Android host injects this object before document scripts run.
      // Keep attachment storage there, but let WebViewClient own failed loads.
      const nativeRecovery =
        typeof window.CampusFileSink?.postMessage === "function" ||
        typeof window.CampusSaveURL === "function";
      const registration = await navigator.serviceWorker.register(
        nativeRecovery
          ? "/serviceWorker.js?recovery=native"
          : "/serviceWorker.js",
        { updateViaCache: "none" },
      );
      await navigator.serviceWorker.ready;
      window._SW_ENABLED = !!navigator.serviceWorker.controller;
      navigator.serviceWorker.addEventListener("controllerchange", () => {
        window._SW_ENABLED = !!navigator.serviceWorker.controller;
      });
      registration.update().catch(() => {});
    } catch {
      window._SW_ENABLED = false;
    }
  };
  if (document.readyState === "loading")
    window.addEventListener("DOMContentLoaded", start, { once: true });
  else start();
}
