"use client";
import { useState, useMemo, useEffect, useRef } from "react";
import dynamic from "next/dynamic";
import { CampusDialog } from "./campus-dialog";
import { StudyIcon } from "./study-icon";
import { currentIdentity } from "../utils/identity-storage";
import { useChatStore } from "../store";
import {
  documentName,
  reviseParts,
  togglePageBreak,
  type ReportDraft,
  type ReportPart,
  type PartChange,
  type Spacing,
} from "../utils/report-draft";
import {
  checkPointEdit,
  pieceText,
  columnName,
  reportModel,
  type ReportModel,
} from "../utils/report-model";
import { numericColumns } from "../utils/sheet-values";
import {
  slideKey,
  matchedSlides,
  type DownloadFormat,
  type ReportFiles,
} from "../utils/report-files";
import type { Proof } from "../utils/report-pdf";
import { useReportDownload, downloadLabels } from "./report-download";
import type { PresentationDraft } from "../utils/deck-schema";
import styles from "./report-workspace.module.scss";

const PageProof = dynamic(() => import("./report-page"), { ssr: false });
const PartAssistant = dynamic(() => import("./part-assistant"), { ssr: false });
const SlidesPreview = dynamic(() => import("./report-slides-preview"), {
  ssr: false,
});

type Tab = "paper" | "sheets" | "deck";
type Snapshot = { draft: ReportDraft; slides?: PresentationDraft };
const tabs: Record<Tab, string> = {
  paper: "报告",
  sheets: "表格",
  deck: "PPT",
};
const labels: Record<Spacing, string> = {
  compact: "紧凑",
  normal: "标准",
  relaxed: "舒展",
};

function RouteArrow({ back }: { back?: boolean }) {
  return (
    <svg
      aria-hidden="true"
      width="17"
      height="17"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.9"
    >
      <path d={back ? "M12 4l-6 6 6 6" : "M8 4l6 6-6 6"} />
    </svg>
  );
}
function pageText(part: ReportPart) {
  return (
    part.original
      .replace(/\\[([\])]|[*$\x60]/g, "")
      .replace(/\\(?:frac|dfrac|tfrac)\{([^{}]+)\}\{([^{}]+)\}/g, "($1) / ($2)")
      .replace(
        /\\(sqrt|pi|omega|zeta|tau|times|%)/g,
        (_, op: string) =>
          ({
            sqrt: "√",
            pi: "π",
            omega: "ω",
            zeta: "ζ",
            tau: "τ",
            times: "×",
            "%": "%",
          })[op] ?? op,
      )
      .replace(/\s+/g, " ")
      .slice(0, 45) || "空白"
  );
}
function cursorIndex(n: number, total: number) {
  return Math.min(n, Math.max(0, total - 1));
}
const maxHistory = 25;
export default function ReportWorkspace({
  initial,
  original,
  sessionId,
  onSave,
  onClose,
}: {
  initial: ReportFiles;
  original: ReportDraft;
  sessionId: string;
  onSave: (draft: ReportDraft, deck?: PresentationDraft) => void;
  onClose: () => void;
}) {
  const base = useRef(initial).current,
    owner = useRef(currentIdentity()).current;
  const [history, setHistory] = useState<Snapshot[]>([
    { draft: base.draft, slides: base.slides },
  ]);
  const [step, setStep] = useState(0),
    [tab, setTab] = useState<Tab>("paper");
  const { draft, slides } = history[step];
  const clean = draft === base.draft && slides === base.slides;
  const deck = useMemo(() => matchedSlides(draft, slides), [draft, slides]);
  const [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const [material, setMaterial] = useState<ReportModel>(),
    [render, setRender] = useState<{ model: ReportModel; proof: Proof }>();
  const [parseError, setParseError] = useState(""),
    [pdfError, setPdfError] = useState("");
  const [index, setIndex] = useState(0),
    [sheetIndex, setSheetIndex] = useState(0),
    [zoom, setZoom] = useState(100);
  const [active, setActive] = useState(""),
    [panel, setPanel] = useState(false);
  const [pick, setPick] = useState<"manual" | "spot" | "page">("manual");
  const [value, setValue] = useState(""),
    [prompting, setPrompting] = useState(false);
  const [layout, setLayout] = useState(false),
    [menu, setMenu] = useState(false),
    [confirm, setConfirm] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [conflict, setConflict] = useState<{
    draft: ReportDraft;
    follow?: string;
  }>();
  const [pageGoal, setPageGoal] = useState("");
  const target = useRef<string>(),
    inspector = useRef<HTMLDivElement>(null);
  const [retry, setRetry] = useState(0);
  const equations = useRef<import("../utils/report-equations").EquationCache>(
    new Map(),
  );
  const model = material?.draft === draft ? material : undefined;
  const proof = model && render?.model === model ? render.proof : undefined;
  const { download, busy, feedback, hasFeedback } = useReportDownload({
    draft,
    images: base.images,
    slides: deck,
    model,
    proof,
  });
  useEffect(() => {
    let cancelled = false;
    setParseError("");
    setPdfError("");
    void reportModel(draft)
      .then((m) => {
        if (!cancelled) setMaterial(m);
      })
      .catch((e) => {
        if (!cancelled)
          setParseError(e.message || "无法解析报告，请恢复原稿。");
      });
    return () => {
      cancelled = true;
    };
  }, [draft, retry]);
  useEffect(() => {
    if (!model || proof || tab !== "paper") return;
    const controller = new AbortController();
    const { signal } = controller;
    setPdfError("");
    void (async () => {
      const { reportPdf } = await import("../utils/report-pdf");
      if (signal.aborted) return;
      const result = await reportPdf(
        model,
        base.images,
        signal,
        equations.current,
      );
      if (signal.aborted) return;
      if (target.current) {
        const dest = result.pages.findIndex((p) =>
          p.some((a) => a.id === target.current),
        );
        if (dest >= 0) setIndex(dest);
        target.current = undefined;
      }
      setRender({ model, proof: result });
    })().catch((e) => {
      if (!signal.aborted) setPdfError(e.message || "PDF 预览生成失败。");
    });
    return () => controller.abort();
  }, [model, proof, tab, base, retry]);
  const parts = useMemo(
    () => new Map(model?.parts.map((p) => [p.id, p])),
    [model],
  );
  const total = proof?.pages.length ?? 0,
    page = cursorIndex(index, total),
    sheet = cursorIndex(sheetIndex, model?.tables.length ?? 0);
  const numbers = useMemo(
    () =>
      model?.tables.some(
        (t) => numericColumns(t.map((row) => row.map(pieceText))).length > 0,
      ),
    [model],
  );
  const selected = parts.get(active);
  const table = model?.tables[sheet];
  const sharedParts = useMemo(() => {
    const seen = new Set<string>(),
      repeated = new Set<string>();
    for (const page of proof?.pages ?? [])
      for (const id of new Set(page.map((a) => a.id))) {
        if (seen.has(id)) repeated.add(id);
        seen.add(id);
      }
    return repeated;
  }, [proof]);
  const visible = useMemo(() => {
    if (!model) return [];
    if (tab === "sheets")
      return table?.flat().map((cell) => cell.part) ?? model.parts;
    if (!proof) return pdfError ? model.parts : [];
    const ids = new Set(proof.pages[page].map((a) => a.id));
    return model.parts.filter((p) => ids.has(p.id));
  }, [model, tab, table, proof, page, pdfError]);
  const pageParts = useMemo(
    () =>
      visible.filter(
        (p) => !sharedParts.has(p.id) && p.original.trim() && p.kind !== "code",
      ),
    [visible, sharedParts],
  );
  const pending =
    prompting ||
    !!(selected && pick === "manual" && value !== selected.original);
  const locked = !!busy || pending || syncing || !!conflict;
  const pageReady = tab === "paper" && !!proof;
  function close() {
    if (conflict) {
      setConflict(undefined);
      return;
    }
    if (clean && !locked) onClose();
    else setConfirm(true);
  }
  function save() {
    if (locked) return;
    if (
      currentIdentity() !== owner ||
      useChatStore.getState().currentSession().id !== sessionId
    ) {
      setError("会话已切换，未写入其他人的对话。");
      return;
    }
    onSave(draft, deck);
  }
  function resetSelection() {
    setConflict(undefined);
    setError("");
    setActive("");
    setValue("");
    setPick("manual");
    setPanel(false);
    setLayout(false);
    setMenu(false);
    setPrompting(false);
    setConfirm(false);
  }
  function choose(id: string) {
    if (locked) return;
    const part = parts.get(id);
    resetSelection();
    setActive(id);
    setPanel(true);
    setValue(part?.original ?? "");
    setNotice("");
    inspector.current?.scrollTo(0, 0);
  }
  function move(to: number) {
    if (locked) return;
    resetSelection();
    setNotice("");
    if (tab === "paper") setIndex(to);
    else setSheetIndex(to);
  }
  function switchTab(t: Tab) {
    if (locked) return;
    resetSelection();
    setNotice("");
    setTab(t);
  }
  function record(
    next: ReportDraft,
    message: string,
    nextSlides: PresentationDraft | null | undefined = slides,
    follow?: string,
  ) {
    const snapshots = [
      ...history.slice(0, step + 1),
      { draft: next, slides: nextSlides ?? undefined },
    ].slice(-maxHistory);
    target.current = follow;
    setStep(snapshots.length - 1);
    setHistory(snapshots);
    resetSelection();
    setNotice(message);
  }
  function restore(to: number) {
    if (locked || !history[to]) return;
    resetSelection();
    setStep(to);
    target.current = undefined;
    setNotice(to < step ? "已撤销上一步" : "已重做");
  }
  const allowed = pick === "page" ? pageParts : selected ? [selected] : [];
  async function apply(items: PartChange[]) {
    try {
      if (!model) return;
      const next = reviseParts(draft, allowed, items);
      setSyncing(true);
      const nextModel = await reportModel(next);
      checkPointEdit(
        model,
        nextModel,
        items.map((e) => e.id),
      );
      let linked = deck;
      if (model && deck && slideKey(next) !== slideKey(draft)) {
        try {
          const { rebaseSlides } = await import("../utils/report-slide-merge");
          linked = await rebaseSlides(model, nextModel, deck);
        } catch {
          linked = undefined;
        }

        if (!linked) {
          setConflict({ draft: next, follow: items[0]?.id });
          return;
        }
      }
      record(
        next,
        "已修改 " + items.length + " 处，可撤销",
        linked ?? null,
        items[0]?.id,
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSyncing(false);
    }
  }
  function exportOne(format: DownloadFormat) {
    if (locked) return;
    setMenu(false);
    setNotice("");
    void download(format);
  }
  const paneAvailable = tab !== "deck";
  const breakable =
    selected &&
    selected.anchor >= 0 &&
    model?.parts.find((p) => p.anchor === selected.anchor)?.id === selected.id;
  function splitHere() {
    if (!selected || !breakable || locked) return;
    try {
      const next = togglePageBreak(draft, selected.anchor);
      record(
        next,
        next.breaks.length > draft.breaks.length
          ? "已从选中位置另起一页"
          : "已取消手动分页",
        slides,
        selected.id,
      );
    } catch (e) {
      setError((e as Error).message);
    }
  }
  const count = tab === "sheets" ? model?.tables.length ?? 0 : total;
  const cursor = tab === "sheets" ? sheet : page;
  const pageBar = (
    <div className={styles.bar}>
      <div className={styles.jumper}>
        <button
          type="button"
          disabled={!cursor || locked}
          aria-label="上一页"
          onClick={() => move(cursor - 1)}
        >
          <RouteArrow back />
        </button>
        <label>
          <span>
            {tab === "sheets" ? "表 " : ""}
            {count ? cursor + 1 : "–"} / {count || "–"}{" "}
            {tab === "paper" ? "页" : ""}
          </span>
          <select
            disabled={locked || !count}
            aria-label={tab === "sheets" ? "选择工作表" : "选择页码"}
            value={cursor}
            onChange={(e) => move(Number(e.target.value))}
          >
            {Array.from({ length: count }, (_, i) => (
              <option key={i} value={i}>
                {tab === "sheets"
                  ? "工作表 " + (i + 1)
                  : "第 " + (i + 1) + " 页"}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          disabled={cursor + 1 >= count || locked}
          aria-label="下一页"
          onClick={() => move(cursor + 1)}
        >
          <RouteArrow />
        </button>
      </div>
      {tab === "paper" ? (
        <>
          <button
            type="button"
            className={styles.zoom}
            onClick={() =>
              setZoom(zoom === 100 ? 150 : zoom === 150 ? 200 : 100)
            }
            aria-label="切换预览缩放"
            title="点击切换缩放"
          >
            {zoom}%
          </button>
          <button
            type="button"
            disabled={locked}
            aria-expanded={layout}
            onClick={() => {
              setPageGoal(String(draft.targetPages ?? (total || 1)));
              setLayout(!layout);
              setMenu(false);
            }}
          >
            页数与排版
          </button>
        </>
      ) : (
        <label className={styles.stats}>
          <input
            type="checkbox"
            checked={draft.statistics}
            disabled={!numbers || locked}
            onChange={(e) =>
              record(
                { ...draft, statistics: e.target.checked },
                e.target.checked
                  ? "Excel 将附带有效数、平均值、最小值与最大值公式"
                  : "已关闭统计汇总",
              )
            }
          />
          统计汇总
        </label>
      )}
    </div>
  );

  const editor = (
    <aside
      className={styles.inspector}
      data-open={panel || undefined}
      ref={inspector}
      aria-label="修改选区"
    >
      <div className={styles.titleRow}>
        <b>
          {selected?.label ??
            (pageReady
              ? "第 " + (page + 1) + " 页内容"
              : tab === "sheets"
              ? "工作表内容"
              : "文字列表")}
        </b>
        {selected ? (
          <button type="button" disabled={locked} onClick={() => choose("")}>
            全部内容
          </button>
        ) : (
          <small>{visible.length} 处</small>
        )}
        <button
          className={styles.back}
          type="button"
          disabled={locked}
          onClick={resetSelection}
          aria-label="返回整页预览"
        >
          <StudyIcon name="close" />
        </button>
      </div>
      {selected && pick !== "page" && (
        <label className={styles.locate}>
          定位
          <select
            aria-label="选择修改位置"
            value={selected.id}
            disabled={locked}
            onChange={(e) => choose(e.target.value)}
          >
            {visible.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label + " · " + pageText(p)}
              </option>
            ))}
          </select>
        </label>
      )}
      {!!visible.length && (
        <div className={styles.modes}>
          <button
            type="button"
            aria-pressed={pick === "manual"}
            disabled={locked}
            onClick={() => setPick("manual")}
          >
            {selected ? "手动修改" : "选择位置"}
          </button>
          {selected && (
            <button
              type="button"
              aria-pressed={pick === "spot"}
              disabled={locked}
              onClick={() => setPick("spot")}
            >
              AI 改这处
            </button>
          )}
          {pageReady && (
            <button
              type="button"
              aria-pressed={pick === "page"}
              disabled={!pageParts.length || locked}
              onClick={() => setPick("page")}
            >
              AI 改本页
            </button>
          )}
        </div>
      )}
      {pick === "manual" ? (
        selected ? (
          <div className={styles.manual}>
            <label>
              修改内容
              <textarea
                key={selected.id}
                rows={selected.kind === "cell" ? 3 : 6}
                aria-label="修改选中内容"
                value={value}
                disabled={!!busy}
                onChange={(e) => {
                  setValue(e.target.value);
                  setError("");
                }}
              />
            </label>
            <div className={styles.row}>
              <button
                type="button"
                className={styles.primary}
                disabled={!!busy || selected.original === value}
                onClick={() =>
                  apply([
                    {
                      id: selected.id,
                      before: selected.original,
                      after: value,
                    },
                  ])
                }
              >
                应用修改
              </button>
              <button
                type="button"
                disabled={!!busy}
                onClick={() => {
                  setError("");
                  setValue(selected.original);
                  setPanel(false);
                  setActive("");
                }}
              >
                取消
              </button>
            </div>
            {!!error && <p role="alert">{error}</p>}
            {sharedParts.has(selected.id) && (
              <small>同一段或表头跨页，修改会同步到它出现的各页。</small>
            )}
            {selected.kind === "cell" && (
              <small>只改这个单元格。请同步核对正文和结论中引用的数值。</small>
            )}
            {selected.kind === "caption" && (
              <small>只修改图注，保留已关联的原图。</small>
            )}
            {pageReady && breakable && (
              <button
                className={styles.outline}
                type="button"
                disabled={locked}
                onClick={splitHere}
              >
                {draft.breaks.includes(selected.anchor)
                  ? "取消此处分页"
                  : "从这里另起一页"}
              </button>
            )}
          </div>
        ) : (
          <>
            <small>
              点击{tab === "sheets" ? "单元格" : "预览中的文字、图片或表格"}
              ，也可以从下方选择。
            </small>
            <div className={styles.pointList}>
              {visible.map((p) => (
                <button
                  type="button"
                  disabled={locked}
                  key={p.id}
                  onClick={() => choose(p.id)}
                >
                  <small>{p.label}</small>
                  <span>{pageText(p)}</span>
                  <RouteArrow />
                </button>
              ))}
            </div>
          </>
        )
      ) : (
        <>
          {pick === "page" && (
            <small>
              只修改第 {page + 1} 页。跨页段落、共用表头和代码请单独选中修改。
            </small>
          )}
          <PartAssistant
            targets={allowed}
            sessionId={sessionId}
            page={pageReady ? page + 1 : undefined}
            key={pick + active + page}
            validate={(items) => {
              reviseParts(draft, allowed, items);
            }}
            onApply={apply}
            onPending={setPrompting}
          />
        </>
      )}
      {error && pick !== "manual" && <p role="alert">{error}</p>}
      {slides && !deck && (
        <small>正文已改变，PPT 将按新稿重排。撤销可回到之前的排版。</small>
      )}
    </aside>
  );

  return (
    <CampusDialog
      title={original.manual ? "文件稿 · 原回复保留" : "预览与修改"}
      workspace
      wide
      onClose={close}
    >
      <div className={styles.studio} data-editing={panel || undefined}>
        <div className={styles.top}>
          <div className={styles.tabs} aria-label="预览格式">
            {(Object.keys(tabs) as Tab[]).map((t) => (
              <button
                type="button"
                disabled={locked}
                key={t}
                aria-pressed={tab === t}
                onClick={() => switchTab(t)}
              >
                {tabs[t]}
              </button>
            ))}
          </div>
          <div className={styles.actions}>
            <button
              type="button"
              aria-label="撤销"
              title="撤销"
              onClick={() => restore(step - 1)}
              disabled={!step || locked}
            >
              <svg viewBox="0 0 22 22">
                <path d="M3 9h10a6 6 0 010 12M3 9l5-5M3 9l5 5" />
              </svg>
            </button>
            <button
              type="button"
              aria-label="重做"
              title="重做"
              onClick={() => restore(step + 1)}
              disabled={step === history.length - 1 || locked}
            >
              <svg viewBox="0 0 22 22">
                <path d="M19 9H9a6 6 0 000 12M19 9l-5-5M19 9l-5 5" />
              </svg>
            </button>
          </div>
          <button
            className={styles.reset}
            type="button"
            onClick={() => record(original, "已恢复原稿，可撤销", null)}
            disabled={locked || draft === original}
          >
            恢复原稿
          </button>
        </div>
        {conflict && deck && (
          <div className={styles.confirm} role="alert">
            <b>需要核对 PPT 中的独立修改</b>
            <span>
              正文与演示稿无法自动合并。选择保留独立的 PPT
              时，对应页面不会跟随这次更新。
            </span>
            <div className={styles.row}>
              <button
                type="button"
                className={styles.primary}
                onClick={() =>
                  record(
                    conflict.draft,
                    "已按新稿重排 PPT，可撤销",
                    null,
                    conflict.follow,
                  )
                }
              >
                按新稿重排 PPT
              </button>
              <button
                type="button"
                onClick={() =>
                  record(
                    conflict.draft,
                    "已更新报告，保留独立 PPT",
                    { ...deck, source: slideKey(conflict.draft) },
                    conflict.follow,
                  )
                }
              >
                保留独立 PPT
              </button>
              <button type="button" onClick={() => setConflict(undefined)}>
                取消修改
              </button>
            </div>
          </div>
        )}
        {confirm && (
          <div className={styles.confirm} role="alert">
            <b>
              {busy
                ? "文件正在生成"
                : pending
                ? "选区还有未应用的修改"
                : "要保留这次改动吗？"}
            </b>
            <div className={styles.row}>
              <button
                type="button"
                className={styles.primary}
                onClick={() => setConfirm(false)}
              >
                继续编辑
              </button>
              {!locked && (
                <button type="button" onClick={save}>
                  保存并返回
                </button>
              )}
              <button type="button" onClick={onClose}>
                放弃并关闭
              </button>
            </div>
          </div>
        )}
        {parseError ? (
          <p role="alert">{parseError}</p>
        ) : paneAvailable ? (
          <div className={styles.main}>
            <div className={styles.column}>
              {pageBar}
              {layout && tab === "paper" && (
                <section className={styles.settings}>
                  <b>调整页数</b>
                  <div className={styles.goal}>
                    <label>
                      PDF 目标
                      <input
                        type="number"
                        aria-label="PDF 目标页数"
                        inputMode="numeric"
                        min={1}
                        max={250}
                        step={1}
                        value={pageGoal}
                        onChange={(e) => setPageGoal(e.target.value)}
                      />
                      页
                    </label>
                    <button
                      type="button"
                      className={styles.primary}
                      disabled={
                        locked ||
                        !Number.isInteger(Number(pageGoal)) ||
                        Number(pageGoal) < 1 ||
                        Number(pageGoal) > 250
                      }
                      onClick={() =>
                        record(
                          {
                            ...draft,
                            targetPages: Number(pageGoal),
                            spacing:
                              Number(pageGoal) < total
                                ? "compact"
                                : Number(pageGoal) > total
                                ? "relaxed"
                                : draft.spacing,
                          },
                          "",
                          slides,
                          visible[0]?.id,
                        )
                      }
                    >
                      自动适配
                    </button>
                  </div>
                  <div className={styles.modes}>
                    {(Object.keys(labels) as Spacing[]).map((s) => (
                      <button
                        key={s}
                        type="button"
                        aria-pressed={!draft.targetPages && draft.spacing === s}
                        disabled={locked}
                        onClick={() => {
                          if (s !== draft.spacing || draft.targetPages)
                            record(
                              { ...draft, spacing: s, targetPages: undefined },
                              "已按" + labels[s] + "版式重新分页",
                              slides,
                              visible[0]?.id,
                            );
                          else setLayout(false);
                        }}
                      >
                        {labels[s]}
                      </button>
                    ))}
                  </div>
                  <small>
                    自动调整字号和间距，尽量接近目标页数，保留全文。选择段落后可另起一页。Word
                    的实际页数取决于字体和阅读软件。
                  </small>
                  {!!draft.breaks.length && (
                    <button
                      disabled={locked}
                      type="button"
                      onClick={() =>
                        record({ ...draft, breaks: [] }, "已清除全部手动分页")
                      }
                    >
                      清除 {draft.breaks.length} 处手动分页
                    </button>
                  )}
                </section>
              )}
              {tab === "paper" ? (
                proof ? (
                  <PageProof
                    proof={proof}
                    page={page}
                    parts={parts}
                    onChoose={choose}
                    disabled={locked}
                    active={active}
                    zoom={zoom}
                  />
                ) : pdfError ? (
                  <div className={styles.loading}>
                    <p role="alert">{pdfError}</p>
                    <button
                      type="button"
                      onClick={() => setRetry((n) => n + 1)}
                    >
                      重新排版
                    </button>
                  </div>
                ) : (
                  <p className={styles.loading} role="status">
                    正在排版文字、公式和配图…
                  </p>
                )
              ) : (
                <div className={styles.reader}>
                  {table ? (
                    <table className={styles.grid}>
                      <thead>
                        <tr>
                          <th />{" "}
                          {table[0].map((c, i) => (
                            <th key={i}>{columnName(i)}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {table.map((row, i) => (
                          <tr key={i}>
                            <th>{i + 1}</th>
                            {row.map((cell) => (
                              <td key={cell.part.id}>
                                <button
                                  type="button"
                                  aria-label={"修改" + cell.part.label}
                                  aria-pressed={active === cell.part.id}
                                  disabled={locked}
                                  onClick={() => choose(cell.part.id)}
                                >
                                  {pieceText(cell) || " "}
                                </button>
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : (
                    model && (
                      <p>
                        这份报告没有数据表。下载 Excel 会按段落整理为正文清单。
                      </p>
                    )
                  )}
                </div>
              )}
              <div className={styles.caption}>
                <span>
                  {tab === "paper"
                    ? proof?.linear
                      ? proof.linear + " 个公式采用线性表示"
                      : "PDF 实际分页 · 点按内容修改"
                    : numbers
                    ? "可直接修改数据 · 向右滑动查看更多列"
                    : "点按内容逐项修改"}
                </span>
                <button
                  className={styles.back}
                  type="button"
                  disabled={locked || !visible.length}
                  onClick={() => choose("")}
                >
                  <StudyIcon name="outline" />
                  选择要点
                </button>
              </div>
            </div>
            {panel && (
              <button
                type="button"
                className={styles.veil}
                aria-label="收起选区"
                disabled={locked}
                onClick={resetSelection}
              />
            )}
            {editor}
          </div>
        ) : (
          <div className={styles.slideArea}>
            <p>可逐页改标题、配图和单个要点。PPT 单独保存，正文不变。</p>
            {model && (
              <SlidesPreview
                key={draft.source + "-" + step}
                model={model}
                draft={draft}
                images={base.images}
                slides={deck}
                onSave={(next) => {
                  record(
                    draft,
                    next ? "演示稿已更新" : "已恢复初始演示稿",
                    next ?? null,
                  );
                }}
              />
            )}
          </div>
        )}
        <div className={styles.strip} aria-live="polite">
          {tab === "paper" && draft.targetPages && proof && (
            <span>
              {draft.targetPages === total
                ? "已排为目标 " + total + " 页"
                : "目标 " +
                  draft.targetPages +
                  " 页，保留全文后最接近 " +
                  total +
                  " 页"}
              {notice ? " · " : ""}
            </span>
          )}
          {syncing ? (
            <span>正在核对改动…</span>
          ) : hasFeedback ? (
            feedback
          ) : error && !panel ? (
            <p role="alert">{error}</p>
          ) : notice ? (
            <span>{notice}</span>
          ) : null}
        </div>
        <footer className={styles.foot}>
          <span title={draft.title}>
            {clean ? "" : "未保存 · "}
            {documentName(draft.title)}
          </span>
          <div className={styles.saveArea}>
            {menu && (
              <div className={styles.picker}>
                {(["docx", "pdf", "xlsx", "pptx", "zip"] as const).map(
                  (kind) => (
                    <button
                      key={kind}
                      type="button"
                      disabled={locked}
                      onClick={() => exportOne(kind)}
                    >
                      {downloadLabels[kind]}
                    </button>
                  ),
                )}
              </div>
            )}
            <button
              type="button"
              className={styles.outline}
              disabled={locked || !model}
              onClick={() => setMenu((v) => !v)}
              aria-expanded={menu}
            >
              下载
              <StudyIcon name="down" />
            </button>
          </div>
          <button
            type="button"
            className={styles.primary}
            disabled={locked}
            onClick={save}
          >
            {clean ? "完成" : "保存并返回"}
          </button>
        </footer>
      </div>
    </CampusDialog>
  );
}
