"use client";

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent,
  type KeyboardEvent,
} from "react";
import { CampusDialog } from "./campus-dialog";
import { StudyIcon } from "./study-icon";
import {
  fitImage,
  FIT,
  MAX_ZOOM,
  moveImage,
  pinch,
  slideDirection,
  type Box,
  type Point,
  type View,
} from "../utils/photo-view";
import styles from "./photo-viewer.module.scss";

const center = { x: 0, y: 0 };
const empty = { width: 0, height: 0 };

export default function PhotoViewer({
  items,
  initial,
  onClose,
}: {
  items: string[];
  initial: number;
  onClose: () => void;
}) {
  const [index, setIndex] = useState(initial);
  if (!items[index])
    return (
      <CampusDialog title="图片预览" onClose={onClose}>
        图片已不可用，请重新添加。
      </CampusDialog>
    );
  return (
    <CampusDialog title="图片预览" photo onClose={onClose}>
      <Photo
        key={index}
        src={items[index]}
        index={index}
        count={items.length}
        step={(offset) =>
          setIndex((i) => Math.min(items.length - 1, Math.max(0, i + offset)))
        }
      />
    </CampusDialog>
  );
}

function Photo({
  src,
  index,
  count,
  step,
}: {
  src: string;
  index: number;
  count: number;
  step: (delta: number) => void;
}) {
  const stage = useRef<HTMLDivElement>(null);
  const [area, setArea] = useState<Box>(empty);
  const [original, setOriginal] = useState<Box>(empty);
  const [error, setError] = useState(false);
  const [view, setView] = useState<View>(FIT);
  const pointers = useRef(new Map<number, Point>());
  const gesture = useRef<{ first: Point; multi: boolean; dragged: boolean }>();
  const lastTap = useRef<{ time: number; at: Point }>();
  const fit = fitImage(area, original, view.turn);
  const rotated = view.turn % 2 === 1;
  const ready = !!fit.width && !error;
  useLayoutEffect(() => {
    const node = stage.current;
    if (!node) return;
    node.focus({ preventScroll: true });
    let frame = 0;
    const measure = () => {
      const next = { width: node.clientWidth, height: node.clientHeight };
      setArea((prev) =>
        prev.width === next.width && prev.height === next.height ? prev : next,
      );
    };
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    measure();
    const observer =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(update)
        : undefined;
    observer?.observe(node);
    window.addEventListener("resize", update);
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener("resize", update);
    };
  }, []);
  useEffect(() => {
    setView((prev) => moveImage(prev, area, original, prev.scale, center));
  }, [area, original]);
  const point = (event: { clientX: number; clientY: number }) => {
    const rect = stage.current!.getBoundingClientRect();
    return {
      x: event.clientX - rect.left - rect.width / 2,
      y: event.clientY - rect.top - rect.height / 2,
    };
  };
  function zoom(factor: number, at = center) {
    if (ready)
      setView((prev) =>
        moveImage(prev, area, original, prev.scale * factor, at),
      );
  }
  function rotate() {
    if (ready) setView((prev) => ({ ...FIT, turn: (prev.turn + 1) % 4 }));
  }
  function handleDown(e: PointerEvent<HTMLDivElement>) {
    if (e.button !== 0 || pointers.current.size >= 2) return;
    const at = point(e);
    if (!pointers.current.size)
      gesture.current = { first: at, multi: false, dragged: false };
    else if (gesture.current) gesture.current.multi = true;
    pointers.current.set(e.pointerId, at);
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function handleMove(e: PointerEvent<HTMLDivElement>) {
    const active = gesture.current,
      contacts = pointers.current;
    if (!active || !contacts.has(e.pointerId)) return;
    const at = point(e);
    if (Math.hypot(at.x - active.first.x, at.y - active.first.y) > 7)
      active.dragged = true;
    const before = pinch(Array.from(contacts.values()));
    contacts.set(e.pointerId, at);
    const after = pinch(Array.from(contacts.values()));
    if (!ready || (view.scale === 1 && !active.multi)) return;
    const factor = before.distance ? after.distance / before.distance : 1;
    setView((prev) =>
      moveImage(prev, area, original, prev.scale * factor, before.at, after.at),
    );
  }
  function finish(e: PointerEvent<HTMLDivElement>) {
    const active = gesture.current;
    if (!pointers.current.delete(e.pointerId) || !active) return;
    if (e.type !== "pointerup") active.multi = true;
    if (pointers.current.size) return;
    gesture.current = undefined;
    const at = point(e);
    const dx = at.x - active.first.x,
      dy = at.y - active.first.y;
    if (active.multi || active.dragged || Math.hypot(dx, dy) > 7) {
      lastTap.current = undefined;
      const direction = slideDirection(dx, dy);
      if (!active.multi && view.scale === 1 && direction) step(direction);
      return;
    }
    const time = performance.now(),
      last = lastTap.current;
    if (
      last &&
      time - last.time < 340 &&
      Math.hypot(at.x - last.at.x, at.y - last.at.y) < 30
    ) {
      if (view.scale > 1) setView({ ...FIT, turn: view.turn });
      else zoom(2.5, at);
      lastTap.current = undefined;
    } else lastTap.current = { time, at };
  }
  function handleKey(e: KeyboardEvent) {
    if (e.altKey || e.ctrlKey || e.metaKey || e.nativeEvent.isComposing) return;
    switch (e.key) {
      case "ArrowLeft":
        step(-1);
        break;
      case "ArrowRight":
        step(1);
        break;
      case "=":
      case "+":
        zoom(1.5);
        break;
      case "-":
        zoom(1 / 1.5);
        break;
      case "0":
      case "Home":
        setView(FIT);
        break;
      case "r":
      case "R":
        rotate();
        break;
      default:
        return;
    }
    e.preventDefault();
    e.stopPropagation();
  }
  return (
    <section className={styles.viewer} onKeyDown={handleKey}>
      <div
        className={styles.frame}
        ref={stage}
        tabIndex={0}
        role="group"
        data-initial-focus
        data-image-zoom={view.scale}
        data-rotation={view.turn * 90}
        aria-label="图片查看区，双击缩放，放大后拖动查看，左右键切图"
        onPointerDown={handleDown}
        onPointerMove={handleMove}
        onPointerUp={finish}
        onPointerCancel={finish}
        onLostPointerCapture={finish}
        onWheel={(e) => {
          if (!e.ctrlKey && e.deltaY)
            zoom(e.deltaY > 0 ? 1 / 1.16 : 1.16, point(e));
        }}
      >
        {!ready && (
          <p role="status">
            {error ? "这张图片暂时无法显示。" : "正在打开图片…"}
          </p>
        )}
        {/* Display the uploaded bytes directly, preserving the original aspect ratio. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt={`第 ${index + 1} 张图片`}
          draggable={false}
          onLoad={(e) =>
            setOriginal({
              width: e.currentTarget.naturalWidth,
              height: e.currentTarget.naturalHeight,
            })
          }
          onError={() => setError(true)}
          style={{
            visibility: ready ? "visible" : "hidden",
            width: rotated ? fit.height : fit.width,
            height: rotated ? fit.width : fit.height,
            transform: `translate(-50%, -50%) translate(${view.x}px,${
              view.y
            }px) rotate(${view.turn * 90}deg) scale(${view.scale})`,
          }}
        />
      </div>
      <div className={styles.tools}>
        <div role="group" aria-label="切换图片">
          {count > 1 && (
            <button
              type="button"
              aria-label="上一张"
              disabled={!index}
              onClick={() => step(-1)}
            >
              <StudyIcon name="back" />
            </button>
          )}
          <span aria-live="polite">
            {index + 1} / {count}
          </span>
          {count > 1 && (
            <button
              type="button"
              aria-label="下一张"
              disabled={index === count - 1}
              onClick={() => step(1)}
              className={styles.next}
            >
              <StudyIcon name="back" />
            </button>
          )}
        </div>
        <div role="group" aria-label="调整预览">
          <button
            type="button"
            disabled={!ready || view.scale <= 1}
            aria-label="缩小图片"
            onClick={() => zoom(1 / 1.5)}
          >
            −
          </button>
          <button
            type="button"
            disabled={!ready}
            aria-label="还原预览"
            title="还原预览"
            className={styles.scale}
            onClick={() => setView(FIT)}
          >
            {Math.round(view.scale * 100)}%
          </button>
          <button
            type="button"
            disabled={!ready || view.scale >= MAX_ZOOM}
            aria-label="放大图片"
            onClick={() => zoom(1.5)}
          >
            +
          </button>
          <button
            type="button"
            disabled={!ready}
            aria-label="顺时针旋转"
            title="只旋转预览"
            onClick={rotate}
          >
            <svg
              aria-hidden="true"
              width="20"
              height="20"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              viewBox="0 0 24 24"
            >
              <path d="M20 11a8 8 0 1 0-2 6M20 5v6h-6" />
            </svg>
          </button>
        </div>
      </div>
      <p className={styles.hints}>双击缩放，放大后拖动查看。旋转只影响预览。</p>
    </section>
  );
}
