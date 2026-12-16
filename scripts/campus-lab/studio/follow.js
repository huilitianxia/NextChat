import { $, esc, valueOf, button } from "./base.js";
const order = {
  rate: [0, 1],
  vapor: [0, 2],
  vle: [2, 3],
  trays: [1, 2],
  heat: [0, 1],
  curve: [2, 3],
  effect: [0, 1],
  release: [1, 2],
  peak: [0, 1],
  repeat: [0, 1],
  pipe: [1, 2],
  filter: [0, 2],
  syslab: [1, 2],
  spectrum: [2, 3],
  scope: [0, 3],
  sound: [1, 2],
  views: [2, 3],
  logic: [0, 1],
  counter: [1, 2],
  trace: [1, 2],
};
const query = typeof matchMedia === "function" ? matchMedia("(max-width:760px)") : null;
export function follow(result, def) {
  const target = $("follow");
  if (!target) return;
  target.replaceChildren();
  target.hidden = true;
  if (!query?.matches || !result || !result.metrics?.length || !order[def.id]) return;
  const chart = $("figure").querySelector("svg.chart");
  if (!chart && !result.pending) return;
  const data = order[def.id].map((i) => result.metrics[i]).filter(Boolean);
  const records = data
    .map(
      ([label, n, u]) =>
        "<div><span>" + esc(label) + "</span><strong>" + esc(valueOf(n, u)) + "</strong></div>",
    )
    .join("");
  const copy = chart?.cloneNode(true);
  if (copy) {
    copy.setAttribute("aria-hidden", "true");
    copy.querySelectorAll("[data-act], [tabindex]").forEach((e) => {
      e.removeAttribute("data-act");
      e.removeAttribute("tabindex");
    });
  }
  target.innerHTML =
    '<div class="followGraph"></div><div class="followValues">' +
    records +
    "</div>" +
    button("backPlot", "看图", "quiet", "chart");
  if (copy) target.firstElementChild.append(copy);
  else target.firstElementChild.textContent = "出图中…";
  target.hidden = false;
}
export function watchLayout(ctx) {
  query?.addEventListener("change", () => {
    const { result, def } = ctx();
    if (def) follow(result, def);
  });
  const stage = document.querySelector(".workspace .stage");
  const refresh = () => stage.classList.toggle("tall", stage.offsetHeight > window.innerHeight - 85);
  if (typeof ResizeObserver === "function") new ResizeObserver(refresh).observe(stage);
  window.addEventListener("resize", refresh);
  refresh();
}
