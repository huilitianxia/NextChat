import React from "react";
import { jest } from "@jest/globals";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { HashRouter, useLocation } from "react-router-dom";

let verified = false;
const loaded = jest.fn();
jest.unstable_mockModule("@/app/store/access", () => ({
  useAccessStore: (pick: (s: { identityVerified: boolean }) => unknown) =>
    pick({ identityVerified: verified }),
}));
jest.unstable_mockModule("@/app/utils/identity-storage", () => ({
  currentIdentity: () => (verified ? "fixture" : "locked"),
}));
jest.unstable_mockModule("@/app/components/shared-preview", () => {
  loaded();
  return {
    default: ({
      encoded,
      onSignIn,
      onReturn,
    }: {
      encoded: string;
      onSignIn: () => boolean;
      onReturn: () => void;
    }) => (
      <div>
        <p>preview {encoded}</p>
        <button onClick={onSignIn}>sign in</button>
        <button onClick={onReturn}>close</button>
      </div>
    ),
  };
});
const { ShareRoute } = await import("../app/components/share-route");
const { lazyPage, PageBoundary } = await import(
  "../app/components/page-recovery"
);

function Main() {
  return <p>route {useLocation().pathname}</p>;
}

function App() {
  return (
    <HashRouter>
      <ShareRoute>
        <Main />
      </ShareRoute>
    </HashRouter>
  );
}

const pending = "nextchat:pending-share-import";
function visit(hash: string) {
  window.history.replaceState({}, "", "/" + hash);
}
beforeEach(() => {
  sessionStorage.clear();
  visit("#/chat");
  verified = false;
});
afterEach(() => {
  jest.restoreAllMocks();
});

test("cold chat and login never depend on the preview chunk, even after a cancelled login", async () => {
  verified = true;
  sessionStorage.setItem(pending, "old");
  const view = render(<App />);
  expect(screen.getByText("route /chat")).toBeVisible();
  expect(loaded).not.toHaveBeenCalled();
  view.unmount();
  visit("#/auth");
  render(<App />);
  expect(screen.getByText("route /auth")).toBeVisible();
  expect(loaded).not.toHaveBeenCalled();
});

test("native fragments keep the document state without carrying over the previous route", async () => {
  window.history.replaceState(
    { marker: "document", usr: { privateData: "old" }, idx: 4, key: "old" },
    "",
    "/#/chat",
  );
  render(<App />);
  window.location.hash = "share=fresh";
  await screen.findByText("preview fresh");
  expect(window.history.state).toEqual({ marker: "document" });
  fireEvent.click(screen.getByText("close"));
  expect(await screen.findByText("route /chat")).toBeVisible();
});

test("only an actual share mounts the preview, including a hash change inside the app", async () => {
  render(<App />);
  window.location.hash = "share=abc+$-3";
  expect(await screen.findByText("preview abc+$-3")).toBeVisible();
  expect(screen.queryByText("route /chat")).toBeNull();
  window.location.hash = "/share=xyz";
  await screen.findByText("preview xyz");
  fireEvent.click(screen.getByText("close"));
  expect(await screen.findByText("route /chat")).toBeVisible();
  expect(window.location.hash).toBe("#/chat");
});

test("login during import restores the share, including after a refresh, until closed", async () => {
  visit("#share=abc");
  const original = render(<App />);
  fireEvent.click(await screen.findByText("sign in"));
  expect(await screen.findByText("route /auth")).toBeVisible();
  expect(sessionStorage.getItem(pending)).toBe("abc");
  original.unmount();
  const view = render(<App />);
  expect(screen.getByText("route /auth")).toBeVisible();
  verified = true;
  view.rerender(<App />);
  expect(await screen.findByText("preview abc")).toBeVisible();
  fireEvent.click(screen.getByText("close"));
  await screen.findByText("route /chat");
  expect(sessionStorage.getItem(pending)).toBeNull();
});

test("a failed chat chunk can be retried in place and never looks like a failed share", async () => {
  jest.spyOn(console, "error").mockImplementation(() => {});
  const fail = new Error("Loading chunk 5 failed");
  const loader = jest
    .fn<() => Promise<{ default: React.ComponentType<{}> }>>()
    .mockRejectedValueOnce(fail)
    .mockRejectedValueOnce(fail)
    .mockResolvedValue({ default: () => <p>ready</p> });
  const Chat = lazyPage("对话", loader);
  sessionStorage.setItem("draft", "keep");
  render(<Chat />);
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent("对话暂时无法打开");
  expect(alert).not.toHaveTextContent(/分享|关闭提示|Clear All Data/);
  expect(loader).toHaveBeenCalledTimes(2);
  fireEvent.click(screen.getByRole("button", { name: "重试" }));
  await screen.findByText("ready");
  expect(loader).toHaveBeenCalledTimes(3);
  expect(sessionStorage.getItem("draft")).toBe("keep");
  expect(sessionStorage.getItem("campus:chunk-refresh")).toBeNull();
});

test("a hidden tool cannot overlay chat, and returning to it offers an in-place retry", async () => {
  jest.spyOn(console, "error").mockImplementation(() => {});
  const fail = new Error("Loading chunk 32 failed");
  const loader = jest
    .fn<() => Promise<{ default: React.ComponentType<{}> }>>()
    .mockRejectedValueOnce(fail)
    .mockRejectedValueOnce(fail)
    .mockResolvedValue({ default: () => <p>可以使用了</p> });
  const Tool = lazyPage("知识手账", loader, true);
  const home = jest.fn();
  const tool = (hidden: boolean) => (
    <section hidden={hidden}>
      <Tool onReturn={home} />
    </section>
  );
  const view = render(tool(true));
  expect(await screen.findByText("知识手账暂时无法打开")).not.toBeVisible();
  expect(screen.queryByRole("alert")).toBeNull();
  expect(home).not.toHaveBeenCalled();
  view.rerender(tool(false));
  expect(screen.getByRole("alert")).toBeVisible();
  expect(screen.queryByText("刷新页面")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "返回总览" }));
  expect(home).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button", { name: "重试" }));
  expect(await screen.findByText("可以使用了")).toBeVisible();
});

test("a preview render failure has a working exit and never exposes private error details", async () => {
  jest.spyOn(console, "error").mockImplementation(() => {});
  const back = jest.fn();
  function Broken(): React.ReactElement {
    throw new Error("private-message");
  }
  render(
    <PageBoundary title="分享预览" onReturn={back}>
      <Broken />
    </PageBoundary>,
  );
  expect(await screen.findByRole("alert")).not.toHaveTextContent(
    "private-message",
  );
  fireEvent.click(screen.getByRole("button", { name: "返回对话" }));
  expect(back).toHaveBeenCalledTimes(1);
});

test("the user can leave a share before the chunk arrives", async () => {
  const back = jest.fn();
  const Pending = lazyPage("分享预览", () => new Promise<never>(() => {}));
  render(<Pending onReturn={back} />);
  expect(screen.getByRole("status")).toHaveTextContent("正在打开分享预览");
  fireEvent.click(screen.getByRole("button", { name: "返回对话" }));
  await waitFor(() => expect(back).toHaveBeenCalledTimes(1));
});
