import { fontFamily } from "./document-typeface";

export type CodeBlock = { language: string; code: string; meta: string };
export function codeBlocks(markdown: string): CodeBlock[] {
  const result: CodeBlock[] = [];
  let active: {
    fence: string;
    language: string;
    meta: string;
    lines: string[];
  } | null = null;
  for (const line of markdown.replace(/\r\n?/g, "\n").split("\n")) {
    if (!active) {
      const match = /^ {0,3}(`{3,}|~{3,})([^\s`~]*)(.*)$/.exec(line);
      if (match)
        active = {
          fence: match[1],
          language: match[2].toLowerCase(),
          meta: match[3].trim(),
          lines: [],
        };
    } else if (
      new RegExp(
        `^ {0,3}${active.fence[0]}{${active.fence.length},}\\s*$`,
      ).test(line)
    ) {
      result.push({
        language: active.language,
        meta: active.meta,
        code: active.lines.join("\n"),
      });
      active = null;
    } else active.lines.push(line);
  }
  return result;
}
export const hasTables = (markdown: string) =>
  /^\s*\|?.+\|.+\n\s*\|?\s*:?-{3,}/m.test(markdown) ||
  codeBlocks(markdown).some((b) => b.language === "csv");
export async function saveFile(blob: Blob, name: string) {
  const fileSaver = await import("file-saver");
  // FileSaver's UMD package is exposed differently by native ESM and Webpack.
  const save =
    fileSaver.saveAs || (fileSaver.default as any)?.saveAs || fileSaver.default;
  const filename = name.replace(/[\\/:*?"<>|\x00-\x1f]/g, "_").slice(0, 150);
  if (typeof save === "function") save(blob, filename);
  else {
    const url = URL.createObjectURL(blob),
      link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
}
export async function markdownTree(
  markdown: string,
  math = false,
): Promise<any> {
  // Sequential linking also works with Jest's VM modules sharing micromark deps.
  const { unified } = await import("unified");
  const { default: parse } = await import("remark-parse");
  const { default: gfm } = await import("remark-gfm");
  const processor = unified().use(parse).use(gfm);
  if (math) processor.use((await import("remark-math")).default);
  return processor.parse(markdown);
}
function plain(node: any): string {
  return node.value ?? (node.children ?? []).map(plain).join("");
}
type CompactWordLayout = {
  width: number;
  height: number;
  margin: number;
  columns: number;
  columnGap: number;
  fontSize: number;
  line: number;
};
export type WordPicture = {
  data: Uint8Array;
  type: "png" | "jpg";
  width: number;
  height: number;
};
type PictureResolver = (reference: string) => Promise<WordPicture>;
export async function wordBody(
  markdown: string,
  compact?: CompactWordLayout,
  preserveSource = false,
  resolvePicture?: PictureResolver,
  spacing?: "normal" | "compact" | "relaxed",
) {
  if (typeof window === "undefined") throw new Error("请在浏览器中导出 Word。");
  const d = await import("docx");
  const {
    latexToOmml,
    readableEquation,
    normalizeMathDelimiters,
    revisionWordNodes,
  } = await import("./word-math");
  const parsed = normalizeMathDelimiters(markdown, preserveSource);
  const tree = await markdownTree(parsed, true);
  // remark-math represents a one-line double-dollar display as inlineMath.
  for (const node of tree.children) {
    const only = node.children?.[0];
    if (
      node.type === "paragraph" &&
      node.children.length === 1 &&
      only.type === "inlineMath" &&
      parsed.startsWith("$$", only.position.start.offset)
    ) {
      Object.assign(node, { type: "math", value: only.value, children: [] });
    }
  }
  if (preserveSource) tree.children = revisionWordNodes(markdown, tree);
  const equations = new Map<any, { xml: string | null; fallback: string }>();
  const pictures = new Map<string, WordPicture>();
  async function convert(node: any): Promise<void> {
    if (node.type === "image" && resolvePicture && !pictures.has(node.url))
      pictures.set(node.url, await resolvePicture(node.url));
    if (preserveSource && node.type === "text" && node.value.includes("\u0001"))
      node.value = node.value.replaceAll("\u0001", "$");
    if (node.type === "math" || node.type === "inlineMath") {
      const xml = await latexToOmml(node.value, node.type === "math");
      equations.set(node, {
        xml,
        fallback: xml ? "" : await readableEquation(node.value),
      });
    }
    for (const child of node.children || []) await convert(child);
  }
  await convert(tree);
  function runs(
    node: any,
    format: {
      bold?: boolean;
      italics?: boolean;
      color?: string;
      size?: number;
    } = {},
    availableWidth = 640,
  ): import("docx").ParagraphChild[] {
    const image = node.type === "image" && pictures.get(node.url);
    if (image) {
      // A4 with 20 mm margins has 642 CSS pixels of text width at 96 dpi.
      // Leave vertical space for a caption, including for portrait screenshots.
      const ratio = Math.min(
        1,
        availableWidth / image.width,
        860 / image.height,
      );
      return [
        new d.ImageRun({
          type: image.type,
          data: image.data,
          transformation: {
            width: Math.max(1, Math.round(image.width * ratio)),
            height: Math.max(1, Math.round(image.height * ratio)),
          },
          altText: {
            name: node.url.slice("upload://".length),
            title: node.alt || "",
            description: node.alt || "",
          },
        }),
      ];
    }
    if (equations.has(node)) {
      const { xml, fallback } = equations.get(node)!;
      // Imported XML is serializable here; docx's child union omits the generic component.
      return [
        xml
          ? (d.ImportedXmlComponent.fromXmlString(
              xml,
            ) as unknown as import("docx").ParagraphChild)
          : new d.TextRun({ text: fallback, ...format }),
      ];
    }
    if (node.type === "break") return [new d.TextRun({ break: 1 })];
    if (preserveSource && node.type === "text" && node.value.includes("\t"))
      return [
        new d.TextRun({
          children: (node.value as string)
            .split("\t")
            .flatMap((text, index) => (index ? [new d.Tab(), text] : [text])),
          ...format,
        }),
      ];
    if (node.value !== undefined)
      return [
        new d.TextRun({
          text: node.value,
          ...format,
          ...(node.type === "inlineCode"
            ? {
                font: {
                  ascii: "Consolas",
                  hAnsi: "Consolas",
                  eastAsia: fontFamily,
                },
                shading: { fill: "EFF3F5" },
              }
            : {}),
        }),
      ];
    const next = {
      ...format,
      ...(node.type === "strong" ? { bold: true } : {}),
      ...(node.type === "emphasis" ? { italics: true } : {}),
    };
    return (node.children ?? []).flatMap((child: any) =>
      runs(child, next, availableWidth),
    );
  }
  const border = { style: d.BorderStyle.SINGLE, size: 4, color: "CBD5DF" };
  function blocks(
    nodes: any[],
    level = 0,
  ): Array<InstanceType<typeof d.Paragraph> | InstanceType<typeof d.Table>> {
    return nodes.flatMap((node): any[] => {
      const figure =
        node.type === "paragraph" &&
        node.children.length === 1 &&
        node.children[0];
      if (figure?.type === "image" && pictures.has(figure.url)) {
        const caption = (figure.alt || "").trim();
        return [
          new d.Paragraph({
            children: runs(figure),
            alignment: d.AlignmentType.CENTER,
            keepNext: !!caption,
          }),
          ...(caption
            ? [
                new d.Paragraph({
                  text: caption,
                  alignment: d.AlignmentType.CENTER,
                  spacing: { after: 180 },
                }),
              ]
            : []),
        ];
      }
      if (node.type === "table")
        return [
          new d.Table({
            width: { size: 100, type: d.WidthType.PERCENTAGE },
            rows: node.children.map(
              (row: any, index: number) =>
                new d.TableRow({
                  tableHeader: index === 0,
                  children: row.children.map(
                    (cell: any) =>
                      new d.TableCell({
                        margins: {
                          top: compact ? 30 : 100,
                          bottom: compact ? 30 : 100,
                          left: compact ? 50 : 130,
                          right: compact ? 50 : 130,
                        },
                        borders: {
                          top: border,
                          bottom: border,
                          left: border,
                          right: border,
                        },
                        shading: index === 0 ? { fill: "E8F2EF" } : undefined,
                        children: [
                          new d.Paragraph({
                            children: runs(
                              cell,
                              { bold: index === 0 },
                              Math.max(
                                1,
                                Math.floor(640 / row.children.length) - 18,
                              ),
                            ),
                            spacing: { after: 80 },
                          }),
                        ],
                      }),
                  ),
                }),
            ),
          }),
        ];
      if (node.type === "list")
        return node.children.flatMap((item: any) =>
          item.children.flatMap((child: any, index: number) =>
            child.type === "list"
              ? blocks([child], Math.min(level + 1, 8))
              : [
                  new d.Paragraph({
                    children: runs(child),
                    ...(index === 0
                      ? node.ordered
                        ? {
                            numbering: { reference: "campus-numbering", level },
                          }
                        : { bullet: { level } }
                      : {}),
                    spacing: { after: compact ? 30 : 100 },
                  }),
                ],
          ),
        );
      if (node.type === "code")
        return node.value.split("\n").map(
          (text: string) =>
            new d.Paragraph({
              children: [
                new d.TextRun({
                  text: text || " ",
                  font: {
                    ascii: "Consolas",
                    hAnsi: "Consolas",
                    eastAsia: fontFamily,
                  },
                  size: compact ? 15 : 19,
                }),
              ],
              shading: { fill: "F1F4F7" },
              spacing: { before: 0, after: 0, line: compact ? 220 : 270 },
              indent: { left: 150, right: 150 },
            }),
        );
      if (node.type === "blockquote")
        return [
          new d.Paragraph({
            children: runs(node),
            border: {
              left: { ...border, size: 14, color: "28736A", space: 8 },
            },
            indent: { left: 280 },
            spacing: { after: 180 },
          }),
        ];
      if (node.type === "thematicBreak")
        return [new d.Paragraph({ border: { bottom: border }, text: "" })];
      return [
        new d.Paragraph({
          children: runs(
            node,
            compact && node.type === "heading"
              ? {
                  bold: true,
                  color: "000000",
                  size: node.depth === 1 ? 23 : 19,
                }
              : {},
          ),
          ...(node.type === "heading"
            ? {
                heading: [
                  d.HeadingLevel.HEADING_1,
                  d.HeadingLevel.HEADING_2,
                  d.HeadingLevel.HEADING_3,
                ][Math.min(node.depth, 3) - 1],
              }
            : {}),
          ...(node.type === "math"
            ? { alignment: d.AlignmentType.CENTER }
            : {}),
          spacing: {
            after: compact
              ? 45
              : preserveSource
              ? 0
              : spacing === "compact"
              ? 85
              : spacing === "relaxed"
              ? 220
              : 160,
            line: compact
              ? compact.line
              : spacing === "compact"
              ? 284
              : spacing === "relaxed"
              ? 400
              : 330,
          },
          ...((compact || resolvePicture) && node.type === "heading"
            ? { keepNext: true }
            : {}),
        }),
      ];
    });
  }
  return blocks(tree.children);
}
export async function wordBlob(
  markdown: string,
  title = "NextChat 学习笔记",
  compact?: CompactWordLayout,
  resolvePicture?: PictureResolver,
  layout?: { spacing: "normal" | "compact" | "relaxed"; breaks: number[] },
) {
  const d = await import("docx");
  const children: Awaited<ReturnType<typeof wordBody>> = [];
  let start = 0;
  for (const end of [...(layout?.breaks ?? []), markdown.length]) {
    const segment = markdown.slice(start, end);
    if (segment.trim()) {
      if (children.length)
        children.push(
          new d.Paragraph({
            children: [new d.PageBreak()],
            spacing: { before: 0, after: 0, line: 1 },
          }),
        );
      children.push(
        ...(await wordBody(
          segment,
          compact,
          false,
          resolvePicture,
          layout?.spacing,
        )),
      );
    }
    start = end;
  }
  const han = markdown.match(/\p{Script=Han}+/gu);
  const { documentTypeface } = await import("./document-typeface");
  const font = han ? await documentTypeface(han) : undefined;
  return d.Packer.toBlob(
    new d.Document({
      creator: "NextChat",
      title,
      fonts: font
        ? [
            {
              name: fontFamily,
              data: font.bytes as Buffer,
              characterSet: d.CharacterSet.GB_2312,
            },
          ]
        : [],
      styles: {
        default: {
          document: {
            run: {
              font: {
                ascii: "Calibri",
                hAnsi: "Calibri",
                eastAsia: font ? fontFamily : "等线",
              },
              size: compact ? compact.fontSize : 22,
            },
            paragraph: { spacing: { line: compact ? compact.line : 330 } },
          },
        },
      },
      numbering: {
        config: [
          {
            reference: "campus-numbering",
            levels: Array.from({ length: 9 }, (_, level) => ({
              level,
              format: d.LevelFormat.DECIMAL,
              text: `%${level + 1}.`,
              alignment: d.AlignmentType.START,
              style: {
                paragraph: {
                  indent: {
                    left: (compact ? 240 : 720) * (level + 1),
                    hanging: compact ? 180 : 260,
                  },
                },
              },
            })),
          },
        ],
      },
      sections: [
        {
          properties: {
            page: {
              margin: compact
                ? {
                    top: compact.margin,
                    right: compact.margin,
                    bottom: compact.margin,
                    left: compact.margin,
                  }
                : { top: 1134, right: 1134, bottom: 1134, left: 1134 },
              ...(compact
                ? { size: { width: compact.width, height: compact.height } }
                : resolvePicture
                ? { size: { width: 11906, height: 16838 } }
                : {}),
            },
            ...(compact
              ? {
                  column: {
                    count: compact.columns,
                    space: compact.columnGap,
                    equalWidth: true,
                  },
                }
              : {}),
          },
          children,
        },
      ],
    }),
  );
}
export { spreadsheetText } from "./spreadsheet-attachment";
export async function excelBlob(markdown: string) {
  const XLSX = await import("xlsx");
  const tree = await markdownTree(markdown);
  const matrices: string[][][] = [];
  const walk = (node: any) => {
    if (node.type === "table")
      matrices.push(node.children.map((row: any) => row.children.map(plain)));
    else (node.children ?? []).forEach(walk);
  };
  walk(tree);
  for (const code of codeBlocks(markdown).filter(
    (block) => block.language === "csv",
  )) {
    const parsed = XLSX.read(code.code, {
      type: "string",
      raw: true,
      cellFormula: false,
    });
    matrices.push(
      XLSX.utils.sheet_to_json(parsed.Sheets[parsed.SheetNames[0]], {
        header: 1,
        defval: "",
        blankrows: false,
      }),
    );
  }
  if (!matrices.length)
    throw new Error("这条回复中没有可导出的表格或 CSV 代码块。");
  return excelTablesBlob(matrices);
}

export async function excelTablesBlob(
  matrices: string[][][],
  statistics = false,
) {
  const { sheetScalar, numericColumns } = await import("./sheet-values");
  if (!matrices.length) throw new Error("没有可导出的表格。");
  const XLSX = await import("xlsx");
  const book = XLSX.utils.book_new();
  matrices.forEach((rows, index) => {
    if (rows.some((r) => r.some((cell) => String(cell).length > 32767)))
      throw new Error(
        "单个单元格超过 Excel 的 32,767 字符限制，请拆分后导出。",
      );
    const sheet = XLSX.utils.aoa_to_sheet(
      rows.map((row, i) =>
        row.map((cell, col) =>
          i ? sheetScalar(String(cell), rows[0][col]) : String(cell),
        ),
      ),
    );
    sheet["!cols"] = Array.from(
      { length: rows.reduce((n, row) => Math.max(n, row.length), 1) },
      (_, col) => ({
        wch: Math.min(
          55,
          Math.max(
            14,
            rows.reduce(
              (w, row) => Math.max(w, String(row[col] ?? "").length * 1.3 + 3),
              0,
            ),
          ),
        ),
      }),
    );
    sheet["!rows"] = [{ hpt: 28 }];
    if (sheet["!ref"]) sheet["!autofilter"] = { ref: sheet["!ref"] };
    XLSX.utils.book_append_sheet(book, sheet, `表格${index + 1}`);
  });
  if (statistics) {
    const stats: any[][] = [
      ["工作表", "指标", "有效数", "平均值", "最小值", "最大值"],
    ];
    matrices.forEach((rows, i) => {
      for (const { header, col, values } of numericColumns(rows)) {
        const name = "表格" + (i + 1),
          letter = XLSX.utils.encode_col(col);
        const range = "'" + name + "'!" + letter + "2:" + letter + rows.length;
        const valuesFor = [
          values.length,
          values.reduce((a, b) => a + b / values.length, 0),
          values.reduce((a, b) => Math.min(a, b)),
          values.reduce((a, b) => Math.max(a, b)),
        ];
        stats.push([
          name,
          header || letter,
          ...["COUNT", "AVERAGE", "MIN", "MAX"].map((fn, j) => ({
            t: "n",
            v: valuesFor[j],
            f: fn + "(" + range + ")",
            z: j ? "0.00##" : "0",
          })),
        ]);
      }
    });
    if (stats.length > 1) {
      const summary = XLSX.utils.aoa_to_sheet(stats);
      summary["!cols"] = [14, 32, 13, 16, 16, 16].map((wch) => ({ wch }));
      XLSX.utils.book_append_sheet(book, summary, "统计汇总");
    }
  }
  // CE writes data/widths; add portable OOXML header styling and frozen header rows.
  const { default: JSZip } = await import("jszip");
  const zip = await JSZip.loadAsync(
    XLSX.write(book, { type: "array", bookType: "xlsx" }),
  );
  const styles = await zip.file("xl/styles.xml")!.async("string");
  const fontIndex = Number(/<fonts count="(\d+)"/.exec(styles)?.[1] || 1);
  const fillIndex = Number(/<fills count="(\d+)"/.exec(styles)?.[1] || 2);
  const styleIndex = Number(/<cellXfs count="(\d+)"/.exec(styles)?.[1] || 1);
  zip.file(
    "xl/styles.xml",
    styles
      .replace(/<fonts count="\d+"/, `<fonts count="${fontIndex + 1}"`)
      .replace(
        "</fonts>",
        '<font><b/><sz val="11"/><color rgb="FF234B46"/><name val="Calibri"/></font></fonts>',
      )
      .replace(/<fills count="\d+"/, `<fills count="${fillIndex + 1}"`)
      .replace(
        "</fills>",
        '<fill><patternFill patternType="solid"><fgColor rgb="FFE8F2EF"/><bgColor indexed="64"/></patternFill></fill></fills>',
      )
      .replace(/<cellXfs count="\d+"/, `<cellXfs count="${styleIndex + 1}"`)
      .replace(
        "</cellXfs>",
        `<xf numFmtId="0" fontId="${fontIndex}" fillId="${fillIndex}" borderId="0" xfId="0" applyFont="1" applyFill="1"><alignment vertical="center" wrapText="1"/></xf></cellXfs>`,
      ),
  );
  for (const entry of Object.values(zip.files).filter((file) =>
    /^xl\/worksheets\/sheet\d+\.xml$/.test(file.name),
  )) {
    let xml = await entry.async("string");
    xml = xml.replace(
      /(<row\b[^>]*r="1"[^>]*>)([\s\S]*?)(<\/row>)/,
      (_, a, body, c) =>
        a +
        body.replace(
          /<c\b([^>]*)>/g,
          (_m: string, attrs: string) =>
            `<c${attrs.replace(/\s+s="[^"]*"/, "")} s="${styleIndex}">`,
        ) +
        c,
    );
    xml = xml.replace(
      /(<sheetView\b[^>]*)(\/)>/,
      '$1><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView>',
    );
    zip.file(entry.name, xml);
  }
  return zip.generateAsync({
    type: "blob",
    mimeType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    compression: "DEFLATE",
  });
}
export function archiveNames(blocks: CodeBlock[]) {
  const extensions: Record<string, string> = {
    javascript: "js",
    typescript: "ts",
    python: "py",
    bash: "sh",
    shell: "sh",
    csharp: "cs",
    cpp: "cpp",
    yaml: "yml",
    plaintext: "txt",
  };
  const seen = new Set<string>();
  return blocks.map((block, index) => {
    const provided =
      /(?:^|\s)(?:file(?:name)?=)?["']?([\w./-]+\.[a-zA-Z0-9]+)["']?/.exec(
        block.meta,
      )?.[1];
    const safe =
      provided &&
      !provided.split(/[\\/]/).some((part) => part === "..") &&
      !provided.startsWith("/")
        ? provided
        : `block-${index + 1}.${
            extensions[block.language] ||
            (/^[a-z0-9]{1,10}$/.test(block.language) ? block.language : "txt")
          }`;
    let name = `code/${safe}`;
    if (seen.has(name)) name = `code/${index + 1}-${safe.replaceAll("/", "-")}`;
    seen.add(name);
    return name;
  });
}
export async function codeZipBlob(markdown: string) {
  const { default: JSZip } = await import("jszip");
  const blocks = codeBlocks(markdown),
    names = archiveNames(blocks);
  if (blocks.length < 2) throw new Error("需要至少两个完整代码块才能打包。");
  const zip = new JSZip();
  blocks.forEach((block, index) => zip.file(names[index], block.code));
  zip.file(
    "README.md",
    `# NextChat 代码导出\n\n${names
      .map((name) => `- ${name}`)
      .join("\n")}\n\n代码来自对话，运行前请自行审查依赖和内容。\n`,
  );
  return zip.generateAsync({ type: "blob", compression: "DEFLATE" });
}
