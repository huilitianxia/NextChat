"use client";
import {
  type LessonChart,
  chartLimits,
  valueLabel,
} from "../utils/lesson-chart";
import { THEMES } from "../utils/deck-scene";
import type { SlideTheme } from "../utils/deck-schema";

export default function StudyGraph({
  chart,
  theme = "academic",
  onInspect,
  selected,
}: {
  chart: LessonChart;
  theme?: SlideTheme;
  onInspect?: (index: number) => void;
  selected?: number;
}) {
  const p = THEMES[theme],
    { min, max, step } = chartLimits(chart.values),
    length = chart.values.length;
  const compact = !!onInspect && length <= 6;
  const canvasWidth = compact ? 690 : 1000;
  const view = {
    left: compact ? 118 : 132,
    right: canvasWidth - 35,
    top: 105,
    bottom: 403,
  };
  const width = view.right - view.left,
    height = view.bottom - view.top;
  const ticks = Array.from(
    { length: Math.min(8, Math.round((max - min) / step) + 1) },
    (_, i) => min + i * step,
  );
  const x = (index: number) => view.left + ((index + 0.5) * width) / length;
  const y = (value: number) =>
    view.top + (height * (max - value)) / (max - min);
  const labelEvery = length > 14 ? Math.ceil(length / 10) : 1;
  const cut = (s: string, n: number) =>
    [...s].length > n ? [...s].slice(0, Math.max(1, n - 1)).join("") + "…" : s;
  const tokenSize = Math.max(
    2,
    Math.min(12, Math.floor(width / length / (compact ? 21 : 17))),
  );
  return (
    <svg
      width="1000"
      height={Math.round(500000 / canvasWidth)}
      viewBox={"0 0 " + canvasWidth + " 500"}
      xmlns="http://www.w3.org/2000/svg"
      style={{ fontFamily: "Microsoft YaHei, PingFang SC, sans-serif" }}
      role="img"
      aria-label={chart.name + (chart.type === "line" ? "折线图" : "柱状图")}
    >
      <rect x="0" y="0" width={canvasWidth} height="500" fill={"#" + p.bg} />
      <rect x="48" y="29" width="7" height="31" fill={"#" + p.accent} />
      <text x="75" y="55" fontSize="28" fontWeight="bold" fill={"#" + p.ink}>
        {cut(chart.name, compact ? 20 : 30)}
      </text>
      {ticks.map((t, i) => (
        <g key={i}>
          <line
            x1={view.left}
            x2={view.right}
            y1={y(t)}
            y2={y(t)}
            stroke={"#" + (Math.abs(t) < step / 10 ? p.muted : p.soft)}
            strokeWidth="1.6"
          />
          <text
            x={view.left - 16}
            y={y(t) + 6}
            textAnchor="end"
            fill={"#" + p.muted}
            fontSize={Math.min(
              compact ? 22 : 18,
              Math.floor(
                (view.left - 22) / Math.max(1, valueLabel(t).length * 0.64),
              ),
            )}
          >
            {valueLabel(t)}
          </text>
        </g>
      ))}
      {chart.type === "line" && (
        <polyline
          fill="none"
          points={chart.values.map((v, i) => x(i) + "," + y(v)).join(" ")}
          stroke={"#" + p.accent}
          strokeWidth="5"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      )}
      {chart.values.map((v, i) => {
        const bw = Math.min(107, (width / length) * 0.54);
        return (
          <g key={i}>
            {chart.type === "line" ? (
              <circle
                cx={x(i)}
                cy={y(v)}
                r="7"
                fill={"#" + p.bg}
                stroke={"#" + p.accent}
                strokeWidth="4.5"
              />
            ) : (
              <rect
                x={x(i) - bw / 2}
                y={Math.min(y(0), y(v))}
                width={bw}
                height={Math.abs(y(0) - y(v))}
                fill={"#" + p.accent}
                rx="3"
              />
            )}
            {length <= 10 && (
              <text
                x={x(i)}
                y={y(v) + (v < 0 ? 29 : -16)}
                fill={"#" + p.ink}
                textAnchor="middle"
                fontSize={Math.min(
                  length < 6 ? 23 : 17,
                  Math.max(
                    11,
                    Math.floor(
                      (width / length - 8) / (valueLabel(v).length * 0.66),
                    ),
                  ),
                )}
                fontWeight={600}
              >
                {valueLabel(v)}
              </text>
            )}
            {!(i % labelEvery) && (
              <text
                x={x(i)}
                y={466}
                fontSize={compact ? 22 : 18}
                fill={"#" + p.muted}
                textAnchor="middle"
              >
                {cut(chart.labels[i], tokenSize)}
              </text>
            )}
            {onInspect && (
              <rect
                data-inspect="true"
                x={x(i) - width / (length * 2)}
                y="68"
                width={width / length}
                height="412"
                onClick={() => onInspect(i)}
                onPointerEnter={() => onInspect(i)}
                fill={"#" + p.accent}
                opacity={selected === i ? 0.06 : 0}
                style={{ cursor: "pointer" }}
              >
                <title>{chart.labels[i] + " · " + v}</title>
              </rect>
            )}
          </g>
        );
      })}
    </svg>
  );
}
