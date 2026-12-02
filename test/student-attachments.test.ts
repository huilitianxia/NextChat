/** @jest-environment node */
import * as XLSX from "xlsx";
import {
  attachmentLanguage,
  messageWithAttachments,
  readDocumentAttachment,
  attachmentKind,
} from "../app/utils/attachments";
import {
  attachmentCharacterCount,
  savedAttachmentUsage,
  attachmentReferencesOnly,
} from "../app/utils/attachment-policy";
import { fitChatHistory } from "../app/utils/chat-payload";

const options = {
  supportsVision: false,
  maxImages: 0,
  maxPages: 25,
  maxCharacters: 30_000,
  maxRevisionCharacters: 50_000,
};

test("Excel room is shared between sheets, preserving complete headers and complete, numbered rows", async () => {
  const book = XLSX.utils.book_new();
  for (const name of ["电压", "荷载"]) {
    const sheet = XLSX.utils.aoa_to_sheet([
      ["工况标识", "读数", "单位"],
      ...Array.from({ length: 1800 }, (_, i) => [
        name + "-" + (i + 1),
        String(i / 10),
        "单位结束",
      ]),
    ]);
    XLSX.utils.book_append_sheet(book, sheet, name);
  }
  const file = new File(
    [XLSX.write(book, { type: "array", bookType: "xlsx" })],
    "实验.xlsx",
  );
  const result = await readDocumentAttachment(file, options);
  expect(attachmentCharacterCount(result.text)).toBeLessThanOrEqual(30_000);
  expect(result.notice).toContain("已按预算截取");
  expect(result.text.match(/工况标识\t读数\t单位/g)).toHaveLength(2);
  for (const name of ["电压", "荷载"]) {
    expect(result.text).toContain("[工作表：" + name + "] · 1800 个有效数据行");
    expect(result.text).toContain("第 2 行\t" + name + "-1");
    expect(result.text).not.toContain(name + "-1800");
  }
  expect(
    result.text
      .split("\n")
      .filter((l) => /^第 \d+ 行\t/.test(l))
      .every((l) => l.endsWith("单位结束")),
  ).toBe(true);
});

test("CSV preserves quoted commas, multiline values, leading zeros, full original and complete headers", async () => {
  const csv =
    '样本编号,名称,说明\r\n0012,"甲,乙","第一行\n第二行"\r\n0240,丙,完成';
  const file = new File([csv], "试验.csv", {
    type: "application/vnd.ms-excel",
  });
  const imported = await readDocumentAttachment(file, options);
  expect(imported.revisionText).toBe(csv);
  expect(imported.text).toContain("样本编号\t名称\t说明");
  expect(imported.text).toContain("0012\t甲,乙\t第一行 第二行");
  expect(imported.text).toContain("0240\t丙\t完成");
  const preview = await readDocumentAttachment(file, {
    ...options,
    maxCharacters: 60,
  });
  expect(preview.notice).toContain("已按预算截取");
  expect(preview.text).toContain("样本编号\t名称\t说明");
  await expect(
    readDocumentAttachment(file, { ...options, maxCharacters: 3 }),
  ).rejects.toThrow(/完整表头/);
});

test.each([
  ["py", "python"],
  ["c", "c"],
  ["cpp", "cpp"],
  ["h", "c"],
  ["java", "java"],
  ["ts", "typescript"],
  ["tsx", "tsx"],
  ["js", "javascript"],
  ["go", "go"],
  ["rs", "rust"],
  ["sql", "sql"],
  ["sh", "bash"],
  ["json", "json"],
  ["yaml", "yaml"],
  ["yml", "yaml"],
  ["xml", "xml"],
  ["md", "markdown"],
  ["txt", "text"],
  ["log", "log"],
])(
  "uploads .%s as labelled source and budgets it across turns",
  async (ext, language) => {
    const name = "样例." + ext;
    const file = new File(
      ["示例 \u{20BB7}\r\n内部围栏 " + String.fromCharCode(96).repeat(4)],
      name,
      { type: "application/octet-stream" },
    );
    expect(attachmentKind(file)).toBe("text");
    const imported = await readDocumentAttachment(file, options);
    const format = attachmentLanguage(name);
    expect(format).toBe(language);
    const message = messageWithAttachments("分析", [
      { id: "1", name, text: imported.text },
    ]);
    expect(message).toContain(
      String.fromCharCode(96).repeat(5) + language + "\n",
    );
    expect(savedAttachmentUsage(message).characters).toBe(
      attachmentCharacterCount(imported.text),
    );
    expect(attachmentReferencesOnly(message)).not.toContain("内部围栏");
  },
);

test("legacy text and language-bearing code both count toward the same request ceiling", () => {
  const msg = (text: string, name: string) => ({
    role: "user" as const,
    content: messageWithAttachments("", [{ id: "a", name, text }]),
  });
  const old = msg("错".repeat(18_000), "旧记录.txt"),
    latest = msg("警".repeat(18_000), "调试.log");
  expect(
    fitChatHistory([old, { role: "assistant", content: "答" }, latest]),
  ).toEqual({ messages: [latest], removed: 1 });
});
test("binary bytes renamed with a source or CSV suffix remain rejected", async () => {
  for (const ext of ["py", "log", "csv"])
    await expect(
      readDocumentAttachment(new File(["MZ\0坏数据"], "假." + ext), options),
    ).rejects.toThrow("二进制");
});
