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
  { prompt: "x".repeat(32001) },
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
  expect(init.redirect).toBe("manual");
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

test("a long architecture brief survives intact, including the last line and supplementary characters", async () => {
  const mock = global.fetch as jest.Mock<typeof fetch>;
  mock.mockResolvedValueOnce(okay());
  const text = "图".repeat(31997) + "𠮷完稿";
  const result = await POST(
    request({ ...prompt, prompt: text, size: "1536x1024", quality: "high" }),
  );
  expect(await result.text()).toContain('"type":"result"');
  expect(JSON.parse(String(mock.mock.calls[0][1]?.body))).toMatchObject({
    prompt: text,
    size: "1536x1024",
    quality: "high",
    n: 1,
  });
  expect((await POST(request({ ...prompt, prompt: text + "字" }))).status).toBe(
    400,
  );
  expect(mock).toHaveBeenCalledTimes(1);
});

test("use the same Cloudflare gateway path convention as chat, without following redirects", async () => {
  process.env.BASE_URL =
    "https://gateway.ai.cloudflare.com/v1/example/lab/openai/";
  const mock = global.fetch as jest.Mock<typeof fetch>;
  mock.mockResolvedValueOnce(
    new Response(null, {
      status: 307,
      headers: { location: "https://elsewhere.invalid" },
    }),
  );
  expect(await (await POST(request())).text()).toContain("跳转");
  expect(mock.mock.calls[0][0]).toBe(
    "https://gateway.ai.cloudflare.com/v1/example/lab/openai/images/generations",
  );
  expect(mock).toHaveBeenCalledTimes(1);
});

function events(payload: string) {
  const bytes = new TextEncoder().encode(payload);
  return new Response(
    new ReadableStream({
      start(ctrl) {
        for (let i = 0; i < bytes.length; i += 7)
          ctrl.enqueue(bytes.slice(i, i + 7));
        ctrl.close();
      },
    }),
    { headers: { "content-type": "text/event-stream; charset=utf-8" } },
  );
}
const preview =
  'event: image_generation.partial_image\r\ndata: {"type":"image_generation.partial_image","b64_json":"preview"}\r\n\r\n';
test("official endpoint accepts only the final PNG across fragmented SSE lines", async () => {
  delete process.env.BASE_URL;
  const mock = global.fetch as jest.Mock<typeof fetch>;
  mock.mockResolvedValueOnce(
    events(
      ": ping\r\n\r\n" +
        preview +
        "event: image_generation.completed\r\ndata: " +
        JSON.stringify({ type: "image_generation.completed", b64_json: seed }) +
        "\r\n\r\ndata: [DONE]\r\n\r\n",
    ),
  );
  const result = await readArtResult(
    await POST(request()),
    "样例",
    "",
    new AbortController().signal,
  );
  expect(result.after).toBe("data:image/png;base64," + seed);
  expect(JSON.parse(String(mock.mock.calls[0][1]?.body))).toMatchObject({
    n: 1,
    stream: true,
  });
  expect(mock.mock.calls[0][0]).toBe(
    "https://api.openai.com/v1/images/generations",
  );
  expect(mock).toHaveBeenCalledTimes(1);
});

test.each([
  preview,
  preview + "data: [DONE]\n\n",
  'data: {"type":"error","error":"server-secret"}\n\n',
])(
  "partial, malformed and error events never become a successful image or a retry %#",
  async (payload) => {
    const mock = global.fetch as jest.Mock<typeof fetch>;
    mock.mockResolvedValueOnce(events(payload));
    const output = await (await POST(request())).text();
    expect(output).toContain('"type":"error"');
    expect(output).not.toMatch(/preview|server-secret/);
    expect(mock).toHaveBeenCalledTimes(1);
  },
);

test("an upstream failure never logs a key, host, prompt or raw error, and never resends", async () => {
  const mock = global.fetch as jest.Mock<typeof fetch>;
  const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
  try {
    mock.mockRejectedValueOnce(
      Object.assign(new TypeError("mock-key provider.test private-material"), {
        cause: { code: "ECONNRESET" },
      }),
    );
    const output = await (await POST(request())).text();
    const reference = output.match(/编号 ([a-f0-9]{8})/)?.[1];
    expect(reference).toBeTruthy();
    expect(warn).toHaveBeenCalledWith(
      "[campus-image]",
      expect.objectContaining({
        stage: "connect",
        reference,
        reason: "ECONNRESET",
      }),
    );
    expect(JSON.stringify(warn.mock.calls) + output).not.toMatch(
      /provider.test|mock-key|private-material|课程封面/,
    );
    expect(mock).toHaveBeenCalledTimes(1);
  } finally {
    warn.mockRestore();
  }
});

test("a delivered result does not need a later EOF to be saved", async () => {
  const cancel = jest.fn<() => void>();
  const result = await readArtResult(
    new Response(
      new ReadableStream({
        start(c) {
          c.enqueue(
            new TextEncoder().encode(
              JSON.stringify({
                type: "result",
                image: "data:image/png;base64," + seed,
              }) + "\n",
            ),
          );
        },
        cancel,
      }),
    ),
    "一张",
    "",
    new AbortController().signal,
  );
  expect(result.after).toContain(seed);
  expect(cancel).toHaveBeenCalled();
});

test("cancel before reading costs no request, cancel during generation aborts upstream", async () => {
  const mock = global.fetch as jest.Mock<typeof fetch>;
  const first = await POST(request());
  await first.body!.cancel();
  expect(mock).not.toHaveBeenCalled();
  const cancel = new AbortController();
  let signaled = false;
  mock.mockImplementationOnce(
    (_, init) =>
      new Promise((_, reject) => {
        init!.signal!.addEventListener("abort", () => {
          signaled = true;
          reject(new Error("stopped"));
        });
      }),
  );
  const reader = (
    await POST(request(prompt, true, cancel.signal))
  ).body!.getReader();
  expect((await reader.read()).done).toBe(false);
  await Promise.resolve();
  cancel.abort();
  expect((await reader.read()).done).toBe(true);
  expect(signaled).toBe(true);
  expect(mock).toHaveBeenCalledTimes(1);
});

test("the response stream never reopens Next's request-scoped headers, even on model fallback", async () => {
  const mock = global.fetch as jest.Mock<typeof fetch>;
  mock
    .mockResolvedValueOnce(
      respond({ error: { code: "unsupported_model" } }, 400),
    )
    .mockResolvedValueOnce(okay());
  const req = request();
  const response = await POST(req);
  Object.defineProperty(req, "headers", {
    get() {
      throw Error("request context has already ended");
    },
  });
  const result = await readArtResult(
    response,
    "图",
    "",
    new AbortController().signal,
  );
  expect(result.after).toContain(seed);
  expect(mock).toHaveBeenCalledTimes(2);
  for (const call of mock.mock.calls) {
    const headers = new Headers(call[1]?.headers);
    expect(headers.get("Authorization")).toBe("Bearer mock-key");
    expect(headers.has("x-nextchat-access-code")).toBe(false);
  }
});

test("an invalid server address is identified before starting the paid stream", async () => {
  process.env.BASE_URL = "https://user:password@example.invalid/v1";
  const response = await POST(request());
  expect(response.status).toBe(502);
  expect(await response.text()).not.toMatch(/password|invalid|user/);
  expect(global.fetch).not.toHaveBeenCalled();
});
