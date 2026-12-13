"use client";
import { useEffect, useMemo, useState } from "react";
import {
  detectSlides,
  fromReply,
  paginateSlides,
  parseSlides,
  presentationBlob,
  deckOutline,
  type CampusDeck,
  type CampusSlide,
  type SlideTheme,
  type SlideLayout,
} from "../utils/slides";
import { displayDeck, hasSlideMath } from "../utils/deck-math";
import { presentationKey, type DeckBinding } from "../utils/deck-schema";
import { saveFile } from "../utils/doc-io";
import { THEMES } from "../utils/deck-scene";
import { CampusDialog } from "./campus-dialog";
import { useWeChatDownload, WeChatDownloadHint } from "./wechat-download";
import { DeckStage, RehearsalTimer, validDeckImage } from "./deck-stage";
import styles from "./deck.module.scss";
import dynamic from "next/dynamic";
const SlidePointEditor = dynamic(() => import("./slide-point-editor"), {
  ssr: false,
});

const emptyImages = new Map<string, string>();
const layouts: Record<SlideLayout, string> = {
  title: "封面",
  bullets: "要点",
  "two-column": "对照",
  steps: "步骤",
  focus: "重点结论",
};
const blankPage = (): CampusSlide => ({
  title: "新的一页",
  layout: "bullets",
  subtitle: "",
  bullets: [],
  notes: "",
});
function pagesOf(deck: CampusDeck) {
  try {
    return paginateSlides(deck).slides;
  } catch {
    return [];
  }
}

export default function SlidesPreview({
  content,
  uploads,
  title = "",
  convert = false,
  sourceId,
  preparedDeck,
  onClose,
  draft,
  onSave,
  getImages,
}: DeckBinding & {
  content: string;
  uploads?: ReadonlyMap<string, string>;
  title?: string;
  sourceId?: string;
  preparedDeck?: CampusDeck;
  convert?: boolean;
  onClose?: () => void;
}) {
  const source = useMemo(
    () => sourceId || presentationKey(content),
    [content, sourceId],
  );
  const original = useMemo(() => {
    try {
      const found = preparedDeck ?? detectSlides(content);
      return {
        deck: found || (convert ? fromReply(content, title) : null),
        error: "",
      };
    } catch (err) {
      return { deck: null, error: (err as Error).message };
    }
  }, [content, title, convert, preparedDeck]);
  const saved = draft?.source === source ? draft : undefined;
  const [local, setLocal] = useState<CampusDeck | null>(null);
  const deck = local || saved?.deck || original.deck;
  const [theme, setTheme] = useState<SlideTheme>(saved?.theme || "academic");
  const [work, setWork] = useState<CampusDeck | null>(null);
  const [active, setActive] = useState(0);
  const [mode, setMode] = useState<"edit" | "play" | null>(null);
  const [editingPoint, setEditingPoint] = useState(false);
  const [dirty, setDirty] = useState(false),
    [ask, setAsk] = useState(false);
  const [error, setError] = useState(""),
    [busy, setBusy] = useState("");
  const wx = useWeChatDownload();
  const current = work || deck;
  const [formatted, setFormatted] = useState<{
    original: CampusDeck;
    deck: CampusDeck;
  }>();
  useEffect(() => {
    if (!current || !hasSlideMath(current)) {
      setFormatted(undefined);
      return;
    }
    let live = true;
    const timer = window.setTimeout(
      () => {
        void displayDeck(current)
          .then((deck) => {
            if (live) setFormatted({ original: current, deck });
          })
          .catch(() => {
            if (live) setError("公式排版暂未完成，原稿仍可编辑。");
          });
      },
      work ? 160 : 0,
    );
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [current, work]);
  const presented =
    formatted && formatted.original === current ? formatted.deck : current;
  const pages = useMemo(
    () => (presented ? pagesOf(presented) : []),
    [presented],
  );
  const linked = useMemo(
    () => (deck ? uploads || getImages?.() || emptyImages : emptyImages),
    [deck, uploads, getImages],
  );
  const cursor = Math.min(active, pages.length - 1);
  const page = pages[cursor];
  const origin = page?.origin ?? 0;
  function go(idx: number) {
    setActive(Math.max(0, Math.min(idx, pages.length - 1)));
  }
  useEffect(() => {
    if (mode !== "play") return;
    function key(e: KeyboardEvent) {
      if (
        e.defaultPrevented ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        e.target instanceof HTMLSelectElement
      )
        return;
      if (!["ArrowLeft", "ArrowRight", "PageUp", "PageDown"].includes(e.key))
        return;
      e.preventDefault();
      setActive((old) =>
        Math.min(
          pages.length - 1,
          Math.max(0, old + (/Left|Up/.test(e.key) ? -1 : 1)),
        ),
      );
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [mode, pages.length]);
  if (!current || !deck)
    return original.error ? (
      <p role="alert" className={styles.status}>
        {original.error}
      </p>
    ) : null;
  if (!page)
    return (
      <p role="alert" className={styles.status}>
        内容太长，建议分章节制作 PPT。
      </p>
    );
  const selected = current.slides[origin];
  const missing = current.slides.find(
    (p) => p.image && !validDeckImage(linked.get(p.image)),
  )?.image;
  function begin(next: "edit" | "play") {
    if (!work) setWork(deck);
    setMode(next);
    setError("");
    setAsk(false);
  }
  function close() {
    if (dirty) {
      setAsk(true);
      return;
    }
    exit();
  }
  function exit() {
    setDirty(false);
    setAsk(false);
    setMode(null);
    setWork(null);
    setError("");
  }
  function modify(v: CampusDeck, to?: number) {
    const next = pagesOf(v);
    if (!next.length) {
      setError("排版后超过 160 页。请减少部分要点。");
      return;
    }
    setWork(v);
    setDirty(true);
    setError("");
    setAsk(false);
    if (to !== undefined) goTo(next, to);
  }
  function goTo(next: ReturnType<typeof pagesOf>, to: number) {
    setActive(
      Math.max(
        0,
        next.findIndex((p) => p.origin === to),
      ),
    );
  }
  function update(patch: Partial<CampusSlide>) {
    if (!current) return;
    const slides = current.slides.slice();
    slides[origin] = { ...slides[origin], ...patch };
    modify({ ...current, slides });
  }
  function reorder(change: number) {
    if (!current) return;
    const to = origin + change;
    if (to < 0 || to >= current.slides.length) return;
    const slides = current.slides.slice();
    [slides[to], slides[origin]] = [slides[origin], slides[to]];
    modify({ ...current, slides }, to);
  }
  function save(nextTheme = theme, leave = true) {
    try {
      const value = parseSlides(current);
      if (JSON.stringify(value).length > 200000)
        throw new Error("文字太多，请拆分成两份演示文稿。");
      setLocal(value);
      onSave?.({ source, theme: nextTheme, deck: value });
      setDirty(false);
      if (leave) exit();
    } catch (e) {
      setError((e as Error).message);
    }
  }
  async function download(
    format: "pptx" | "notes" | "md" | "pdf" | "handout" | "png",
  ) {
    if (busy || !current) return;
    setError("");
    setBusy(format);
    wx.onAttempt();
    try {
      const value = parseSlides(current);
      const name =
        value.title.replace(/[<>:|?*\\/"]/g, "_").slice(0, 80) || "课堂汇报";
      const md = deckOutline(value);
      let file: Blob;
      let filename: string;
      if (format === "pdf" || format === "handout") {
        if (missing) throw new Error("请先在改稿中核对缺少的配图。");
        // Mobile WebViews only allow creating this window during a click.
        const popup = window.open("", "_blank");
        if (!popup)
          throw new Error("未能打开打印窗口，请允许弹窗或在系统浏览器中重试。");
        try {
          popup.opener = null;
          const { printSlides } = await import("./deck-handout");
          await printSlides(
            popup,
            { deck: value, theme, uploads: linked },
            format === "handout",
          );
        } catch (e) {
          if (!popup.closed) popup.close();
          throw e;
        }
        return;
      }
      if (format === "png") {
        const { slidePicture } = await import("./deck-handout");
        file = await slidePicture(
          { deck: value, theme, uploads: linked },
          cursor,
        );
        filename = name + "-第" + (cursor + 1) + "页.png";
      } else if (format === "pptx") {
        if (missing)
          throw new Error(
            "配图 " +
              missing +
              " 未关联。请在改稿中选用现有图片或设为无配图后导出。",
          );
        file = await presentationBlob(value, theme, linked);
        filename = name + ".pptx";
      } else if (format === "notes") {
        const { reportWordBlob } = await import("../utils/report-export");
        file = await reportWordBlob(md, value.title + " · 讲稿", linked);
        filename = name + "-讲稿.docx";
      } else {
        file = new Blob(["\uFEFF", md], {
          type: "text/markdown;charset=utf-8",
        });
        filename = name + "-大纲.md";
      }
      wx.onReady(file, filename);
      await saveFile(file, filename);
      if (convert && !saved && !work) save(theme, false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
    }
  }
  const themePicker = (
    <select
      aria-label="PPT 配色"
      value={theme}
      onChange={(e) => {
        const next = e.target.value as SlideTheme;
        setTheme(next);
        if (!work) save(next, false);
        else setDirty(true);
      }}
    >
      {(Object.keys(THEMES) as SlideTheme[]).map((key) => (
        <option key={key} value={key}>
          {THEMES[key].name}
        </option>
      ))}
    </select>
  );
  const viewer = (
    <>
      <DeckStage
        page={page}
        index={cursor}
        total={pages.length}
        title={presented?.title ?? current.title}
        theme={theme}
        images={linked}
        onChange={go}
      />
      <div className={styles.nav}>
        <button type="button" disabled={!cursor} onClick={() => go(cursor - 1)}>
          上一页
        </button>
        <label className={styles.jump}>
          <span aria-live="polite">
            {cursor + 1} / {pages.length}
          </span>
          <select
            aria-label="跳到幻灯片"
            value={cursor}
            onChange={(e) => go(Number(e.target.value))}
          >
            {pages.map((p, i) => (
              <option key={i} value={i}>
                第 {i + 1} 页 · {p.title}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          disabled={cursor >= pages.length - 1}
          onClick={() => go(cursor + 1)}
        >
          下一页
        </button>
      </div>
      {page.notes && (
        <details className={styles.notes}>
          <summary>演讲备注</summary>
          <p>{page.notes}</p>
        </details>
      )}
    </>
  );
  const status = (
    <>
      {error ? (
        <p className={styles.status} role="alert">
          {error}
        </p>
      ) : missing ? (
        <p className={styles.status}>
          第 {current.slides.findIndex((s) => s.image === missing) + 1}{" "}
          页缺少配图。可在改稿中重新指定。
        </p>
      ) : null}
      {wx.show && (
        <WeChatDownloadHint text={deckOutline(current)} file={wx.file} />
      )}
    </>
  );
  return (
    <section
      className={styles.panel}
      data-slide-theme={theme}
      aria-label="幻灯片预览"
    >
      <div className={styles.head}>
        <strong>{pages.length} 张可编辑幻灯片</strong>
        {!mode && themePicker}
      </div>
      {!mode && viewer}
      <div className={styles.tools} data-zen-hide>
        <button type="button" onClick={() => begin("edit")}>
          逐页改稿
        </button>
        <button type="button" onClick={() => begin("play")}>
          演练
        </button>
        <button
          type="button"
          className={styles.primary}
          disabled={!!busy}
          onClick={() => download("pptx")}
        >
          {busy === "pptx" ? "生成中…" : "导出 PPT (.pptx)"}
        </button>
      </div>
      <details className={styles.notes}>
        <summary>讲稿与大纲</summary>
        <div className={styles.tools}>
          <button
            type="button"
            disabled={!!busy}
            onClick={() => download("pdf")}
          >
            幻灯片 PDF
          </button>
          <button
            type="button"
            disabled={!!busy}
            onClick={() => download("handout")}
          >
            A4 讲义 PDF
          </button>
          <button
            type="button"
            disabled={!!busy}
            onClick={() => download("png")}
          >
            本页高清 PNG
          </button>
          <button disabled={!!busy} onClick={() => download("notes")}>
            下载 Word 讲稿
          </button>
          <button disabled={!!busy} onClick={() => download("md")}>
            保存 Markdown 大纲
          </button>
          {onClose && !saved && <button onClick={onClose}>收起排版</button>}
          {(saved || local) && (
            <button
              onClick={() => {
                setLocal(null);
                setTheme("academic");
                setActive(0);
                onSave?.(undefined);
                if (!original.deck) onClose?.();
              }}
            >
              恢复原始排版
            </button>
          )}
        </div>
        <p className={styles.small}>
          {busy
            ? "正在准备文件…"
            : "幻灯片按 16:9 单页排版，A4 讲义带演讲备注。在打印窗口选择存为 PDF。"}
        </p>
      </details>
      {!mode && status}
      {mode && work && (
        <CampusDialog
          wide
          title={mode === "edit" ? "逐页改稿" : "演练模式"}
          onClose={close}
        >
          {ask && (
            <div
              className={styles.workspace + " " + styles.confirm}
              role="alert"
            >
              <span>本次改动还没保存。</span>
              <button type="button" onClick={() => save()}>
                保存并退出
              </button>
              <button
                type="button"
                onClick={() => {
                  setTheme(saved?.theme || "academic");
                  exit();
                }}
              >
                放弃改动
              </button>
              <button type="button" onClick={() => setAsk(false)}>
                继续改稿
              </button>
            </div>
          )}
          <div
            className={
              styles.workspace +
              (mode === "play" ? " " + styles.previewOnly : "")
            }
          >
            <div className={styles.left}>
              <div className={styles.workspaceHead}>
                {mode === "edit" ? themePicker : <RehearsalTimer />}
                <button
                  type="button"
                  onClick={() => begin(mode === "edit" ? "play" : "edit")}
                >
                  {mode === "edit" ? "开始演练" : "返回改稿"}
                </button>
                <button
                  type="button"
                  className={styles.primary}
                  onClick={() => save()}
                >
                  保存并返回
                </button>
              </div>
              {viewer}
              {pages.length !== work.slides.length && (
                <p className={styles.small}>
                  原稿第 {origin + 1} 页，共 {work.slides.length}{" "}
                  页，长内容自动分成 {pages.length} 张。
                </p>
              )}
              {status}
            </div>
            {mode === "edit" && (
              <div className={styles.fields}>
                <button
                  type="button"
                  className={styles.target}
                  onClick={() => setEditingPoint(true)}
                >
                  定向修改本页要点
                </button>
                {editingPoint && (
                  <SlidePointEditor
                    index={origin}
                    slide={selected}
                    onChange={update}
                    onClose={() => setEditingPoint(false)}
                  />
                )}
                <label>
                  文件标题
                  <input
                    maxLength={160}
                    value={work.title}
                    onChange={(e) => modify({ ...work, title: e.target.value })}
                  />
                </label>
                <label>
                  本页标题
                  <input
                    maxLength={200}
                    value={selected.title}
                    onChange={(e) => update({ title: e.target.value })}
                  />
                </label>
                <label>
                  副标题
                  <input
                    maxLength={800}
                    value={selected.subtitle}
                    onChange={(e) => update({ subtitle: e.target.value })}
                  />
                </label>
                {!selected.grid && (
                  <>
                    <label>
                      版式
                      <select
                        value={selected.layout}
                        onChange={(e) =>
                          update({ layout: e.target.value as SlideLayout })
                        }
                      >
                        {Object.entries(layouts).map(([k, label]) => (
                          <option value={k} key={k}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      正文要点，每行一条
                      <textarea
                        rows={4}
                        maxLength={10000}
                        value={selected.bullets.join("\n")}
                        onChange={(e) =>
                          update({ bullets: e.target.value.split("\n") })
                        }
                      />
                    </label>
                  </>
                )}
                {selected.grid && (
                  <details className={styles.chartDetails}>
                    <summary>本页数据表 · {selected.grid.length} 行</summary>
                    {selected.grid.map((row, i) => (
                      <div key={i}>
                        {row.map((cell, j) => (
                          <input
                            key={j}
                            maxLength={120}
                            aria-label={`本页表格第 ${i + 1} 行第 ${j + 1} 列`}
                            value={cell}
                            onChange={(e) => {
                              const grid = selected.grid!.map((row) =>
                                row.slice(),
                              );
                              grid[i][j] = e.target.value;
                              update({ grid });
                            }}
                          />
                        ))}
                      </div>
                    ))}
                  </details>
                )}
                {selected.layout === "title" &&
                  selected.bullets.some((s) => s.trim()) && (
                    <p className={styles.small}>
                      封面含要点时自动按正文排版。可将文字移至备注。
                    </p>
                  )}
                {selected.chart && (
                  <details className={styles.chartDetails}>
                    <summary>
                      本页图表 · {selected.chart.values.length} 个数据点
                    </summary>
                    <label>
                      图表类型
                      <select
                        value={selected.chart.type}
                        onChange={(e) =>
                          update({
                            chart: {
                              ...selected.chart!,
                              type: e.target.value === "line" ? "line" : "bar",
                            },
                          })
                        }
                      >
                        <option value="bar">柱状图</option>
                        <option value="line">折线图</option>
                      </select>
                    </label>
                    <label>
                      指标与单位
                      <input
                        value={selected.chart.name}
                        maxLength={80}
                        onChange={(e) =>
                          update({
                            chart: { ...selected.chart!, name: e.target.value },
                          })
                        }
                      />
                    </label>
                    {selected.chart.labels.map((text, i) => (
                      <div key={origin + "-" + i}>
                        <input
                          maxLength={80}
                          aria-label={"项目 " + (i + 1)}
                          value={text}
                          onChange={(e) =>
                            update({
                              chart: {
                                ...selected.chart!,
                                labels: selected.chart!.labels.map((l, j) =>
                                  i === j ? e.target.value : l,
                                ),
                              },
                            })
                          }
                        />
                        <input
                          type="number"
                          step="any"
                          aria-label={"数值 " + (i + 1)}
                          defaultValue={selected.chart!.values[i]}
                          onBlur={(e) => {
                            const value = e.currentTarget.valueAsNumber;
                            if (
                              !Number.isFinite(value) ||
                              Math.abs(value) > 1e15
                            ) {
                              e.currentTarget.value = String(
                                selected.chart!.values[i],
                              );
                              return;
                            }
                            update({
                              chart: {
                                ...selected.chart!,
                                values: selected.chart!.values.map((v, j) =>
                                  i === j ? value : v,
                                ),
                              },
                            });
                          }}
                        />
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() => update({ chart: undefined })}
                    >
                      移除图表
                    </button>
                  </details>
                )}
                {!selected.grid &&
                  !selected.chart &&
                  (selected.image || linked.size > 0) && (
                    <label>
                      本页配图
                      <select
                        value={selected.image || ""}
                        onChange={(e) =>
                          update({ image: e.target.value || undefined })
                        }
                      >
                        <option value="">无配图</option>
                        {selected.image && !linked.has(selected.image) && (
                          <option value={selected.image}>配图未关联</option>
                        )}
                        {[...linked]
                          .filter(([, url]) => validDeckImage(url))
                          .map(([id]) => (
                            <option key={id} value={id}>
                              已上传图片 {id.slice(13)}
                            </option>
                          ))}
                      </select>
                    </label>
                  )}
                <label>
                  演讲备注
                  <textarea
                    rows={3}
                    maxLength={20000}
                    value={selected.notes}
                    onChange={(e) => update({ notes: e.target.value })}
                  />
                </label>
                <div className={styles.tools}>
                  <button
                    type="button"
                    onClick={() => reorder(-1)}
                    disabled={origin === 0}
                  >
                    前移此页
                  </button>
                  <button
                    type="button"
                    onClick={() => reorder(1)}
                    disabled={origin >= work.slides.length - 1}
                  >
                    后移此页
                  </button>
                  <button
                    type="button"
                    disabled={work.slides.length >= 40}
                    onClick={() => {
                      const slides = work.slides.slice();
                      slides.splice(origin + 1, 0, blankPage());
                      modify({ ...work, slides }, origin + 1);
                    }}
                  >
                    新增一页
                  </button>
                  <button
                    type="button"
                    disabled={work.slides.length >= 40}
                    onClick={() => {
                      const slides = work.slides.slice();
                      slides.splice(origin + 1, 0, {
                        ...selected,
                        bullets: selected.bullets.slice(),
                        grid: selected.grid?.map((r) => r.slice()),
                      });
                      modify({ ...work, slides }, origin + 1);
                    }}
                  >
                    复制此页
                  </button>
                  <button
                    type="button"
                    disabled={work.slides.length === 1}
                    onClick={() => {
                      const slides = work.slides.filter((_, i) => i !== origin);
                      modify(
                        { ...work, slides },
                        Math.min(origin, slides.length - 1),
                      );
                    }}
                  >
                    移除此页
                  </button>
                </div>
              </div>
            )}
          </div>
        </CampusDialog>
      )}
    </section>
  );
}
