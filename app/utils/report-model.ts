import { markdownTree } from "./doc-io";
import { normalizeMarkdownMath } from "./markdown-math";
import type { ReportDraft, ReportPart } from "./report-draft";

export type Run = {
  text: string;
  bold?: boolean;
  code?: boolean;
  math?: boolean;
};
export type Piece = {
  part: ReportPart;
  runs: Run[];
  level?: number;
  prefix?: string;
};
export type Block = Piece | { rows: Piece[][]; sheet: number; anchor: number };
export type ReportModel = {
  draft: ReportDraft;
  blocks: Block[];
  parts: ReportPart[];
  tables: Piece[][][];
};
type Node = {
  type: string;
  value?: string;
  url?: string;
  alt?: string;
  depth?: number;
  ordered?: boolean;
  start?: number;
  children?: Node[];
  position: { start: { offset: number }; end: { offset: number } };
};
const left = (n: Node) => n.position.start.offset;
const right = (n: Node) => n.position.end.offset;
const chars = (s: string) => s.replace(/\u0001/g, "$");
function runs(n: Node, bold = false): Run[] {
  if (n.type === "break") return [{ text: "\n" }];
  if (n.type === "image") return [{ text: n.alt || "配图" }];
  if (n.type === "html")
    return /^<br\s*\/?\s*>$/i.test(n.value ?? "") ? [{ text: "\n" }] : [];
  if (n.value !== undefined)
    return [
      {
        text: chars(n.value),
        bold,
        math: n.type === "math" || n.type === "inlineMath",
        code: n.type === "code" || n.type === "inlineCode",
      },
    ];
  return (n.children ?? []).flatMap((child) =>
    runs(child, bold || n.type === "strong"),
  );
}

export function columnName(col: number) {
  let s = "";
  for (let n = col + 1; n; n = Math.floor((n - 1) / 26))
    s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}
export function pieceText(p: Piece) {
  return p.runs.map((r) => r.text).join("");
}
export async function reportModel(draft: ReportDraft): Promise<ReportModel> {
  const { body, title } = draft,
    blocks: Block[] = [],
    parts: ReportPart[] = [],
    tables: Piece[][][] = [];
  const source = normalizeMarkdownMath(body, true);
  const tree = (await markdownTree(source, true)) as Node;
  const labelCount = new Map<string, number>();
  function point(
    kind: ReportPart["kind"],
    label: string,
    start: number,
    end: number,
    anchor: number,
    extra: Partial<ReportPart> = {},
  ) {
    if (kind !== "title" && kind !== "cell") {
      const n = (labelCount.get(kind) ?? 0) + 1;
      labelCount.set(kind, n);
      label += " " + n;
    }
    const p: ReportPart = {
      id: "p" + parts.length,
      kind,
      label,
      start,
      end,
      anchor,
      original: kind === "title" ? title : body.slice(start, end),
      ...extra,
    };
    parts.push(p);
    return p;
  }
  function range(n: Node) {
    let children = n.children ?? [];
    while (
      children.length === 1 &&
      ["strong", "emphasis", "delete"].includes(children[0].type)
    )
      children = children[0].children ?? [];
    if (children.length)
      return [left(children[0]), right(children[children.length - 1])];
    let pos = left(n);
    if (n.type === "tableCell") {
      const raw = body.slice(pos, right(n));
      pos += /^\|?[ \t]*/.exec(raw)?.[0].length ?? 0;
      return [pos, pos];
    }
    if (n.type === "code") {
      const raw = body.slice(pos, right(n)),
        start = raw.indexOf("\n") + 1;
      const end = raw.search(/\r?\n\s*(?:\x60{3,}|~{3,})[ \t]*$/);
      if (start && end >= start) return [pos + start, pos + end];
    }
    return [pos, right(n)];
  }
  const titleNodes =
    ((await markdownTree(normalizeMarkdownMath(title, true), true)) as Node)
      .children ?? [];
  blocks.push({
    part: point("title", "标题", -1, -1, -1),
    level: 1,
    runs: titleNodes.flatMap((n) => runs(n)),
  });
  function line(n: Node, anchor: number, prefix?: string) {
    const r = runs(n);
    if (!r.length) return;
    const [start, end] = range(n);
    const display =
      n.type === "math" ||
      (r.length === 1 && r[0].math && source.startsWith("$$", start));
    const [kind, label]: [ReportPart["kind"], string] =
      n.type === "heading"
        ? ["heading", "小标题"]
        : display
        ? ["formula", "公式"]
        : n.type === "code"
        ? ["code", "原始数据"]
        : prefix
        ? ["bullet", "要点"]
        : ["paragraph", "段落"];
    blocks.push({
      part: point(kind, label, start, end, anchor),
      level: n.depth,
      runs: r,
      prefix,
    });
  }
  function visit(n: Node, anchor: number, prefix?: string) {
    const kids = n.children ?? [];
    if (n.type === "table") {
      const sheet = tables.length;
      const rows = kids.map((row, i) =>
        (row.children ?? []).map((cell, j) => {
          const address = columnName(j) + (i + 1);
          const [start, end] = range(cell);
          return {
            part: point(
              "cell",
              "表 " + (sheet + 1) + " · " + address,
              start,
              end,
              anchor,
              { address, sheet },
            ),
            runs: runs(cell),
          };
        }),
      );
      tables.push(rows);
      blocks.push({ rows, sheet, anchor });
      return;
    }
    if (n.type === "list") {
      kids.forEach((item, i) =>
        (item.children ?? []).forEach((child, k) =>
          visit(
            child,
            anchor,
            k ? undefined : n.ordered ? (n.start ?? 1) + i + ". " : "• ",
          ),
        ),
      );
      return;
    }
    if (n.type === "blockquote") {
      kids.forEach((child) => visit(child, anchor, "｜ "));
      return;
    }
    if (n.type === "thematicBreak" || n.type === "definition") return;
    if (
      n.type === "paragraph" &&
      kids.some((child) => child.type === "image")
    ) {
      let group: Node[] = [];
      function flush() {
        if (group.some((c) => c.type !== "text" || !!c.value?.trim()))
          line({ ...n, children: group }, anchor, prefix);
        group = [];
      }
      for (const child of kids) {
        if (child.type !== "image") {
          group.push(child);
          continue;
        }
        flush();
        const start = left(child) + 2,
          until = body.lastIndexOf("](", right(child));
        if (until < start || !child.url)
          throw new Error("请核对配图的图注和上传编号。");
        blocks.push({
          part: point("caption", "图注", start, until, anchor, {
            image: child.url,
          }),
          runs: [{ text: chars(child.alt || "") }],
        });
      }
      flush();
      return;
    }
    line(n, anchor, prefix);
  }
  for (const n of tree.children ?? [])
    visit(n, body.lastIndexOf("\n", left(n) - 1) + 1);
  return { draft, parts, blocks, tables };
}

export async function workbookRows(model: ReportModel) {
  const cache = new Map<string, string>();
  async function content(piece: Piece) {
    let value = "";
    for (const r of piece.runs) {
      if (!r.math) {
        value += r.text;
        continue;
      }
      if (!cache.has(r.text)) {
        const { readableEquation } = await import("./word-math");
        cache.set(
          r.text,
          (await readableEquation(r.text)).replace(/^【公式线性表示】/, ""),
        );
      }
      value += cache.get(r.text);
    }
    return value;
  }
  const sheets: string[][][] = [];
  for (const matrix of model.tables) {
    const out: string[][] = [];
    for (const r of matrix) {
      const row: string[] = [];
      for (const cell of r) row.push(await content(cell));
      out.push(row);
    }
    sheets.push(out);
  }
  if (!sheets.length) {
    const rows = [["位置", "正文清单"]];
    for (const block of model.blocks)
      if ("part" in block) rows.push([block.part.label, await content(block)]);
    sheets.push(rows);
  }
  return sheets;
}
/** Validate after reparsing, not only by matching an offset. An unmatched
 * Markdown fence or table delimiter could otherwise hide untouched content. */
export function checkPointEdit(
  before: ReportModel,
  after: ReportModel,
  ids: readonly string[],
) {
  const changed = new Set(ids);
  if (
    before.parts.length !== after.parts.length ||
    before.parts.some((a, i) => {
      const b = after.parts[i];
      return (
        a.kind !== b.kind ||
        a.image !== b.image ||
        a.address !== b.address ||
        a.sheet !== b.sheet ||
        (!changed.has(a.id) && b.original !== a.original)
      );
    })
  ) {
    throw new Error(
      "这处修改会改变其他段落、公式或表格结构。已保留原稿，请只改选中的内容。",
    );
  }
}
