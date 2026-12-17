// Keep an unfinished editor only within this frame and this exercise instance.
// Reusing its actual controls preserves selection, validation and local handlers.
// Closing / cancelling a form explicitly never runs through this path.
const supported = new Set(["sheet", "spot", "angle", "ask"]);

export function lessonEditors(dialog) {
  const parked = new WeakMap();
  return {
    canKeep(type) {
      return dialog.open && supported.has(type);
    },
    has: (s) => parked.has(s),
    keep(s, type, handler) {
      if (!this.canKeep(type)) return;
      const scroll = dialog.querySelector("#dialogScroll")?.scrollTop || 0;
      const focus = dialog.contains(document.activeElement) ? document.activeElement : null;
      const toast = dialog.querySelector("#dialogNotice");
      if (toast) toast.hidden = true;
      const nodes = Array.from(dialog.childNodes);
      const resume = {
        className: dialog.className,
        oninput: dialog.oninput,
        onchange: dialog.onchange,
        onpaste: dialog.onpaste,
      };
      parked.set(s, { type, nodes, handler, resume, focus, scroll });
    },
    restore(s) {
      const saved = parked.get(s);
      if (!saved || dialog.open) return;
      parked.delete(s);
      const { resume, focus, scroll, nodes } = saved;
      Object.assign(dialog, resume);
      dialog.replaceChildren(...nodes);
      dialog.showModal();
      // Do not pop up a mobile keyboard just for resuming a task.
      if (focus?.isConnected && matchMedia("(pointer: fine)").matches)
        focus.focus({ preventScroll: true });
      const area = dialog.querySelector("#dialogScroll");
      if (area) area.scrollTop = scroll;
      return { type: saved.type, handler: saved.handler };
    },
  };
}
