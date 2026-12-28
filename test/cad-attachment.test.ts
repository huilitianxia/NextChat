/** @jest-environment node */
import { jest } from "@jest/globals";
import { readCadAttachment, CAD_LIMIT } from "../app/utils/cad-attachment";
import { attachmentKind, ATTACHMENT_ACCEPT } from "../app/utils/attachments";

const original = global.Worker;
const opts = { maxCharacters: 4000, maxImages: 1, supportsVision: true };
const f = new File(["fixture"], "第 1 层.DwG", {
  type: "application/octet-stream",
});
let payload: unknown;
let stub: FakeWorker;
class FakeWorker {
  terminated = false;
  onmessage?: (e: { data: unknown }) => void;
  constructor(
    public url: string,
    public options: WorkerOptions,
  ) {
    stub = this;
  }
  terminate() {
    this.terminated = true;
  }
  postMessage(data: unknown) {
    payload = data;
  }
  receive(data: object) {
    this.onmessage?.({ data });
  }
}
beforeEach(() => {
  global.Worker = FakeWorker as unknown as typeof Worker;
});
afterEach(() => {
  global.Worker = original;
  jest.restoreAllMocks();
});
test("CAD suffixes are accepted before generic picker MIME labels", () => {
  expect(ATTACHMENT_ACCEPT).toContain(".dwg,.dxf");
  expect(attachmentKind(f)).toBe("cad");
  expect(attachmentKind({ name: "图.DXF", size: 1, type: "text/plain" })).toBe(
    "cad",
  );
  expect(
    attachmentKind({ name: "图.dxf.pdf", size: 10, type: "application/pdf" }),
  ).toBe("pdf");
  expect(() =>
    readCadAttachment({ size: CAD_LIMIT + 1 } as File, opts),
  ).toThrow("32 MB");
  expect(() => readCadAttachment(f, { ...opts, maxCharacters: 250 })).toThrow(
    "剩余",
  );
});
const mockReply = {
  summary: "一张带尺寸的模型空间图",
  count: 60,
  layers: 9,
  image: "data:image/jpeg;base64,/9j/2Q==",
};
test("a chat can attach the preview and summary but does not include the file in the parsed response", async () => {
  const task = readCadAttachment(f, opts);
  expect(payload).toMatchObject({ file: f, mode: "chat", preview: true });
  expect(stub.url).toBe("/campus-lab/cad/reader.mjs");
  stub.receive(mockReply);
  const result = await task;
  expect(result.images).toEqual([mockReply.image]);
  expect(result.text).toBe(mockReply.summary);
  expect(result.notice).toContain("不上传");
  expect(Object.values(result)).not.toContain(f);
  expect(stub.terminated).toBe(true);
});
test.each([
  { ...opts, maxImages: 0 },
  { ...opts, supportsVision: false },
])(
  "no visual data for text-only or exhausted attachment budget %#",
  async (opt) => {
    const task = readCadAttachment(f, opt);
    expect(payload).toMatchObject({ preview: false });
    stub.receive(mockReply);
    expect((await task).images).toHaveLength(0);
  },
);
test("redaction also excludes a screenshot of the original text", async () => {
  const task = readCadAttachment(f, opts);
  stub.receive({ ...mockReply, summary: "sk-proj-" + "Z".repeat(50) });
  expect((await task).images).toHaveLength(0);
});
test("closing the attachment aborts and disposes its worker", async () => {
  const stop = new AbortController();
  const task = readCadAttachment(f, { ...opts, signal: stop.signal });
  stop.abort();
  await expect(task).rejects.toMatchObject({ name: "AbortError" });
  expect(stub.terminated).toBe(true);
});
test("bounded worker deadline and parser errors have actionable messages", async () => {
  jest.useFakeTimers();
  try {
    const task = readCadAttachment(f, opts);
    jest.advanceTimersByTime(45001);
    await expect(task).rejects.toThrow("45 秒");
    expect(stub.terminated).toBe(true);
    const err = readCadAttachment(f, opts);
    stub.receive({ error: "没有找到 DWG 文件头" });
    await expect(err).rejects.toThrow("文件头");
    expect(stub.terminated).toBe(true);
  } finally {
    jest.useRealTimers();
  }
});
