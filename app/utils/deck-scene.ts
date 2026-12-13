import type { CampusSlide, SlideTheme } from "./slides";

// A single 16:9 coordinate space for the browser preview and editable PowerPoint objects.
export const CANVAS = { w: 1280, h: 720 };
export const THEMES = {
  academic: {
    name: "青藤白",
    bg: "FFFFFF",
    paper: "ECF5F2",
    soft: "D5E9E3",
    ink: "112F32",
    muted: "466960",
    accent: "006E63",
    gold: "D69848",
    on: "FFFFFF",
  },
  tech: {
    name: "午夜蓝",
    bg: "0D1A2C",
    paper: "182B45",
    soft: "223E5D",
    ink: "F4FAFF",
    muted: "AEC7E6",
    accent: "65DDD4",
    gold: "E6B872",
    on: "102635",
  },
  clay: {
    name: "陶土橙",
    bg: "FCF7EE",
    paper: "F3E8D7",
    soft: "EAD9C2",
    ink: "362928",
    muted: "70554A",
    accent: "A44628",
    gold: "C98D3E",
    on: "FFF8ED",
  },
  iris: {
    name: "鸢尾紫",
    bg: "F9F9FF",
    paper: "ECEBFB",
    soft: "D7D6F6",
    ink: "22203E",
    muted: "57547A",
    accent: "5146AE",
    gold: "ED8D64",
    on: "FFFFFF",
  },
} as const;
export type Bounds = { x: number; y: number; w: number; h: number };
export type SlideLayer = Bounds &
  (
    | { kind: "rect" | "ellipse"; color: string }
    | {
        kind: "text";
        text: string;
        size: number;
        color: string;
        bold: boolean;
        align: "left" | "center" | "right";
        lines: string[];
      }
    | { kind: "chart"; data: import("./lesson-chart").LessonChart }
    | { kind: "image"; id: string }
  );
export function textWidth(s: string) {
  let width = 0;
  for (const c of s) {
    if (/[\u0300-\u036f\uFE00-\uFE0F]/u.test(c)) continue;
    width +=
      c.codePointAt(0)! > 255
        ? 1
        : /[ ilt1.,:;|]/.test(c)
        ? 0.36
        : /[WM@]/.test(c)
        ? 0.95
        : 0.62;
  }
  return width;
}
export function wrapSlideText(value: string, limit: number) {
  const lines: string[] = [];
  for (const part of value.split(/\r?\n/)) {
    let current = "",
      used = 0;
    for (const c of part) {
      const advance = textWidth(c);
      if (current && used + advance > limit) {
        lines.push(current);
        current = "";
        used = 0;
      }
      current += c;
      used += advance;
    }
    lines.push(current);
  }
  return lines;
}
export function containImage(
  area: Bounds,
  width: number,
  height: number,
): Bounds {
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  )
    throw new Error("图片尺寸无效。");
  const scale = Math.min(area.w / width, area.h / height);
  const w = width * scale,
    h = height * scale;
  return { x: area.x + (area.w - w) / 2, y: area.y + (area.h - h) / 2, w, h };
}
export function composeSlide(
  item: CampusSlide,
  index: number,
  total: number,
  deckTitle: string,
  theme: SlideTheme,
): SlideLayer[] {
  const color = THEMES[theme],
    layers: SlideLayer[] = [];
  const box = (
    x: number,
    y: number,
    w: number,
    h: number,
    c: string,
    kind: "rect" | "ellipse" = "rect",
  ) => layers.push({ kind, color: c, x, y, w, h });
  function label(
    text: string,
    x: number,
    y: number,
    w: number,
    h: number,
    max: number,
    c = color.ink as string,
    bold = false,
    align: "left" | "center" | "right" = "left",
  ) {
    if (!text) return;
    let size = max,
      lines = wrapSlideText(text, w / (size * 1.03));
    while (size > 10 && lines.length * size * 1.31 > h) {
      size--;
      lines = wrapSlideText(text, w / (size * 1.03));
    }
    layers.push({
      kind: "text",
      text,
      lines,
      size,
      color: c,
      x,
      y,
      w,
      h,
      bold,
      align,
    });
  }
  const page = String(index + 1).padStart(2, "0");
  const cover =
    !item.grid &&
    !item.chart &&
    item.layout === "title" &&
    !item.bullets.length;
  box(0, 0, 1280, 720, color.bg);
  if (cover) {
    // A cut-paper motif made out of editable shapes only.
    if (item.image) box(900, 0, 380, 720, color.paper);
    if (item.image) {
      box(767, 76, 463, 545, color.soft);
      layers.push({
        kind: "image",
        id: item.image,
        x: 778,
        y: 87,
        w: 441,
        h: 523,
      });
    } else {
      // Editable sunrise over a wave. Each column has a common baseline.
      box(785, 94, 416, 510, color.paper);
      box(956, 158, 165, 165, color.gold, "ellipse");
      for (let j = 0; j < 25; j++) {
        const offset = (j / 24) * Math.PI;
        const y =
          349 - 65 * Math.cos(offset * 1.38) - 38 * Math.sin(offset * 2.7);
        box(747 + j * 18, y, 11, 553 - y, color.accent);
      }
      box(745, 570, 445, 2, color.muted);
      box(785, 93, 71, 3, color.gold);
    }
    box(76, 78, 65, 8, color.accent);
    box(149, 78, 13, 8, color.gold);
    const shortTitle =
      textWidth(item.title) <= 9.2 && textWidth(item.subtitle) < 30;
    label(
      item.title,
      74,
      shortTitle ? 208 : 134,
      657,
      shortTitle ? 155 : 242,
      shortTitle ? 68 : 60,
      color.ink,
      true,
    );
    label(
      item.subtitle,
      78,
      shortTitle ? 367 : 385,
      637,
      shortTitle ? 100 : 167,
      28,
      color.muted,
    );
    box(78, 620, 620, 1.8, color.soft);
    label(
      page + "   /   " + String(total).padStart(2, "0"),
      78,
      633,
      300,
      40,
      17,
      color.accent,
      true,
    );
  } else {
    box(67, 68, 11, 43, color.accent);
    label(item.title, 102, 27, 1020, 116, 43, color.ink, true);
    label(page, 1140, 45, 68, 72, 38, color.accent, true, "right");
    if (item.subtitle)
      label(item.subtitle, 101, 142, 1080, 70, 23, color.muted);
    const top = item.subtitle ? 232 : 172,
      bottom = 617,
      height = bottom - top;
    if (item.image) {
      const split = item.bullets.length > 0;
      box(split ? 730 : 70, top, split ? 479 : 1138, height, color.paper);
      layers.push({
        kind: "image",
        id: item.image,
        x: split ? 744 : 84,
        y: top + 14,
        w: split ? 451 : 1110,
        h: height - 28,
      });
    }
    const count = Math.max(1, item.bullets.length);
    const steps = item.layout === "steps" && !item.image && count > 1;
    const compare = item.layout === "two-column" && !item.image && count > 1;
    if (item.grid) {
      const rows = item.grid,
        head = rows[0];
      const weights = head.map((_, i) =>
        Math.max(6, ...rows.map((r) => Math.min(textWidth(r[i]), 30))),
      );
      const scale = 1136 / weights.reduce((s, v) => s + v, 0);
      const rowH = Math.min(138, height / rows.length),
        offset = top + (height - rowH * rows.length) / 2;
      rows.forEach((row, i) => {
        const y = offset + rowH * i;
        box(
          72,
          y,
          1136,
          rowH,
          i ? (i % 2 ? color.paper : color.bg) : color.accent,
        );
        box(72, y + rowH - 1, 1136, 1, color.soft);
        let x = 72;
        row.forEach((text, j) => {
          const w = weights[j] * scale;
          label(
            text,
            x + 10,
            y + 4,
            w - 20,
            rowH - 8,
            i ? 25 : 23,
            i ? color.ink : color.on,
            !i,
            textWidth(text) > 18 ? "left" : "center",
          );
          x += w;
        });
      });
    } else if (item.chart) {
      const split = item.bullets.length > 0;
      if (split && item.layout === "two-column" && count === 4) {
        for (let j = 0; j < 2; j++) {
          const start = top + (height * j) / 2 + 8;
          box(72, start, 366, height / 2 - 18, color.paper);
          box(
            72,
            start,
            4,
            height / 2 - 18,
            j === 1 ? color.accent : color.gold,
          );
          label(
            item.bullets[j * 2],
            98,
            start + 8,
            314,
            height * 0.15,
            22,
            color.muted,
            true,
          );
          label(
            item.bullets[j * 2 + 1].replace(
              /^([^，\n]{1,16})，\s*(\d[^，\n]{1,16})$/u,
              "$1\n$2",
            ),
            98,
            start + height * 0.15 + 10,
            314,
            height * 0.35 - 42,
            28,
            color.ink,
            true,
          );
        }
      } else if (split) {
        const row = height / count;
        item.bullets.forEach((bullet, i) => {
          box(
            74,
            top + i * row + row * 0.5 - 5,
            10,
            10,
            color.accent,
            "ellipse",
          );
          label(bullet, 104, top + i * row + 4, 360, row - 8, 23, color.ink);
        });
      }
      layers.push({
        kind: "chart",
        data: item.chart,
        x: split ? 485 : 73,
        y: top,
        w: split ? 722 : 1130,
        h: height,
      });
    } else if (steps) {
      const width = 1138 / count;
      box(75, top + 52, 1130 - width + 8, 3, color.soft);
      item.bullets.forEach((bullet, i) => {
        const left = 72 + i * width;
        box(
          left,
          top + 22,
          62,
          62,
          i === 0 ? color.accent : color.soft,
          "ellipse",
        );
        label(
          String(i + 1),
          left,
          top + 22,
          62,
          62,
          25,
          i === 0 ? color.on : color.accent,
          true,
          "center",
        );
        const pair = /^(.{2,12})[：:]\s*(.{2,})$/u.exec(bullet);
        const head = pair ? pair[1] : bullet;
        const h = height - 122;
        box(left, top + 110, width - 18, h, color.paper);
        if (pair) {
          label(
            head,
            left + 22,
            top + 121,
            width - 62,
            h * 0.36,
            28,
            color.ink,
            true,
          );
          box(left + 22, top + 110 + h * 0.41, width - 62, 2, color.soft);
          label(
            pair[2],
            left + 22,
            top + 110 + h * 0.43,
            width - 62,
            h * 0.53,
            23,
            color.muted,
          );
        } else {
          label(
            head,
            left + 18,
            top + 122,
            width - 54,
            h - 24,
            textWidth(head) < 8 ? 30 : 26,
            color.ink,
            true,
          );
        }
      });
    } else if (compare) {
      const half = Math.ceil(item.bullets.length / 2);
      for (let i = 0; i < 2; i++) {
        const group = item.bullets.slice(i * half, (i + 1) * half);
        const left = 70 + i * 580;
        box(left, top, 555, height, i ? color.paper : color.accent);
        label(
          i ? "02" : "01",
          left + 33,
          top + 18,
          130,
          66,
          32,
          i ? color.accent : color.on,
          true,
        );
        box(left + 34, top + 95, 485, 2, i ? color.soft : color.on);
        const row = (height - 125) / group.length;
        group.forEach((b, j) =>
          label(
            b,
            left + 33,
            top + 107 + row * j,
            485,
            row - 6,
            27,
            i ? color.ink : color.on,
            j === 0,
          ),
        );
      }
    } else if (item.layout === "focus" && item.bullets.length) {
      const width = item.image ? 653 : 1138;
      box(70, top, width, height, color.paper);
      box(70, top, 7, height, color.accent);
      const rest = item.bullets.slice(1).join("\n");
      label(
        item.bullets[0],
        108,
        top + 20,
        width - 84,
        rest ? height * 0.44 : height - 40,
        51,
        color.accent,
        true,
      );
      if (rest)
        label(
          rest,
          108,
          top + height * 0.48,
          width - 84,
          height * 0.47,
          25,
          color.ink,
        );
    } else {
      const width = item.image ? 648 : 1136;
      const weights = item.bullets.map(
        (b) =>
          Math.max(1, Math.ceil((textWidth(b) * 28) / (width - 121))) + 0.65,
      );
      const sum = weights.reduce((a, b) => a + b, 0);
      let y = top;
      item.bullets.forEach((bullet, i) => {
        const row = (height * weights[i]) / sum;
        box(70, y + row / 2 - 23, 46, 46, color.paper, "ellipse");
        label(
          String(i + 1).padStart(2, "0"),
          70,
          y + row / 2 - 23,
          46,
          46,
          17,
          color.accent,
          true,
          "center",
        );
        label(
          bullet,
          145,
          y + 6,
          width - 90,
          row - 12,
          count < 3 ? 30 : 26,
          color.ink,
        );
        if (i !== count - 1) box(145, y + row - 1, width - 90, 1, color.soft);
        y += row;
      });
    }
    box(70, 652, 1138, 1.6, color.soft);
    label(deckTitle, 71, 662, 965, 38, 16, color.muted);
    label(
      page + " / " + String(total).padStart(2, "0"),
      1052,
      662,
      155,
      38,
      16,
      color.accent,
      true,
      "right",
    );
  }
  return layers;
}
