/** @jest-environment node */
import { jest } from "@jest/globals";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const script = readFileSync("public/theme-bootstrap.js", "utf8");
const origin = "https://campus.example";

function launch() {
  const listeners = new Map<string, (event?: unknown) => void>();
  const retry = jest.fn();
  const mark = jest.fn();
  runInNewContext(script, {
    URL,
    location: { origin },
    window: {
      addEventListener: (type: string, fn: () => void) =>
        listeners.set(type, fn),
      removeEventListener: (type: string) => listeners.delete(type),
    },
    document: {
      createElement: (tagName: string) => ({ tagName }),
      head: { appendChild: retry },
      documentElement: { dataset: {}, style: {}, setAttribute: mark },
    },
    localStorage: { getItem: () => "null" },
    matchMedia: () => ({ matches: false }),
  });
  const fail = (src: string) =>
    listeners.get("error")?.({
      target: {
        src,
        tagName: "SCRIPT",
        crossOrigin: "anonymous",
        integrity: "fixture",
        nonce: "abc",
      },
    });
  return { listeners, fail, retry, mark };
}

test("boot recovery retries only the local build runtime and stops at one attempt", () => {
  const { fail, retry, mark } = launch();
  const path = "/_next/static/chunks/webpack-123abcd.js";
  fail("https://cdn.example" + path);
  fail(origin + "/other/webpack-123abcd.js");
  expect(retry).not.toHaveBeenCalled();
  expect(mark).not.toHaveBeenCalled();
  fail(origin + path + "?dpl=deploy");
  expect(retry).toHaveBeenCalledWith(
    expect.objectContaining({
      src: origin + path + "?dpl=deploy&campus-retry=1",
      crossOrigin: "anonymous",
      integrity: "fixture",
      nonce: "abc",
    }),
  );
  fail(origin + path + "?campus-retry=1");
  expect(retry).toHaveBeenCalledTimes(1);
  expect(mark).toHaveBeenCalledWith("data-boot-failed", "");
});

test("other startup failures show an exit without dynamically executing new scripts", () => {
  const { listeners, fail, retry, mark } = launch();
  fail(origin + "/_next/static/chunks/app/page-123abc.js");
  expect(mark).toHaveBeenCalledTimes(1);
  listeners.get("load")?.();
  fail(origin + "/_next/static/chunks/webpack-123abc.js");
  expect(mark).toHaveBeenCalledTimes(1);
  expect(retry).not.toHaveBeenCalled();
});
