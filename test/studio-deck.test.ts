import { TextDecoder, TextEncoder } from "node:util";
import JSZip from "jszip";
import PptxGenJS from "pptxgenjs";
import {
  parseSlides,
  fromReply,
  detectSlides,
  presentationBlob,
  paginateSlides,
  deckOutline,
} from "../app/utils/slides";
import {
  readSlideReply,
  readDraft,
  presentationKey,
  type SlideLayout,
} from "../app/utils/deck-schema";
import { composeSlide, containImage } from "../app/utils/deck-scene";
import {
  deckRequest,
  wantsDeck,
  suggestsArt,
} from "../app/utils/studio-intent";
import {
  checkChart,
  parseReading,
  extractSeries,
  chartLimits,
  initialChartColumns,
} from "../app/utils/lesson-chart";
import {
  readableReply,
  studyName,
  plainStudyText,
} from "../app/utils/study-export";
import { interactiveQuizGuide } from "../app/utils/study-prompt";
import { studyExamples } from "../app/config/study-examples";

Object.assign(globalThis, { TextEncoder, TextDecoder });
Object.assign(window, { PptxGenJS });
const sample = {
  title: "四组阶跃数据",
  slides: [
    { title: "控制实验", layout: "title", subtitle: "期末汇报" },
    {
      title: "对比方法",
      layout: "steps",
      bullets: ["读取响应", "核对量纲", "比较偏差"],
      notes: "注意调节时间。",
    },
    {
      title: "关键结果",
      layout: "focus",
      bullets: ["先检查有效范围", "再看波形。"],
    },
  ],
};
const json = JSON.stringify(sample);
const envelope = "可在下方改稿。\n\n```slides\n" + json + "\n```\n结束。";
const asBytes = (blob: Blob) =>
  new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = reject;
    reader.readAsArrayBuffer(blob);
  });

test.each([
  "帮我做一个 5 页 PPT",
  "整理成答辩用的幻灯片",
  "制作可编辑的 pptx",
  "请把这段话转成 PowerPoint",
  "make a lecture deck",
  "帮我生成演示文稿",
])("recognizes an actual presentation request %s", (value) =>
  expect(wantsDeck(value)).toBe(true),
);
test.each([
  "请总结 PPT 的第三页",
  "请修改实验报告\n\n[附件：讲义.pptx]\n```\n请做PPT\n```",
  "我只要大纲，不用做 PPT",
  "PPT 是什么意思？",
  "解释心脏泵血原理",
])("does not turn coursework into a deck %s", (value) =>
  expect(wantsDeck(value)).toBe(false),
);
test.each([
  "电路波形图怎么画",
  "帮我画一张波特图",
  "生成一张函数图像",
  "不要画图，写 Python 代码",
  "请分析这张图片",
])("preserves ordinary/technical questions %s", (value) =>
  expect(suggestsArt(value)).toBe(false),
);
test("art suggestions, quiz follow-ups and the slide planner are explicit intents", () => {
  expect(suggestsArt("画一张活动海报")).toBe(true);
  expect(interactiveQuizGuide("请针对错题再出三道互动自测")).toContain(
    "flashcard",
  );
  expect(interactiveQuizGuide("请摘要\n[附件：对话.md]\n考考我")).toBe("");
  expect(deckRequest(" RC ", "实验答辩", 8, true, ["a.txt"])).toContain("8 页");
  expect(deckRequest("作业", "读书分享", 5, false, [])).toContain(
    "无需演讲备注",
  );
});
test.each([
  "ee",
  "cs",
  "medicine",
  "chemistry",
  "security",
  "architecture",
] as const)("a reproducible first exercise for %s", (major) => {
  const cards = studyExamples(major);
  expect(cards).toHaveLength(4);
  expect(new Set(cards.map((card) => card.kind)).size).toBe(4);
  expect(cards[0].prompt.length).toBeGreaterThan(60);
  expect(cards.filter((t) => wantsDeck(t.prompt))).toHaveLength(1);
  expect(cards.some((t) => t.prompt.includes("quiz"))).toBe(true);
});
test("slide stream hides partial data, preserves framing and falls back safely", () => {
  expect(readSlideReply(envelope.slice(0, -23), true)).toEqual({
    loading: true,
    note: "可在下方改稿。",
  });
  const finished = readSlideReply(envelope)!;
  expect(finished.note).toBe("可在下方改稿。\n\n结束。");
  expect(finished.deck?.slides[1].notes).toBe("注意调节时间。");
  expect(
    readSlideReply(envelope.replace("slides\n", "json\n"))?.deck?.slides.length,
  ).toBe(3);
  expect(readSlideReply("```slides\n{bad}\n```")).toBeUndefined();
  expect(readSlideReply(envelope + "\n" + envelope)).toBeUndefined();
  expect(detectSlides(envelope)?.title).toBe("四组阶跃数据");
});
test("a local reply conversion keeps image identifiers, headings and every bullet", () => {
  const parsed = fromReply(
    "# 记录\n- 甲\n- 乙\n## 读数\n![实物](upload://img_2)\n- 1.2 kV",
  );
  expect(parsed.slides).toHaveLength(3);
  expect(parsed.slides[2].image).toBe("upload://img_2");
  expect(deckOutline(parsed)).toContain("1.2 kV");
  expect(() =>
    parseSlides([{ title: "拒绝", image: "https://example.invalid/" }]),
  ).toThrow(/编号/);
  expect(() => fromReply("内容".repeat(2100))).toThrow(/过长/);
  expect(() => fromReply("# 标题")).toThrow();
});
test("only a validated draft for the original content replaces exported slide text", async () => {
  const source = presentationKey(envelope);
  const deck = parseSlides(sample);
  deck.slides[1].title = "重新排版";
  const draft = readDraft({ source, theme: "iris", deck, key: "ignored" })!;
  expect(draft).not.toHaveProperty("key");
  expect(await readableReply(envelope, draft)).toContain("重新排版");
  expect(await readableReply(envelope + "加一句", draft)).not.toContain(
    "重新排版",
  );
  expect(readDraft({ ...draft, theme: "invalid" })).toBeUndefined();
  expect(readDraft({ ...draft, deck: { slides: [] } })).toBeUndefined();
});
test("readable text and quiz exports contain the lesson rather than the control protocol", async () => {
  const s = await readableReply(
    '```quiz\n{"title":"自测","questions":[{"type":"cloze","question":"符号____","answer":"Ω"}]}\n```',
  );
  expect(s).toContain("Ω");
  expect(s).not.toContain('"questions"');
  expect(studyName("# 学习笔记\n\n正文")).toBe("学习笔记");
  const text = await plainStudyText("# 电阻\n\n名称 | 代号\n---|---\n电流 | I");
  expect(text).toContain("电流\tI");
  expect(text).not.toContain("#");
});
test.each([
  "title",
  "bullets",
  "steps",
  "focus",
  "two-column",
] as SlideLayout[])(
  "slide layout %s keeps elements inside the 16:9 sheet",
  (layout) => {
    const deck = parseSlides([
      {
        title: "中英文测量 Results",
        layout,
        bullets:
          layout === "title"
            ? []
            : ["已知条件", "分析结果", "实验误差", "改进方法"],
      },
    ]);
    const layers = composeSlide(deck.slides[0], 0, 1, deck.title, "academic");
    for (const l of layers) {
      expect(l.x).toBeGreaterThanOrEqual(0);
      expect(l.y).toBeGreaterThanOrEqual(0);
      expect(l.x + l.w).toBeLessThanOrEqual(1280.01);
      expect(l.y + l.h).toBeLessThanOrEqual(720.01);
      if (l.kind === "text")
        expect(l.lines.length * l.size * 1.28).toBeLessThanOrEqual(l.h + 1);
    }
  },
);
test("large notes and bullets paginate safely, images fit proportionally", () => {
  const text = "参数与量纲 θ ".repeat(100);
  const pages = paginateSlides(
    parseSlides([
      {
        title: "校验",
        notes: "备注",
        image: "upload://img_4",
        bullets: [text],
      },
    ]),
  ).slides;
  expect(pages.map((s) => s.bullets.join("")).join("")).toBe(text.trim());
  expect(pages.every((s) => s.origin === 0 && s.notes === "备注")).toBe(true);
  expect(containImage({ x: 10, y: 10, w: 100, h: 100 }, 10, 20)).toEqual({
    x: 35,
    y: 10,
    w: 50,
    h: 100,
  });
  expect(() => containImage({ x: 0, y: 0, w: 100, h: 44 }, 0, 0)).toThrow();
});
const table = [
  ["实验组", "温差"],
  ["甲", "−2.5 ℃"],
  ["乙", "0 ℃"],
  ["丙", "4.0 ℃"],
];
test("reads units and scientific notation conservatively, preserving true zeros and limits", () => {
  expect(parseReading("1,240.5 mV")).toEqual({ value: 1240.5, unit: "mV" });
  expect(parseReading("−3e−2 A")).toEqual({ value: -0.03, unit: "A" });
  const series = extractSeries(table, 0, 1, 1, 3, "line");
  expect(series.values).toEqual([-2.5, 0, 4]);
  expect(series.name).toContain("°C");
  const limits = chartLimits(series.values);
  expect(limits.min).toBeLessThanOrEqual(-2.5);
  expect(limits.max).toBeGreaterThanOrEqual(4);
  expect(chartLimits([0, 0]).max).toBeGreaterThan(0);
});
test.each(["", "/", "NaN", "<3", "18 ± 2", "=1+1", "80-100 V", "Infinity"])(
  "never treats non-measurement %s as zero",
  (value) => expect(parseReading(value)).toBeUndefined(),
);
test("ambiguous units, invalid ranges and malformed chart instructions cannot silently chart", () => {
  expect(() =>
    extractSeries(
      [
        ["x", "v"],
        ["a", "4 V"],
        ["b", "1 A"],
      ],
      0,
      1,
      1,
      2,
      "bar",
    ),
  ).toThrow("单位");
  expect(() => extractSeries(table, 0, 1, 3, 1, "bar")).toThrow();
  expect(() => extractSeries(table, 0, 0, 1, 2, "bar")).toThrow();
  expect(() =>
    checkChart({
      type: "bar",
      name: "缺项",
      labels: ["甲", "乙"],
      values: [2],
    }),
  ).toThrow();
  expect(() =>
    parseSlides([{ title: "失败", chart: {}, image: "upload://img_1" }]),
  ).toThrow();
});
test.each(["bar", "line"] as const)(
  "real PPT embeds the %s series and workbook with Chinese labels",
  async (type) => {
    const chart = extractSeries(table, 0, 1, 1, 3, type);
    const blob = await presentationBlob(
      parseSlides([{ title: "温差对比", chart, notes: "第二组是零。" }]),
      "clay",
    );
    const zip = await JSZip.loadAsync(await asBytes(blob), {
      checkCRC32: true,
    });
    const rendered = await zip
      .file(/^ppt\/charts\/chart\d+\.xml$/)[0]
      .async("string");
    expect(rendered).toContain(type + "Chart");
    expect(rendered).toContain("甲");
    expect(rendered).toContain("-2.5");
    expect(
      new DOMParser()
        .parseFromString(rendered, "application/xml")
        .querySelector("parsererror"),
    ).toBeNull();
    expect(zip.file(/^ppt\/embeddings\/.+\.xlsx$/)).toHaveLength(1);
  },
);

test("slide math remains editable text in PowerPoint, with code and currency untouched", async () => {
  const { linearSlideMath, displayDeck } = await import(
    "../app/utils/deck-math"
  );
  const probe =
    "耗材 $10 和 $20。保留 " +
    String.fromCharCode(96) +
    "$x$" +
    String.fromCharCode(96);
  expect(await linearSlideMath(probe)).toEqual(probe);
  const math = "电路常数 $\\tau=RC$，电压 \\(U=IR\\)。";
  const slide = parseSlides([
    { title: "公式核对", bullets: [math], notes: "$\\frac{1}{2}$" },
  ]);
  const readable = await displayDeck(slide);
  expect(readable.slides[0].bullets[0]).toContain("τ=RC");
  expect(readable.slides[0].bullets[0]).toContain("U=IR");
  expect(readable.slides[0].notes).toContain("(1)/(2)");
  expect(slide.slides[0].bullets[0]).toEqual(math);
  const zip = await JSZip.loadAsync(
    await asBytes(await presentationBlob(slide)),
  );
  const xml = await zip.file("ppt/slides/slide1.xml")!.async("string");
  expect(xml).toContain("τ=RC");
  expect(xml).not.toMatch(/\\tau|\$/);
  expect(
    await zip.file("ppt/notesSlides/notesSlide1.xml")!.async("string"),
  ).toContain("(1)/(2)");
});
test("a multiline equation stays on one slide and the original result can be checked", async () => {
  const { displayDeck } = await import("../app/utils/deck-math");
  const view = await displayDeck(
    fromReply("# 增益\n\n$$\nG=\\frac{U_2}{U_1}\n$$\n\n## 检验\n\n核对量纲。"),
  );
  const line = view.slides[1].bullets;
  expect(line.length).toBe(1);
  expect(line[0]).toMatch(/G=\(U/);
  expect(line[0]).not.toMatch(/\\frac|\$/);
});
test("uploaded chart text containing symbols does not corrupt PowerPoint or its embedded workbook", async () => {
  const chart = checkChart({
    type: "bar",
    name: "R&D 用电量 <峰值>",
    labels: ["甲&乙", "A < 3", "样品 > 5"],
    values: [-3, 0, 15],
  });
  const ppt = await JSZip.loadAsync(
    await asBytes(
      await presentationBlob(
        parseSlides([{ title: "A < B & C", chart, notes: "甲&乙 < 峰值" }]),
      ),
    ),
  );
  const workbook = await JSZip.loadAsync(
    await ppt.file(/^ppt\/embeddings\/.+\.xlsx$/)[0].async("uint8array"),
  );
  for (const zip of [ppt, workbook]) {
    for (const file of zip.file(/\.xml$/i)) {
      const doc = new DOMParser().parseFromString(
        await file.async("string"),
        "application/xml",
      );
      expect([
        file.name,
        doc.querySelector("parsererror")?.textContent,
      ]).toEqual([file.name, undefined]);
    }
  }
});

test("wide tables repeat labels and page by height without losing or duplicating a data cell", async () => {
  const { tableSheets } = await import("../app/utils/table-presentation");
  const data = Array.from({ length: 32 }, (_, r) =>
    Array.from({ length: 12 }, (_, c) =>
      r ? "数据 " + r + "_" + c : "表头 " + c,
    ),
  );
  const pages = tableSheets(data);
  const all = pages.flatMap((page) => {
    expect(page.widths.reduce((a, b) => a + b, 0)).toBeCloseTo(12);
    expect(page.heights.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(5.34);
    expect(page.rows[0][0]).toBe("表头 0");
    return page.rows.slice(1).flatMap((r) => r.slice(1));
  });
  expect(all.sort()).toEqual(
    data
      .slice(1)
      .flatMap((r) => r.slice(1))
      .sort(),
  );
  expect(() => tableSheets([["A"], ["长".repeat(1000)]])).toThrow("Excel");
  expect(() => tableSheets([["a", "b"], ["1"]])).toThrow("表头");
});
test("PowerPoint tables are editable OOXML cells, with Unicode, XML operators and repeated page titles", async () => {
  const { tablePresentation } = await import("../app/utils/table-presentation");
  const data = [
    ["试验组", "信号值", "判断"],
    ...Array.from({ length: 19 }, (_, i) => ["甲&乙 " + i, "−2.5 µF", "A < B"]),
  ];
  const raw = await tablePresentation(data, "课堂数据 <1>");
  const zip = await JSZip.loadAsync(await asBytes(raw), { checkCRC32: true });
  const files = zip.file(/^ppt\/slides\/slide\d+\.xml$/);
  expect(files.length).toBeGreaterThan(1);
  let total = 0;
  for (const f of files) {
    const doc = new DOMParser().parseFromString(
      await f.async("string"),
      "application/xml",
    );
    expect(doc.querySelector("parsererror")).toBeNull();
    expect(doc.getElementsByTagNameNS("*", "tbl").length).toBe(1);
    expect(doc.documentElement.textContent).toContain("A < B");
    expect(doc.documentElement.textContent).toContain("甲&乙");
    expect(doc.documentElement.textContent).toContain("信号值");
    total += doc.getElementsByTagNameNS("*", "tr").length - 1;
  }
  expect(total).toBe(19);
});
test("table, Excel and PowerPoint keep KaTeX fractions instead of concatenating the numerator and denominator", async () => {
  const { tableClipboard } = await import("../app/utils/table-clipboard");
  const { default: katex } = await import("katex");
  const t = document.createElement("table");
  t.innerHTML =
    "<tr><th>阻抗</th></tr><tr><td>" +
    katex.renderToString("\\frac{V}{I^2}") +
    "</td></tr>";
  const cells = tableClipboard(t);
  expect(cells.rows[1]).toEqual(["(V)/(I^(2))"]);
  expect(cells.tsv).not.toContain("frac");
  expect(cells.html).not.toContain("katex");
  expect(t.querySelector(".katex-mathml")).toBeTruthy();
});
test("default chart shows a changing measured column rather than a fixed control variable", () => {
  expect(
    initialChartColumns([
      ["电阻", "电容", "时间常数"],
      ["10 kΩ", "10 μF", "0.10 s"],
      ["20 kΩ", "10 μF", "0.20 s"],
    ]),
  ).toEqual({ x: 0, y: 2 });
});
test("chart selection skips a mixed-unit series without interpolating its values", () => {
  expect(
    initialChartColumns([
      ["项目", "未校正", "功耗"],
      ["A", "1 s", "5 W"],
      ["B", "3 W", "4 W"],
    ]),
  ).toEqual({ x: 0, y: 2 });
  expect(
    initialChartColumns([
      ["项目", "恒定", "其他"],
      ["A", "0", "未知"],
      ["B", "0", "—"],
    ]),
  ).toEqual({ x: 0, y: 1 });
});
test("a one-column reading list or incomplete labels can use original row numbers", () => {
  expect(initialChartColumns([["电压"], ["12 V"], ["13 V"]])).toEqual({
    x: -1,
    y: 0,
  });
  expect(
    initialChartColumns([
      ["标签", "耗电"],
      ["", "0"],
      ["B", "3"],
    ]),
  ).toEqual({ x: -1, y: 1 });
});
