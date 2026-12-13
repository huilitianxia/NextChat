import type { PDFDocument, PDFImage } from "pdf-lib";
import type { ReportModel } from "./report-model";
import { mathPrintCss } from "./report-export";

// Per preview only. No equation, photo, or derived bitmap is stored globally.
export type EquationBuffer = {
  data: ArrayBuffer;
  width: number;
  height: number;
  baseline: number;
};
export type EquationCache = Map<string, EquationBuffer>;
export type Equation =
  | { image: PDFImage; width: number; height: number; baseline: number }
  | { fallback: string };

export function equationId(text: string, display: boolean) {
  return (display ? "D" : "I") + text;
}

// Keep Chinese prose and table cells selectable. Only the equations are
// rasterised. One self-contained KaTeX sprite per batch avoids fetching or
// decoding twenty webfonts once for each subscript on a phone.
export async function renderEquations(
  pdf: PDFDocument,
  model: ReportModel,
  signal?: AbortSignal,
  cache?: EquationCache,
) {
  const math = new Map<string, { text: string; display: boolean }>();
  for (const block of model.blocks)
    for (const piece of "rows" in block ? block.rows.flat() : [block]) {
      const display = piece.part.kind === "formula";
      for (const run of piece.runs)
        if (run.math)
          math.set(equationId(run.text, display), { text: run.text, display });
    }
  const result = new Map<string, Equation>();
  let bytes = 0;
  if (cache) {
    for (const [key, entry] of cache) {
      if (!math.has(key)) {
        cache.delete(key);
        continue;
      }
      signal?.throwIfAborted();
      bytes += entry.data.byteLength;
      result.set(key, {
        image: await pdf.embedPng(entry.data),
        width: entry.width,
        height: entry.height,
        baseline: entry.baseline,
      });
      math.delete(key);
    }
  }
  if (!math.size) return result;
  const [{ default: katex }, { readableEquation }] = await Promise.all([
    import("katex"),
    import("./word-math"),
  ]);
  async function linear(key: string) {
    const line = await readableEquation(math.get(key)!.text);
    result.set(key, {
      fallback: line
        .replace(/^【公式线性表示】/, "")
        .replace(/₍/g, "_(")
        .replace(/₎/g, ")")
        .replace(/⋅/g, "·")
        .replace(/ℝ/g, "R")
        .replace(/ℤ/g, "Z"),
    });
  }
  const css = await mathPrintCss(document).catch(() => "");
  const root = document.createElement("div");
  root.style.cssText =
    "position:fixed;left:-20000px;top:0;pointer-events:none;visibility:hidden;white-space:nowrap;font:20px/1.15 serif;";
  root.setAttribute("aria-hidden", "true");
  const measurement = document.createElement("style");
  const rules =
    ".eq-item {display:inline-block;vertical-align:baseline;padding:3px 4px;box-sizing:border-box;font:20px/1.15 serif;white-space:nowrap;color:#172B29}.eq-item .katex{font-size:1em!important;white-space:nowrap}.eq-item .katex-display{display:inline-block!important;margin:0!important;overflow:visible!important}";
  measurement.textContent = rules;
  root.append(measurement);
  document.body.append(root);
  try {
    const pending: { key: string; node: HTMLElement; mark: HTMLElement }[] = [];
    for (const [key, { text, display }] of math) {
      signal?.throwIfAborted();
      if (text.length > 12000) {
        await linear(key);
        continue;
      }
      const node = document.createElement("span");
      node.className = "eq-item";
      try {
        katex.render(text, node, {
          output: "html",
          displayMode: display,
          throwOnError: true,
          trust: false,
          strict: "ignore",
          maxExpand: 1000,
          maxSize: 20,
        });
        const mark = document.createElement("span");
        mark.style.cssText =
          "display:inline-block;width:0;height:0;vertical-align:baseline";
        node.append(mark);
        root.append(node, document.createElement("br"));
        pending.push({ key, node, mark });
      } catch {
        await linear(key);
      }
    }
    root.getBoundingClientRect();
    await document.fonts.ready;
    const scale = 2.5;
    const serialize = new XMLSerializer();
    type Tile = {
      key: string;
      node: HTMLElement;
      width: number;
      height: number;
      baseline: number;
      y: number;
    };
    let batch: Tile[] = [],
      w = 1,
      h = 0;

    // In WebKit a decoded SVG foreignObject can have no painted pixels.
    // Redraw just the isolated equation layer with the existing canvas
    // renderer. Never clone a user's chat, screenshots or unrelated iframes.
    async function drawLayer(layer: HTMLElement) {
      const { default: capture } = await import("html2canvas");
      signal?.throwIfAborted();
      layer.style.cssText +=
        ";position:fixed;left:-10000px;top:0;pointer-events:none;width:" +
        w +
        "px;height:" +
        h +
        "px";
      layer.setAttribute("aria-hidden", "true");
      document.body.appendChild(layer);
      try {
        await document.fonts.ready;
        return await capture(layer, {
          foreignObjectRendering: false,
          backgroundColor: null,
          scale,
          width: w,
          height: h,
          logging: false,
          imageTimeout: 4500,
          ignoreElements: (node) =>
            !(
              layer.contains(node) ||
              node.contains(layer) ||
              document.head.contains(node)
            ),
          onclone: (_cloned, node) => {
            node.style.left = "0px";
            node.style.top = "0px";
          },
        });
      } finally {
        layer.remove();
      }
    }
    async function flush() {
      if (!batch.length) return;
      const layer = document.createElement("div");
      layer.style.cssText =
        "position:relative;font:20px/1.15 serif;white-space:nowrap";
      const style = document.createElement("style");
      style.textContent = css + "\n" + rules;
      layer.append(style);
      for (const tile of batch) {
        const el = tile.node.cloneNode(true) as HTMLElement;
        el.style.cssText = "position:absolute;top:" + tile.y + "px;left:0";
        layer.append(el);
      }
      const svg =
        '<svg xmlns="http://www.w3.org/2000/svg" width="' +
        Math.ceil(w * scale) +
        '" height="' +
        Math.ceil(h * scale) +
        '" viewBox="0 0 ' +
        w +
        " " +
        h +
        '"><foreignObject width="100%" height="100%">' +
        serialize.serializeToString(layer) +
        "</foreignObject></svg>";

      const image = new Image();
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      function sample(src: CanvasImageSource, t: Tile) {
        if (!ctx) return false;
        canvas.width = Math.ceil(t.width * scale);
        canvas.height = Math.ceil(t.height * scale);
        ctx.drawImage(src, 0, -t.y * scale);
        const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        for (let k = 3; k < pixels.length; k += 4)
          if (pixels[k] > 48) return true;
        return false;
      }
      let second: HTMLCanvasElement | undefined;
      try {
        let nativeReady = false;
        if (css)
          try {
            image.src =
              "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
            await image.decode();
            nativeReady = batch.every((tile) => sample(image, tile));
          } catch {
            /* Fall through to the ordinary canvas renderer. */
          }
        signal?.throwIfAborted();
        if (!nativeReady) second = await drawLayer(layer);
        for (const t of batch) {
          signal?.throwIfAborted();
          if (!sample(second ?? image, t)) {
            await linear(t.key);
            continue;
          }
          const data = await new Promise<Blob | null>((resolve) =>
            canvas.toBlob(resolve, "image/png"),
          );
          if (!data) {
            await linear(t.key);
            continue;
          }
          const buffer = await data.arrayBuffer();
          const png = await pdf.embedPng(buffer);
          if (
            cache &&
            cache.size < 300 &&
            bytes + buffer.byteLength < 3 * 1024 * 1024
          ) {
            bytes += buffer.byteLength;
            cache.set(t.key, {
              data: buffer,
              width: t.width / 20,
              height: t.height / 20,
              baseline: t.baseline / 20,
            });
          }
          result.set(t.key, {
            image: png,
            width: t.width / 20,
            height: t.height / 20,
            baseline: t.baseline / 20,
          });
        }
      } catch {
        signal?.throwIfAborted();
        for (const t of batch) if (!result.has(t.key)) await linear(t.key);
      } finally {
        canvas.width = canvas.height = 0;
        if (second) second.width = second.height = 0;
        image.removeAttribute("src");
      }
      batch = [];
      w = 1;
      h = 0;
    }
    for (const { key, node, mark } of pending) {
      const rect = node.getBoundingClientRect();
      const width = Math.ceil(rect.width) + 2,
        height = Math.ceil(rect.height / 2) * 2 + 2;
      if (!rect.width || !rect.height || width > 1450 || height > 900) {
        await linear(key);
        continue;
      }
      if (h + height > 950) await flush();
      batch.push({
        key,
        node,
        width,
        height,
        baseline: mark.getBoundingClientRect().top - rect.top,
        y: h,
      });
      w = Math.max(w, width);
      h += height;
    }
    await flush();
    return result;
  } finally {
    root.remove();
  }
}
