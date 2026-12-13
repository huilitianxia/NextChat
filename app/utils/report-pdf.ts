import {
  PDFDocument,
  rgb,
  type PDFFont,
  type PDFImage,
  type PDFPage,
} from "pdf-lib";
import { documentTypeface } from "./document-typeface";
import { loadPicture } from "./report-export";
import { documentName } from "./report-draft";
import type { Piece, ReportModel, Run } from "./report-model";
import {
  renderEquations,
  equationId,
  type Equation,
  type EquationCache,
} from "./report-equations";

export const A4 = { width: 595.28, height: 841.89 };
export type Area = {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
};
export type Proof = { blob: Blob; pages: Area[][]; linear: number };
const ink = rgb(0.095, 0.15, 0.16),
  deep = rgb(0.03, 0.24, 0.23),
  accent = rgb(0.05, 0.43, 0.38);
const muted = rgb(0.27, 0.35, 0.38),
  lineColor = rgb(0.81, 0.86, 0.86),
  tint = rgb(0.91, 0.96, 0.95),
  pale = rgb(0.975, 0.986, 0.985);
const margin = 50,
  right = A4.width - margin,
  inner = right - margin,
  top = 50,
  bottom = A4.height - 55;
type Inline = {
  width: number;
  bold?: boolean;
  code?: boolean;
  text?: string;
  image?: PDFImage;
  up: number;
  down: number;
};
type Line = {
  items: Inline[];
  up: number;
  down: number;
  width: number;
  height: number;
};
const sumHeight = (lines: Line[]) => lines.reduce((h, l) => h + l.height, 0);

function composer(
  font: PDFFont,
  equations: Map<string, Equation>,
  leading: number,
  widths: Map<string, number>,
) {
  function width(s: string, size: number) {
    let x = 0;
    for (const c of s) {
      let v = widths.get(c);
      if (v === undefined) {
        v = font.widthOfTextAtSize(c, 1);
        widths.set(c, v);
      }
      x += v;
    }
    return x * size;
  }
  return (input: Run[], size: number, space: number, display = false) => {
    const lines: Line[] = [];
    let items: Inline[] = [],
      used = 0;
    function flush(force = false) {
      if (!items.length && !force) return;
      const up = items.reduce((x, r) => Math.max(x, r.up), size * 0.88),
        down = items.reduce((x, r) => Math.max(x, r.down), size * 0.25);
      lines.push({
        items,
        up,
        down,
        height: Math.max(size * leading, up + down + size * 0.15),
        width: used,
      });
      items = [];
      used = 0;
    }
    function add(atom: Inline) {
      if (used + atom.width > space + 0.01 && items.length) flush();
      if (!used && atom.text === " " && !atom.code) return;
      used += atom.width;
      const prev = items[items.length - 1];
      if (
        prev?.text &&
        atom.text &&
        prev.bold === atom.bold &&
        prev.code === atom.code
      ) {
        prev.text += atom.text;
        prev.width += atom.width;
      } else items.push(atom);
    }
    for (const run of input) {
      let text = run.text;
      if (run.math) {
        const e = equations.get(equationId(text, display));
        if (!e) throw new Error("公式排版失败，请检查该公式。");
        if ("image" in e) {
          const factor = Math.min(size * 1.07, space / e.width, 210 / e.height);
          add({
            image: e.image,
            width: e.width * factor,
            up: e.baseline * factor,
            down: (e.height - e.baseline) * factor,
          });
          continue;
        }
        text = e.fallback;
      }
      const tokens =
        text
          .replace(/\r\n?/g, "\n")
          .replace(/\t/g, "    ")
          .match(/[a-zA-Z0-9_]+(?:[.,][0-9]+)*%?|[^\n]|[\n]/gu) ?? [];
      for (let i = 0; i < tokens.length; i++) {
        const s = tokens[i];
        if (s === "\n") {
          flush(true);
          continue;
        }
        const next = tokens[i + 1],
          w = width(s, size);
        const atom = {
          bold: run.bold,
          code: run.code,
          up: size * 0.88,
          down: size * 0.25,
        };
        // Keep Chinese closing punctuation on the preceding line where possible.
        if (
          next &&
          /^[，。！？；：、）】》”’%]$/.test(next) &&
          used + w + width(next, size) > space
        )
          flush();
        if (w > space)
          for (const c of s) add({ ...atom, width: width(c, size), text: c });
        else add({ ...atom, width: w, text: s });
      }
    }
    flush(!lines.length);
    return lines;
  };
}

export async function reportPdf(
  model: ReportModel,
  images: ReadonlyMap<string, string>,
  signal?: AbortSignal,
  cache?: EquationCache,
): Promise<Proof> {
  const { draft, blocks } = model;
  const pdf = await PDFDocument.create();
  pdf.setTitle(documentName(draft.title));
  const equations = await renderEquations(pdf, model, signal, cache);
  const plain: string[] = ["0123456789 /"];
  for (const b of blocks)
    for (const p of "rows" in b ? b.rows.flat() : [b]) {
      if (p.prefix) plain.push(p.prefix);
      for (const r of p.runs)
        if (!r.math) plain.push(r.text.replace(/\r/g, ""));
    }
  let linear = 0;
  for (const eq of equations.values())
    if ("fallback" in eq) {
      plain.push(eq.fallback);
      linear++;
    }
  const type = await documentTypeface(plain);
  pdf.registerFontkit(type.fontkit);
  const font = await pdf.embedFont(type.bytes, { subset: false });
  const pictures = new Map<string, PDFImage>();
  // Measure only the requested layout by default. For an explicit page
  // target, try bounded changes without redrawing fonts, equations or images.
  const baseSize =
    draft.spacing === "compact" ? -2 : draft.spacing === "relaxed" ? 2 : 0;
  const widths = new Map<string, number>();
  async function layOut(step: number, paint: boolean) {
    const compact = step < 0;
    const textSize = 11 + 0.48 * step,
      leading = 1.64 + (compact ? 0.084 : 0.12) * step;
    const gap = 8 + (compact ? 1.35 : 2.5) * step;
    const compose = composer(font, equations, leading, widths);
    const pages: Area[][] = [];
    let page: PDFPage,
      y = top,
      areas: Area[] = [];
    const flip = () => {
      if (pages.length >= 250) throw new Error("超过 250 页，请分章节导出。");
      if (paint) page = pdf.addPage([A4.width, A4.height]);
      y = top;
      areas = [];
      pages.push(areas);
    };
    const ensure = (min: number) => {
      if (y > top + 0.1 && y + min > bottom + 0.01) flip();
    };
    const hit = (
      id: string,
      x: number,
      at: number,
      width: number,
      height: number,
    ) => {
      const last = areas[areas.length - 1];
      if (last?.id === id && last.x === x && last.width === width)
        last.height = at + height - last.y;
      else areas.push({ id, x, y: at, width, height });
    };
    function rect(
      x: number,
      at: number,
      width: number,
      height: number,
      fill: ReturnType<typeof rgb>,
      border = false,
    ) {
      if (!paint) return;
      page.drawRectangle({
        x,
        y: A4.height - at - height,
        width,
        height,
        color: fill,
        ...(border ? { borderWidth: 0.43, borderColor: lineColor } : {}),
      });
    }
    function write(
      line: Line,
      size: number,
      x: number,
      at: number,
      color = ink,
    ) {
      if (!paint) return;
      const baseline =
        A4.height - at - (line.height - line.up - line.down) / 2 - line.up;
      for (const item of line.items) {
        if (item.image)
          page.drawImage(item.image, {
            x,
            y: baseline - item.down,
            width: item.width,
            height: item.up + item.down,
          });
        else if (item.text) {
          if (item.code)
            rect(
              x,
              A4.height - baseline - item.up,
              item.width,
              item.up + item.down,
              tint,
            );
          page.drawText(item.text, {
            x,
            y: baseline,
            size,
            font,
            color: item.bold ? deep : color,
          });
        }
        x += item.width;
      }
    }
    async function photo(ref: string) {
      const saved = pictures.get(ref);
      if (saved) return saved;
      signal?.throwIfAborted();
      const image = await loadPicture(ref, images);
      const pic =
        image.type === "jpg"
          ? await pdf.embedJpg(image.data)
          : await pdf.embedPng(image.data);
      pictures.set(ref, pic);
      return pic;
    }
    const fitPhoto = (pic: PDFImage) =>
      pic.scaleToFit((inner - 2) * (step === -3 ? 0.87 : 1), 332 + step * 40);
    async function paragraph(piece: Piece, reserve = 0) {
      const p = piece.part,
        isTitle = p.kind === "title",
        head = p.kind === "heading",
        centered = p.kind === "formula" || p.kind === "caption",
        code = p.kind === "code";
      const size = isTitle
        ? 21
        : head
        ? (piece.level ?? 2) <= 2
          ? 15
          : 13
        : p.kind === "formula"
        ? 14
        : code
        ? 9.5
        : p.kind === "caption"
        ? 10
        : textSize;
      const indent = head ? 10 : piece.prefix ? 16 : code ? 6 : 0;
      const lines = compose(
        piece.runs,
        size,
        inner - indent - (code ? 6 : 0),
        p.kind === "formula",
      );
      if (p.image) {
        const pic = await photo(p.image),
          fit = fitPhoto(pic);
        const x = (A4.width - fit.width) / 2;
        ensure(fit.height + 5 + Math.min(55, sumHeight(lines)) + reserve);
        if (paint)
          page.drawImage(pic, {
            x,
            y: A4.height - y - fit.height,
            width: fit.width,
            height: fit.height,
          });
        hit(p.id, margin, y, inner, fit.height + 5);
        y += fit.height + 5;
      }
      const lead = head && y > top ? gap * 0.65 : 0;
      ensure(
        lead +
          sumHeight(lines.slice(0, 2)) +
          (p.image ? 0 : Math.max(head || isTitle ? 55 : 0, reserve)),
      );
      if (y > top) y += lead;
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        ensure(
          line.height +
            (i > 0 && i + 2 === lines.length ? lines[i + 1].height : 0),
        );
        if (head)
          rect(margin, y + line.height * 0.19, 2.8, line.height * 0.62, accent);
        if (code) rect(margin, y, inner, line.height, pale);
        if (!i && piece.prefix)
          write(
            compose([{ text: piece.prefix.trim() }], size, 30)[0],
            size,
            margin,
            y,
            accent,
          );
        write(
          line,
          size,
          centered ? (A4.width - line.width) / 2 : margin + indent,
          y,
          head || isTitle ? deep : p.kind === "caption" ? muted : ink,
        );
        hit(p.id, margin, y, inner, line.height);
        y += line.height;
      }
      if (isTitle) {
        rect(margin, y + 5, inner, 0.7, lineColor);
        rect(margin, y + 4, 50, 2, accent);
        y += 12;
      }
      y += gap;
    }

    function table(rows: Piece[][]) {
      const count = rows.reduce((m, r) => Math.max(m, r.length), 0);
      if (!count) return;
      // Repeat the row key when a wide table spans several groups of columns.
      for (let first = 1; first < count || first === 1; first += 7) {
        const selection = [
          0,
          ...Array.from(
            { length: Math.min(7, count - first) },
            (_, i) => first + i,
          ),
        ];
        const size = selection.length > 6 ? 8.4 : 9.75 + step * 0.31,
          pad = 4.5 + step * 0.67;
        const weights = selection.map((col) => {
          let max = 0;
          for (const row of rows) {
            const cell = row[col];
            if (cell)
              max = Math.max(
                max,
                cell.runs.reduce(
                  (w, r) =>
                    w +
                    (r.math ? 3 : r.text.replace(/[^\x00-\x7f]/g, "aa").length),
                  0,
                ),
              );
            if (max >= 42) break;
          }
          return Math.sqrt(Math.min(42, Math.max(10, max)));
        });
        const total = weights.reduce((s, v) => s + v, 0);
        const widths = weights.map((w) => (w * inner) / total);
        const prepare = (row: Piece[]) =>
          selection.map((col, i) => ({
            id: row[col]?.part.id,
            width: widths[i],
            lines: compose(row[col]?.runs ?? [], size, widths[i] - pad * 2),
          }));
        type Row = ReturnType<typeof prepare>;
        const height = (cells: Row) =>
          Math.max(...cells.map((c) => sumHeight(c.lines))) + pad * 2;
        const header = prepare(rows[0]),
          headH = height(header);
        function draw(cells: Row, index: number) {
          const h = height(cells);
          let x = margin;
          for (const c of cells) {
            rect(
              x,
              y,
              c.width,
              h,
              index === 0 ? tint : index % 2 ? pale : rgb(1, 1, 1),
              true,
            );
            let ay = y + (h - sumHeight(c.lines)) / 2;
            for (const l of c.lines) {
              write(l, size, x + pad, ay, index === 0 ? deep : ink);
              ay += l.height;
            }
            if (c.id) hit(c.id, x, y, c.width, h);
            x += c.width;
          }
          y += h;
        }
        if (headH > bottom - top - 100)
          throw new Error("表头内容过长，请将说明文字移到表格外再导出。");
        ensure(headH + (rows[1] ? Math.min(110, height(prepare(rows[1]))) : 0));
        draw(header, 0);
        for (let i = 1; i < rows.length; i++) {
          const cells = prepare(rows[i]);
          if (height(cells) > bottom - y && y > top + headH + 0.01) {
            flip();
            draw(header, 0);
          }
          while (cells.some((c) => c.lines.length)) {
            const available = bottom - y - 2 * pad;
            const chunk = cells.map((c) => {
              let count = 0,
                room = available;
              while (count < c.lines.length && c.lines[count].height <= room) {
                room -= c.lines[count].height;
                count++;
              }
              return { ...c, lines: c.lines.splice(0, count) };
            });
            const continued = cells.some((c) => c.lines.length);
            if (chunk.some((c) => c.lines.length)) draw(chunk, i);
            else if (y <= top + headH + 0.01)
              throw new Error("表格中有超大公式，请拆分为较小的公式。");
            if (continued) {
              flip();
              draw(header, 0);
            }
          }
        }
        y += gap + 2;
      }
    }
    flip();
    const breaks = new Set(draft.breaks);
    for (const [i, b] of blocks.entries()) {
      signal?.throwIfAborted();
      const anchor = "rows" in b ? b.anchor : b.part.anchor;
      if (breaks.delete(anchor) && areas.length) flip();
      if ("rows" in b) table(b.rows);
      else {
        const following = blocks[i + 1];
        let reserve = 0;
        if (
          following &&
          "part" in following &&
          following.part.image &&
          b.part.kind === "heading"
        ) {
          reserve = fitPhoto(await photo(following.part.image)).height + 82;
        } else if (
          following &&
          "rows" in following &&
          /^表\s*[一二三四五六七八九十0-9]/.test(b.part.original)
        ) {
          reserve = 92;
        } else if (
          b.part.image &&
          following &&
          "part" in following &&
          /^图\s*[一二三四五六七八九十0-9]/.test(following.part.original)
        ) {
          reserve = 40;
        }
        await paragraph(b, reserve);
      }
    }
    return pages;
  }
  let chosen = baseSize;
  if (draft.targetPages) {
    const normal = (await layOut(0, false)).length;
    const direction = Math.sign(draft.targetPages - normal);
    chosen = 0;
    let delta = Math.abs(normal - draft.targetPages);
    for (let change = 1; change <= 3 && delta > 0; change++) {
      const attempt = change * direction;
      const count = (await layOut(attempt, false)).length;
      const distance = Math.abs(count - draft.targetPages);
      if (distance < delta) {
        delta = distance;
        chosen = attempt;
      }
    }
  }
  const pages = await layOut(chosen, true);
  pdf.getPages().forEach((p, i) => {
    const label = i + 1 + " / " + pages.length;
    p.drawLine({
      start: { x: margin, y: 39 },
      end: { x: right, y: 39 },
      thickness: 0.55,
      color: lineColor,
    });
    p.drawText(label, {
      x: right - font.widthOfTextAtSize(label, 9),
      y: 23,
      font,
      size: 9,
      color: muted,
    });
  });
  signal?.throwIfAborted();
  return {
    blob: new Blob([await pdf.save()], { type: "application/pdf" }),
    pages,
    linear,
  };
}
