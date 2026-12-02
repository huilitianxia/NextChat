import { jest } from "@jest/globals";
import {
  copyTableClipboard,
  tableClipboard,
} from "../app/utils/table-clipboard";

const fixture = () => {
  const table = document.createElement("table");
  table.innerHTML =
    "<thead><tr><th>实验量</th><th>值</th></tr></thead><tbody><tr><td><strong>电流</strong></td><td>3 &lt; 4<br>有波动</td></tr></tbody>";
  return tableClipboard(table);
};

test("copies Chinese headers and cell boundaries to HTML and TSV", () => {
  const { rows, tsv, html } = fixture();
  expect(rows).toEqual([
    ["实验量", "值"],
    ["电流", "3 < 4\n有波动"],
  ]);
  expect(html).toContain("<td>3 &lt; 4<br>有波动</td>");
  expect(html).toContain("<th>实验量</th>");
  expect(tsv).toBe('实验量\t值\n电流\t"3 < 4\n有波动"');
});

test("writes rich and plain clipboard formats together in a single gesture", async () => {
  const write = jest.fn(async (_items: unknown[]) => {});
  const oldItem = Object.getOwnPropertyDescriptor(globalThis, "ClipboardItem");
  const oldClip = Object.getOwnPropertyDescriptor(navigator, "clipboard");
  try {
    Object.defineProperty(globalThis, "ClipboardItem", {
      configurable: true,
      value: class {
        constructor(public parts: Record<string, Blob>) {}
      },
    });
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { write },
    });
    expect(await copyTableClipboard(fixture())).toBe(true);
    expect(write.mock.calls[0][0]).toEqual([
      expect.objectContaining({
        parts: {
          "text/html": expect.any(Blob),
          "text/plain": expect.any(Blob),
        },
      }),
    ]);
  } finally {
    if (oldItem) Object.defineProperty(globalThis, "ClipboardItem", oldItem);
    else Reflect.deleteProperty(globalThis, "ClipboardItem");
    if (oldClip) Object.defineProperty(navigator, "clipboard", oldClip);
    else Reflect.deleteProperty(navigator, "clipboard");
  }
});
