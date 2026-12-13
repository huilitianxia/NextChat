import { presentationKey, type PresentationDraft } from "./deck-schema";
import { documentName, type ReportDraft } from "./report-draft";
import { reportWordBlob } from "./report-export";
import { renderedReportFigures } from "./report-figures";
import type { ReportModel } from "./report-model";
import type { Proof } from "./report-pdf";
import type { FileFormat } from "./file-request";

export type DownloadFormat = FileFormat | "zip";
export type ReportFiles = {
  draft: ReportDraft;
  images: ReadonlyMap<string, string>;
  slides?: PresentationDraft;
  proof?: Proof;
  model?: ReportModel;
};
export function slideKey(draft: ReportDraft) {
  return presentationKey(draft.title + "\n" + draft.body);
}
export function matchedSlides(draft: ReportDraft, slides?: PresentationDraft) {
  if (!slides) return;
  if (slides.source === slideKey(draft)) return slides;
  if (
    draft.source === slideKey(draft) &&
    slides.source === presentationKey(draft.body)
  )
    return { ...slides, source: draft.source };
}

export function pictureIssue(
  draft: ReportDraft,
  images: ReadonlyMap<string, string>,
) {
  const refs = renderedReportFigures(draft.body);
  const invalid = refs.find(
    (id) => !images.has(id) || !/^upload:\/\/img_[1-9]\d*$/.test(id),
  );
  if (invalid)
    return "有图片未关联到上传原图，请核对图片编号或在原会话重新上传后生成。";
  return "";
}

export async function makeReportFile(
  source: ReportFiles,
  format: DownloadFormat,
  progress?: (label: string) => void,
) {
  const { draft, images } = source;
  const issue = pictureIssue(draft, images);
  if (issue) throw new Error(issue);
  let model = source.model?.draft === draft ? source.model : undefined;
  const getModel = async () =>
    model ??
    (model = await (await import("./report-model")).reportModel(draft));
  const stem = documentName(draft.title);
  const labels = { docx: "Word", pdf: "PDF", xlsx: "Excel", pptx: "PPT" };
  async function create(type: FileFormat) {
    progress?.(labels[type]);
    switch (type) {
      case "docx":
        return reportWordBlob(draft.body, draft.title, images, draft);
      case "pdf": {
        if (model && source.proof) return source.proof.blob;
        const { reportPdf } = await import("./report-pdf");
        return (await reportPdf(await getModel(), images)).blob;
      }
      case "xlsx": {
        const { workbookRows } = await import("./report-model");
        const { excelTablesBlob } = await import("./doc-io");
        return excelTablesBlob(
          await workbookRows(await getModel()),
          draft.statistics,
        );
      }
      case "pptx": {
        const { presentationBlob } = await import("./slides");
        const { reportSlides } = await import("./report-deck");
        const saved = matchedSlides(draft, source.slides);
        return presentationBlob(
          saved?.deck ?? (await reportSlides(await getModel())),
          saved?.theme,
          images,
        );
      }
    }
  }
  if (format !== "zip")
    return { blob: await create(format), name: stem + "." + format };
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  for (const type of ["docx", "pdf", "xlsx", "pptx"] as const) {
    const file = await create(type);
    if (!file.size) throw new Error(labels[type] + " 文件为空，已取消打包。");
    zip.file(stem + "." + type, file);
  }
  progress?.("ZIP");
  return {
    blob: await zip.generateAsync({ type: "blob", compression: "STORE" }),
    name: stem + ".zip",
  };
}
