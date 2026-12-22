import { jest } from "@jest/globals";

test("chat boot doesn't fetch the template gallery and opening it is retryable", async () => {
  const original = globalThis.fetch;
  const request = jest.fn<typeof fetch>();
  globalThis.fetch = request;
  try {
    const {
      ensureBuiltinMasks,
      BUILTIN_MASKS,
      BUILTIN_MASK_STORE,
      BUILTIN_MASK_ID,
    } = await import("../app/masks");
    expect(request).not.toHaveBeenCalled();
    request.mockRejectedValueOnce(new Error("offline"));
    const [a, b] = await Promise.all([
      ensureBuiltinMasks(),
      ensureBuiltinMasks(),
    ]);
    expect(a || b).toBe(false);
    expect(request).toHaveBeenCalledTimes(1);
    expect(BUILTIN_MASKS).toHaveLength(0);
    request.mockResolvedValueOnce({
      ok: true,
      json: async () => null,
    } as Response);
    expect(await ensureBuiltinMasks()).toBe(false);
    request.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        cn: [{ name: "课表", context: [] }],
        en: [{ name: "Study", context: [] }],
        tw: [{}],
      }),
    } as Response);
    expect(await ensureBuiltinMasks()).toBe(true);
    expect(await ensureBuiltinMasks()).toBe(true);
    expect(request).toHaveBeenCalledTimes(3);
    expect(BUILTIN_MASKS.map((mask) => mask.name)).toEqual(["课表", "Study"]);
    expect(BUILTIN_MASK_STORE.get(String(BUILTIN_MASK_ID))).toMatchObject({
      name: "课表",
      builtin: true,
    });
  } finally {
    globalThis.fetch = original;
  }
});
