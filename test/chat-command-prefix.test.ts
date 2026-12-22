import { jest } from "@jest/globals";

// app/command.ts imports app/locales, which participates in an import cycle,
// so a static import can hit a temporal-dead-zone error. Load it dynamically.
let ChatCommandPrefix: RegExp;
let useChatCommand: typeof import("../app/command").useChatCommand;

beforeAll(async () => {
  // Warm up the import cycle in a working order before loading the target.
  await import("../app/client/api");
  ({ ChatCommandPrefix, useChatCommand } = await import("../app/command"));
});

describe("ChatCommandPrefix", () => {
  test("matches a leading ASCII colon", () => {
    expect(ChatCommandPrefix.test(":help")).toBe(true);
  });

  test("matches a leading full-width (CJK) colon", () => {
    expect(ChatCommandPrefix.test("：help")).toBe(true);
  });

  test("does not match when the colon is not at the start", () => {
    expect(ChatCommandPrefix.test("help:me")).toBe(false);
  });

  test("does not match plain text", () => {
    expect(ChatCommandPrefix.test("hello")).toBe(false);
    expect(ChatCommandPrefix.test("")).toBe(false);
  });
});

test("plain questions never execute a chat command", () => {
  const action = jest.fn();
  const names = ["new", "newm", "clear", "next", "prev", "fork", "del"];
  const commands = useChatCommand(
    Object.fromEntries(names.map((name) => [name, action])),
  );
  for (const value of [
    ...names,
    "constructor",
    "toString",
    ":constructor",
    "：toString",
    " :del",
    ":del 是什么",
    "输入：del",
    ":",
  ]) {
    const match = commands.match(value);
    expect(match.matched).toBe(false);
    match.invoke();
  }
  expect(action).not.toHaveBeenCalled();
});

test("explicit commands work with English and Chinese colons", () => {
  const action = jest.fn();
  const commands = useChatCommand({ del: action });
  expect(commands.search("：de").map((prompt) => prompt.content)).toEqual([
    ":del",
  ]);
  for (const text of [":del", "：del"]) {
    const match = commands.match(text);
    expect(match.matched).toBe(true);
    match.invoke();
    expect(action).toHaveBeenCalledWith(text);
  }
  expect(action).toHaveBeenCalledTimes(2);
});
