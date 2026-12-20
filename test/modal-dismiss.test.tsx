import { jest } from "@jest/globals";
import React from "react";
import {
  act,
  fireEvent,
  screen,
  render,
  waitFor,
} from "@testing-library/react";
import { CampusDialog } from "../app/components/campus-dialog";

jest.unstable_mockModule("@/app/components/emoji", () => ({
  Avatar: () => null,
}));
jest.unstable_mockModule("@/app/locales", () => ({
  default: { UI: { Confirm: "确认", Cancel: "取消" } },
}));
for (const name of ["close", "max", "min", "cancel", "confirm"]) {
  jest.unstable_mockModule("@/app/icons/" + name + ".svg", () => ({
    default: () => <svg />,
  }));
}
const { showConfirm, showPrompt } = await import("../app/components/ui-lib");

test("Escape dismisses a nested confirmation only and resolves its promise", async () => {
  const close = jest.fn();
  render(
    <CampusDialog title="上层工具" onClose={close}>
      保留工作
    </CampusDialog>,
  );
  await screen.findByRole("dialog", { name: "上层工具" });
  let result!: Promise<boolean>;
  act(() => {
    result = showConfirm("确认移除吗？");
  });
  await screen.findByText("确认移除吗？");
  fireEvent.keyDown(document, { key: "Escape", isComposing: true });
  expect(screen.getAllByRole("dialog")).toHaveLength(2);
  fireEvent.keyDown(document, { key: "Escape" });
  await expect(result).resolves.toBe(false);
  expect(close).not.toHaveBeenCalled();
  expect(screen.getAllByRole("dialog")).toHaveLength(1);
  fireEvent.keyDown(document, { key: "Escape" });
  await waitFor(() => expect(close).toHaveBeenCalledTimes(1));
});
test("cancel, X and Escape never write a prompt and do not leave an unresolved promise", async () => {
  for (const how of ["cancel", "x", "escape", "confirm"]) {
    let result!: Promise<string | null>;
    act(() => {
      result = showPrompt("编辑文字", "原文");
    });
    const box = await screen.findByRole("textbox", { name: "编辑消息内容" });
    fireEvent.input(box, { target: { value: "新内容" } });
    if (how === "escape") fireEvent.keyDown(document, { key: "Escape" });
    else
      fireEvent.click(
        screen.getByRole("button", {
          name: how === "x" ? "关闭窗口" : how === "cancel" ? "取消" : "确认",
        }),
      );
    await expect(result).resolves.toBe(how === "confirm" ? "新内容" : null);
    expect(screen.queryByRole("dialog")).toBeNull();
  }
});
