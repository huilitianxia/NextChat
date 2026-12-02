/** @jest-environment jsdom */
import JSZip from "jszip";
import { editableWordSource } from "../app/utils/editable-word-source";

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
