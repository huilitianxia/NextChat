"use client";
import { useEffect, useRef, useState } from "react";
import { composeSlide } from "../utils/deck-scene";
import type { DeckPage, SlideTheme } from "../utils/slides";
import { localPictureSource as validDeckImage } from "./local-picture";
import styles from "./deck.module.scss";
import StudyGraph from "./study-graph";

export { validDeckImage };

export function DeckStage({
  page,
  index,
  total,
  title,
  theme,
  images,
  onChange,
}: {
  page: DeckPage;
  index: number;
  total: number;
  title: string;
  theme: SlideTheme;
  images: ReadonlyMap<string, string>;
  onChange: (index: number) => void;
}) {
  const start = useRef<{ x: number; y: number }>();
  const layers = composeSlide(page, index, total, title, theme);
  return (
    <div
      className={styles.stage}
      tabIndex={0}
      role="group"
      aria-label={"第 " + (index + 1) + " 张，" + page.title}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
          e.preventDefault();
          onChange(index + (e.key === "ArrowLeft" ? -1 : 1));
        }
      }}
      onTouchStart={(e) => {
        const t = e.touches[0];
        start.current =
          e.touches.length === 1 ? { x: t.clientX, y: t.clientY } : undefined;
      }}
      onTouchCancel={() => {
        start.current = undefined;
      }}
      onTouchEnd={(e) => {
        if (!start.current || e.touches.length) return;
        const t = e.changedTouches[0],
          dx = t.clientX - start.current.x,
          dy = t.clientY - start.current.y;
        start.current = undefined;
        if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.6)
          onChange(index + (dx < 0 ? 1 : -1));
      }}
    >
      <svg
        viewBox="0 0 1280 720"
        role="img"
        aria-label={"幻灯片 " + (index + 1) + "，" + page.title}
        className={styles.scene}
      >
        {layers.map((l, i) => {
          if (l.kind === "text") {
            const x =
              l.x +
              (l.align === "center" ? l.w / 2 : l.align === "right" ? l.w : 0);
            const y =
              l.y +
              l.h / 2 -
              (l.lines.length - 1) * l.size * 0.64 +
              l.size * 0.34;
            return (
              <text
                key={i}
                fill={"#" + l.color}
                fontSize={l.size}
                fontWeight={l.bold ? 700 : 400}
                fontFamily="Microsoft YaHei, PingFang SC, sans-serif"
                textAnchor={
                  l.align === "center"
                    ? "middle"
                    : l.align === "right"
                    ? "end"
                    : "start"
                }
              >
                {l.lines.map((line, j) => (
                  <tspan x={x} y={y + j * l.size * 1.28} key={j}>
                    {line}
                  </tspan>
                ))}
              </text>
            );
          }
          if (l.kind === "chart")
            return (
              <svg
                key={i}
                x={l.x}
                y={l.y}
                width={l.w}
                height={l.h}
                viewBox="0 0 1000 500"
                preserveAspectRatio="xMidYMid meet"
              >
                <StudyGraph chart={l.data} theme={theme} />
              </svg>
            );
          if (l.kind === "image") {
            const src = images.get(l.id);
            return validDeckImage(src) ? (
              <image
                key={i}
                x={l.x}
                y={l.y}
                width={l.w}
                height={l.h}
                href={src}
                preserveAspectRatio="xMidYMid meet"
              />
            ) : (
              <text
                key={i}
                x={l.x + 12}
                y={l.y + l.h / 2}
                fill="#B6592F"
                fontSize="24"
              >
                需要重新选择配图
              </text>
            );
          }
          return l.kind === "rect" ? (
            <rect
              key={i}
              fill={"#" + l.color}
              x={l.x}
              y={l.y}
              width={l.w}
              height={l.h}
            />
          ) : (
            <ellipse
              key={i}
              fill={"#" + l.color}
              cx={l.x + l.w / 2}
              cy={l.y + l.h / 2}
              rx={l.w / 2}
              ry={l.h / 2}
            />
          );
        })}
      </svg>
    </div>
  );
}

export function RehearsalTimer() {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const start = Date.now();
    const timer = setInterval(
      () => setElapsed(Math.floor((Date.now() - start) / 1000)),
      1000,
    );
    return () => clearInterval(timer);
  }, []);
  return (
    <span role="timer" className={styles.timer}>
      {String(Math.floor(elapsed / 60)).padStart(2, "0")}:
      {String(elapsed % 60).padStart(2, "0")}
    </span>
  );
}
