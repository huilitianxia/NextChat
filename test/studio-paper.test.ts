/** @jest-environment node */
import { PDFDocument, degrees } from "pdf-lib";
import {
  assemblePaper,
  readPaperPart,
  selectedPages,
  inspectPaperQueue,
  reorder,
} from "../app/utils/paper-tools";

const signal = new AbortController().signal;
async function makePdf(widths: number[], name = "教材.pdf") {
  const pdf = await PDFDocument.create();
  for (const width of widths)
    pdf.addPage([width, 500]).setRotation(degrees(90));
  return new File([new Uint8Array(await pdf.save())], name, {
    type: "application/pdf",
  });
}

test("local ranges preserve user ordering and normalize common Chinese punctuation", () => {
  expect(selectedPages("4，2 至 3、1", 4)).toEqual([3, 1, 2, 0]);
  expect(selectedPages("  ", 3)).toEqual([0, 1, 2]);
  expect(selectedPages("1～3", 5)).toEqual([0, 1, 2]);
});
test.each([
  "0",
  "-1",
  "1-",
  "3,3",
  "4-1",
  "2-5,4",
  "1.5",
  "3,",
  "1,6",
  "1e2",
  "1,,2",
  " / ",
])("refuses bad range %s", (value) =>
  expect(() => selectedPages(value, 5)).toThrow(),
);
test("guardrails reject large queues before allocating pages", async () => {
  expect(() => selectedPages("", 301)).toThrow("300");
  expect(() => selectedPages("1-500000", 600000)).toThrow("300");
  expect(() => inspectPaperQueue([])).toThrow();
  const f = await readPaperPart(await makePdf([321]), "a", signal);
  expect(() => inspectPaperQueue(Array.from({ length: 21 }, () => f))).toThrow(
    "20",
  );
  expect(() =>
    inspectPaperQueue([
      { ...f, pages: 200 },
      { ...f, pages: 101 },
    ]),
  ).toThrow("300");
});
test("reorder + rotation + merge preserves the exact selected source pages and does not modify originals", async () => {
  const first = await makePdf([301, 302, 303]),
    second = await makePdf([404], "作业.pdf");
  const a = {
    ...(await readPaperPart(first, "a", signal)),
    range: "3,1",
    turns: 1,
  };
  const b = await readPaperPart(second, "b", signal);
  const lines = [a, b];
  const next = reorder(lines, 1, -1);
  expect(lines[0]).toBe(a);
  expect(next[0]).toBe(b);
  const output = await assemblePaper(next, "课堂笔记", signal);
  const opened = await PDFDocument.load(await output.arrayBuffer());
  expect(opened.getPages().map((page) => page.getWidth())).toEqual([
    404, 303, 301,
  ]);
  expect(opened.getPages().map((page) => page.getRotation().angle)).toEqual([
    90, 180, 180,
  ]);
  expect(
    (await PDFDocument.load(await first.arrayBuffer())).getPage(2).getRotation()
      .angle,
  ).toBe(90);
});
test("invalid uploads and aborts do not emit a partial PDF", async () => {
  await expect(
    readPaperPart(new File([], "empty.pdf"), "e", signal),
  ).rejects.toThrow("空文件");
  await expect(
    readPaperPart(new File(["bad"], "坏.pdf"), "b", signal),
  ).rejects.toThrow("未损坏");
  await expect(
    readPaperPart(new File(["bad"], "invalid.doc"), "b", signal),
  ).rejects.toThrow("PDF");
  const part = await readPaperPart(await makePdf([325]), "a", signal);
  const aborted = new AbortController();
  aborted.abort();
  await expect(assemblePaper([part], "", aborted.signal)).rejects.toThrow();
});
