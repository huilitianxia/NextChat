import React from "react";
import { jest } from "@jest/globals";
import { act, fireEvent, render, screen } from "@testing-library/react";
import type { CampusRequest } from "../app/utils/studio-bridge";

const openCampus = jest.fn<(request: CampusRequest) => void>();
jest.unstable_mockModule("@/app/utils/studio-bridge", () => ({ openCampus }));
const { WholeCourseButton } = await import("../app/components/whole-course");

beforeEach(() => {
  openCampus.mockClear();
});

test("retry uses the selected file once, and a late acknowledgement cannot close a new picker", () => {
  const file = new File(["demo"], "课堂.pptx");
  const done = jest.fn();
  render(<WholeCourseButton file={file} onTransfer={done} />);
  const button = screen.getByRole("button", { name: /整份课件/ });
  fireEvent.click(button);
  expect(button).toBeDisabled();
  fireEvent.click(button);
  expect(openCampus).toHaveBeenCalledTimes(1);
  const [first] = openCampus.mock.calls[0];
  act(() => first.onTransfer?.(false));
  expect(done).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "重试整份研读" }));
  const [retry] = openCampus.mock.calls[1];
  expect(retry.file).toBe(file);
  expect(retry.page).toBe("study");
  act(() => first.onTransfer?.(true));
  expect(done).not.toHaveBeenCalled();
  act(() => retry.onTransfer?.(true));
  expect(done).toHaveBeenCalledTimes(1);
});

test("leaving the picker cancels a pending handoff and ignores late success", () => {
  const done = jest.fn();
  const view = render(
    <WholeCourseButton
      file={new File(["demo"], "资料.pdf")}
      onTransfer={done}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: /整份课件/ }));
  const [request] = openCampus.mock.calls[0];
  view.unmount();
  expect(request.signal?.aborted).toBe(true);
  act(() => request.onTransfer?.(true));
  expect(done).not.toHaveBeenCalled();
});
