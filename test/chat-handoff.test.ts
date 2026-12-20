/** @jest-environment node */
import {
  decodeHandoff,
  encodeHandoff,
  handoffUrl,
  openDeviceData,
  sealDeviceData,
  verifyEnvelope,
} from "../app/utils/chat-handoff";
import {
  readTranscript,
  transcriptFor,
  transferPlan,
  type Transcript,
} from "../app/utils/chat-transcript";
import type { ChatSession } from "../app/store/chat";
import {
  detectTransferFile,
  handoffInput,
  transferFileKind,
} from "../app/utils/handoff-entry";
import { hideCredentials } from "../app/utils/local-privacy";
const identity = { owner: "student-A", code: "only-in-tests" };
const turns: Transcript["messages"] = [
  { id: "q1", role: "user", date: "2026-12-21", content: "复习什么？" },
  {
    id: "a1",
    role: "assistant",
    date: "2026-12-21",
    content: "声学 · λ = c/f 🎧",
  },
];
const chat: Transcript = {
  id: "discussion",
  topic: "建筑声学",
  lastUpdate: 1000,
  messages: turns,
};
const asSession = (t: Transcript = chat) => t as ChatSession;
const longer = {
  ...chat,
  messages: [...turns, { ...turns[0], id: "q2", content: "再举个例子" }],
};
const other = { ...chat, messages: [{ ...turns[0], content: "另一条路径" }] };
let envelope: string;
beforeAll(async () => {
  envelope = await encodeHandoff(chat, identity);
});
test("an entire conversation survives a QR handoff with no password or plaintext in its URL", async () => {
  const link = handoffUrl("https://school.test/?old=value#/chat", envelope);
  expect(link.startsWith("https://school.test/#/continue=")).toBe(true);
  expect(link).not.toContain("only-in-tests");
  expect(link).not.toContain("student-A");
  expect(link).not.toContain("声学");
  expect(await decodeHandoff(link.split("=")[1], identity)).toEqual(chat);
  expect(await encodeHandoff(chat, identity)).not.toBe(envelope);
});
test("pasted transfers go to a local preview and mixed prompts hide the envelope", () => {
  const link = handoffUrl("https://school.test", envelope);
  for (const paste of [link, link.slice(link.indexOf("#")), envelope]) {
    expect(handoffInput("  " + paste + "\n")).toBe(envelope);
    expect(handoffInput("请分析 " + paste)).toBeUndefined();
    expect(hideCredentials("请分析 " + paste)).not.toContain(envelope);
    expect(hideCredentials(paste)).toContain("续聊密文已隐藏");
  }
  expect(handoffInput("https://school.test/#/chat")).toBeUndefined();
  expect(handoffInput("https://school.test/#/continue=")).toBe("invalid");
  expect(handoffInput("C1T.2.3")).toBeUndefined();
  expect(hideCredentials("化学 C1T 和 C1Z")).toBe("化学 C1T 和 C1Z");
});
test("distinguishes browser-renamed handoffs, backups and ordinary coursework", () => {
  for (const name of [
    "复习.campus-chat.txt",
    "a.CAMPUS-CHAT (13).TXT",
    "b (2).campus-chat.txt",
  ])
    expect(transferFileKind(name)).toBe("chat");
  expect(transferFileKind("备份.campus-vault")).toBe("vault");
  for (const name of [
    "资料.txt",
    "文档.campus-chat.txt.pdf",
    "campus-chat.txt.old",
  ])
    expect(transferFileKind(name)).toBeUndefined();
});
test("different identities, edited bytes and different purposes never import the packet", async () => {
  await expect(
    decodeHandoff(envelope, { ...identity, owner: "student-B" }),
  ).rejects.toThrow(/解密/);
  await expect(
    decodeHandoff(envelope, { ...identity, code: "wrong" }),
  ).rejects.toThrow(/解密/);
  await expect(
    decodeHandoff(envelope.slice(0, -12) + "0123456789AB", identity),
  ).rejects.toThrow(/解密/);
  await expect(openDeviceData(envelope, identity, "sync")).rejects.toThrow(
    /解密/,
  );
  await expect(
    encodeHandoff(chat, { owner: "locked", code: "" }),
  ).rejects.toThrow();
  await expect(
    encodeHandoff(chat, { owner: "public", code: "user" }),
  ).rejects.toThrow();
});
test("recognizes renamed encrypted files and keeps ordinary class notes available", async () => {
  const backup = JSON.stringify({
    format: "campus-vault",
    version: 1,
    kdf: "PBKDF2-SHA256",
    data: "abc".repeat(50),
  });
  expect(await detectTransferFile(new File([envelope], "传输助手.txt"))).toBe(
    "chat",
  );
  expect(
    await detectTransferFile(new File(["\ufeff" + envelope], "下载文件")),
  ).toBe("chat");
  expect(await detectTransferFile(new File([backup], "重新命名.json"))).toBe(
    "vault",
  );
  expect(hideCredentials(backup)).not.toContain("abc");
  expect(
    await detectTransferFile(new File(["例题".repeat(130)], "小测.txt")),
  ).toBeUndefined();
});
test("a damaged legacy copy does not crash the preview or replace the original", () => {
  const local = { ...asSession(), lastUpdate: NaN };
  expect(transferPlan([local], chat)).toEqual({ kind: "copy" });
  expect(Number.isNaN(local.lastUpdate)).toBe(true);
});
test("oversize and damaged input fail before opening history", async () => {
  expect(verifyEnvelope("C1Z.unknown.bad.file")).toBe(false);
  await expect(decodeHandoff("a".repeat(6100000), identity)).rejects.toThrow(
    /不完整/,
  );
  await expect(
    sealDeviceData("例".repeat(1500000), identity, "handoff"),
  ).rejects.toThrow(/过/);
  expect(handoffUrl("https://test.invalid", envelope + "x".repeat(6100))).toBe(
    "",
  );
  await expect(
    decodeHandoff(
      await sealDeviceData(
        { version: 1, chat: { ...chat, messages: [] } },
        identity,
        "handoff",
      ),
      identity,
    ),
  ).rejects.toThrow();
});
test("whitelists completed text, strips hidden reasoning, uploads, secrets, tool metadata and non-chat roles", () => {
  const source = asSession();
  const content =
    "正文\n\n[附件：secret.docx]\n[导入说明：提示]\n" +
    "\x60\x60\x60text\n机密内容\n\x60\x60\x60";
  const safe = transcriptFor({
    ...source,
    clearContextIndex: 2,
    messages: [
      {
        ...turns[0],
        content: [
          { type: "text", text: content },
          {
            type: "image_url",
            image_url: { url: "data:image/jpeg;base64,AAAA" },
          },
        ],
      },
      { ...turns[0], id: "internal", role: "system", content: "隐藏设定" },
      {
        ...turns[1],
        content: "<think>内部思考</think>结果 sk-" + "b".repeat(40),
        tools: [{ id: "tool" }],
      },
      { ...turns[0], id: "partial", streaming: true, content: "半句" },
      { ...turns[1], id: "failed", isError: true, content: "失败" },
    ],
  });
  expect(safe?.messages).toHaveLength(2);
  expect(safe?.clearContextIndex).toBe(1);
  expect(JSON.stringify(safe)).not.toMatch(
    /secret|机密|base64|思考|设定|tool|半句|失败|bbbb/,
  );
  expect(safe?.messages[0].content).toContain("正文");
  expect(safe?.messages[1].content).toContain("结果");
});
test("invalid IDs, duplicated messages, unsafe roles and arbitrary settings cannot enter a local session", () => {
  for (const value of [
    { ...chat, id: "__proto__" },
    { ...chat, clearContextIndex: 3 },
    { ...chat, messages: [turns[0], turns[0]] },
    { ...chat, messages: [{ ...turns[0], role: "system" }] },
    { ...chat, messages: [{ ...turns[0], content: {} }] },
  ])
    expect(() => readTranscript(value)).toThrow();
  expect(
    readTranscript({
      ...chat,
      apiKey: "key",
      mask: {},
      messages: turns.map((m) => ({ ...m, tools: [], isError: true })),
    }),
  ).toEqual(chat);
});
test("round trip is idempotent and append-only for matching sessions, forks conflicting edits", () => {
  expect(transferPlan([], chat).kind).toBe("create");
  expect(transferPlan([asSession()], chat).kind).toBe("open");
  expect(transferPlan([asSession(longer)], chat).kind).toBe("open");
  expect(transferPlan([asSession()], longer)).toEqual({
    kind: "append",
    id: "discussion",
    start: 2,
  });
  expect(transferPlan([asSession()], other).kind).toBe("copy");
  expect(
    transferPlan(
      [asSession(), { ...asSession(other), id: "copy", handoffOf: chat.id }],
      other,
    ),
  ).toEqual({ kind: "open", id: "copy" });
  expect(
    transferPlan(
      [
        {
          ...asSession(),
          messages: turns.map((m) => ({ ...m, streaming: true })),
        },
      ],
      longer,
    ).kind,
  ).toBe("copy");
});
