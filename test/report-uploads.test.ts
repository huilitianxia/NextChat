import type { MultimodalContent, RequestMessage } from "../app/client/api";
import {
  prepareReportUploads,
  reportUploadMap,
} from "../app/utils/report-uploads";
import { fitChatHistory } from "../app/utils/chat-payload";
import { validateStudyPayload } from "../app/utils/vault-merge";
import { jest } from "@jest/globals";

const png = "data:image/png;base64,AAAA";
const jpg = "data:image/jpeg;base64,BBBB";
const img = (url: string): MultimodalContent => ({
  type: "image_url",
  image_url: { url },
});
const user = (id: string, ...urls: string[]) => ({
  id,
  role: "user" as const,
  content: [{ type: "text" as const, text: "生成报告" }, ...urls.map(img)],
});
const bot = (id: string, reportUploadIds: number[]) => ({
  id,
  role: "assistant" as const,
  content: "报告",
  reportUploadIds,
});

test("labels final wire parts sequentially and keeps only numbers in local metadata", () => {
  const previous = user("old", png),
    draft = user("new", jpg, png);
  const plan = prepareReportUploads([previous], draft);
  const { messages } = fitChatHistory([
    plan.label(previous),
    plan.label(draft),
  ]);
  expect(messages[1].content).toEqual([
    draft.content[0],
    { type: "text", text: "[上传图片 upload://img_2]" },
    img(jpg),
    { type: "text", text: "[上传图片 upload://img_3]" },
    img(png),
  ]);
  expect(plan.visibleIds(messages)).toEqual([1, 2, 3]);
  expect(plan.record(draft).content).toBe(draft.content);
  expect(plan.record(previous)).toMatchObject({ uploadImageIds: [1] });
  expect(messages[1]).not.toHaveProperty("uploadImageIds");
});
test("removed history and later messages cannot resolve an unseen image for a reply", () => {
  const old = user("previous", png),
    next = user("new", jpg);
  const plan = prepareReportUploads([old], next);
  const sent = [plan.label(next)];
  const answer = bot("a", plan.visibleIds(sent));
  const later = { ...user("future", png), uploadImageIds: [3] };
  const saved = JSON.parse(
    JSON.stringify([plan.record(old), plan.record(next), answer, later]),
  );
  expect([...reportUploadMap(saved, answer.id)]).toEqual([
    ["upload://img_2", jpg],
  ]);
  expect(reportUploadMap(saved, "absent").size).toBe(0);
  expect(reportUploadMap([answer], answer.id).size).toBe(0);
});
test("retries preserve original numbers even when the retried user turn moves to the end", () => {
  const old = { ...user("old", jpg), uploadImageIds: [7] },
    later = bot("other-report", [7]),
    retry = user("retry", jpg);
  const plan = prepareReportUploads([old, later], retry, 12, [
    "old",
    "first-response",
  ]);
  const stored = [later, plan.record(retry)];
  expect([...reportUploadMap(stored, later.id)]).toEqual([
    ["upload://img_7", jpg],
  ]);
  const replacement = user("different", png);
  const next = prepareReportUploads(stored, replacement, plan.lastNumber, [
    "retry",
  ]);
  expect(next.record(replacement)).toMatchObject({ uploadImageIds: [13] });
  expect(
    reportUploadMap([later, next.record(replacement)], later.id).size,
  ).toBe(0);
});
test("rejects ambiguous, active, or external images; accepts an exact same-origin legacy cache path", () => {
  const trusted = location.origin + "/api/cache/photo.png";
  const m = user(
    "u",
    "https://external.example/api/cache/photo.png",
    "data:image/svg+xml;base64,AAAA",
    trusted,
    jpg,
  );
  const plan = prepareReportUploads([], m);
  const stored = plan.record(m);
  expect([...reportUploadMap([stored])]).toEqual([
    ["upload://img_1", "/api/cache/photo.png"],
    ["upload://img_2", jpg],
  ]);
  expect(
    reportUploadMap([stored, { ...user("bad", png), uploadImageIds: [2] }]).has(
      "upload://img_2",
    ),
  ).toBe(false);
});
test("portable backups retain report scope, source image identifiers and the session high-water mark", () => {
  const payload = validateStudyPayload({
    format: "campus-study-data",
    version: 1,
    notes: [],
    macros: [],
    sessions: [
      {
        id: "s",
        topic: "报告",
        lastUploadNumber: 15,
        messages: [{ ...user("u", jpg), uploadImageIds: [9] }, bot("b", [9])],
      },
    ],
  });
  const restored = payload.sessions[0];
  expect(restored.lastUploadNumber).toBe(15);
  expect([...reportUploadMap(restored.messages, "b")]).toEqual([
    ["upload://img_9", jpg],
  ]);
});
test("a numbered image conversion failure stops the request instead of sending an orphan caption", async () => {
  jest.unstable_mockModule("@/app/locales", () => ({ default: {} }));
  const { preProcessImageContentBase } = await import("../app/utils/chat");
  const m = user("u", png),
    plan = prepareReportUploads([], m);
  const request: RequestMessage = plan.label(m);
  await expect(
    preProcessImageContentBase(request.content, async () => {
      throw new Error("image lost");
    }),
  ).rejects.toThrow("img_1");
});
