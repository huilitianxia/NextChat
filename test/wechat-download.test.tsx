import { jest } from "@jest/globals";
import { fireEvent, render, screen } from "@testing-library/react";
import {
  isWeChatBrowser,
  WeChatDownloadHint,
} from "../app/components/wechat-download";

test.each([
  ["Mozilla/5.0 (iPhone) MicroMessenger/8.0 Mobile", true],
  ["Mozilla/5.0 (Linux; Android) micromessenger/8.0", true],
  ["Mozilla/5.0 (iPhone) Safari/605.1", false],
])("detects the embedded browser in %s", (agent, expected) => {
  expect(isWeChatBrowser(agent as string)).toBe(expected);
});

test("keeps selectable text when both clipboard mechanisms are blocked", async () => {
  const original = Object.getOwnPropertyDescriptor(navigator, "clipboard");
  const writeText = jest
    .fn<(text: string) => Promise<void>>()
    .mockRejectedValue(new Error("blocked"));
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText },
  });
  try {
    render(<WeChatDownloadHint text={"九点\n第二页签字栏"} />);
    fireEvent.click(screen.getByRole("button", { name: "复制纯文本" }));
    expect(await screen.findByRole("textbox")).toHaveValue(
      "九点\n第二页签字栏",
    );
    expect(writeText).toHaveBeenCalledWith("九点\n第二页签字栏");
  } finally {
    if (original) Object.defineProperty(navigator, "clipboard", original);
    else Reflect.deleteProperty(navigator, "clipboard");
  }
});
