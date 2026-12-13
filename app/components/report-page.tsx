"use client";
import { useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import type { Proof } from "../utils/report-pdf";
import type { ReportPart } from "../utils/report-draft";
import styles from "./report-workspace.module.scss";

export default function PageProof({
  proof,
  page,
  parts,
  onChoose,
  active,
  zoom,
  disabled,
}: {
  proof: Proof;
  page: number;
  parts: Map<string, ReportPart>;
  onChoose: (id: string) => void;
  active?: string;
  zoom: number;
  disabled?: boolean;
}) {
  const [doc, setDoc] = useState<PDFDocumentProxy>();
  const [rendered, setRendered] = useState(-1),
    [error, setError] = useState("");
  const canvas = useRef<HTMLCanvasElement>(null),
    wrap = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let closed = false,
      cleanup: (() => void) | undefined;
    setDoc(undefined);
    setRendered(-1);
    setError("");
    void (async () => {
      const pdfjs = await import("pdfjs-dist"),
        assets = "/pdfjs/" + pdfjs.version + "/";
      pdfjs.GlobalWorkerOptions.workerSrc = assets + "pdf.worker.min.mjs";
      const data = new Uint8Array(await proof.blob.arrayBuffer());
      if (closed) return;
      const task = pdfjs.getDocument({
        data,
        isEvalSupported: false,
        useSystemFonts: true,
        cMapUrl: assets + "cmaps/",
        cMapPacked: true,
        standardFontDataUrl: assets + "standard_fonts/",
      });
      cleanup = () => {
        void task.destroy().catch(() => {});
      };
      const loaded = await task.promise;
      if (!closed) setDoc(loaded);
    })().catch(() => {
      if (!closed)
        setError("无法打开 PDF 预览。仍可在文字列表中修改或下载文件。");
    });
    return () => {
      closed = true;
      cleanup?.();
    };
  }, [proof]);
  useEffect(() => {
    if (!doc || !canvas.current) return;
    let closed = false,
      render: RenderTask | undefined;
    const el = canvas.current;
    setRendered(-1);
    setError("");
    wrap.current?.scrollTo(0, 0);
    void (async () => {
      const current = await doc.getPage(page + 1);
      if (closed) return;
      // Render just the requested sheet. A full stack of high DPI canvases
      // quickly exhausts the memory of a phone opening a 30-page report.
      const scale = Math.min(
        2.7,
        Math.max(1.8, window.devicePixelRatio || 1.5),
      );
      const viewport = current.getViewport({ scale });
      el.height = Math.ceil(viewport.height);
      el.width = Math.ceil(viewport.width);
      const canvasContext = el.getContext("2d");
      if (!canvasContext) throw new Error();
      render = current.render({ canvasContext, viewport });
      await render.promise;
      if (!closed) {
        setRendered(page);
        current.cleanup();
      }
    })().catch(() => {
      if (!closed) setError("此页未能显示，可用右侧或下方的文字列表继续修改。");
    });
    return () => {
      closed = true;
      render?.cancel();
    };
  }, [doc, page]);
  return (
    <div className={styles.reader} ref={wrap}>
      {error ? (
        <p role="alert">{error}</p>
      ) : (
        <>
          {rendered !== page && (
            <div className={styles.loading} role="status">
              正在显示第 {page + 1} 页…
            </div>
          )}
          <div
            style={{ width: zoom + "%", maxWidth: zoom * 6.7 + "px" }}
            className={styles.paper}
            aria-label={"第 " + (page + 1) + " 页预览"}
          >
            <canvas
              ref={canvas}
              aria-label={"PDF 第 " + (page + 1) + " 页"}
              style={{ visibility: rendered === page ? "visible" : "hidden" }}
            />
            {rendered === page &&
              proof.pages[page]?.map((area, i) => {
                const p = parts.get(area.id);
                if (!p) return null;
                return (
                  <button
                    type="button"
                    key={area.id + "-" + i}
                    data-target={p.id}
                    aria-label={"修改" + p.label}
                    title={p.label + " · " + p.original.slice(0, 60)}
                    aria-pressed={active === p.id}
                    disabled={disabled}
                    style={{
                      left: area.x / 5.9528 + "%",
                      top: area.y / 8.4189 + "%",
                      width: area.width / 5.9528 + "%",
                      height: area.height / 8.4189 + "%",
                    }}
                    onClick={() => onChoose(p.id)}
                  />
                );
              })}
          </div>
        </>
      )}
    </div>
  );
}
