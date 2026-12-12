import { jest } from "@jest/globals";
import {
  guardChatRequest,
  startSessionRequest,
  subscribeRequestCount,
  todayRequests,
} from "../app/utils/request-usage";
import {
  attachmentPreview,
  attachmentReferencesOnly,
  savedAttachmentIssue,
} from "../app/utils/attachment-policy";
import { compactionPlan } from "../app/utils/context-compaction";
import type { ChatMessage } from "../app/store/chat";
import { messageWithAttachments } from "../app/utils/attachments";

beforeEach(() => localStorage.clear());
afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

test("attachment previews retain code fences, Unicode, import notes and duplicate names", () => {
  const source = "示例🌿\n```ts\nconst n = 1;\n```";
  const message = messageWithAttachments("按讲义解释", [
    { id: "a", name: "讲义[上].txt", text: source, notice: "已选第 1 页" },
    { id: "b", name: "讲义[上].txt", text: "第二份" },
  ]);
  const result = attachmentPreview(message);
  expect(result?.question).toBe("按讲义解释");
  expect(result?.files).toHaveLength(2);
  expect(result?.files[0]).toMatchObject({
    name: "讲义[上].txt",
    notice: "已选第 1 页",
    characters: Array.from(source).length,
    source: expect.stringContaining(source),
  });
  expect(result?.files[1].source).toContain("第二份");
  expect(attachmentPreview(message.replace(/\n/g, "\r\n"))?.files).toHaveLength(
    2,
  );
  expect(attachmentPreview(message + "\n我的补充说明")).toBeUndefined();
  expect(attachmentPreview(message.slice(0, -1))).toBeUndefined();
});

test("title excerpts and over-budget AI summaries keep filenames without redispatching old document bodies", () => {
  const makeUser = (id: string, text: string): ChatMessage => ({
    id,
    date: "",
    role: "user",
    content: text,
  });
  const body = "原件内文".repeat(4500);
  const first = messageWithAttachments("第一份作业", [
    { id: "1", name: "甲.pdf", text: body },
  ]);
  const second = messageWithAttachments("第二份作业", [
    { id: "2", name: "乙.pdf", text: body },
  ]);
  expect(attachmentReferencesOnly(first)).toContain("甲.pdf");
  expect(attachmentReferencesOnly(first)).not.toContain("原件内文");
  const messages = [first, second, "甲问", "乙问", "丙问"].map((text, i) =>
    makeUser(String(i), text),
  );
  const plan = compactionPlan({ messages, memoryPrompt: "" });
  expect(plan.text).toContain("第一份作业");
  expect(plan.text).toContain("乙.pdf");
  expect(plan.text).not.toContain("原件内文");
  expect(messages[0].content).toContain(body);
});

test("two clicks during preparation or streaming dispatch only one request", async () => {
  let finish!: () => void;
  const dispatch = jest.fn();
  const send = guardChatRequest(
    () => "double-click",
    async (ticket) => {
      await Promise.resolve();
      ticket.sent();
      dispatch();
      finish = ticket.release;
    },
  );
  const first = send();
  await expect(send()).rejects.toThrow("正在处理");
  await first;
  await expect(send()).rejects.toThrow("正在处理");
  expect(dispatch).toHaveBeenCalledTimes(1);
  finish();
  await send();
  expect(dispatch).toHaveBeenCalledTimes(2);
  finish();
});

test("local validation errors release the session without counting a model request", async () => {
  const reject = guardChatRequest(
    () => "invalid",
    async () => {
      throw new Error("无效附件");
    },
  );
  await expect(reject()).rejects.toThrow("无效附件");
  await expect(reject()).rejects.toThrow("无效附件");
  expect(todayRequests("locked")).toBe(0);
});

test("cancel, stale callbacks, independent sessions and identities keep the right totals", () => {
  const first = startSessionRequest("a", "one");
  first.sent();
  first.sent();
  first.release();
  const retry = startSessionRequest("a", "one");
  first.release();
  expect(() => startSessionRequest("a", "one")).toThrow();
  const other = startSessionRequest("b", "one"),
    parallel = startSessionRequest("a", "two");
  retry.sent();
  parallel.sent();
  other.sent();
  expect(todayRequests("a")).toBe(3);
  expect(todayRequests("b")).toBe(1);
  [retry, other, parallel].forEach((ticket) => ticket.release());
});

test("counts roll over at local midnight and notify a meter kept open overnight", () => {
  jest.useFakeTimers().setSystemTime(new Date(2026, 3, 24, 23, 59, 59));
  const notify = jest.fn(),
    unsubscribe = subscribeRequestCount(notify);
  const request = startSessionRequest("daily", "one");
  request.sent();
  request.release();
  expect(todayRequests("daily")).toBe(1);
  jest.advanceTimersByTime(1100);
  expect(todayRequests("daily")).toBe(0);
  expect(notify).toHaveBeenCalledTimes(2);
  unsubscribe();
});

test("unavailable browser storage leaves chat and the page's own counter usable", () => {
  jest.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error("storage blocked");
  });
  const ticket = startSessionRequest("private", "one");
  expect(() => ticket.sent()).not.toThrow();
  expect(todayRequests("private")).toBe(1);
  ticket.release();
});

test("resending an old attachment applies the same total size and PDF page guards", () => {
  const serialized = (text: string) =>
    messageWithAttachments("请解释", [{ id: "a", name: "原件", text }]);
  expect(savedAttachmentIssue(serialized("文".repeat(30000)))).toBeUndefined();
  expect(savedAttachmentIssue(serialized("文".repeat(30001)))).toContain(
    "30,001",
  );
  expect(
    savedAttachmentIssue(
      serialized(
        Array.from(
          { length: 26 },
          (_, i) => "[第 " + (i + 1) + " 页]\n正文",
        ).join("\n\n"),
      ),
    ),
  ).toContain("26");
  expect(savedAttachmentIssue("这只是普通问题")).toBeUndefined();
});
