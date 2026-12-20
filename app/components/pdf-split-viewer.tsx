"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useFinale } from "../store/finale";
import { currentIdentity } from "../utils/identity-storage";
import {
  attachReferencePdf,
  checkCitationPdf,
  listReferenceDocuments,
} from "../utils/local-rag";
import { matchedPdfItems } from "../utils/pdf-highlight";
import styles from "./finale.module.scss";

type PdfEngine = {
  document: import("pdfjs-dist").PDFDocumentProxy;
  util: typeof import("pdfjs-dist").Util;
};

function readerError(error: unknown) {
  return error instanceof Error && error.message
    ? error.message
    : "PDF 暂时无法打开，请重试。";
}

export default function PdfSplitViewer() {
  const selected = useFinale((s) => s.pdf),
    canvas = useRef<HTMLCanvasElement>(null),
    area = useRef<HTMLDivElement>(null);
  const [data, setData] = useState<ArrayBuffer | Blob | null>(),
    [pdf, setPdf] = useState<PdfEngine>(),
    [canAttach, setCanAttach] = useState(false),
    [page, setPage] = useState(selected?.source.page || 1),
    [pageInput, setPageInput] = useState<string>(),
    [width, setWidth] = useState(500),
    [available, setAvailable] = useState(0),
    [enlarged, setEnlarged] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [checking, setChecking] = useState(false),
    [version, setVersion] = useState(0),
    [mobile, setMobile] = useState(false),
    [marks, setMarks] = useState<
      { x: number; y: number; w: number; h: number }[]
    >([]),
    [size, setSize] = useState({ width: 0, height: 0 });
  const count = pdf?.document.numPages ?? 0;
  const positioning = useRef(true);
  const lastPage = useRef(0);
  const loading =
    checking || data === undefined || Boolean(data && !pdf && !error) || busy;
  useLayoutEffect(() => {
    const media = matchMedia("(max-width:900px)"),
      change = () => setMobile(media.matches);
    change();
    media.addEventListener("change", change);
    return () => media.removeEventListener("change", change);
  }, []);
  useEffect(() => {
    if (!selected) return;
    const key = (event: KeyboardEvent) => {
      if (
        event.key === "Escape" &&
        !event.defaultPrevented &&
        !event.isComposing
      )
        useFinale.setState({ pdf: null });
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [selected]);

  useLayoutEffect(() => {
    const panel = area.current;
    if (!panel) return;
    let timer: number | undefined;
    const measure = () => {
      if (panel.clientWidth > 28) setAvailable(panel.clientWidth - 28);
    };
    const queue = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(measure, 80);
    };
    measure();
    const observer =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(queue);
    observer?.observe(panel);
    window.addEventListener("resize", queue);
    return () => {
      window.clearTimeout(timer);
      observer?.disconnect();
      window.removeEventListener("resize", queue);
    };
  }, [mobile]);

  useEffect(() => {
    if (!selected) return;
    let active = true;
    setData(undefined);
    setMarks([]);
    setError("");
    setPage(selected.source.page || 1);
    setPageInput(undefined);
    positioning.current = true;
    void listReferenceDocuments(selected.sessionId)
      .then((docs) => {
        if (!active || selected.owner !== currentIdentity()) return;
        const doc = docs.find((d) => d.id === selected.source.documentId);
        setCanAttach(doc?.locator === "page");
        setData(doc?.pdfData ?? null);
      })
      .catch((e) => {
        if (active) {
          setError(readerError(e));
          setData(null);
        }
      });
    return () => {
      active = false;
    };
  }, [selected]);

  // The worker belongs to the selected document. Paging and resizing reuse
  // the same parsed document instead of re-reading the full original PDF.
  useEffect(() => {
    if (!data) return;
    let active = true;
    let task: import("pdfjs-dist").PDFDocumentLoadingTask | undefined;
    setError("");
    setPdf(undefined);
    void (async () => {
      const pdfjs = await import("pdfjs-dist");
      const base = "/pdfjs/" + pdfjs.version + "/";
      pdfjs.GlobalWorkerOptions.workerSrc = base + "pdf.worker.min.mjs";
      const bytes =
        data instanceof Blob ? await data.arrayBuffer() : data.slice(0);
      if (!active) return;
      task = pdfjs.getDocument({
        data: new Uint8Array(bytes),
        isEvalSupported: false,
        cMapUrl: base + "cmaps/",
        cMapPacked: true,
        standardFontDataUrl: base + "standard_fonts/",
      });
      const document = await task.promise;
      if (!active) return;
      setPage((p) => Math.min(Math.max(1, p), document.numPages));
      setPdf({ document, util: pdfjs.Util });
    })().catch((e) => {
      if (active) setError(readerError(e));
    });
    return () => {
      active = false;
      if (task)
        void task.destroy().catch(() => {
          /* Superseded while loading. */
        });
    };
  }, [data, version]);

  useEffect(() => {
    if (!selected || !pdf || !available || selected.owner !== currentIdentity())
      return;
    let active = true;
    let render: import("pdfjs-dist").RenderTask | undefined;
    let target: import("pdfjs-dist").PDFPageProxy | undefined;
    setBusy(true);
    setError("");
    setMarks([]);
    void (async () => {
      target = await pdf.document.getPage(page);
      if (!active) return;
      const raw = target.getViewport({ scale: 1 });
      const scale = Math.min(2, available / raw.width) * (enlarged ? 2 : 1);
      const viewport = target.getViewport({ scale });
      const node = canvas.current;
      if (!node) return;
      const maxPixels = 6_000_000;
      const ratio = Math.min(
        devicePixelRatio || 1,
        2,
        Math.sqrt(maxPixels / (viewport.width * viewport.height)),
      );
      if (!Number.isFinite(ratio) || ratio <= 0)
        throw new Error("PDF 页面尺寸无效。");
      node.width = Math.max(1, Math.floor(viewport.width * ratio));
      node.height = Math.max(1, Math.floor(viewport.height * ratio));
      setSize({ width: viewport.width, height: viewport.height });
      render = target.render({
        canvasContext: node.getContext("2d")!,
        viewport,
        transform: ratio === 1 ? undefined : [ratio, 0, 0, ratio, 0, 0],
      });
      await render.promise;
      if (!active || page !== selected.source.page) return;
      const content = await target.getTextContent();
      if (!active) return;
      const texts = content.items.map((item) =>
        "str" in item ? item.str : "",
      );
      setMarks(
        matchedPdfItems(texts, selected.source.text).flatMap((index) => {
          const item = content.items[index];
          if (!("str" in item)) return [];
          const t = pdf.util.transform(viewport.transform, item.transform);
          const h = Math.hypot(t[2], t[3]);
          return [
            {
              x: t[4],
              y: t[5] - h,
              w: Math.max(2, item.width * scale),
              h: h * 1.2,
            },
          ];
        }),
      );
    })()
      .catch((e) => {
        if (active && e?.name !== "RenderingCancelledException")
          setError(readerError(e));
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
      render?.cancel();
      target?.cleanup();
    };
  }, [selected, pdf, page, available, mobile, enlarged]);

  useLayoutEffect(() => {
    if (page === lastPage.current) return;
    lastPage.current = page;
    if (area.current) area.current.scrollTop = area.current.scrollLeft = 0;
  }, [page]);
  useLayoutEffect(() => {
    if (!marks.length || !positioning.current || busy || !area.current) return;
    const mark = marks[0];
    area.current.scrollTop = Math.max(0, mark.y - 56);
    area.current.scrollLeft = Math.max(0, mark.x - 32);
    positioning.current = false;
  }, [marks, busy]);

  if (!selected || selected.owner !== currentIdentity()) return null;
  const close = () => useFinale.setState({ pdf: null });
  const citedPage = selected.source.page || 1;
  const jump = (requested: number, locate = false) => {
    setPageInput(undefined);
    if (!count || !Number.isInteger(requested)) return;
    const next = Math.min(count, Math.max(1, requested));
    positioning.current = locate;
    if (page === next && locate && area.current) {
      area.current.scrollTop = Math.max(0, (marks[0]?.y ?? 0) - 56);
      area.current.scrollLeft = Math.max(0, (marks[0]?.x ?? 0) - 32);
    }
    setPage(next);
  };
  const applyPage = () => {
    if (pageInput === undefined) return;
    if (pageInput.trim()) jump(Number(pageInput));
    else setPageInput(undefined);
  };
  const panel = (
    <aside
      className={styles.pdfPane}
      style={{ width: mobile ? "100%" : width }}
      aria-label="文献分屏精读器"
      role={mobile ? "dialog" : "complementary"}
      aria-modal={mobile || undefined}
    >
      {!mobile && (
        <div
          className={styles.resize}
          role="separator"
          aria-label="调整 PDF 宽度"
          aria-orientation="vertical"
          aria-valuemin={320}
          aria-valuemax={800}
          aria-valuenow={width}
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft") setWidth((w) => Math.min(800, w + 20));
            if (e.key === "ArrowRight") setWidth((w) => Math.max(320, w - 20));
          }}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (e.currentTarget.hasPointerCapture(e.pointerId))
              setWidth((w) => Math.min(800, Math.max(320, w - e.movementX)));
          }}
          onPointerUp={(e) => {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }}
        />
      )}
      <header>
        <div>
          <small>文献分屏精读器</small>
          <strong title={selected.source.name}>{selected.source.name}</strong>
        </div>
        <button onClick={close} aria-label="关闭文献分屏">
          ×
        </button>
      </header>
      {data && (
        <div
          className={styles.toolbar}
          role="group"
          aria-label="PDF 翻页与缩放"
        >
          <button disabled={!pdf || page <= 1} onClick={() => jump(page - 1)}>
            上一页
          </button>
          <label>
            <input
              aria-label="PDF 页码"
              title="输入页码后按回车"
              type="text"
              inputMode="numeric"
              enterKeyHint="go"
              maxLength={5}
              disabled={!pdf}
              value={pageInput ?? String(page)}
              onFocus={(event) => event.currentTarget.select()}
              onChange={(event) =>
                setPageInput(event.currentTarget.value.replace(/\D/g, ""))
              }
              onBlur={applyPage}
              onKeyDown={(event) => {
                if (event.nativeEvent.isComposing) return;
                if (event.key === "Enter") {
                  event.preventDefault();
                  event.currentTarget.blur();
                } else if (event.key === "Escape") {
                  event.preventDefault();
                  event.stopPropagation();
                  setPageInput(undefined);
                  event.currentTarget.select();
                } else if (
                  event.key === "ArrowUp" ||
                  event.key === "ArrowDown"
                ) {
                  event.preventDefault();
                  jump(page + (event.key === "ArrowUp" ? 1 : -1));
                }
              }}
            />
          </label>
          <span>/ {count || "…"}</span>
          <button
            disabled={!pdf || page >= count}
            onClick={() => jump(page + 1)}
          >
            下一页
          </button>
          <button disabled={!pdf} onClick={() => jump(citedPage, true)}>
            定位引用
          </button>
          <button
            type="button"
            disabled={!pdf}
            aria-label="切换 PDF 缩放"
            aria-pressed={enlarged}
            onClick={() => {
              setEnlarged((value) => !value);
              positioning.current = page === citedPage;
              if (area.current) area.current.scrollLeft = 0;
            }}
          >
            {enlarged ? "适宽" : "放大"}
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className={styles.error}>
          {error}
          {data && (
            <button onClick={() => setVersion((v) => v + 1)}>重试打开</button>
          )}
        </p>
      )}
      <div className={styles.pdfScroll} ref={area}>
        {data === undefined ? null : !data ? (
          <div className={styles.card}>
            <p>
              {canAttach
                ? "此资料只保存了文字。选择原 PDF 后即可跳页和高亮。"
                : "这台设备上没有原 PDF。选择原文件核对引用后可临时阅读，不会重新加入资料库。"}
            </p>
            <label className={styles.fileLabel}>
              {canAttach ? "补传原 PDF" : "临时打开原 PDF"}
              <input
                type="file"
                disabled={checking}
                accept="application/pdf,.pdf"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (!file || checking) return;
                  setChecking(true);
                  setError("");
                  try {
                    const original = canAttach
                      ? (
                          await attachReferencePdf(
                            selected.sessionId,
                            selected.source.documentId,
                            file,
                          )
                        ).pdfData
                      : await checkCitationPdf(file, selected.source);
                    if (
                      selected === useFinale.getState().pdf &&
                      selected.owner === currentIdentity()
                    )
                      setData(original ?? null);
                  } catch (e) {
                    setError(readerError(e));
                  } finally {
                    setChecking(false);
                  }
                }}
              />
            </label>
          </div>
        ) : (
          <div className={styles.pdfPage} style={size}>
            <canvas
              ref={canvas}
              aria-label={`PDF 第 ${page} 页`}
              style={size}
            />
            {marks.map((m, i) => (
              <mark
                key={i}
                style={{ left: m.x, top: m.y, width: m.w, height: m.h }}
                aria-label="引用匹配文本"
              />
            ))}
          </div>
        )}
        {loading && <p role="status">正在本地读取 PDF…</p>}
        <details className={styles.card} open>
          <summary>
            引用原文 · 第 {selected.source.page} 页
            {marks.length ? " · 已高亮" : ""}
          </summary>
          <p className={styles.prewrap}>{selected.source.text}</p>
          {data &&
            !loading &&
            !marks.length &&
            page === selected.source.page && (
              <small>未能精确匹配版面文字，可对照此原文片段阅读。</small>
            )}
        </details>
      </div>
    </aside>
  );
  return mobile ? createPortal(panel, document.body) : panel;
}
