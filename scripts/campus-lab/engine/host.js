// Only frames created by the same-origin chat shell have this marker. Plain
// links and the file:// distribution retain their original local behaviour.
const frame = typeof window !== "undefined" && window.frameElement;
export const hosted = !!frame?.hasAttribute?.("data-campus-tool");

export function toChat(detail) {
  if (!hosted) return false;
  return !frame.dispatchEvent(new CustomEvent("campus:from-tool", { detail, cancelable: true }));
}

export function fromChat(handler) {
  if (!hosted) return;
  document.documentElement.dataset.hosted = "true";
  document.addEventListener("campus:tool", (event) => {
    if (event.target !== document || event.defaultPrevented || !event.detail) return;
    // Clone in the receiving realm so local File checks work without trusting
    // cross-window prototypes. Nothing is posted to a server or a global bus.
    const request = structuredClone(event.detail);
    if (handler(request)) event.preventDefault();
  });
}

// Changes inside a tool must not add browser history entries in front of the
// parent app's Back button. Standalone lessons keep their usual URL navigation.
export function goToTopic(key) {
  if (hosted) location.replace("#" + key);
  else location.hash = key;
}

export function previewQuestion(title, text, hint) {
  if (!hosted || document.querySelector("dialog[open]")) return false;
  const dialog = document.createElement("dialog");
  dialog.setAttribute("aria-label", title);
  dialog.className = "campus-question";
  dialog.innerHTML = `<h2></h2><p></p>
    <textarea aria-label="提问草稿" rows="9" maxlength="8000"></textarea>
    <p role="status">不附带原文件。放入草稿后，仍需自己点发送。</p>
    <div><button type="button" class="outline">取消</button>
    <button type="button" class="primary">加入对话草稿</button></div>`;
  dialog.querySelector("h2").textContent = title;
  dialog.querySelector("p").textContent = hint;
  const field = dialog.querySelector("textarea");
  field.value = text.slice(0, 8000);
  dialog.querySelector(".outline").onclick = () => dialog.close();
  dialog.querySelector(".primary").onclick = () => {
    const value = field.value.trim();
    if (value && value.length <= 8000 && toChat({ type: "draft", text: value })) {
      dialog.close();
      return;
    }
    dialog.querySelector('[role="status"]').textContent = value
      ? "没连到原对话。可以复制这段话，返回对话后粘贴。"
      : "请先填入提问。";
  };
  dialog.onclose = () => dialog.remove();
  document.body.append(dialog);
  dialog.showModal();
  return true;
}
