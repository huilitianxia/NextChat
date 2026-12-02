import { jest } from "@jest/globals";
import { TextDecoder, TextEncoder } from "node:util";
import JSZip from "jszip";
import { wordBlob, markdownTree } from "../app/utils/doc-io";
import {
  normalizeMathDelimiters,
  revisionWordNodes,
} from "../app/utils/word-math";
import { downloadRevisedDocument } from "../app/utils/revision-export";
Object.assign(globalThis, { TextEncoder, TextDecoder });
jest.unstable_mockModule("file-saver", () => ({ saveAs: jest.fn() }));

const report = [
  "电气实验报告",
  "电压 $U=IR$，记录电流。",
  "",
  "$$",
  "\\frac{U^2}{R}",
  "$$",
  "",
  "| 工况 | 电压 |",
  "| --- | --- |",
  "| 空载 | 12 V |",
  "",
  "\x60\x60\x60python",
  "power = voltage ** 2 / resistance",
  "\x60\x60\x60",
].join("\n");

async function unpack(blob: Blob) {
  const data = await new Promise<ArrayBuffer>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as ArrayBuffer);
    r.onerror = reject;
    r.readAsArrayBuffer(blob);
  });
  return JSZip.loadAsync(data);
}
async function verify(blob: Blob) {
  const zip = await unpack(blob);
  const xml = await zip.file("word/document.xml")!.async("string");
  const root = new DOMParser().parseFromString(xml, "application/xml");
  expect(root.getElementsByTagName("parsererror")).toHaveLength(0);
  expect(root.getElementsByTagName("m:oMath")).toHaveLength(2);
  expect(root.getElementsByTagName("m:f")).toHaveLength(1);
  const tbl = root.getElementsByTagName("w:tbl")[0];
  expect(tbl.getElementsByTagName("w:tcBorders").length).toBe(4);
  expect(
    tbl.getElementsByTagName("w:tr")[0].getElementsByTagName("w:b"),
  ).toHaveLength(2);
  expect(xml).toContain("F1F4F7");
  expect(xml).toContain("Consolas");
  expect(xml).toContain("power = voltage ** 2 / resistance");
  expect(xml).toContain("空载");
  expect(xml).not.toMatch(/\\frac|\$U=IR|\uFFFD/);
  expect(zip.file(/word\/fonts\/.*\.odttf$/)).toHaveLength(1);
  return root;
}
test("a revised source keeps currency, identifiers and code and maps escaped math back to its original spans", async () => {
  const source =
    "预算 $5 - $10，test_case 与 \\(U=IR\\)。\n\n\x60$literal$\x60";
  const shadow = normalizeMathDelimiters(source, true);
  expect(shadow.length).toBe(source.length);
  const nodes = revisionWordNodes(source, await markdownTree(shadow, true));
  expect(
    nodes
      .map((n) =>
        n.children
          .map((c: { type: string; value: string }) =>
            c.type === "inlineMath" ? "<" + c.value + ">" : c.value,
          )
          .join(""),
      )
      .join("\n"),
  ).toBe("预算 $5 - $10，test_case 与 <U=IR>。\n\n\x60$literal$\x60");
});
test("reply DOCX has editable inline and block equations, a styled table, a code block and a Chinese font", async () => {
  await verify(await wordBlob(report));
}, 30000);
test("full revision formats just structured spans and retains literal punctuation, tabs, blank lines and the second page", async () => {
  let actual: Blob | undefined;
  const source =
    "[第 1 页]\n" +
    report +
    "\n\n[第 2 页]\n[签字栏](留存原文)\n\n签字：\t实验负责人";
  await downloadRevisedDocument(
    "实验.pdf",
    source,
    "docx",
    true,
    () => true,
    (blob) => {
      actual = blob;
    },
  );
  const root = await verify(actual!);
  expect(root.getElementsByTagName("w:sectPr")).toHaveLength(2);
  expect(root.getElementsByTagName("w:tab")).toHaveLength(1);
  expect(root.documentElement.textContent).toContain("[签字栏](留存原文)");
  expect(root.documentElement.textContent).toContain("实验负责人");
}, 30000);
