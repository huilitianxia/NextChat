/** @jest-environment node */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { inflateSync } from "node:zlib";
import JSZip from "jszip";
import { PDFDict, PDFDocument, PDFName, PDFRawStream } from "pdf-lib";
import { jest } from "@jest/globals";
const saved = jest.fn<typeof import("../app/utils/doc-io").saveFile>();
jest.unstable_mockModule("@/app/utils/doc-io", () => ({ saveFile: saved }));
const { downloadRevisedDocument } = await import(
  "../app/utils/revision-export"
);
const originalFetch = globalThis.fetch;
const requested: string[] = [];
beforeAll(() => {
  globalThis.fetch = async (url) => {
    requested.push(String(url));
    return new Response(
      await readFile(path.join(process.cwd(), "public", String(url))),
    );
  };
});
afterAll(() => {
  globalThis.fetch = originalFetch;
});
beforeEach(() => {
  saved.mockClear();
});

test("normal Chinese uses the compact embedded font and keeps original pages", async () => {
  const text = "[第 1 页]\n第一段：上午十点。\n\n[第 2 页]\n签字栏：负责人";
  await downloadRevisedDocument("课程通知.pdf", text, "pdf", true);
  const [blob, name] = saved.mock.calls[0];
  expect(name).toBe("课程通知-修改稿.pdf");
  const pdf = await PDFDocument.load(await blob.arrayBuffer());
  expect(pdf.getPageCount()).toBe(2);
  const embedded = pdf.context.enumerateIndirectObjects().flatMap(([, obj]) => {
    if (!(obj instanceof PDFDict) || !obj.has(PDFName.of("FontFile2")))
      return [];
    const stream = pdf.context.lookup(obj.get(PDFName.of("FontFile2")));
    return stream instanceof PDFRawStream ? [stream] : [];
  });
  expect(embedded).toHaveLength(1);
  // A working ToUnicode map can coexist with blank printed glyphs. The
  // CJK font program must retain the outlines validated in the print test.
  const original = await readFile(
    path.join(
      process.cwd(),
      "public/document-fonts/NextChatDocumentSC-Common.ttf",
    ),
  );
  expect(inflateSync(embedded[0].getContents()).equals(original)).toBe(true);
  expect(requested).toEqual(["/document-fonts/NextChatDocumentSC-Common.ttf"]);
});
test("a character outside the compact font uses the broader embedded Word font", async () => {
  await downloadRevisedDocument("繁体字.txt", "保留生僻字：龘", "docx", false);
  expect(requested).toContain("/document-fonts/NextChatDocumentSC-Regular.ttf");
  const zip = await JSZip.loadAsync(await saved.mock.calls[0][0].arrayBuffer());
  expect(await zip.file("word/document.xml")!.async("string")).toContain(
    "保留生僻字：龘",
  );
  const fontTable = await zip.file("word/fontTable.xml")!.async("string");
  expect(fontTable).toContain("embedRegular");
  expect(fontTable).toMatch(/<w:charset w:val="86"/);
  expect(zip.file(/word\/fonts\/.+\.odttf/)).toHaveLength(1);
});
test.each(["docx", "pdf"] as const)(
  "unsupported characters stop %s before saving a broken file",
  async (format) => {
    await expect(
      downloadRevisedDocument("原件.txt", "署名 𠮷", format, false),
    ).rejects.toThrow("U+20BB7");
    expect(saved).not.toHaveBeenCalled();
  },
);
test("an expired document session never starts a download", async () => {
  await downloadRevisedDocument("原件.txt", "署名", "pdf", false, () => false);
  expect(saved).not.toHaveBeenCalled();
});
