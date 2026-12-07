import { jest } from "@jest/globals";
import { TextDecoder, TextEncoder } from "node:util";
import JSZip from "jszip";
import { wordBlob } from "../app/utils/doc-io";
import { printReport, reportWordBlob } from "../app/utils/report-export";

Object.assign(globalThis, { TextDecoder, TextEncoder });
afterEach(() => jest.restoreAllMocks());

test("a report packages two distinct image relationships, proportional A4 drawings and native math", async () => {
  const body =
    "![Wide chart](upload://img_2)\n\n![Portrait](upload://img_1)\n\n\\(R=\\frac{V}{I}\\)";
  const pictures = jest.fn(async (key: string) => ({
    type: "png" as const,
    data: Uint8Array.from([
      137,
      80,
      78,
      71,
      13,
      10,
      26,
      10,
      key.endsWith("2") ? 2 : 1,
    ]),
    width: key.endsWith("2") ? 2000 : 100,
    height: key.endsWith("2") ? 1000 : 4000,
  }));
  const blob = await wordBlob(body, "Report", undefined, pictures);
  const input = await new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(blob);
  });
  const zip = await JSZip.loadAsync(input);
  const doc = await zip.file("word/document.xml")!.async("string");
  const xml = new DOMParser().parseFromString(doc, "text/xml");
  expect(pictures.mock.calls.map((call) => call[0])).toEqual([
    "upload://img_2",
    "upload://img_1",
  ]);
  expect(zip.file(/^word\/media\/.*\.png$/)).toHaveLength(2);
  expect(xml.getElementsByTagName("m:f")).toHaveLength(1);
  expect(xml.getElementsByTagName("a:blip")).toHaveLength(2);
  const sizes = Array.from(xml.getElementsByTagName("wp:extent"), (n) => [
    Number(n.getAttribute("cx")) / 9525,
    Number(n.getAttribute("cy")) / 9525,
  ]);
  expect(sizes).toEqual([
    [640, 320],
    [22, 860],
  ]);
  expect(
    Array.from(xml.getElementsByTagName("w:t"), (n) => n.textContent),
  ).toEqual(expect.arrayContaining(["Wide chart", "Portrait"]));
  expect(doc).not.toContain("upload://");
}, 30000);

test("unknown image references fail explicitly before saving a partial Word document", async () => {
  await expect(
    reportWordBlob("![图](upload://img_99)", "Report", new Map()),
  ).rejects.toThrow("未关联");
  await expect(
    reportWordBlob(
      "![图](upload://img_1)",
      "Report",
      new Map([["upload://img_1", "https://example.invalid/other.jpg"]]),
    ),
  ).rejects.toThrow("本机");
});

test("printing an isolated report waits for all image decodes and fonts, and strips controls", async () => {
  const doc = document.implementation.createHTMLDocument();
  let allowFonts!: () => void, allowImage!: () => void;
  Object.defineProperty(doc, "fonts", {
    value: {
      ready: new Promise<void>((r) => {
        allowFonts = r;
      }),
    },
  });
  const original = Object.getOwnPropertyDescriptor(
    HTMLImageElement.prototype,
    "decode",
  );
  const width = jest
    .spyOn(HTMLImageElement.prototype, "naturalWidth", "get")
    .mockReturnValue(50);
  Object.defineProperty(HTMLImageElement.prototype, "decode", {
    configurable: true,
    value: () =>
      new Promise<void>((r) => {
        allowImage = r;
      }),
  });
  const fake = {
    document: doc,
    print: jest.fn(),
    focus: jest.fn(),
    close: jest.fn(),
  };
  jest.spyOn(window, "open").mockReturnValue(fake as unknown as Window);
  const unrelated = document.createElement("link");
  unrelated.rel = "stylesheet";
  unrelated.href = "/chat-only.css";
  document.head.append(unrelated);
  try {
    const preview = document.createElement("div");
    preview.innerHTML =
      '<h1>Report</h1><p>Body</p><figure><img src="data:image/png;base64,AA=="><figcaption>Figure 1</figcaption></figure><button>Copy</button><table><tbody><tr><td>Data</td></tr></tbody></table>';
    const pending = printReport("Report", preview);
    await Promise.resolve();
    expect(fake.print).not.toHaveBeenCalled();
    allowImage();
    await Promise.resolve();
    expect(fake.print).not.toHaveBeenCalled();
    allowFonts();
    await pending;
    expect(fake.print).toHaveBeenCalledTimes(1);
    expect(doc.querySelectorAll("h1")).toHaveLength(1);
    expect(doc.querySelector("figcaption")?.textContent).toBe("Figure 1");
    expect(doc.querySelector("td")?.textContent).toBe("Data");
    expect(doc.querySelector('link[rel="stylesheet"]')).toBeNull();
    expect(doc.querySelector("button")).toBeNull();
    expect(doc.documentElement.dataset.reportReady).toBe("true");
  } finally {
    unrelated.remove();
    width.mockRestore();
    if (original)
      Object.defineProperty(HTMLImageElement.prototype, "decode", original);
    else Reflect.deleteProperty(HTMLImageElement.prototype, "decode");
  }
});

test("print reports identify a blocked window or missing attachment instead of printing blank pages", async () => {
  const open = jest.spyOn(window, "open").mockReturnValue(null);
  const preview = document.createElement("div");
  await expect(printReport("实验", preview)).rejects.toThrow("允许弹窗");
  preview.innerHTML = "<span data-report-image-error>未找到</span>";
  await expect(printReport("实验", preview)).rejects.toThrow("缺失");
  expect(open).toHaveBeenCalledTimes(1);
});
