import { applyInputTemplate } from "../app/utils/input-template";
const input =
  "证明：\n$$\\int_0^1 x^2\\,dx$$\n$& / $' / $\x60 / $1 / $$ / {{time}} / {{input}}";
const values = { input, time: "上午", model: "{{input}} $&", lang: "中文" };
test("literal formulas, dollar sequences and braces survive a request template", () => {
  expect(applyInputTemplate("{{input}}", values)).toBe(input);
  expect(applyInputTemplate("题目 {{input}}\n完", values)).toBe(
    "题目 " + input + "\n完",
  );
  expect(
    applyInputTemplate("{{model}}\n{{lang}} {{time}} {{input}}", values),
  ).toBe("{{input}} $&\n中文 上午 " + input);
});
test("appends a missing placeholder once, preserves unknown placeholders and avoids duplicated prefixes", () => {
  expect(applyInputTemplate("说明 {{teacher}}", values)).toBe(
    "说明 {{teacher}}\n" + input,
  );
  expect(applyInputTemplate("{{constructor}} {{input}}", values)).toBe(
    "{{constructor}} " + input,
  );
  expect(applyInputTemplate("证明：", values)).toBe(input);
  expect(applyInputTemplate("", values)).toBe(input);
  expect(applyInputTemplate("{{time}}", { ...values, input: "" })).toBe(
    "上午\n",
  );
});
