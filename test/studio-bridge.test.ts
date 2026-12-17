/** @jest-environment node */
import {
  campusLink,
  campusUrl,
  isUtility,
  utilityFromSearch,
  parseStudioDraft,
  type CampusPage,
} from "../app/utils/studio-bridge";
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

describe("校园工作台导航", () => {
  const origin = "https://campus.example";
  function read(value: string) {
    return campusLink(new URL(value, origin), origin);
  }
  const pages: CampusPage[] = [
    "home",
    "studio",
    "study",
    "model",
    "guide",
    "offline",
    "encoder",
    "vault",
    "macros",
    "citations",
    "toolbox",
  ];
  test.each(pages)("从本站打开 %s，地址不带草稿和身份", (page) => {
    const url = campusUrl(page);
    expect(read(url)).toEqual({ page });
    expect(url).not.toMatch(/session|identity|practice|draft|inbox/);
  });
  test.each([
    "chem/plot",
    "power/logic",
    "space/sound",
    "pharm/standard",
    "clinic/slide",
    "topics",
  ])("在工作室定位到 %s", (topic) => {
    expect(read(campusUrl("studio") + "#" + topic)).toEqual({
      page: "studio",
      topic,
    });
  });
  test("整份课件和题卡入口可区分", () => {
    expect(read(campusUrl("study") + "#cards")).toEqual({
      page: "study",
      topic: "cards",
    });
  });
  test.each([
    "https://other.example/campus-lab/studio/index.html",
    "https://someone@campus.example/campus-lab/index.html",
    "/campus-lab/index.html?jump=other",
    "/campus-lab/studio/index.html#pharm/curve?draft=foo",
    "/campus-lab/study/index.html#inbox=foo",
    "/campus-lab/model/index.html#bad",
    "/campus-lab/other/index.html",
    "/#/chat?tool=constructor",
    "/#/chat?tool=macros&submit=evil",
    "javascript:void(0)",
  ])("拒绝非工作台地址 %s", (url) => expect(read(url)).toBeUndefined());
  test("登录跳回只接受内置工具", () => {
    expect(utilityFromSearch("?tool=vault")).toBe("vault");
    expect(utilityFromSearch("?tool=https://other.example")).toBeUndefined();
    expect(isUtility("__proto__")).toBe(false);
    expect(isUtility("constructor")).toBe(false);
  });
});
