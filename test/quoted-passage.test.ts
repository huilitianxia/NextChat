import {
  appendQuote,
  cleanQuote,
  MAX_QUOTE,
  passages,
  quoteToolbarPosition,
} from "../app/utils/quoted-passage";

test("a quote is visible, separate from existing text and entirely editable", () => {
  const quoted = appendQuote("保留我写的题目", "第一段\r\n第二行\n\n:del")!;
  expect(quoted.next).toBe(
    "保留我写的题目\n\n> 第一段\n> 第二行\n> \n> :del\n\n",
  );
  expect(quoted.undo(quoted.next)).toBe("保留我写的题目");
  expect(quoted.undo(quoted.next + "新问题")).toBe("保留我写的题目\n\n新问题");
  expect(quoted.undo(quoted.next.replace("第二行", "已修改"))).toBeUndefined();
  expect(appendQuote("", " \n ")).toBeUndefined();
  expect(appendQuote("", "中".repeat(MAX_QUOTE + 1))).toBeUndefined();
  expect(appendQuote("", "一句")!.undo("> 不同的草稿")).toBeUndefined();
});
test("paragraphs preserve multiline code, math, lists and sentence order", () => {
  const source =
    "标题\n\n第一段\n第二行\n\n~~~ts\nfunction check() {\n\n  return true;\n}\n~~~\n\n$$\na+b\n\n=c\n$$\n\n- 一\n- 二";
  expect(passages(source)).toEqual([
    "标题",
    "第一段\n第二行",
    "~~~ts\nfunction check() {\n\n  return true;\n}\n~~~",
    "$$\na+b\n\n=c\n$$",
    "- 一",
    "- 二",
  ]);
  const text = "中".repeat(1999) + "🌞".repeat(13000);
  const parts = passages(text);
  expect(parts.join("")).toBe(text);
  expect(
    parts.every((t) => t.length <= 2000 && !/[\ud800-\udbff]$/.test(t)),
  ).toBe(true);
});
test("pasting an excerpt never includes binary data or the original file URL", () => {
  const value = cleanQuote(
    "前文 data:image/png;base64,AAA111== 之后 blob:https://example.org/id",
  );
  expect(value).toContain("前文");
  expect(value).not.toMatch(/AAA|example|base64/);
});
test.each([
  [390, 844, 380, 400],
  [320, 568, 77, 132],
  [375, 667, 450, 495],
  [1440, 900, 110, 141],
])(
  "selection actions fit without covering the source on %d px",
  (w, h, top, bottom) => {
    const size = { height: w < 600 ? 96 : 52, width: Math.min(w - 24, 510) };
    const rect = { left: w - 52, width: 45, top, bottom };
    const box = quoteToolbarPosition(rect, size, {
      width: w,
      height: h,
      top: 0,
      left: 0,
    });
    expect(box.top >= bottom || box.top + size.height <= top).toBe(true);
    expect(box.left).toBeGreaterThanOrEqual(10);
    expect(box.left + size.width).toBeLessThanOrEqual(w - 10);
    expect(box.top + size.height).toBeLessThanOrEqual(h - 10);
  },
);
