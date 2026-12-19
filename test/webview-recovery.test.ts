/** @jest-environment node */
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { jest } from "@jest/globals";

const origin = "https://www.20060426.xyz";
const worker = readFileSync("public/serviceWorker.js", "utf8");
const register = readFileSync("public/serviceWorkerRegister.js", "utf8");

test.each([false, true])(
  "only web browsers replace a failed top-level navigation (native = %s)",
  async (native) => {
    const install = jest.fn(async (_url: string) => ({
      update: async () => {},
    }));
    const window = native ? { CampusFileSink: { postMessage() {} } } : {};
    runInNewContext(register, {
      window,
      document: { readyState: "complete" },
      navigator: {
        serviceWorker: { register: install, addEventListener() {} },
      },
    });
    const url = new URL(install.mock.calls[0][0], origin);
    expect(url.pathname).toBe("/serviceWorker.js");
    const listeners: Record<string, (event: unknown) => void> = {};
    const match = jest.fn(async () => new Response("attachment"));
    let server: Response | undefined;
    runInNewContext(worker, {
      self: {
        location: url,
        addEventListener: (name: string, handler: (event: unknown) => void) => {
          listeners[name] = handler;
        },
      },
      URL,
      Response,
      fetch: async () => {
        if (server) return server;
        throw new TypeError("offline");
      },
      caches: { open: async () => ({ match }) },
    });
    function request(path: string) {
      const respondWith = jest.fn((_result: Promise<Response>) => {});
      listeners.fetch({
        request: {
          mode: "navigate",
          destination: "document",
          method: "GET",
          url: new URL(path, origin).href,
        },
        respondWith,
      });
      return respondWith.mock.calls;
    }
    const page = request("/");
    if (native) {
      expect(page).toHaveLength(0);
    } else {
      const response = await page[0][0];
      expect(response.status).toBe(503);
      const html = await response.text();
      expect(html).toContain("重新加载");
      expect(html).not.toContain('action="/"');
      const reload = jest.fn();
      const addEventListener =
        jest.fn<
          (
            name: string,
            handler: (e: { preventDefault: () => void }) => void,
          ) => void
        >();
      runInNewContext(html.match(/<script>([\s\S]*?)<\/script>/)![1], {
        document: { querySelector: () => ({ addEventListener }) },
        window: { location: { hash: "#share=sample", reload } },
      });
      expect(addEventListener.mock.calls[0][0]).toBe("submit");
      const preventDefault = jest.fn();
      addEventListener.mock.calls[0][1]({ preventDefault });
      expect(preventDefault).toHaveBeenCalledTimes(1);
      expect(reload).toHaveBeenCalledTimes(1);
      for (const status of [502, 503, 504]) {
        server = new Response("gateway", { status });
        const fallback = await request("/")[0][0];
        expect(await fallback.text()).toContain("重新加载");
      }
      for (const status of [200, 401, 403, 429]) {
        server = new Response("site", { status });
        expect(await request("/")[0][0]).toBe(server);
      }
    }
    expect(request("/api/auth/verify")).toHaveLength(0);
    expect(request("/api/chat")).toHaveLength(0);
    const file = await request("/api/cache/test.png")[0][0];
    expect(await file.text()).toBe("attachment");
    expect(match).toHaveBeenCalledTimes(1);
  },
);
