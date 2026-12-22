import React from "react";
import { jest } from "@jest/globals";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import {
  ChatFeatures,
  chatFeature,
  FeatureNotice,
  PlainMessage,
} from "../app/components/chat-features";
jest.unstable_mockModule("@/app/store/finale", () => ({
  useFinale: { getState: () => ({}) },
}));
const { citationLinks } = await import("../app/components/source-citations");

afterEach(() => {
  jest.restoreAllMocks();
});

test("one recover action restores all affected messages without resetting the composer or a healthy editor", async () => {
  jest.spyOn(console, "error").mockImplementation(() => {});
  type Props = { content: string };
  const load = jest
    .fn<() => Promise<{ default: React.ComponentType<Props> }>>()
    .mockRejectedValueOnce(new Error("Loading chunk 75 failed"))
    .mockRejectedValueOnce(new Error("Loading chunk 75 failed"))
    .mockResolvedValue({
      default: ({ content }) => <strong>格式化{content}</strong>,
    });
  const Message = chatFeature<Props>("排版", load, PlainMessage);
  const Other = chatFeature("其他", async () => ({
    default: () => <input aria-label="独立面板" />,
  }));
  render(
    <ChatFeatures>
      <FeatureNotice />
      <input aria-label="我的输入" />
      <Message content="第一段" />
      <Message content="第二段" />
      <Other />
    </ChatFeatures>,
  );
  const retry = await screen.findByRole("button", { name: "重新加载排版" });
  expect(load).toHaveBeenCalledTimes(2);
  expect(screen.getAllByRole("status")).toHaveLength(1);
  expect(screen.getByText("第一段")).toBeVisible();
  expect(screen.getByText("第二段")).toBeVisible();
  const fields = [
    screen.getByLabelText("我的输入"),
    await screen.findByLabelText("独立面板"),
  ];
  fields.forEach((field) =>
    fireEvent.change(field, { target: { value: "原有内容" } }),
  );
  fireEvent.click(retry);
  expect(await screen.findByText("格式化第一段")).toBeVisible();
  expect(await screen.findByText("格式化第二段")).toBeVisible();
  expect(load).toHaveBeenCalledTimes(3);
  expect(screen.queryByRole("status")).toBeNull();
  fields.forEach((field) => {
    expect(field).toBeInTheDocument();
    expect(field).toHaveValue("原有内容");
  });
});

test("going online retries mounted components but does not resurrect a closed tool", async () => {
  jest.spyOn(console, "error").mockImplementation(() => {});
  const visible = jest
    .fn(async () => ({ default: () => <b>语音恢复</b> }))
    .mockRejectedValueOnce(new Error("temporary"));
  const hidden = jest
    .fn(async () => ({ default: () => <b>不应重开</b> }))
    .mockRejectedValueOnce(new Error("temporary"));
  const Voice = chatFeature("语音", visible),
    Reader = chatFeature("文件", hidden);
  const app = (open: boolean) => (
    <ChatFeatures>
      <FeatureNotice />
      <Voice />
      {open && <Reader />}
    </ChatFeatures>
  );
  const view = render(app(true));
  await waitFor(() =>
    expect(screen.getByRole("status")).toHaveTextContent("文件"),
  );
  view.rerender(app(false));
  await screen.findByRole("button", { name: "重新加载语音" });
  fireEvent(window, new Event("online"));
  expect(await screen.findByText("语音恢复")).toBeVisible();
  expect(visible).toHaveBeenCalledTimes(2);
  expect(hidden).toHaveBeenCalledTimes(1);
});

test("text fallback keeps document sources closed and displays markup literally", () => {
  const file = "[附件：试题.txt]\n```text\n这是原文\n```";
  const { container } = render(
    <PlainMessage content={"<b>保留原文</b>\n" + file} foldAttachments />,
  );
  expect(container.querySelector("b")).toBeNull();
  expect(container.querySelector("details")).not.toHaveAttribute("open");
  expect(screen.getByText("试题.txt")).toBeVisible();
  fireEvent.click(screen.getByText("试题.txt"));
  expect(container.querySelector("[data-file-source]")).toHaveTextContent(
    "这是原文",
  );
});

test("an incomplete source cannot crash its neighbours or leak a URL password", () => {
  expect(
    citationLinks([
      { url: "https://", title: "" },
      { url: "https://example.org/study", title: " " },
      { url: "https://example.org/study", title: "第二个" },
      { url: "https://user:pw@example.org/", title: "" },
      { url: "data:text/plain,test", title: "" },
      { url: "https://library.example.org", title: "  课件  " },
    ]),
  ).toEqual([
    { url: "https://example.org/study", title: "example.org" },
    { url: "https://library.example.org/", title: "课件" },
  ]);
});
