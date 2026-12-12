/** @jest-environment node */
import { jest } from "@jest/globals";
import { NextRequest } from "next/server";
import {
  isArtRequest,
  readArtResult,
  ART_TIMEOUT,
} from "../app/utils/image-workspace";
import { retryAfter } from "../app/api/rate-limit";
jest.unstable_mockModule("server-only", () => ({}));
const { POST } = await import("../app/api/image-generate/route");
const realEnv = { ...process.env },
  realFetch = global.fetch;
const prompt = {
  prompt: "一个课程封面，湖面和远山。",
  size: "1536x864",
  quality: "medium",
};
const seed =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
const respond = (payload: unknown, status = 200) =>
  new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
const okay = () => respond({ data: [{ b64_json: seed }] });
function request(data: unknown = prompt, code = true, signal?: AbortSignal) {
  return new NextRequest("https://campus.test/api/image-generate", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(code ? { "x-nextchat-access-code": "demo" } : {}),
    },
    signal,
    body: JSON.stringify(data),
  });
}
beforeEach(() => {
  process.env.FRIEND_PROFILES = JSON.stringify({
    demo: { name: "示例", greeting: "模拟", badge: "同学" },
  });
  process.env.CODE = "";
  process.env.OPENAI_API_KEY = "mock-key";
  process.env.BASE_URL = "https://provider.test/v1";
  delete process.env.IMAGE_GENERATION_MODEL;
  delete process.env.IMAGE_GENERATION_FALLBACK_MODEL;
  global.fetch = jest.fn<typeof fetch>();
});
afterAll(() => {
  process.env = realEnv;
  global.fetch = realFetch;
});
test("image requests require the existing access gate before upstream work", async () => {
  expect((await POST(request(prompt, false))).status).toBe(401);
  expect(global.fetch).not.toHaveBeenCalled();
});
test.each([
  { prompt: " " },
  { prompt: "x".repeat(4001) },
  { quality: "prototype" },
  { quality: "max" },
  { size: "auto" },
  { size: "__proto__" },
  { size: 123 },
])("rejects invalid cost parameters before sending %#", async (override) => {
  const data = { ...prompt, ...override };
  expect(isArtRequest(data)).toBe(false);
  expect((await POST(request(data))).status).toBe(400);
  expect(global.fetch).not.toHaveBeenCalled();
});
test("the client cannot override provider, key, model, endpoint, count or output format", async () => {
  const upstream = global.fetch as jest.Mock<typeof fetch>;
  upstream.mockResolvedValueOnce(okay());
  const r = await POST(
    request({
      ...prompt,
      model: "unrelated",
      n: 100,
      baseUrl: "https://example.invalid",
      output_format: "jpeg",
    }),
  );
  expect(r.headers.get("Content-Type")).toContain("ndjson");
  expect(r.headers.get("Cache-Control")).toContain("no-store");
  const lines = (await r.text())
    .trim()
    .split("\n")
    .map((s) => JSON.parse(s));
  expect(lines[0].type).toBe("pending");
  expect(lines.at(-1).image).toBe("data:image/png;base64," + seed);
  expect(upstream.mock.calls[0][0]).toBe(
    "https://provider.test/v1/images/generations",
  );
  const init = upstream.mock.calls[0][1]!;
  expect(JSON.parse(String(init.body))).toEqual({
    ...prompt,
    model: "gpt-image-2.6-sunburst",
    n: 1,
    output_format: "png",
  });
  expect(init.redirect).toBe("error");
  expect(JSON.stringify(lines)).not.toContain("mock-key");
});
test("falls back once on an unsupported model and reports the model actually used", async () => {
  const upstream = global.fetch as jest.Mock<typeof fetch>;
  process.env.IMAGE_GENERATION_FALLBACK_MODEL = "configured-picture-model";
  upstream
    .mockResolvedValueOnce(respond({ error: { code: "model_not_found" } }, 404))
    .mockResolvedValueOnce(okay());
  const result = await readArtResult(
    await POST(request()),
    "图",
    "",
    new AbortController().signal,
  );
  expect(result).toMatchObject({
    before: "",
    model: "configured-picture-model",
    after: "data:image/png;base64," + seed,
  });
  expect(upstream).toHaveBeenCalledTimes(2);
});
test.each([400, 401, 403, 429, 500, 504])(
  "never repeats a billed or policy-denied generation on HTTP %d",
  async (status) => {
    const upstream = global.fetch as jest.Mock<typeof fetch>;
    upstream.mockResolvedValueOnce(
      respond(
        { error: { code: "policy_denied", message: "internal value" } },
        status,
      ),
    );
    const output = await (await POST(request())).text();
    expect(output).toContain('"type":"error"');
    expect(output).not.toContain("internal value");
    if (status === 504) expect(output).toContain(ART_TIMEOUT);
    expect(upstream).toHaveBeenCalledTimes(1);
  },
);
test("malformed image response is never a remote request, even with an unsafe data URI", async () => {
  const mock = global.fetch as jest.Mock<typeof fetch>;
  mock.mockResolvedValueOnce(
    respond({ data: [{ url: "https://example.invalid/tracker" }] }),
  );
  expect(await (await POST(request())).text()).toContain('"type":"error"');
  expect(mock).toHaveBeenCalledTimes(1);
  await expect(
    readArtResult(
      respond({ type: "result", image: "data:image/svg+xml;base64,SGk=" }),
      "",
      "",
      new AbortController().signal,
    ),
  ).rejects.toThrow("格式");
});
test("shared art throttle is independent from normal questions", () => {
  const now = 99999901;
  const edit = new NextRequest("https://campus.test/api/image-edit", {
    method: "POST",
  });
  for (let i = 0; i < 6; i++)
    expect(retryAfter(i % 2 ? request() : edit, now)).toBe(0);
  expect(retryAfter(edit, now)).toBe(60);
  expect(
    retryAfter(
      new NextRequest("https://campus.test/api/openai/v1/chat/completions", {
        method: "POST",
      }),
      now,
    ),
  ).toBe(0);
  expect(retryAfter(request(), now + 60000)).toBe(0);
});
test("interrupted and split image streams are handled without accepting truncated results", async () => {
  const bytes = new TextEncoder().encode(
    JSON.stringify({ type: "pending" }) +
      "\n" +
      JSON.stringify({
        type: "result",
        model: "图像",
        image: "data:image/png;base64," + seed,
      }),
  );
  const rs = new ReadableStream({
    start(ctrl) {
      for (let i = 0; i < bytes.length; i += 2)
        ctrl.enqueue(bytes.slice(i, i + 2));
      ctrl.close();
    },
  });
  const signal = new AbortController().signal;
  expect(
    (await readArtResult(new Response(rs), "要求", "", signal)).model,
  ).toBe("图像");
  await expect(
    readArtResult(new Response('{"type":"pending"}\n'), "", "", signal),
  ).rejects.toThrow("中断");
});
