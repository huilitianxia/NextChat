/** @jest-environment node */
import {
  campusLink,
  campusUrl,
  isUtility,
  utilityFromSearch,
  parseStudioDraft,
  materialTarget,
  modelPriority,
  modelTrail,
  type CampusPage,
} from "../app/utils/studio-bridge";
import { describe, test, expect } from "@jest/globals";

test("按专业将适用的类别前置，未知或通用身份按默认顺序浏览", () => {
  expect(modelPriority("ee")).toBe("power");
  expect(modelPriority("chemistry")).toBe("chem");
  expect(modelPriority("medicine")).toBe("clinic pharm");
  expect(modelPriority("architecture")).toBe("space");
  for (const key of ["research", "cs", "security", undefined] as const)
    expect(modelPriority(key)).toBeUndefined();
});

test("最近使用只记录当前对话中的工具代号，不接收内容或路径", () => {
  const previous = ["chem/mol", "power/filter", "model"];
  expect(modelTrail(previous, "power/filter")).toEqual([
    "power/filter",
    "chem/mol",
    "model",
  ]);
  expect(modelTrail(previous, "power/trace")).toEqual([
    "power/trace",
    "chem/mol",
    "power/filter",
  ]);
  expect(modelTrail(["D:/home/file.xlsx", "study"], "chem/mol?file=1")).toEqual(
    ["study"],
  );
  expect(modelTrail([], "__proto__")).toEqual([]);
});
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
    "models",
    "cad",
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

describe("课件与模型的本机文件交接", () => {
  test.each([
    ["chem/mol", "mol"],
    ["chem/mol", "SDF"],
    ["chem/mol", "xyz"],
    ["clinic/slide", "jpg"],
    ["clinic/slide", "pptx"],
    ["pharm/curve", "xlsx"],
    ["power/trace", "vcd"],
    ["power/trace", "csv"],
    ["power/filter", "cir"],
    ["power/filter", "ms14"],
    ["power/syslab", "csv"],
    ["topics", "xlsx"],
    ["inspect", "csv"],
    ["inspect", "xlsx"],
    ["chem/plot", "tsv"],
  ])("交给 %s 读取 %s", (route, ext) => {
    expect(materialTarget(route, "课堂练习." + ext, 42)).toEqual({
      page: "studio",
      topic: route,
    });
  });
  test("内建研读和模型台仍然可以直接接文件", () => {
    expect(materialTarget("study", "课件.pdf", 100)).toEqual({ page: "study" });
    expect(materialTarget("model", "样例.3DM", 150)).toEqual({ page: "model" });
    expect(materialTarget("study", "课件.pptx", 37 * 1024 * 1024)).toEqual({
      page: "study",
    });
    expect(
      materialTarget("clinic/slide", "课件.pptx", 37 * 1024 * 1024),
    ).toBeUndefined();
    expect(utilityFromSearch("?tool=models")).toBe("models");
    expect(utilityFromSearch("?tool=cad")).toBe("cad");
    expect(materialTarget("cad", "平面.DXF", 32 * 1024 * 1024)).toEqual({
      page: "cad",
    });
    expect(materialTarget("cad", "总图.DwG", 100)).toEqual({ page: "cad" });
    expect(modelTrail(["model", "study"], "cad")).toEqual([
      "cad",
      "model",
      "study",
    ]);
  });
  test.each<[string, string, number]>([
    ["study", "bad.pdf.exe", 4],
    ["study", "large.pdf", 101 * 1024 * 1024],
    ["model", "sheet.csv", 8],
    ["cad", "超大图.dwg", 32 * 1024 * 1024 + 1],
    ["cad", "伪装.dxf.pdf", 10],
    ["cad", "模型.3dm", 1024],
    ["topics", "a.xlsm", 5],
    ["inspect", "private.js", 10],
    ["power/filter", "bad.cir", 0],
    ["power/trace", "big.vcd", 7 * 1024 * 1024],
    ["clinic/slide", "patient.dcm", 123],
    ["__proto__", "h.xlsx", 123],
    ["power/syslab", "a.jl", 20],
    ["clinic/slide", "file.pptm", 90],
    ["chem/mol", "a.mol", -1],
  ])("拒绝 %s 对应的 %s", (route, name, size) => {
    expect(materialTarget(route, name, size)).toBeUndefined();
  });
});
