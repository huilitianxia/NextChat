"use client";
import { useMemo, useRef, useState } from "react";
import { CampusDialog } from "./campus-dialog";
import { useWeChatDownload, WeChatDownloadHint } from "./wechat-download";
import {
  chartTable,
  extractSeries,
  parseReading,
  type LessonChart,
} from "../utils/lesson-chart";
import { saveFile } from "../utils/doc-io";
import { svgPng } from "../utils/client-runtime";
import StudyGraph from "./study-graph";
import styles from "./chart.module.scss";
const asUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("无法读取图表。"));
    reader.readAsDataURL(blob);
  });
export default function QuickChart({
  rows,
  onClose,
}: {
  rows: string[][];
  onClose: () => void;
}) {
  const header = rows[0] || [];
  const [left, setLeft] = useState(0),
    [right, setRight] = useState(() => {
      const auto = header.findIndex(
        (_, i) => i !== 0 && parseReading(rows[1]?.[i] || ""),
      );
      return auto >= 0 ? auto : header.length > 1 ? 1 : 0;
    });
  const [first, setFirst] = useState("1"),
    [last, setLast] = useState(String(Math.min(12, rows.length - 1)));
  const [type, setType] = useState<LessonChart["type"]>("bar");
  const [selected, setSelected] = useState(0);
  const [busy, setBusy] = useState(""),
    [error, setError] = useState("");
  const frame = useRef<HTMLDivElement>(null);
  const wx = useWeChatDownload();
  const result = useMemo(() => {
    try {
      return {
        data: extractSeries(
          rows,
          left,
          right,
          Number(first),
          Number(last),
          type,
        ),
      };
    } catch (err) {
      return { problem: (err as Error).message };
    }
  }, [first, last, left, right, rows, type]);
  const chart = result.data;
  const cursor = Math.min(selected, (chart?.values.length || 1) - 1);
  function reset() {
    setSelected(0);
    setError("");
    wx.reset();
  }
  function inspect(index: number) {
    setSelected(index);
    const pane = frame.current,
      target = frame.current?.querySelectorAll("[data-inspect]")[index];
    if (!pane || !target) return;
    const area = pane.getBoundingClientRect(),
      cell = target.getBoundingClientRect();
    if (cell.left < area.left || cell.right > area.right)
      pane.scrollLeft += cell.left - area.left - (area.width - cell.width) / 2;
  }
  async function download(format: "png" | "svg" | "pptx" | "docx") {
    if (!chart || busy) return;
    const svg = frame.current?.querySelector("svg")?.cloneNode(true) as
      | SVGElement
      | undefined;
    if (!svg) return;
    svg.querySelectorAll("[data-inspect]").forEach((n) => n.remove());
    const xml = new XMLSerializer().serializeToString(svg);
    setBusy(format);
    setError("");
    wx.onAttempt();
    try {
      let blob: Blob;
      if (format === "svg")
        blob = new Blob([xml], { type: "image/svg+xml;charset=utf-8" });
      else if (format === "pptx") {
        const { presentationBlob } = await import("../utils/slides");
        blob = await presentationBlob({
          title: chart.name,
          slides: [
            {
              layout: "bullets",
              title: chart.name + "对比",
              subtitle: "",
              notes: chartTable(chart),
              bullets: [],
              chart,
            },
          ],
        });
      } else {
        const png = await svgPng(xml, 2.4);
        if (format === "png") blob = png;
        else {
          const { reportWordBlob } = await import("../utils/report-export");
          const data = await asUrl(png);
          blob = await reportWordBlob(
            "![数据图](upload://img_1)\n\n" + chartTable(chart),
            chart.name + "对比",
            new Map([["upload://img_1", data]]),
          );
        }
      }
      const name = (
        chart.name +
        "-" +
        (type === "line" ? "折线图" : "柱状图") +
        "." +
        format
      ).replace(/[<>:"/\\|?*]/g, "_");
      wx.onReady(blob, name);
      await saveFile(blob, name);
    } catch (err) {
      setError((err as Error).message || "图表保存失败。");
    } finally {
      setBusy("");
    }
  }
  return (
    <CampusDialog title="表格作图" onClose={onClose}>
      <div className={styles.desk}>
        <div className={styles.row}>
          <label>
            横轴标签
            <select
              value={left}
              disabled={!!busy}
              onChange={(e) => {
                setLeft(+e.target.value);
                reset();
              }}
            >
              <option value="-1">原始行号</option>
              {header.map((h, i) => (
                <option value={i} key={i}>
                  {h || "第 " + (i + 1) + " 列"}
                </option>
              ))}
            </select>
          </label>
          <label>
            数值列
            <select
              value={right}
              disabled={!!busy}
              onChange={(e) => {
                setRight(+e.target.value);
                reset();
              }}
            >
              {header.map((h, i) => (
                <option value={i} key={i}>
                  {h || "第 " + (i + 1) + " 列"}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className={styles.range}>
          <span>数据行</span>
          <input
            type="number"
            aria-label="作图开始行"
            min="1"
            max={rows.length - 1}
            disabled={!!busy}
            value={first}
            onChange={(e) => {
              setFirst(e.target.value);
              reset();
            }}
          />
          <span>至</span>
          <input
            type="number"
            aria-label="作图结束行"
            min="1"
            max={rows.length - 1}
            disabled={!!busy}
            value={last}
            onChange={(e) => {
              setLast(e.target.value);
              reset();
            }}
          />
          <span>共 {rows.length - 1} 行</span>
        </div>
        <div className={styles.row}>
          <button
            type="button"
            disabled={!!busy}
            aria-pressed={type === "bar"}
            onClick={() => {
              setType("bar");
              reset();
            }}
          >
            柱状图
          </button>
          <button
            type="button"
            disabled={!!busy}
            aria-pressed={type === "line"}
            onClick={() => {
              setType("line");
              reset();
            }}
          >
            折线图
          </button>
        </div>
        {chart ? (
          <>
            <div
              className={styles.scroller}
              ref={frame}
              data-compact={chart.values.length <= 6}
              tabIndex={0}
              aria-label="图表预览，可横向滑动"
            >
              <StudyGraph
                chart={chart}
                selected={cursor}
                onInspect={setSelected}
              />
            </div>
            <div className={styles.readout}>
              <button
                aria-label="上一个读数"
                disabled={!cursor}
                onClick={() => inspect(cursor - 1)}
              >
                ‹
              </button>
              <strong aria-live="polite">
                {chart.labels[cursor]} · {chart.name}　{chart.values[cursor]}
              </strong>
              <button
                aria-label="下一个读数"
                disabled={cursor + 1 === chart.values.length}
                onClick={() => inspect(cursor + 1)}
              >
                ›
              </button>
            </div>
            <small>
              按原表行序排列，横轴等距。仅包含第 {first} 至 {last} 行，共{" "}
              {chart.values.length} 个点。点击图中数据可查看原值。
            </small>
            <div className={styles.row}>
              <button
                type="button"
                disabled={!!busy}
                onClick={() => download("png")}
              >
                高清 PNG
              </button>
              <button
                type="button"
                disabled={!!busy}
                onClick={() => download("svg")}
              >
                矢量 SVG
              </button>
              <button
                type="button"
                disabled={!!busy}
                onClick={() => download("docx")}
              >
                Word 图和表
              </button>
              <button
                type="button"
                disabled={!!busy}
                onClick={() => download("pptx")}
              >
                可编辑 PPT 图表
              </button>
            </div>
            {wx.show && (
              <WeChatDownloadHint text={chartTable(chart)} file={wx.file} />
            )}
          </>
        ) : (
          <span role="alert" className={styles.error}>
            {result.problem}
          </span>
        )}
        {!!busy && <small role="status">正在生成文件…</small>}
        {error && (
          <span role="alert" className={styles.error}>
            {error}
          </span>
        )}
      </div>
    </CampusDialog>
  );
}
