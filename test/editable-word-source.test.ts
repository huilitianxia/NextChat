/** @jest-environment jsdom */
import JSZip from "jszip";
import { Document, Packer, Paragraph } from "docx";
import { TextEncoder, TextDecoder } from "node:util";
import { editableWordSource } from "../app/utils/editable-word-source";
import {
  applyDocumentRevision,
  officeRevisionRange,
} from "../app/utils/document-revision";
import { wordPagination } from "../app/utils/word-pagination";
Object.assign(globalThis, { TextEncoder, TextDecoder });

async function source(body: string, extraPart?: string): Promise<File> {
  const zip = new JSZip();
  zip.file(
    "word/document.xml",
    `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}<w:sectPr/></w:body></w:document>`,
  );
  if (extraPart) zip.file(extraPart, "<xml/>");
  const bytes = await zip.generateAsync({ type: "arraybuffer" });
  return { arrayBuffer: async () => bytes } as File;
}

test("uses original run text, blank paragraphs and line breaks for Word revision", async () => {
  const doc = await source(
    '<w:p><w:r><w:t xml:space="preserve"> 保留 </w:t></w:r><w:r><w:t>原文</w:t><w:br/><w:t>次行</w:t></w:r></w:p><w:p/><w:p><w:r><w:t>签字栏</w:t></w:r></w:p>',
  );
  expect(await editableWordSource(doc)).toBe(" 保留 原文\n次行\n\n签字栏");
});

test("allows real DOCX writer separator parts but refuses authored notes or changed separator content", async () => {
  const buffer = await Packer.toBuffer(
    new Document({
      sections: [
        { children: [new Paragraph("课程通知"), new Paragraph("九点")] },
      ],
    }),
  );
  const zip = await JSZip.loadAsync(buffer);
  const file = async () => {
    const bytes = await zip.generateAsync({ type: "arraybuffer" });
    return { arrayBuffer: async () => bytes } as File;
  };
  for (const path of ["word/footnotes.xml", "word/endnotes.xml"])
    expect(await zip.file(path)?.async("string")).toContain(
      "continuationSeparator",
    );
  expect(await editableWordSource(await file())).toBe("课程通知\n九点");
  for (const name of ["footnote", "endnote"]) {
    const path = `word/${name}s.xml`;
    const initial = await zip.file(path)!.async("string");
    zip.file(
      path,
      initial.replace(
        `</w:${name}s>`,
        `<w:${name} w:id="4"><w:p><w:r><w:t>需保留此注</w:t></w:r></w:p></w:${name}></w:${name}s>`,
      ),
    );
    await expect(editableWordSource(await file())).rejects.toThrow(/完整保留/);
    zip.file(path, initial.replace("<w:separator/>", "<w:drawing/>"));
    await expect(editableWordSource(await file())).rejects.toThrow(/完整保留/);
    zip.file(path, initial);
  }
});

test("a 30-page simple DOCX sends just the two selected pages and retains the entire verified draft through two rounds", async () => {
  const pages = Array.from({ length: 30 }, (_, i) => `第${i + 1}章 · 九点`);
  const file = await source(
    "<w:p><w:r><w:t>" +
      pages.join('</w:t><w:br w:type="page"/><w:lastRenderedPageBreak/><w:t>') +
      "</w:t></w:r></w:p>",
  );
  const full = await editableWordSource(file);
  const layout = await wordPagination(await file.arrayBuffer());
  const selected = layout.pageTexts!.slice(24, 26).join("\n\n");
  const bounds = officeRevisionRange(full, selected, 2);
  const scope = {
    text: full.slice(bounds.start, bounds.end),
    start: bounds.start,
  };
  expect(scope.text).toBe("第25章 · 九点\n\n第26章 · 九点");
  const patch = (before: string, after: string) =>
    JSON.stringify({ patches: [{ before, after }] });
  expect(() =>
    applyDocumentRevision(full, patch("第27章", "不可改"), false, scope),
  ).toThrow(/匹配/);
  const draft = applyDocumentRevision(
    full,
    patch("第26章 · 九点", "第26章 · 十点半"),
    false,
    scope,
  ).text;
  const next = {
    text: draft.slice(bounds.start, bounds.end + draft.length - full.length),
    start: bounds.start,
  };
  expect(
    applyDocumentRevision(draft, patch("十点半", "十一点"), false, next).text,
  ).toBe(pages.join("\n\n").replace("第26章 · 九点", "第26章 · 十一点"));
});

test("rejects unverifiable office ranges before sending", () => {
  expect(() => officeRevisionRange("签到 签到", "签到", 1)).toThrow(/唯一/);
  expect(() => officeRevisionRange("保留\n正文", "保留正文", 1)).toThrow(
    /唯一/,
  );
  expect(() => officeRevisionRange("原稿", "原稿", 26)).toThrow(/页数/);
  expect(() => officeRevisionRange("原稿", "原稿", undefined)).toThrow(/页数/);
});

test.each([
  ["<w:tbl/>", undefined],
  ["<w:p><w:r><w:drawing/></w:r></w:p>", undefined],
  ["<w:p/>", "word/footer1.xml"],
])(
  "rejects structures outside the complete text reflow scope",
  async (body, part) => {
    await expect(editableWordSource(await source(body!, part))).rejects.toThrow(
      "完整保留",
    );
  },
);
