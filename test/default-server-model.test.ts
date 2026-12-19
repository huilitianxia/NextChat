/** @jest-environment node */
import { jest } from "@jest/globals";
jest.unstable_mockModule("server-only", () => ({}));
const { getServerSideConfig } = await import("../app/config/server");

const originalEnv = { ...process.env };
afterEach(() => {
  process.env = { ...originalEnv };
});

test("server configuration advertises the requested default without an env override", () => {
  delete process.env.DEFAULT_MODEL;
  expect(getServerSideConfig().defaultModel).toBe("gpt-6.3-astra");
  process.env.DEFAULT_MODEL = "  ";
  expect(getServerSideConfig().defaultModel).toBe("gpt-6.3-astra");
});

test("administrator DEFAULT_MODEL retains precedence", () => {
  process.env.DEFAULT_MODEL = " gateway-sol@openai ";
  expect(getServerSideConfig().defaultModel).toBe("gateway-sol@openai");
});

test("only an explicitly configured analytics destination may load", () => {
  delete process.env.GA_ID;
  expect(getServerSideConfig().gaId).toBeUndefined();
  process.env.GA_ID = " ";
  expect(getServerSideConfig().gaId).toBeUndefined();
  process.env.GA_ID = " G-TEST123 ";
  expect(getServerSideConfig().gaId).toBe("G-TEST123");
});
