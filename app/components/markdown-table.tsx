import { type ReactNode, useRef, useState } from "react";
import { useWeChatDownload, WeChatDownloadHint } from "./wechat-download";
import { tableClipboard, copyTableClipboard } from "../utils/table-clipboard";
import styles from "./markdown-table.module.scss";
import dynamic from "next/dynamic";
const QuickChart = dynamic(() => import("./quick-chart"), { ssr: false });

export default function MarkdownTable({ children }: { children?: ReactNode }) {
  const ref = useRef<HTMLTableElement>(null);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [plain, setPlain] = useState("");
  const [plot, setPlot] = useState<string[][]>();
  const wx = useWeChatDownload();

  async function act(task: "copy" | "export" | "slides") {
    if (!ref.current || busy) return;
    const target = ref.current;
    const cells = tableClipboard(target);
    setPlain(cells.tsv);
    setBusy(true);
    setStatus("");
    try {
      if (task === "copy") {
        const rich = await copyTableClipboard(cells);
        setStatus(rich ? "已复制表格" : "已复制制表符文本");
      } else {
        wx.onAttempt();
        const { excelTablesBlob, saveFile } = await import("../utils/doc-io");
        let blob: Blob;
        let name: string;
        if (task === "slides") {
          const { tableHeading, tablePresentation } = await import(
            "../utils/table-presentation"
          );
          const title = tableHeading(target);
          blob = await tablePresentation(cells.rows, title);
          name = title.replace(/[<>:"/\\|?*]/g, "_") + "-表格.pptx";
        } else {
          blob = await excelTablesBlob([cells.rows]);
          name = "表格.xlsx";
        }
        wx.onReady(blob, name);
        await saveFile(blob, name);
      }
    } catch (error) {
      setStatus(
        task === "copy"
          ? "复制未成功，可选中表格复制或导出 Excel。"
          : (error as Error).message,
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className={styles.wrap}>
      <div className={styles.scroll}>
        <table ref={ref}>{children}</table>
      </div>
      <div className={styles.tools} data-export-hide="true">
        <span role="status">{status}</span>
        <button
          type="button"
          onClick={() => {
            if (ref.current) setPlot(tableClipboard(ref.current).rows);
          }}
        >
          作图
        </button>
        <button type="button" disabled={busy} onClick={() => void act("copy")}>
          复制表格
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void act("slides")}
        >
          表格转 PPT
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void act("export")}
        >
          导出 Excel (.xlsx)
        </button>
      </div>
      {plot && <QuickChart rows={plot} onClose={() => setPlot(undefined)} />}
      {wx.show && (
        <div data-export-hide>
          <WeChatDownloadHint text={plain} file={wx.file} />
        </div>
      )}
    </div>
  );
}
