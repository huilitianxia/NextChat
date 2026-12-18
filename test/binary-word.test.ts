/** @jest-environment node */

import { CFB } from "xlsx";
import { binaryWord, BINARY_WORD_ERROR } from "../app/utils/binary-word";
import {
  AttachmentTextLimitError,
  importWordExcerpt,
  readDocumentAttachment,
} from "../app/utils/attachments";
import { wordExcerptText } from "../app/utils/word-excerpt";

// Small real compound documents. No student handouts, Word installation or
// remote converter is needed to exercise the binary import path.
type Part = { text: string; ansi?: boolean; at?: number };
function file(
  parts: Part[],
  config: {
    flags?: number;
    pages?: number;
    version?: number;
    mainLength?: number;
    tableRows?: number[];
    deleted?: [number, number];
    badPiece?: boolean;
    nested?: boolean;
    extraProperties?: boolean;
  } = {},
) {
  const storage = CFB.utils.cfb_new();
  const word = Buffer.alloc(6144),
    table = Buffer.alloc(4096);
  const total = parts.reduce((n, p) => n + p.text.length, 0);
  const flags = config.flags ?? 0;
  word.writeUInt16LE(0xa5ec, 0);
  word.writeUInt16LE(config.version ?? 0xc1, 2);
  word.writeUInt16LE(flags, 10);
  word.writeUInt32LE(1024, 24);
  word.writeUInt32LE(4096, 28);
  word.writeUInt16LE(14, 32);
  word.writeUInt16LE(22, 62);
  word.writeInt32LE(config.mainLength ?? total, 76);
  word.writeUInt16LE(0x5d, 152);
  function pair(index: number, offset: number, len: number) {
    word.writeUInt32LE(offset, 154 + index * 8);
    word.writeUInt32LE(len, 158 + index * 8);
  }
  let clx = 0;
  if (config.extraProperties) {
    table.set([1, 3, 0, 0, 0, 0]);
    clx = 6;
  }
  table[clx] = 2;
  const bytes = 4 + 12 * parts.length;
  table.writeUInt32LE(bytes, clx + 1);
  pair(33, 0, clx + 5 + bytes);
  let start = 0;
  parts.forEach(({ text, ansi, at = 1024 }, index) => {
    table.writeUInt32LE(start, clx + 5 + 4 * index);
    start += text.length;
    table.writeUInt32LE(
      config.badPiece ? 0x30000000 : ansi ? 0x40000000 + 2 * at : at,
      clx + 5 + 4 * (parts.length + 1) + index * 8 + 2,
    );
    Buffer.from(text, ansi ? "latin1" : "utf16le").copy(word, at);
  });
  table.writeUInt32LE(start, clx + 5 + 4 * parts.length);
  // The document also has data outside its piece table.
  word.write("OUTSIDE-MAIN-STORY", 3900, "utf16le");
  function fkp(index: number, ends: number[], first: number) {
    const pos = index === 13 ? 900 : 1100;
    const page = index === 13 ? 10 : 9;
    pair(index, pos, 12);
    table.writeUInt32LE(1024 + 2 * first, pos);
    table.writeUInt32LE(1024 + 2 * ends.at(-1)!, pos + 4);
    table.writeUInt32LE(page, pos + 8);
    const p = word.subarray(page * 512, page * 512 + 512);
    p[511] = ends.length;
    [first, ...ends].forEach((v, i) => p.writeUInt32LE(1024 + 2 * v, i * 4));
    ends.forEach((_, i) => {
      p[4 * (ends.length + 1) + (index === 13 ? 13 : 1) * i] = 180;
    });
    p.set(
      index === 13 ? [0, 4, 0, 0, 0x16, 0x24, 1, 0x17, 0x24, 1] : [3, 0, 8, 1],
      360,
    );
  }
  if (config.tableRows) fkp(13, config.tableRows, 0);
  if (config.deleted) fkp(12, [config.deleted[1]], config.deleted[0]);
  const info = Buffer.alloc(72);
  info.writeUInt16LE(0xfffe, 0);
  info.writeUInt32LE(1, 24);
  info.writeUInt32LE(48, 44);
  info.writeUInt32LE(24, 48);
  info.writeUInt32LE(1, 52);
  info.writeUInt32LE(14, 56);
  info.writeUInt32LE(16, 60);
  info.writeUInt32LE(3, 64);
  info.writeUInt32LE(config.pages ?? 1, 68);
  CFB.utils.cfb_add(storage, "\x05SummaryInformation", info);
  CFB.utils.cfb_add(
    storage,
    config.nested ? "ObjectPool/item/WordDocument" : "WordDocument",
    word,
  );
  CFB.utils.cfb_add(storage, flags & 0x200 ? "1Table" : "0Table", table);
  return Uint8Array.from(CFB.write(storage, { type: "array" })).buffer;
}

const options = {
  maxCharacters: 30000,
  maxPages: 25,
  supportsVision: false,
  maxImages: 0,
};
const doc = (bytes: ArrayBuffer) =>
  new File([bytes], "练习.doc", { type: "application/msword" });

test("Word 97 form rows preserve empty cells, separate adjacent forms, and use the actual project label", async () => {
  const form = (title: string) =>
    "课堂记录\r实验项目名称\x07" +
    title +
    "\x07\x07姓名\x07\x07测量值\x07\x07\x07";
  const a = form("声学观察"),
    b = form("图表练习");
  const text = a + "\f" + b;
  const ends = [
    a.indexOf("姓名"),
    a.length,
    a.length + 1 + b.indexOf("姓名"),
    text.length,
  ];
  const blob = file([{ text }], { pages: 12, tableRows: ends });
  const parsed = binaryWord(blob);
  expect(parsed).toMatchObject({
    pages: 12,
    forms: 2,
    rows: 4,
    incompleteTables: false,
  });
  expect(parsed.text).toContain("姓名\t[空]\t测量值\t[空]");
  expect(parsed.headings[1].title).toContain("图表练习");
  const full = await readDocumentAttachment(doc(blob), options);
  expect(full.pageCount).toBe(12);
  expect(full.text).toBe(parsed.text);
  const choice = await readDocumentAttachment(doc(blob), {
    ...options,
    chooseWordForms: true,
  }).catch((e: unknown) => e);
  expect(choice).toBeInstanceOf(AttachmentTextLimitError);
  if (!(choice instanceof AttachmentTextLimitError))
    throw new Error("missing choice");
  expect(choice.word?.sections.map((s) => s.title)).toEqual([
    "1. 声学观察",
    "2. 图表练习",
  ]);
  const selected = importWordExcerpt(
    choice,
    wordExcerptText(choice.word!.sections, new Set([1])),
  );
  expect(selected.text).toContain("图表练习");
  expect(JSON.stringify(selected)).not.toContain("声学观察");
});

test("honors logical range, mixed character widths and a 1Table stream with property records", () => {
  const chinese = "课程 🌐";
  const ansi = "A\x93B\x94";
  const data = file(
    [
      { text: ansi, ansi: true, at: 1800 },
      { text: chinese, at: 1024 },
      { text: "HEADER-ONLY", at: 2600 },
    ],
    {
      flags: 0x200,
      mainLength: ansi.length + chinese.length,
      extraProperties: true,
    },
  );
  expect(binaryWord(data).text).toBe("A“B”课程 🌐");
});

test("exclude field instructions, deleted text and stale bytes while retaining field display text", () => {
  const deleted = "已删除的内容";
  const text =
    deleted +
    "公开部分\x13 HYPERLINK address \x13private\x14other\x15\x14显示文字\x15\r第二段\x01\r";
  const result = binaryWord(file([{ text }], { deleted: [0, deleted.length] }));
  expect(result.text).toBe("公开部分显示文字\n第二段[图片或对象]");
  expect(result.objects).toBe(1);
});

test("old binary imports observe remaining text and page budgets without guessing pages", async () => {
  const blob = file([{ text: "第一部分\f第二部分\r" }], { pages: 29 });
  await expect(
    readDocumentAttachment(doc(blob), options),
  ).rejects.toMatchObject({
    word: { sourcePages: 29, remainingPages: 25 },
  });
  await expect(
    readDocumentAttachment(doc(blob), {
      ...options,
      pdfRange: { start: 1, end: 2 },
    }),
  ).rejects.toThrow("没有可靠的分页位置");
  await expect(
    readDocumentAttachment(doc(blob), { ...options, maxPages: 0 }),
  ).rejects.toThrow("已选满");
  await expect(
    readDocumentAttachment(doc(blob), { ...options, maxCharacters: 3 }),
  ).rejects.toMatchObject({ available: 3 });
  const abort = new AbortController();
  abort.abort();
  await expect(
    readDocumentAttachment(doc(blob), { ...options, signal: abort.signal }),
  ).rejects.toMatchObject({ name: "AbortError" });
});

test("encrypted, unsupported or malformed files never yield a partial string dump", () => {
  const data = [{ text: "不可见文字" }];
  expect(() => binaryWord(file(data, { flags: 0x100 }))).toThrow("加密");
  expect(() => binaryWord(file(data, { version: 0x65 }))).toThrow("Word 97");
  expect(() => binaryWord(file(data, { nested: true }))).toThrow(
    BINARY_WORD_ERROR,
  );
  expect(() => binaryWord(file(data, { badPiece: true }))).toThrow(
    BINARY_WORD_ERROR,
  );
  expect(() => binaryWord(file(data, { mainLength: 100 }))).toThrow(
    BINARY_WORD_ERROR,
  );
  expect(() => binaryWord(file([{ text: "\x01\r" }]))).toThrow(
    BINARY_WORD_ERROR,
  );
  expect(() => binaryWord(new ArrayBuffer(512))).toThrow(BINARY_WORD_ERROR);
});
