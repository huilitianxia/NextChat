// Read the main story of a Word 97–2003 file. Do not scan the compound file
// for strings: it can contain previous saves, author data and embedded files.
// MS-DOC ``2.4.1 (text pieces), 2.4.3 (tables), FibRgFcLcb97, PapxFkp, ChpxFkp.
// https://learn.microsoft.com/en-us/openspecs/office_file_formats/ms-doc/01d5d8c4-cf9c-4ef9-80fd-439e763cfe01
import { CFB } from "xlsx";
import type { WordHeading } from "./word-excerpt";

export const BINARY_WORD_ERROR =
  "未能读取旧版 .doc 正文。请确认文件完整，或在 Word、WPS 中另存为 .docx 或 PDF 后重试。";
const protectedFile =
  "这份 Word 文档已加密。请先在 Word 或 WPS 中打开，另存一份未加密的副本后再添加。";
const tooOld =
  "此文件使用 Word 97 以前的格式，请在 Word 或 WPS 中另存为 .docx 或 PDF 后再添加。";

export type BinaryWord = {
  text: string;
  pages: number;
  headings: WordHeading[];
  forms: number;
  objects: number;
  rows: number;
  incompleteTables: boolean;
};

function check(condition: unknown): asserts condition {
  if (!condition) throw new Error(BINARY_WORD_ERROR);
}

class Reader extends DataView {
  u16(i: number) {
    return this.getUint16(i, true);
  }
  u32(i: number) {
    return this.getUint32(i, true);
  }
  part(start: number, length: number) {
    check(start >= 0 && length >= 0 && start + length <= this.byteLength);
    return new Reader(this.buffer, this.byteOffset + start, length);
  }
}

type Directory = {
  FullPaths: string[];
  FileIndex: { type: number; content?: Uint8Array | number[] }[];
};

function streams(bytes: ArrayBuffer) {
  const header = new Reader(bytes);
  check(
    header.byteLength >= 512 &&
      header.u32(0) === 0xe011cfd0 &&
      header.u32(4) === 0xe11ab1a1,
  );
  check(header.u16(28) === 0xfffe && [9, 12].includes(header.u16(30)));
  const archive = CFB.read(new Uint8Array(bytes), {
    type: "array",
  }) as Directory;
  // Only accept streams at the root. Never open an embedded Word file as if
  // it were the main document or try to evaluate a macro/linked object.
  const root = archive.FullPaths[0];
  const entries = new Map<string, Reader>();
  archive.FullPaths.forEach((path, i) => {
    const entry = archive.FileIndex[i];
    if (entry.type !== 2 || !path.startsWith(root)) return;
    const name = path.slice(root.length).toLowerCase();
    if (
      ![
        "worddocument",
        "0table",
        "1table",
        "data",
        "\x05summaryinformation",
        "encryptedpackage",
        "encryptioninfo",
      ].includes(name)
    )
      return;
    if (name === "encryptedpackage" || name === "encryptioninfo")
      throw new Error(protectedFile);
    if (!entry.content) return;
    const data =
      entry.content instanceof Uint8Array
        ? entry.content
        : new Uint8Array(entry.content);
    entries.set(
      name,
      new Reader(data.buffer, data.byteOffset, data.byteLength),
    );
  });
  return entries;
}

// Optional OLE SummaryInformation PIDSI_PAGECOUNT (VT_I4) is a count only.
function declaredPages(info?: Reader) {
  if (!info || info.byteLength < 48 || info.u16(0) !== 0xfffe || !info.u32(24))
    return 0;
  const start = info.u32(44);
  if (start + 8 > info.byteLength) return 0;
  const count = info.u32(start + 4);
  if (start + 8 + 8 * count > info.byteLength) return 0;
  for (let i = 0; i < count; i++) {
    const index = start + 8 + 8 * i;
    if (info.u32(index) !== 14) continue;
    const p = start + info.u32(index + 4);
    if (p + 8 <= info.byteLength && info.u32(p) === 3) {
      const value = info.getInt32(p + 4, true);
      return value > 0 ? value : 0;
    }
  }
  return 0;
}

type Piece = { fc: number; width: number; length: number };
function textPieces(clx: Reader, count: number, word: Reader) {
  let offset = 0;
  // A CLX has zero or more Prc records followed by the Pcdt.
  while (clx.getUint8(offset) === 1) offset += 3 + clx.u16(offset + 1);
  check(clx.getUint8(offset) === 2);
  const plc = clx.part(offset + 5, clx.u32(offset + 1));
  const n = (plc.byteLength - 4) / 12;
  check(n > 0 && Number.isInteger(n) && !plc.u32(0) && plc.u32(4 * n) >= count);
  const pieces: Piece[] = [];
  for (let i = 0; i < n; i++) {
    const cp = plc.u32(4 * i);
    if (cp >= count) break;
    const length = Math.min(count, plc.u32(4 * i + 4)) - cp;
    check(length > 0);
    const packed = plc.u32(4 * (n + 1) + 8 * i + 2);
    const width = packed & 0x40000000 ? 1 : 2;
    const fc = (packed & 0x3fffffff) / (width === 1 ? 2 : 1);
    check(
      Number.isInteger(fc) &&
        fc >= word.u32(24) &&
        fc + length * width <= word.byteLength,
    );
    pieces.push({ fc, width, length });
  }
  return pieces;
}

// Walk SPRM records by operand size, never by searching arbitrary binary data.
// Table terminators are also U+0007, exactly like empty cell boundaries.
const inTable = 1,
  endRow = 2,
  hidden = 4;
function properties(group: Reader, data?: Reader) {
  let flags = 0;
  for (let i = 0; i + 2 <= group.byteLength; ) {
    const op = group.u16(i);
    i += 2;
    if (i === group.byteLength) break;
    const first = group.getUint8(i);
    const length =
      [1, 1, 2, 4, 2, 2, 0, 3][op >>> 13] ||
      ((op === 0xd608 || op === 0xd606) && i + 2 <= group.byteLength
        ? group.u16(i) + 1
        : first + 1);
    if (i + length > group.byteLength) break;
    if (op === 0x2416 && first) flags |= inTable;
    if (op === 0x2417 && first) flags |= endRow;
    if ([0x0800, 0x0802, 0x083c].includes(op) && first & 1) flags |= hidden;
    // Huge PAPX properties are stored out of line. Follow at most one level.
    if ((op === 0x6646 || op === 0x6645) && data) {
      const pos = group.u32(i);
      if (
        pos + 2 <= data.byteLength &&
        pos + 2 + data.u16(pos) <= data.byteLength
      )
        flags |= properties(data.part(pos + 2, data.u16(pos)));
    }
    i += length;
  }
  return flags;
}

function formatting(word: Reader, plc: Reader, para: boolean, data?: Reader) {
  const runs: { start: number; end: number; flags: number }[] = [];
  if (!plc.byteLength) return runs;
  const count = (plc.byteLength - 4) / 8;
  check(
    Number.isInteger(count) && count >= 0 && count <= word.byteLength / 512,
  );
  for (let i = 0; i < count; i++) {
    const page = word.part(
      512 * (plc.u32((count + 1 + i) * 4) & 0x3fffff),
      512,
    );
    const n = page.getUint8(511);
    check((n + 1) * 4 + n * (para ? 13 : 1) <= 511);
    for (let j = 0; j < n; j++) {
      let pos = 2 * page.getUint8((n + 1) * 4 + (para ? 13 : 1) * j);
      if (!pos) continue;
      let length = page.getUint8(pos++);
      if (para) {
        length = length ? 2 * length - 1 : 2 * page.getUint8(pos++);
        if (length < 2) continue;
        pos += 2;
        length -= 2; // skip the paragraph style index
      }
      const flags = properties(page.part(pos, length), para ? data : undefined);
      if (flags)
        runs.push({ start: page.u32(j * 4), end: page.u32(j * 4 + 4), flags });
    }
  }
  return runs;
}

// The compressed form uses eight-bit characters with the MS-DOC FcCompressed
// punctuation substitutions. UTF-16 pieces can split a surrogate pair.
const special =
  "\u0080\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008d\u008e\u008f\u0090‘’“”•–—˜™š›œ\u009d\u009eŸ";

function readBody(
  word: Reader,
  pieces: Piece[],
  rows: Map<number, number>,
  excluded: { start: number; end: number }[],
) {
  const sections: { text: string; title: string }[] = [];
  const paragraph: string[] = [],
    cells: string[] = [],
    parts: string[] = [];
  const instructions: boolean[] = [];
  let ignored = 0,
    objects = 0,
    tableRows = 0,
    table = false,
    title = "",
    incompleteTables = false;
  function flushParagraph() {
    const value = paragraph.join("").trim();
    paragraph.length = 0;
    return value;
  }
  function finishRow() {
    if (!cells.length) return;
    if (!table) parts.push("[表格]");
    table = true;
    for (let i = 0; i < cells.length - 1; i++) {
      if (
        !title &&
        /^实验(?:项目)?名称[：:]?$/.test(cells[i].replace(/\s/g, ""))
      ) {
        const name = cells[i + 1].trim();
        if (name && name !== "[空]" && name.length <= 90) title = name;
      }
    }
    parts.push(cells.join("\t"));
    cells.length = 0;
    tableRows++;
  }
  function finishParagraph() {
    if (cells.length) {
      incompleteTables = true;
      finishRow();
    }
    const text = flushParagraph();
    if (text) parts.push(text);
    table = false;
  }
  function finishPart() {
    finishParagraph();
    if (parts.length) sections.push({ text: parts.join("\n"), title });
    title = "";
    parts.length = 0;
  }
  for (const { fc, length, width } of pieces) {
    let a = 0,
      b = excluded.length;
    while (a < b) {
      const mid = (a + b) >>> 1;
      if (excluded[mid].end <= fc) a = mid + 1;
      else b = mid;
    }
    for (let i = 0; i < length; i++) {
      const at = fc + i * width;
      while (a < excluded.length && excluded[a].end <= at) a++;
      const code = width === 1 ? word.getUint8(at) : word.u16(at);
      if (code === 0x13) {
        instructions.push(true);
        ignored++;
        continue;
      }
      if (code === 0x14 || code === 0x15) {
        if (instructions.pop()) ignored--;
        if (code === 0x14) instructions.push(false);
        continue;
      }
      if (ignored || (a < excluded.length && excluded[a].start <= at)) continue;
      if (code === 7) {
        if ((rows.get(at + width) ?? 0) & endRow) finishRow();
        else cells.push(flushParagraph() || "[空]");
      } else if (code === 13) {
        if ((rows.get(at + width) ?? 0) & inTable) paragraph.push("\n");
        else finishParagraph();
      } else if (code === 12) finishPart();
      else if (code === 11 || code === 14) paragraph.push("\n");
      else if (code === 9) paragraph.push("\t");
      else if (code === 1 || code === 8) {
        objects++;
        paragraph.push("[图片或对象]");
      } else if (code === 30) paragraph.push("-");
      else if (code >= 32 && code !== 127 && code !== 0xfeff)
        paragraph.push(
          width === 1 && code >= 0x80 && code < 0xa0
            ? special[code - 0x80]
            : String.fromCharCode(code),
        );
    }
  }
  finishPart();
  const headings: WordHeading[] = [];
  const forms = sections.filter((s) => s.title).length;
  let offset = 0;
  if (sections.length > 1 && forms === sections.length) {
    sections.forEach((section, i) => {
      headings.push({ offset, level: 1, title: `${i + 1}. ${section.title}` });
      offset += section.text.length + 2;
    });
  }
  const text = sections.map((s) => s.text).join("\n\n");
  check(text.replace(/(\[表格\]|\[图片或对象\]|\[空\]|\s)/g, "").length);
  return {
    text,
    headings,
    forms: headings.length,
    objects,
    rows: tableRows,
    incompleteTables,
    sections: sections.length,
  };
}

function extract(bytes: ArrayBuffer): BinaryWord {
  const directory = streams(bytes);
  const word = directory.get("worddocument");
  check(word && word.byteLength >= 154 && word.u16(0) === 0xa5ec);
  const flags = word.u16(10);
  if (flags & 0x0100) throw new Error(protectedFile);
  if (word.u16(2) < 0xc1) throw new Error(tooOld);
  const table = directory.get(flags & 0x0200 ? "1table" : "0table");
  check(
    table && word.u16(32) === 14 && word.u16(62) === 22 && word.u16(152) >= 34,
  );
  const count = word.getInt32(76, true); // FibRgLw97.ccpText excludes headers, footnotes and comments
  check(count > 0 && count <= word.byteLength);
  const entry = (index: number) => {
    const off = 154 + index * 8;
    const length = word.u32(off + 4);
    return table.part(length ? word.u32(off) : 0, length);
  };
  const pieces = textPieces(entry(33), count, word);
  const rows = new Map<number, number>();
  for (const run of formatting(word, entry(13), true, directory.get("data")))
    if (run.flags & (inTable | endRow)) rows.set(run.end, run.flags);
  const hiddenRuns = formatting(word, entry(12), false)
    .filter((run) => run.flags & hidden)
    .sort((a, b) => a.start - b.start);
  const { sections, ...body } = readBody(word, pieces, rows, hiddenRuns);
  return {
    ...body,
    pages: Math.max(
      sections,
      declaredPages(directory.get("\x05summaryinformation")),
    ),
  };
}

export function binaryWord(bytes: ArrayBuffer) {
  try {
    return extract(bytes);
  } catch (error) {
    if (
      error instanceof Error &&
      [protectedFile, tooOld].includes(error.message)
    )
      throw error;
    throw new Error(BINARY_WORD_ERROR);
  }
}
