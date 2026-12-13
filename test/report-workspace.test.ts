import {
  baseDraft,
  readPartChanges,
  readReportDraft,
  reviseParts,
  selectionMessages,
  togglePageBreak,
  type ReportPart,
} from "../app/utils/report-draft";
import { matchedSlides, slideKey } from "../app/utils/report-files";
import {
  reportModel,
  workbookRows,
  columnName,
} from "../app/utils/report-model";
import { parseSlides } from "../app/utils/deck-schema";
import { slideTargets, reviseSlide } from "../app/utils/slide-points";
import { validateStudyPayload } from "../app/utils/vault-merge";
import { tabularSource, delimitedRows } from "../app/utils/report-tables";
import { sheetScalar } from "../app/utils/sheet-values";

const body = [
  "## 条件",
  "材料费 $10 和 $20，取 \\(K_A=0.8\\)。",
  "## 对照",
  "|量|甲|乙|\n|--|--|--|\n|峰值|**4.24**|4.24|\n|时间| |6.5|",
  "![图一](upload://img_1)",
  "- 重复内容\n- 重复内容",
  "## 结论",
  "保持不变。",
].join("\n\n");
const original = baseDraft({ title: "课题", body }, body);
const patch = (p: ReportPart, after: string) => ({
  id: p.id,
  before: p.original,
  after,
});

test("table cells, blank values and repeated points map back to exact UTF-16 source intervals", async () => {
  const model = await reportModel(original);
  const b2 = model.tables[0][1][1].part,
    c2 = model.tables[0][1][2].part,
    b3 = model.tables[0][2][1].part;
  expect([b2.address, b2.original, c2.original, b3.original]).toEqual([
    "B2",
    "4.24",
    "4.24",
    "",
  ]);
  const bullets = model.parts.filter((p) => p.kind === "bullet");
  const applied = reviseParts(original, model.parts, [
    patch(b2, "4.25"),
    patch(b3, "8.40"),
    patch(bullets[1], "第二个要点"),
  ]);
  expect(applied.body).toContain("**4.25**|4.24|");
  expect(applied.body).toContain("重复内容\n- 第二个要点");
  expect(applied.body).toContain("材料费 $10 和 $20，取 \\(K_A=0.8\\)。");
  expect((await workbookRows(await reportModel(applied)))[0][2]).toEqual([
    "时间",
    "8.40",
    "6.5",
  ]);
  expect(original.body).toBe(body);
});
test("a multi-pass change shifts manual breaks; caption edits cannot change the image", async () => {
  const model = await reportModel(original);
  const heading = model.parts.find((p) => p.kind === "heading")!;
  const last = model.parts.find((p) => p.original === "结论")!;
  const figure = model.parts.find((p) => p.kind === "caption")!;
  const draft = togglePageBreak(original, last.anchor);
  const applied = reviseParts(draft, model.parts, [
    patch(heading, "仅改变增益"),
    patch(figure, "原始响应图"),
  ]);
  expect(applied.body.slice(applied.breaks[0])).toBe("## 结论\n\n保持不变。");
  expect(applied.body).toContain("![原始响应图](upload://img_1)");
  expect(togglePageBreak(applied, applied.breaks[0]).breaks).toEqual([]);
  expect(() => reviseParts(applied, [figure], [patch(figure, "old")])).toThrow(
    /变化/,
  );
  expect(() =>
    reviseParts(original, [figure], [patch(figure, "](upload://img_2)")]),
  ).toThrow();
});
test("only the selected items reach a request and a verified subset can be accepted", async () => {
  const { parts } = await reportModel(original);
  const selected = parts.filter((p) => p.kind === "bullet");
  const sent = selectionMessages(selected, "只改第二条");
  expect(JSON.stringify(sent)).not.toMatch(/4.24|upload:|材料费|保持不变/);
  const proposals = selected.map((p, i) => patch(p, "提案" + (i + 1)));
  const result = readPartChanges(
    "```json\n" + JSON.stringify({ edits: proposals }) + "\n```",
    selected,
  );
  const next = reviseParts(original, selected, result.slice(1));
  expect(next.body).toContain("重复内容\n- 提案2");
  expect(next.body).not.toContain("提案1");
  expect(() =>
    readPartChanges(JSON.stringify([proposals[0], proposals[0]]), selected),
  ).toThrow(/重复|建议/);
  expect(() =>
    readPartChanges(JSON.stringify([patch(parts[0], "越界")]), selected),
  ).toThrow();
  expect(() =>
    readPartChanges(
      JSON.stringify([{ ...proposals[0], before: "别的" }]),
      selected,
    ),
  ).toThrow();
  expect(() => readPartChanges("不完整", selected)).toThrow();
  expect(() =>
    selectionMessages(
      [{ ...selected[0], original: "A".repeat(30001) }],
      "整理",
    ),
  ).toThrow(/过大/);
});
test("invalid cell structure, image injection, duplicated and stale edits are atomic failures", async () => {
  const { parts, tables } = await reportModel(original);
  const cell = tables[0][1][1].part;
  for (const after of [
    "a|b",
    "另起\n一行",
    "![图](upload://img_8)",
    "</export_doc>",
    "```js",
  ]) {
    expect(() =>
      reviseParts(original, parts, [
        patch(parts[0], "新标题"),
        patch(cell, after),
      ]),
    ).toThrow();
  }
  expect(() =>
    reviseParts(original, [cell], [patch(cell, "1"), patch(cell, "2")]),
  ).toThrow();
  expect(() => togglePageBreak(original, 3)).toThrow();
  expect(original.title).toBe("课题");
});
test("saved drafts round-trip a backup while broken layout data is not trusted", () => {
  const draft = {
    ...togglePageBreak(original, body.indexOf("## 结论")),
    targetPages: 3,
    statistics: true,
  };
  const load = (v: unknown) =>
    validateStudyPayload({
      format: "campus-study-data",
      version: 1,
      notes: [],
      macros: [],
      sessions: [
        {
          id: "s",
          topic: "报告",
          messages: [
            { id: "b", role: "assistant", content: "报告", reportDraft: v },
          ],
        },
      ],
    }).sessions[0].messages[0].reportDraft;
  expect(load(draft)).toEqual(draft);
  expect(load({ ...draft, breaks: [2] })).toBeUndefined();
  expect(readReportDraft({ ...draft, targetPages: -2 })).toBeUndefined();
  expect(readReportDraft({ ...draft, breaks: [0, 0] })).toBeUndefined();
  expect(load(undefined)).toBeUndefined();
});
test("reflow keeps slide edits but changing a report never uses an obsolete deck silently", () => {
  const slide = {
    source: slideKey(original),
    theme: "academic" as const,
    deck: parseSlides([{ title: "答辩" }]),
  };
  expect(matchedSlides({ ...original, spacing: "compact" }, slide)).toBe(slide);
  expect(
    matchedSlides({ ...original, body: body + "其他" }, slide),
  ).toBeUndefined();
  expect(
    matchedSlides({ ...original, title: "别的标题" }, slide),
  ).toBeUndefined();
});
test("slide targets change one bullet or one table location and validate before committing", () => {
  const deck = parseSlides([
    { title: "增益", bullets: ["重复", "重复"] },
    {
      title: "实测",
      grid: [
        ["量", "取值"],
        ["输出", "1.20"],
      ],
    },
  ]);
  const p = deck.slides[0],
    t = deck.slides[1];
  const proposal = { id: "b1", before: "重复", after: "调整" };
  expect(reviseSlide(p, slideTargets(p), [proposal]).bullets).toEqual([
    "重复",
    "调整",
  ]);
  expect(() =>
    reviseSlide(p, slideTargets(p).slice(0, 2), [proposal]),
  ).toThrow();
  expect(
    reviseSlide(t, slideTargets(t), [
      { id: "r1c1", before: "1.20", after: "1.25" },
    ]).grid,
  ).toEqual([
    ["量", "取值"],
    ["输出", "1.25"],
  ]);
  expect(t.grid?.[1][1]).toBe("1.20");
  expect(() =>
    parseSlides([{ title: "混用", image: "upload://img_2", grid: [["A"]] }]),
  ).toThrow();
  expect(() =>
    parseSlides([{ title: "不齐", grid: [["A", "B"], ["1"]] }]),
  ).toThrow();
});
test("CSV/TSV are rectangular, preserve quoted separators and never execute input formulas", async () => {
  const source =
    '```csv\n编号,名称,值\n001,"电阻,甲",5.2\n002,"带""引号""",=SUM(A1)\n```';
  const draft = baseDraft({ title: "器件", body: source }, source);
  expect((await workbookRows(await reportModel(draft)))[0]).toEqual([
    ["编号", "名称", "值"],
    ["001", "电阻,甲", "5.2"],
    ["002", '带"引号"', "=SUM(A1)"],
  ]);
  expect(tabularSource("```tsv\n甲\t乙\n3\t4\n```")).toContain("| 3 | 4 |");
  expect(delimitedRows('a,b\n"3,4', ",")).toBeUndefined();
  expect(delimitedRows("a,b\n1,2,3", ",")).toBeUndefined();
  expect([0, 25, 26, 51, 52, 701].map(columnName)).toEqual([
    "A",
    "Z",
    "AA",
    "AZ",
    "BA",
    "ZZ",
  ]);
});
test.each([
  "00025",
  "-01",
  "=A1*2",
  "1.2 kV",
  "1234567890123456",
  "NaN",
  "-",
  "1e999",
  "1e-900",
  "2026-12-03",
])("Excel retains literal value %s", (v) => expect(sheetScalar(v)).toBe(v));
test("only unambiguous numeric cells have number formats", () => {
  expect(sheetScalar("4.20")).toEqual({ t: "n", v: 4.2, z: "0.00" });
  expect(sheetScalar("12.0%")).toEqual({ t: "n", v: 0.12, z: "0.0%" });
  expect(sheetScalar("1,201")).toMatchObject({ t: "n", v: 1201 });
  expect(sheetScalar("−3.5e2")).toMatchObject({ t: "n", v: -350 });
  expect(sheetScalar("12345", "学号")).toBe("12345");
});
test("editing a report updates data but does not discard independent PPT edits", async () => {
  const { mergeDeckChanges } = await import("../app/utils/report-slide-merge");
  const old = parseSlides([
    { title: "试验", bullets: ["甲", "乙"] },
    {
      title: "对照表",
      grid: [
        ["甲", "乙"],
        ["1", "2"],
      ],
    },
  ]);
  const mine = parseSlides([
    { title: "自定义", bullets: ["甲", "标题二"] },
    {
      title: "对照表",
      grid: [
        ["甲", "乙"],
        ["自定", "2"],
      ],
    },
  ]);
  const next = parseSlides([
    { title: "试验", bullets: ["甲改", "乙"] },
    {
      title: "对照表",
      grid: [
        ["甲", "乙"],
        ["1", "2.5"],
      ],
    },
  ]);
  const out = mergeDeckChanges(old, next, mine);
  expect(out?.slides[0]).toMatchObject({
    title: "自定义",
    bullets: ["甲改", "标题二"],
  });
  expect(out?.slides[1].grid?.[1]).toEqual(["自定", "2.5"]);
  next.slides[0].title = "改名";
  expect(mergeDeckChanges(old, next, mine)).toBeUndefined();
  expect(old.slides[0].title).toBe("试验");
});
test("reparse rejects invalid Markdown that would hide untouched paragraphs", async () => {
  const { checkPointEdit } = await import("../app/utils/report-model");
  const before = await reportModel(original);
  const first = before.parts.find((p) => p.kind === "paragraph")!;
  const next = reviseParts(
    original,
    [first],
    [patch(first, "第一段\n\n凭空插入的第二段")],
  );
  const after = await reportModel(next);
  expect(() => checkPointEdit(before, after, [first.id])).toThrow("结构");
  const valid = await reportModel(
    reviseParts(original, [first], [patch(first, "原始记录")]),
  );
  expect(() => checkPointEdit(before, valid, [first.id])).not.toThrow();
});
test("formulas inside captions and unusual inline photos remain associated with their pixels", async () => {
  const { canonicalFigures, renderedReportFigures } = await import(
    "../app/utils/report-figures"
  );
  const body = canonicalFigures(
    "前文 ![增益 \\(K_A\\)](upload://img_3) 后文\n\n|照片|说明|\n|--|--|\n|![实拍](upload://img_4)|核对|\n\n`![忽略](upload://img_5)`",
  );
  expect(renderedReportFigures(body)).toEqual([
    "upload://img_3",
    "upload://img_4",
  ]);
  const parsed = await reportModel(baseDraft({ title: "图文", body }, body));
  expect(parsed.parts.flatMap((p) => p.image ?? [])).toEqual([
    "upload://img_3",
    "upload://img_4",
  ]);
  expect(
    parsed.blocks.some(
      (b) =>
        "runs" in b &&
        b.runs.some((run) => run.math && run.text.includes("K_A")),
    ),
  ).toBe(true);
  expect(parsed.tables).toHaveLength(1);
});
