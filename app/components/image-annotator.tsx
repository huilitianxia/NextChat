"use client";
import { checkAbort } from "../utils/check-abort";
import { useEffect, useRef, useState } from "react";
import { CampusDialog } from "./campus-dialog";
import { readArtResult, verifyArt } from "../utils/image-workspace";
import { currentIdentity } from "../utils/identity-storage";
import {
  startSessionRequest,
  type SessionRequest,
} from "../utils/request-usage";
import { getHeaders } from "../client/api";
import { hideCredentials, privacyReview } from "../utils/local-privacy";
import { assertSafePrompt } from "../utils/security-guard";
import type { ImageRevision } from "../utils/campus-types";
import styles from "./campus.module.scss";
const blobFrom = (
  canvas: HTMLCanvasElement,
  type = "image/png",
  quality?: number,
) =>
  new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (value) => (value ? resolve(value) : reject(new Error("图片编码失败"))),
      type,
      quality,
    ),
  );
type Point = { x: number; y: number };
type Stroke = { brush: number; points: Point[] };
function segment(
  ctx: CanvasRenderingContext2D,
  brush: number,
  point: Point,
  last?: Point,
) {
  ctx.strokeStyle = "rgba(31,171,147,.65)";
  ctx.fillStyle = ctx.strokeStyle;
  ctx.lineWidth = brush;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  if (last) {
    ctx.moveTo(last.x, last.y);
    ctx.lineTo(point.x, point.y);
    ctx.stroke();
  } else {
    ctx.arc(point.x, point.y, brush / 2, 0, Math.PI * 2);
    ctx.fill();
  }
}
export default function ImageAnnotator({
  sessionId,
  src,
  seed = "",
  onChat,
  onClose,
  onComplete,
}: {
  sessionId: string;
  src: string;
  seed?: string;
  onChat?: () => void;
  onClose: () => void;
  onComplete: (revision: ImageRevision) => void;
}) {
  const base = useRef<HTMLCanvasElement>(null),
    overlay = useRef<HTMLCanvasElement>(null),
    pointer = useRef<number | null>(null),
    strokes = useRef<Stroke[]>([]),
    history = useRef<Stroke[][]>([]),
    abort = useRef<AbortController>();
  const [owner] = useState(currentIdentity);
  const [brush, setBrush] = useState(35),
    [prompt, setPrompt] = useState(seed),
    [busy, setBusy] = useState(false),
    [ready, setReady] = useState(false),
    [painted, setPainted] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    let frame = 0;
    setReady(false);
    strokes.current = [];
    history.current = [];
    setPainted(false);
    const image = new Image();
    image.onload = () => {
      if (!active || !base.current || !overlay.current) return;
      const ratio = Math.min(1, 1536 / Math.max(image.width, image.height));
      for (const canvas of [base.current, overlay.current]) {
        canvas.width = Math.round(image.width * ratio);
        canvas.height = Math.round(image.height * ratio);
      }
      base.current
        .getContext("2d")!
        .drawImage(image, 0, 0, base.current.width, base.current.height);
      setReady(true);
    };
    image.onerror = () => setError("无法读取原图，请重新上传。");
    const loadWhenMounted = () => {
      if (!active) return;
      // The dialog mounts its portal after the first render; data URLs can decode before it.
      if (!base.current || !overlay.current) {
        frame = requestAnimationFrame(loadWhenMounted);
        return;
      }
      image.src = src;
    };
    loadWhenMounted();
    return () => {
      active = false;
      cancelAnimationFrame(frame);
      abort.current?.abort();
    };
  }, [src]);
  // Persist only vector paths. Eight snapshots of a 1536px square canvas can cost 72 MiB.
  function remember() {
    history.current.push(strokes.current.slice());
    if (history.current.length > 40) history.current.shift();
  }
  function redraw(list: Stroke[]) {
    const canvas = overlay.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d")!;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    list.forEach((stroke) =>
      stroke.points.forEach((p, i) =>
        segment(ctx, stroke.brush, p, stroke.points[i - 1]),
      ),
    );
    strokes.current = list;
    setPainted(list.length > 0);
  }
  function draw(event: React.PointerEvent<HTMLCanvasElement>) {
    if (pointer.current !== event.pointerId || busy) return;
    const canvas = overlay.current!,
      rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const point = {
      x: ((event.clientX - rect.left) * canvas.width) / rect.width,
      y: ((event.clientY - rect.top) * canvas.height) / rect.height,
    };
    const stroke = strokes.current.at(-1)!;
    const last = stroke.points.at(-1);
    if (last && Math.hypot(last.x - point.x, last.y - point.y) < 0.7) return;
    segment(canvas.getContext("2d")!, stroke.brush, point, last);
    stroke.points.push(point);
    setPainted(true);
  }
  function release(e: React.PointerEvent<HTMLCanvasElement>) {
    if (pointer.current === e.pointerId) pointer.current = null;
  }
  async function submit() {
    if (!ready || busy || abort.current || owner !== currentIdentity()) return;
    let ticket: SessionRequest | undefined;
    const controller = new AbortController();
    abort.current = controller;
    setBusy(true);
    setError("");
    try {
      const safe = hideCredentials(prompt);
      if (safe !== prompt) {
        setPrompt(safe);
        setError(privacyReview);
        return;
      }
      assertSafePrompt(prompt);
      if (!prompt.trim()) throw new Error("请先填写修改要求。");
      const original = base.current!,
        mark = overlay.current!;
      const maskCanvas = document.createElement("canvas");
      maskCanvas.width = original.width;
      maskCanvas.height = original.height;
      const ctx = maskCanvas.getContext("2d")!;
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, maskCanvas.width, maskCanvas.height);
      if (painted) {
        const data = ctx.getImageData(
            0,
            0,
            maskCanvas.width,
            maskCanvas.height,
          ),
          paint = mark
            .getContext("2d")!
            .getImageData(0, 0, mark.width, mark.height);
        for (let i = 3; i < data.data.length; i += 4)
          if (paint.data[i] > 0) data.data[i] = 0;
        ctx.putImageData(data, 0, 0);
      }
      let file = await blobFrom(original),
        mask = painted ? await blobFrom(maskCanvas) : null;
      if (file.size + (mask?.size || 0) > 3900000)
        file = await blobFrom(original, "image/jpeg", 0.9);
      if (file.size + (mask?.size || 0) > 3900000)
        throw new Error("压缩后图片仍过大，请上传较小图片。");
      const form = new FormData();
      form.set(
        "image",
        file,
        file.type === "image/png" ? "original.png" : "original.jpg",
      );
      if (mask) form.set("mask", mask, "mask.png");
      form.set("prompt", prompt);
      const headers = new Headers(getHeaders());
      headers.delete("Content-Type");
      checkAbort(controller.signal);
      if (currentIdentity() !== owner) return;
      ticket = startSessionRequest(owner, sessionId);
      ticket.sent();
      const response = await fetch("/api/image-edit", {
        method: "POST",
        headers,
        body: form,
        signal: controller.signal,
      });
      const result = await readArtResult(
        response,
        prompt,
        src,
        controller.signal,
      );
      await verifyArt(result.after);
      checkAbort(controller.signal);
      if (currentIdentity() !== owner) return;
      onComplete(result);
      onClose();
    } catch (e) {
      setError(
        controller.signal.aborted ? "图片修改已停止。" : (e as Error).message,
      );
    } finally {
      ticket?.release();
      abort.current = undefined;
      setBusy(false);
    }
  }
  return (
    <CampusDialog title="图片精修模式 · Image-2.6" onClose={onClose}>
      <p className={styles.muted}>
        涂抹需要修改的区域，留空则调整整张图。提交后会调用图片模型并消耗额度。
      </p>
      <label className={styles.field}>
        画笔大小 {brush}
        <input
          type="range"
          min="6"
          max="160"
          value={brush}
          disabled={busy}
          onChange={(e) => setBrush(Number(e.target.value))}
        />
      </label>
      <div className={styles.toolbar}>
        <button
          disabled={busy || !ready}
          onClick={() => {
            const previous = history.current.pop();
            if (previous) redraw(previous);
          }}
        >
          撤销
        </button>
        <button
          disabled={busy || !ready || !painted}
          onClick={() => {
            remember();
            redraw([]);
          }}
        >
          重置
        </button>
        <small>{painted ? "已选中涂抹区域" : "将修改整张图"}</small>
      </div>
      <div
        className={styles.canvas}
        style={{ width: base.current?.width || "100%" }}
      >
        <canvas ref={base} />
        <canvas
          ref={overlay}
          aria-label="图片修改区域画布"
          onPointerDown={(e) => {
            if (!ready || busy || pointer.current !== null || e.button !== 0)
              return;
            remember();
            pointer.current = e.pointerId;
            strokes.current.push({ brush, points: [] });
            e.currentTarget.setPointerCapture(e.pointerId);
            draw(e);
          }}
          onPointerMove={draw}
          onPointerUp={release}
          onPointerCancel={release}
          onLostPointerCapture={release}
        />
      </div>
      <div className={styles.toolbar}>
        {[
          "清理杂乱背景",
          "校正光线和透视",
          "转成课件插画",
          "改黄昏暮光",
          "替换中式立面",
          "丰富植被配景",
        ].map((text) => (
          <button
            disabled={busy}
            key={text}
            onClick={() =>
              setPrompt((draft) =>
                [draft.trim(), text + "，保留主体、关键文字和未涂抹区域。"]
                  .filter(Boolean)
                  .join("\n")
                  .slice(0, 8000),
              )
            }
          >
            {text}
          </button>
        ))}
      </div>
      <label className={styles.field}>
        修改要求
        <textarea
          value={prompt}
          maxLength={8000}
          disabled={busy}
          onChange={(e) => setPrompt(e.target.value)}
        />
      </label>
      <div className={styles.toolbar}>
        <button disabled={busy || !ready || !prompt.trim()} onClick={submit}>
          图像微调 (Image-2.6)
        </button>
        {!!onChat && !busy && (
          <button type="button" onClick={onChat}>
            按原话发给对话模型
          </button>
        )}
        {busy && <button onClick={() => abort.current?.abort()}>停止</button>}
      </div>
      {busy && <p role="status">正在生成修改图，请稍候…</p>}
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
    </CampusDialog>
  );
}
