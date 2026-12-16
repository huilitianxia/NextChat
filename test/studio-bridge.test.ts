/** @jest-environment node */
import { parseStudioDraft } from "../app/utils/studio-bridge";
import { describe, test, expect } from "@jest/globals";

describe("专业工作室交回的提问", () => {
  test("只提取用户确认的草稿文字", () => {
    expect(
      parseStudioDraft({ type: "draft", text: "  核对单位\n保留换行  " }),
    ).toBe("核对单位\n保留换行");
    expect(
      parseStudioDraft({ type: "draft", text: "字".repeat(8000) })?.length,
    ).toBe(8000);
  });
  for (const value of [
    null,
    undefined,
    42,
    "send",
    {},
    { type: "send", text: "不应发送" },
    { type: "draft", text: 55 },
    { type: "draft", text: "  " },
    { type: "draft", text: "字".repeat(8001) },
  ]) {
    test("忽略不完整或超长的内容", () =>
      expect(parseStudioDraft(value)).toBeUndefined());
  }
});
