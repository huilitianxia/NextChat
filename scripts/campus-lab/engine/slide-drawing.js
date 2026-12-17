import { deadline } from "./box.js";

// A local study preview, not a PowerPoint renderer. Keep the presentation's
// page ratio, shape locations and picture crops. Full text is read separately.
function light(hex) {
  const value = parseInt(hex.slice(1), 16);
  return ((value >> 16) & 255) * 0.299 + ((value >> 8) & 255) * 0.587 + (value & 255) * 0.114;
}
const inkFor = (ink, bg) =>
  ink && Math.abs(light(ink) - light(bg)) > 72 ? ink : light(bg) > 144 ? "#163831" : "#ffffff";

function imageSize(file) {
  const d = new DataView(file.buffer, file.byteOffset, file.byteLength);
  if (file.length < 24) return;
  if (d.getUint32(0) === 0x89504e47 && d.getUint32(4) === 0x0d0a1a0a)
    return ["image/png", d.getUint32(16), d.getUint32(20)];
  if (d.getUint8(0) === 71 && d.getUint8(1) === 73 && d.getUint8(2) === 70)
    return ["image/gif", d.getUint16(6, true), d.getUint16(8, true)];
  if (d.getUint16(0) === 0xffd8) {
    let i = 2;
    while (i + 9 < file.length && i < 1048576) {
      if (file[i++] !== 255) return;
      while (file[i] === 255) i++;
      if (i + 8 >= file.length) return;
      const code = file[i++];
      if ([192, 193, 194, 195, 197, 198, 199, 201, 202, 203, 205, 206, 207].includes(code))
        return ["image/jpeg", d.getUint16(i + 5), d.getUint16(i + 3)];
      const len = d.getUint16(i);
      if (len < 2) return;
      i += len;
    }
  }
}
async function imageItem(context, o, w, h, getImage) {
  const raw = await getImage(o.image);
  const [type, width, height] = imageSize(raw) || [];
  if (
    !type ||
    !(width > 0 && height > 0) ||
    width * height > 36000000 ||
    Math.max(width, height) > 20000
  )
    throw Error("图片尺寸或格式超出预览范围");
  const img = new Image();
  const url = URL.createObjectURL(new Blob([raw], { type }));
  try {
    img.src = url;
    await deadline(img.decode(), 10000, "图片解码超时");
    const [l, t, r, b] = o.crop || [0, 0, 0, 0];
    if (l + r >= 1 || t + b >= 1) throw Error("无法还原这张图片的裁切范围。");
    const iw = img.naturalWidth,
      ih = img.naturalHeight;
    context.save();
    try {
      if (o.flipH || o.flipV) {
        context.translate(o.flipH ? w : 0, o.flipV ? h : 0);
        context.scale(o.flipH ? -1 : 1, o.flipV ? -1 : 1);
      }
      context.drawImage(img, l * iw, t * ih, (1 - l - r) * iw, (1 - t - b) * ih, 0, 0, w, h);
    } finally {
      context.restore();
    }
  } finally {
    URL.revokeObjectURL(url);
  }
}

function fit(ctx, str, w, h, style, initial) {
  if (w < 3 || h < 3 || !str) return false;
  let size = Math.max(4, Math.min(initial, h * 0.94, w / 1.1)),
    lines = [],
    clipped = false;
  const text = str.slice(0, 4000);
  if (text.length !== str.length) clipped = true;
  for (let pass = 0; pass <= 8; pass++) {
    lines = [];
    ctx.font =
      (style.bold ? "bold " : "") + size + 'px "Microsoft YaHei", "PingFang SC", Arial, sans-serif';
    for (const part of text.split("\n")) {
      let line = "";
      for (const item of part.match(/[a-z0-9_]+|./giu) || []) {
        if (ctx.measureText(item).width >= w) {
          for (const c of item) {
            if (line && ctx.measureText(line + c).width > w) {
              lines.push(line.trimEnd());
              line = "";
            }
            line += c;
          }
        } else if (line && ctx.measureText(line + item).width > w) {
          lines.push(line.trimEnd());
          line = item.trimStart();
        } else line += item;
      }
      if (line) lines.push(line);
    }
    const total = lines.length * size * 1.22;
    if (total <= h * 1.03 || size <= 4 || pass === 8) break;
    size = Math.max(4, size * Math.max(0.65, Math.min(0.92, Math.sqrt(h / total) * 0.985)));
  }
  const dy = size * 1.22,
    count = Math.max(1, Math.floor((h + 0.25 * size) / dy));
  if (lines.length > count) {
    lines.length = count;
    clipped = true;
  }
  if (clipped && lines.length) lines[lines.length - 1] = lines.at(-1).slice(0, -1) + "…";
  const y =
    style.anchor === "b"
      ? Math.max(0, h - lines.length * dy)
      : style.anchor === "ctr" || lines.length === 1
      ? Math.max(0, (h - lines.length * dy) / 2)
      : 0;
  ctx.fillStyle = style.ink;
  ctx.textBaseline = "middle";
  ctx.textAlign = style.align === "ctr" ? "center" : style.align === "r" ? "right" : "left";
  const at = ctx.textAlign === "center" ? w / 2 : ctx.textAlign === "right" ? w : 0;
  lines.forEach((line, i) => ctx.fillText(line, at, y + (i + 0.5) * dy, w));
  return clipped;
}
function drawSeries(ctx, data, w, h) {
  const x = data.rows.map((row) => +row[0]),
    y = data.rows.map((row) => +row[1]);
  const minX = Math.min(...x),
    maxX = Math.max(...x),
    minY = Math.min(...y),
    maxY = Math.max(...y);
  const pad = Math.max(1, Math.min(h, w) * 0.08);
  const left = pad * 1.85,
    right = w - pad,
    top = pad * 1.35,
    bottom = h - pad * 1.68;
  const px = (i) => left + (right - left) * (maxX === minX ? 0.5 : (x[i] - minX) / (maxX - minX));
  const py = (i) => bottom - (bottom - top) * (maxY === minY ? 0.5 : (y[i] - minY) / (maxY - minY));
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, w, h);
  const f = Math.max(5, pad * 0.46);
  ctx.font = f + 'px "Microsoft YaHei", sans-serif';
  ctx.strokeStyle = "#dee8e4";
  ctx.fillStyle = "#486259";
  ctx.textBaseline = "middle";
  const fmt = (n) => String(+n.toPrecision(4));
  for (let i = 0; i <= 4; i++) {
    const t = i / 4,
      u = left + t * (right - left),
      v = bottom - t * (bottom - top);
    ctx.beginPath();
    ctx.moveTo(left, v);
    ctx.lineTo(right, v);
    ctx.moveTo(u, top);
    ctx.lineTo(u, bottom);
    ctx.stroke();
    ctx.textAlign = "right";
    ctx.fillText(fmt(minY + (maxY - minY) * t), left - f * 0.7, v, left * 0.8);
    ctx.textAlign = "center";
    ctx.fillText(fmt(minX + (maxX - minX) * t), u, bottom + f * 1.2, (right - left) * 0.2);
  }
  ctx.textAlign = "center";
  ctx.fillText(data.labels[0], (left + right) / 2, h - f * 0.85, w * 0.75);
  ctx.textAlign = "left";
  ctx.fillText(data.labels[1], left, f * 1.28, w * 0.66);
  ctx.fillStyle = "#146355";
  ctx.strokeStyle = "#146355";
  ctx.lineWidth = Math.max(1, pad * 0.08);
  if (data.join) {
    ctx.beginPath();
    ctx.moveTo(px(0), py(0));
    for (let i = 1; i < x.length; i++) ctx.lineTo(px(i), py(i));
    ctx.stroke();
  }
  for (let i = 0; i < x.length; i++) {
    ctx.beginPath();
    ctx.arc(px(i), py(i), Math.max(1, pad * (x.length > 100 ? 0.04 : 0.115)), 0, Math.PI * 2);
    ctx.fill();
  }
}
function grid(ctx, rows, w, h, scale) {
  const m = rows.length,
    n = Math.max(1, ...rows.map((v) => v.length));
  if (!m) return false;
  const showRows = Math.min(22, m),
    showCols = Math.min(10, n);
  const cellW = w / showCols,
    cellH = h / showRows;
  let overflow = showRows < m || showCols < n;
  for (const [r, row] of rows.slice(0, showRows).entries()) {
    for (let i = 0; i < showCols; i++) {
      ctx.save();
      ctx.translate(i * cellW, r * cellH);
      ctx.fillStyle = !r ? "#176755" : r % 2 ? "#eef6f1" : "#f8fbf8";
      ctx.fillRect(0, 0, cellW, cellH);
      ctx.strokeStyle = "#bdd2c8";
      ctx.lineWidth = 0.8;
      ctx.strokeRect(0, 0, cellW, cellH);
      ctx.beginPath();
      ctx.rect(0, 0, cellW, cellH);
      ctx.clip();
      ctx.translate(4, 0);
      const cut = fit(
        ctx,
        row[i],
        cellW - 8,
        cellH,
        { ink: r ? "#113c37" : "#ffffff", bold: !r, align: "ctr", anchor: "ctr" },
        13 * scale,
      );
      overflow = overflow || cut;
      ctx.restore();
    }
  }
  return overflow;
}

export async function drawLecture(page, side, rotate, getImage) {
  const scale = side / Math.max(page.w, page.h);
  const factor = 12700 * scale;
  const rotation = ((rotate % 360) + 360) % 360;
  const w = Math.max(1, Math.round(page.w * scale)),
    h = Math.max(1, Math.round(page.h * scale));
  const canvas = document.createElement("canvas");
  canvas.width = rotation % 180 ? h : w;
  canvas.height = rotation % 180 ? w : h;
  const ctx = canvas.getContext("2d", { alpha: false, willReadFrequently: true });
  if (!ctx) throw Error("这个设备无法绘制幻灯片，请导出 PDF 后再试。");
  ctx.fillStyle = page.background;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((rotation * Math.PI) / 180);
  ctx.translate(-w / 2, -h / 2);
  let loaded = 0,
    pixelBudget = 0,
    letters = 0;
  for (const o of page.parts) {
    const x = o.box.x * scale,
      y = o.box.y * scale,
      bw = o.box.w * scale,
      bh = o.box.h * scale;
    if (
      ![x, y, bw, bh].every(Number.isFinite) ||
      x + bw < 0 ||
      y + bh < 0 ||
      x > w ||
      y > h ||
      Math.max(bw, bh) > side * 20
    )
      continue;
    ctx.save();
    try {
      ctx.translate(x + bw / 2, y + bh / 2);
      if (o.rotate) ctx.rotate((o.rotate * Math.PI) / 180);
      ctx.translate(-bw / 2, -bh / 2);
      if (o.shape === "line" || (!o.text && o.line && (!bw || !bh))) {
        ctx.strokeStyle = o.line || "#567270";
        ctx.lineWidth = Math.max(1, factor);
        ctx.beginPath();
        ctx.moveTo(o.flipH ? bw : 0, o.flipV ? bh : 0);
        ctx.lineTo(o.flipH ? 0 : bw, o.flipV ? 0 : bh);
        ctx.stroke();
        continue;
      }
      if (bw < 1 || bh < 1) continue;
      ctx.beginPath();
      if (o.shape === "ellipse") ctx.ellipse(bw / 2, bh / 2, bw / 2, bh / 2, 0, 0, 2 * Math.PI);
      else if (o.shape === "roundRect" && ctx.roundRect)
        ctx.roundRect(0, 0, bw, bh, Math.min(bw, bh) * 0.08);
      else ctx.rect(0, 0, bw, bh);
      if (o.fill || o.extra) {
        ctx.fillStyle = o.fill || "#f4f6f0";
        ctx.fill();
      }
      if (o.line) {
        ctx.strokeStyle = o.line;
        ctx.lineWidth = Math.max(1, factor);
        ctx.stroke();
      }
      ctx.clip();
      if (o.image) {
        try {
          if (++loaded > 100 || pixelBudget > 72 * 1024 * 1024) throw Error();
          await imageItem(ctx, o, bw, bh, async (path) => {
            const raw = await getImage(path);
            pixelBudget += raw.length;
            return raw;
          });
        } catch {
          page.warnings.add("未能显示的图片");
          ctx.fillStyle = "#e9f1ec";
          ctx.fillRect(0, 0, bw, bh);
          fit(ctx, "请查看原图", bw, bh, { align: "ctr", ink: "#254f43" }, 14 * factor);
        }
      } else if (o.xy) {
        drawSeries(ctx, o.xy, bw, bh);
      } else if (o.table) {
        if (grid(ctx, o.table, bw, bh, factor)) page.warnings.add("较长表格");
      } else if (o.text || o.extra) {
        if ((letters += o.text.length) > 64000) {
          page.warnings.add("超长文本");
          continue;
        }
        const title = o.kind === "title" || o.kind === "ctrTitle";
        const font = (o.size || (title ? 30 : 16)) * factor;
        const margin = Math.max(0.3, Math.min(bw * 0.055, 4 * factor));
        ctx.translate(margin, 0);
        const style = { ...o, ink: inkFor(o.ink, o.fill || page.background) };
        const truncated = fit(
          ctx,
          o.text || o.extra + "，详见原文件",
          bw - 2 * margin,
          bh,
          style,
          font,
        );
        if (truncated) page.warnings.add("过长的文字");
      }
    } finally {
      ctx.restore();
    }
  }
  return canvas;
}
