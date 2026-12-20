import { jest } from "@jest/globals";

const database = new Map<string, string>();
const get = jest.fn(async (key: string) => database.get(key));
const set = jest.fn(async (key: string, value: string) => {
  database.set(key, value);
});
const del = jest.fn(async (key: string) => {
  database.delete(key);
});
const update = jest.fn(
  async (key: string, apply: (before: string | undefined) => string) => {
    database.set(key, apply(database.get(key)));
  },
);
jest.unstable_mockModule("idb-keyval", () => ({ get, set, del, update }));

const {
  createHistoryStorage,
  listenForHistory,
  indexedDBStorage,
  lightweightStorage,
  readLocalRecord,
  writeLocalRecord,
  STORAGE_ERROR_EVENT,
  STORAGE_FULL_MESSAGE,
} = await import("../app/utils/indexedDB-storage");

beforeEach(() => {
  localStorage.clear();
  database.clear();
  set.mockClear();
});

test("copies a legacy draft first and removes only that successful legacy copy", async () => {
  localStorage.setItem("draft-a", "待发送草稿");
  localStorage.setItem("draft-b", "另一个会话");
  expect(await readLocalRecord("draft-a")).toBe("待发送草稿");
  expect(database.get("draft-a")).toBe("待发送草稿");
  expect(localStorage.getItem("draft-a")).toBeNull();
  expect(localStorage.getItem("draft-b")).toBe("另一个会话");
});

test("clearing a draft during restoration cannot resurrect the legacy copy", async () => {
  localStorage.setItem("draft", "旧正文");
  const clearing = writeLocalRecord("draft", null);
  const restored = await readLocalRecord("draft");
  await clearing;
  expect(restored).toBeNull();
  expect(database.has("draft")).toBe(false);
});

test("keeps legacy data when IndexedDB quota is exceeded and never writes heavy data back to localStorage", async () => {
  const onError = jest.fn();
  window.addEventListener(STORAGE_ERROR_EVENT, onError);
  const full = new DOMException("Full", "QuotaExceededError");
  localStorage.setItem("chat", "legacy");
  set.mockRejectedValueOnce(full);
  expect(await readLocalRecord("chat")).toBe("legacy");
  expect(localStorage.getItem("chat")).toBe("legacy");
  set.mockRejectedValueOnce(full);
  await indexedDBStorage.setItem(
    "chat",
    JSON.stringify({ state: { _hasHydrated: true, sessions: ["new"] } }),
  );
  expect(localStorage.getItem("chat")).toBe("legacy");
  expect((onError.mock.calls[0][0] as CustomEvent<string>).detail).toBe(
    STORAGE_FULL_MESSAGE,
  );
  window.removeEventListener(STORAGE_ERROR_EVENT, onError);
});

test("moves an existing light access record to localStorage for reload", async () => {
  const access = JSON.stringify({
    state: { _hasHydrated: true, accessCode: "fixture" },
  });
  database.set("access", access);
  expect(await lightweightStorage.getItem("access")).toBe(access);
  expect(localStorage.getItem("access")).toBe(access);
  expect(database.has("access")).toBe(false);
});

test("an unreadable history cannot be overwritten by an empty initialized store", async () => {
  database.set("unavailable-chat", "previous data");
  get.mockRejectedValueOnce(new DOMException("blocked", "SecurityError"));
  expect(await readLocalRecord("unavailable-chat")).toBeNull();
  await indexedDBStorage.setItem(
    "unavailable-chat",
    JSON.stringify({ state: { _hasHydrated: true, sessions: [] } }),
  );
  expect(database.get("unavailable-chat")).toBe("previous data");
  await writeLocalRecord("different-session", "separate");
  expect(database.get("different-session")).toBe("separate");
});

test("only a committed write advances the snapshot and old identity writes stay scoped", async () => {
  const history = createHistoryStorage();
  const record = (ids: string[]) =>
    JSON.stringify({
      version: 3.3,
      state: {
        _hasHydrated: true,
        currentSessionIndex: 0,
        sessions: ids.map((id) => ({ id, messages: [], lastUpdate: 1 })),
      },
    });
  database.set("one", record(["a"]));
  await history.getItem("one");
  update.mockRejectedValueOnce(new Error("transient"));
  await history.setItem("one", record(["a", "b"]));
  expect(database.get("one")).toBe(record(["a"]));
  database.set("one", record(["a", "other"]));
  const pending = history.setItem("one", record(["a", "b", "c"]));
  await history.getItem("two");
  await pending;
  const saved = JSON.parse(database.get("one")!).state.sessions.map(
    (s: { id: string }) => s.id,
  );
  expect(saved.sort()).toEqual(["a", "b", "c", "other"]);
  await history.setItem("one", record(["late"]));
  await history.setItem("two", record(["second"]));
  expect(database.get("one")).not.toContain("late");
  expect(database.get("two")).toBe(record(["second"]));
});

test("a peer refresh rebases the tab without writing back, allowing a later explicit local deletion", async () => {
  const key = "other-tabs";
  const data = (names: string[]) =>
    JSON.stringify({
      version: 3.3,
      state: {
        _hasHydrated: true,
        currentSessionIndex: 0,
        sessions: names.map((id) => ({ id, messages: [], lastUpdate: 1 })),
      },
    });
  const history = createHistoryStorage();
  database.set(key, data(["a"]));
  await history.getItem(key);
  const display = jest.fn((value: string) => {
    void history.setItem(key, value);
  });
  jest.useFakeTimers();
  const stop = listenForHistory(key, display);
  try {
    database.set(key, data(["a", "b"]));
    update.mockClear();
    window.dispatchEvent(new Event("pageshow"));
    await jest.advanceTimersByTimeAsync(170);
    expect(display).toHaveBeenCalledWith(data(["a", "b"]));
    expect(update).not.toHaveBeenCalled();
    await history.setItem(key, data(["a"]));
    expect(database.get(key)).toBe(data(["a"]));
  } finally {
    stop();
    jest.useRealTimers();
  }
});
test("a blocked open has a single bounded delay and late reads cannot write over stored material", async () => {
  jest.useFakeTimers();
  try {
    const current = "already saved";
    database.set("slow-store", current);
    let release!: (value: string) => void;
    get.mockImplementationOnce(
      () =>
        new Promise<string>((resolve) => {
          release = resolve;
        }),
    );
    const read = readLocalRecord("slow-store");
    await jest.advanceTimersByTimeAsync(8200);
    expect(await read).toBeNull();
    expect(await readLocalRecord("same-database")).toBeNull();
    await expect(writeLocalRecord("slow-store", "unsafe")).rejects.toThrow();
    release(current);
    await Promise.resolve();
    expect(database.get("slow-store")).toBe(current);
  } finally {
    jest.useRealTimers();
  }
});
