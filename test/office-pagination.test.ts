import JSZip from "jszip";
import {
  readDocumentAttachment,
  AttachmentTextLimitError,
} from "../app/utils/attachments";
import { savedAttachmentUsage } from "../app/utils/attachment-policy";
import { messageWithAttachments } from "../app/utils/attachments";

import {
  attachmentCharacterCount,
  AttachmentTextBuffer,
} from "../app/utils/attachment-policy";
import {
  extractPresentationText,
  editablePresentationSource,
} from "../app/utils/presentation-attachment";
import {
  applyDocumentRevision,
  officeRevisionRange,
} from "../app/utils/document-revision";
import { wordPagination } from "../app/utils/word-pagination";

const wordNs = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";

async function word(pages: number, body: string) {
  const zip = new JSZip();
  zip.file(
    "docProps/app.xml",
    `<Properties><Pages>${pages}</Pages></Properties>`,
  );
  zip.file(
    "word/document.xml",
    `<w:document xmlns:w="${wordNs}"><w:body>${body}</w:body></w:document>`,
  );
  return zip.generateAsync({ type: "arraybuffer" });
}

test("Word page ranges respect saved layout breaks and report cached-only totals without inventing boundaries", async () => {
  const body =
    '<w:p><w:r><w:t>课程通知</w:t><w:br w:type="page"/><w:lastRenderedPageBreak/><w:t>第二页签字栏</w:t></w:r></w:p>';
  expect(await wordPagination(await word(2, body))).toEqual({
    pages: 2,
    pageTexts: ["课程通知", "第二页签字栏"],
  });
  expect(
    await wordPagination(
      await word(31, "<w:p><w:r><w:t>正文</w:t></w:r></w:p>"),
    ),
  ).toEqual({ pages: 31, pageTexts: undefined });
});

test("slide range and prefix offsets refer to actual slides and keep their original numbers", async () => {
  const zip = new JSZip();
  const relNs =
    "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const slides = Array.from({ length: 26 }, (_, i) => i + 1);
  zip.file(
    "ppt/presentation.xml",
    `<p:presentation xmlns:p="urn:p" xmlns:r="${relNs}"><p:sldIdLst>${slides
      .map((i) => `<p:sldId r:id="r${i}"/>`)
      .join("")}</p:sldIdLst></p:presentation>`,
  );
  zip.file(
    "ppt/_rels/presentation.xml.rels",
    `<Relationships>${slides
      .map(
        (i) =>
          `<Relationship Id="r${i}" Type="${relNs}/slide" Target="slides/slide${i}.xml"/>`,
      )
      .join("")}</Relationships>`,
  );
  for (const i of slides)
    zip.file(
      `ppt/slides/slide${i}.xml`,
      `<slide xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:p><a:r><a:t>章节${i}𠮷</a:t></a:r></a:p></slide>`,
    );
  const bytes = await zip.generateAsync({ type: "arraybuffer" });
  const all = new AttachmentTextBuffer(30_000);
  const counts = await extractPresentationText(bytes, all);
  const selected = new AttachmentTextBuffer(30_000);
  const summary = await extractPresentationText(bytes, selected, undefined, {
    start: 25,
    end: 26,
  });
  expect(counts.pages).toBe(26);
  expect(counts.pageStarts[25]).toBe(
    attachmentCharacterCount(all.text.split("\n\n[第 26 张幻灯片]")[0]),
  );
  expect(summary.pageStarts).toHaveLength(2);
  expect(selected.text).toContain("章节25");
  expect(selected.text).not.toContain("章节24");
  const original = await editablePresentationSource(
    { arrayBuffer: async () => bytes } as File,
    all.text,
  );
  const range = officeRevisionRange(original, selected.text, 2);
  const revision = applyDocumentRevision(
    original,
    JSON.stringify({
      patches: [{ before: "章节25", after: "修改后的章节25" }],
    }),
    false,
    { text: selected.text, start: range.start },
  );
  expect(revision.text).toBe(original.replace("章节25", "修改后的章节25"));
  await expect(
    editablePresentationSource(
      { arrayBuffer: async () => bytes } as File,
      selected.text,
    ),
  ).rejects.toThrow(/纯文字/);
  zip.file("ppt/notesSlides/notesSlide1.xml", "<notes>备注正文</notes>");
  const withNotes = await zip.generateAsync({ type: "arraybuffer" });
  await expect(
    editablePresentationSource(
      { arrayBuffer: async () => withNotes } as File,
      all.text,
    ),
  ).rejects.toThrow(/纯文字/);
});

test("PPTX follows presentation order and slide relationships for tables and speaker notes in a 26-slide range", async () => {
  const zip = new JSZip(),
    rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const drawing = "http://schemas.openxmlformats.org/drawingml/2006/main";
  const ids = Array.from({ length: 26 }, (_, i) => 100 - i);
  zip.file(
    "ppt/presentation.xml",
    `<p:presentation xmlns:p="urn:p" xmlns:r="${rel}"><p:sldIdLst>${ids
      .map((i) => '<p:sldId r:id="s' + i + '"/>')
      .join("")}</p:sldIdLst></p:presentation>`,
  );
  zip.file(
    "ppt/_rels/presentation.xml.rels",
    `<Relationships>${ids
      .map(
        (i) =>
          '<Relationship Id="s' +
          i +
          '" Type="' +
          rel +
          '/slide" Target="slides/slide' +
          i +
          '.xml"/>',
      )
      .join("")}</Relationships>`,
  );
  const p = (s: string) => "<a:p><a:r><a:t>" + s + "</a:t></a:r></a:p>";
  for (const i of ids) {
    zip.file(
      `ppt/slides/slide${i}.xml`,
      `<slide xmlns:a="${drawing}">${p("章节" + i)}<a:tbl><a:tr><a:tc>${p(
        "剂量单位",
      )}</a:tc><a:tc>${p("毫克")}</a:tc></a:tr></a:tbl></slide>`,
    );
    zip.file(
      `ppt/slides/_rels/slide${i}.xml.rels`,
      `<Relationships><Relationship Id="n" Type="${rel}/notesSlide" Target="../notesSlides/notesSlide${
        i + 57
      }.xml"/></Relationships>`,
    );
    zip.file(
      `ppt/notesSlides/notesSlide${i + 57}.xml`,
      `<notes xmlns:p="urn:p" xmlns:a="${drawing}"><p:sp><p:ph type="sldNum"/>${p(
        "忽略装饰页码",
      )}</p:sp><p:sp><p:ph type="body"/>${p("讲义提示" + i)}</p:sp></notes>`,
    );
  }
  const data = await zip.generateAsync({ type: "arraybuffer" });
  const file = {
    name: "课程.pptx",
    type: "",
    size: data.byteLength,
    arrayBuffer: async () => data,
  } as File;
  const options = {
    supportsVision: false,
    maxImages: 0,
    maxPages: 25,
    maxCharacters: 30_000,
  };
  await expect(readDocumentAttachment(file, options)).rejects.toBeInstanceOf(
    AttachmentTextLimitError,
  );
  const result = await readDocumentAttachment(file, {
    ...options,
    pdfRange: { start: 25, end: 26 },
  });
  expect(result.pageCount).toEqual(2);
  expect(result.text).toContain("[第 25 张幻灯片]\n章节76");
  expect(result.text).toContain("剂量单位\t毫克");
  expect(result.text).toContain("演讲者备注：\n讲义提示75");
  expect(result.text).not.toMatch(/章节100|讲义提示100|忽略装饰页码/);
  expect(
    savedAttachmentUsage(
      messageWithAttachments("", [
        { name: file.name, id: "one", text: result.text },
      ]),
    ).pages,
  ).toBe(2);
});
