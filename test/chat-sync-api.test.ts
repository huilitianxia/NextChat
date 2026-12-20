/** @jest-environment node */
import { jest } from "@jest/globals";
import { NextRequest } from "next/server";
import { sealDeviceData } from "../app/utils/chat-handoff";
const original = { ...process.env };
const get = jest.fn<(...args: any[]) => Promise<unknown>>();
const put = jest.fn<(...args: any[]) => Promise<unknown>>();
const del = jest.fn<(...args: any[]) => Promise<unknown>>();
class BlobPreconditionFailedError extends Error {}
jest.unstable_mockModule("server-only", () => ({}));
jest.unstable_mockModule("@vercel/blob", () => ({
  get,
  put,
  del,
  BlobPreconditionFailedError,
}));
const { POST } = await import("../app/api/chat-sync/route");
const { POST: verify } = await import("../app/api/auth/verify/route");
const url = "https://campus.test/api/chat-sync";
const request = (
  body: unknown,
  code = "alice-private",
  extra: Record<string, string> = {},
) =>
  new NextRequest(url, {
    method: "POST",
    headers: {
      "x-nextchat-access-code": encodeURIComponent(code),
      "Content-Type": "application/json",
      ...extra,
    },
    body: JSON.stringify(body),
  });
const read = { op: "read", revision: null };
let sealed: string;
beforeAll(async () => {
  sealed = await sealDeviceData(
    { version: 1, group: "classroom123", chats: [], removed: [] },
    { owner: "alice", code: "alice-private" },
    "sync",
  );
});
beforeEach(() => {
  process.env.CAMPUS_SYNC_READ_WRITE_TOKEN = "fake-server-only";
  process.env.CODE = "shared";
  process.env.FRIEND_PROFILES = JSON.stringify({
    "alice-private": { name: "甲", badge: "学生", greeting: "好" },
    "bob-private": { name: "乙", badge: "学生", greeting: "好" },
  });
  get.mockReset().mockResolvedValue(null);
  put.mockReset().mockResolvedValue({ etag: "v1" });
  del.mockReset().mockResolvedValue(undefined);
});
afterEach(() => {
  process.env = { ...original };
});
test("gated off for deployments without a dedicated token, even with generic blob storage", async () => {
  delete process.env.CAMPUS_SYNC_READ_WRITE_TOKEN;
  process.env.BLOB_READ_WRITE_TOKEN = "generic";
  expect((await POST(request(read))).status).toBe(503);
  expect(
    await (await verify(request({ code: "alice-private" }))).json(),
  ).not.toHaveProperty("canSync");
  expect(get).not.toHaveBeenCalled();
});
test("unverified and shared codes cannot read or write a private history", async () => {
  expect((await POST(request(read, ""))).status).toBe(401);
  expect((await POST(request(read, "wrong"))).status).toBe(401);
  expect((await POST(request(read, "shared"))).status).toBe(403);
  expect(
    await (await verify(request({ code: "shared" }))).json(),
  ).not.toHaveProperty("canSync");
  expect(
    await (await verify(request({ code: "bob-private" }))).json(),
  ).toHaveProperty("canSync", true);
  expect(
    (
      await POST(
        request(read, "alice-private", { "sec-fetch-site": "cross-site" }),
      )
    ).status,
  ).toBe(403);
  expect(
    (
      await POST(
        request(read, "alice-private", { "content-type": "text/plain" }),
      )
    ).status,
  ).toBe(415);
  expect(get).not.toHaveBeenCalled();
});
test.each([
  { ...read, owner: "anotherUser" },
  { ...read, path: "/other" },
  { op: "write", sealed: "plaintext", revision: null },
  { op: "write", revision: "*", sealed: "anything" },
  { op: "clear", revision: null },
  { op: "clear", revision: "*" },
  { op: "clear", revision: "a,b" },
  { op: "write", revision: "a\r\nb" },
  { op: "read" },
  null,
])("rejects unexpected input %p", async (value) => {
  expect((await POST(request(value))).status).toBe(400);
  expect(get).not.toHaveBeenCalled();
  expect(put).not.toHaveBeenCalled();
  expect(del).not.toHaveBeenCalled();
});
test("bounds both request and stored payload size", async () => {
  expect(
    (
      await POST(
        request({
          op: "write",
          sealed: "q".repeat(3 * 1024 * 1024 + 2),
          revision: null,
        }),
      )
    ).status,
  ).toBe(413);
  expect(
    (await POST(request({ op: "read", revision: "q".repeat(4 * 1024 * 1024) })))
      .status,
  ).toBe(413);
  expect(get).not.toHaveBeenCalled();
  expect(put).not.toHaveBeenCalled();
});
test("independent identity-derived keys, private reads and private conditional writes only", async () => {
  const first = await POST(request(read));
  expect(first.headers.get("cache-control")).toContain("no-store");
  expect(await first.json()).toEqual({ revision: null, sealed: null });
  expect(get.mock.calls[0][0]).toMatch(
    /^campus\/chat-v1\/[a-f0-9]{40}\.sealed$/,
  );
  expect(get.mock.calls[0][1]).toMatchObject({
    useCache: false,
    access: "private",
    token: "fake-server-only",
  });
  await POST(request(read, "bob-private"));
  expect(get.mock.calls[0][0]).not.toBe(get.mock.calls[1][0]);
  const create = await POST(request({ op: "write", revision: null, sealed }));
  expect(await create.json()).toEqual({ revision: "v1" });
  expect(put.mock.calls[0][0]).toBe(get.mock.calls[0][0]);
  expect(put.mock.calls[0][1]).toBe(sealed);
  expect(put.mock.calls[0][2]).toMatchObject({
    allowOverwrite: false,
    access: "private",
    addRandomSuffix: false,
  });
  const update = await POST(request({ op: "write", revision: '"v2"', sealed }));
  expect(update.status).toBe(200);
  expect(put.mock.calls[1][2]).toHaveProperty("ifMatch", '"v2"');
  await POST(request({ op: "clear", revision: "v3" }));
  expect(del.mock.calls[0][0]).toBe(get.mock.calls[0][0]);
  expect(del.mock.calls[0][1]).toHaveProperty("ifMatch", "v3");
});
test("origin ETags and no-store responses never include tokens, paths, or raw provider errors", async () => {
  get
    .mockResolvedValueOnce({
      statusCode: 200,
      blob: { size: sealed.length, etag: "etag" },
      stream: new Response(sealed).body,
    })
    .mockResolvedValueOnce({ statusCode: 304, stream: null })
    .mockRejectedValueOnce(
      new Error("fake-server-only alice-private https://private.test"),
    );
  expect(await (await POST(request(read))).json()).toEqual({
    revision: "etag",
    sealed,
  });
  expect(
    await (await POST(request({ ...read, revision: "etag" }))).json(),
  ).toEqual({ revision: "etag", unchanged: true });
  expect(get.mock.calls[1][1]).toHaveProperty("ifNoneMatch", "etag");
  const failed = await POST(request(read));
  expect(failed.status).toBe(503);
  expect(await failed.text()).not.toMatch(/private|server-only/);
});
test("racing creates, edits and removals report conflict and never force a write", async () => {
  get.mockResolvedValue({ statusCode: 200, stream: new Response(sealed).body });
  put
    .mockRejectedValueOnce(new Error("already exists"))
    .mockRejectedValueOnce(new BlobPreconditionFailedError());
  del.mockRejectedValueOnce(new BlobPreconditionFailedError());
  for (const body of [
    { op: "write", revision: null, sealed },
    { op: "write", revision: "a", sealed },
    { op: "clear", revision: "a" },
  ])
    expect((await POST(request(body))).status).toBe(409);
  expect(put).toHaveBeenCalledTimes(2);
  expect(del).toHaveBeenCalledTimes(1);
});
