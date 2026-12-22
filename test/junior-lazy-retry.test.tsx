import React, { lazy, Suspense } from "react";
import { jest } from "@jest/globals";
import { render, screen, fireEvent } from "@testing-library/react";
// Next 14 App Router's dynamic wrapper uses React.lazy, not the legacy retry subscription.
jest.unstable_mockModule("next/dynamic", () => ({
  default: (
    loader: () => Promise<{ default: React.ComponentType<any> }>,
    options: { loading: React.ComponentType },
  ) => {
    const Loaded = lazy(loader);
    const Loading = options.loading;
    return function AppRouterDynamic(props: any) {
      return (
        <Suspense fallback={<Loading />}>
          <Loaded {...props} />
        </Suspense>
      );
    };
  },
}));
const { lazyModal } = await import("../app/components/lazy-modal");
test("uncached tools can be cancelled while opening without flashing on fast loads", async () => {
  const onClose = jest.fn();
  const Pending = lazyModal<{ onClose: () => void }>(
    () => new Promise(() => {}),
    "课件工具",
  );
  const view = render(<Pending onClose={onClose} />);
  expect(screen.queryByRole("status")).toBeNull();
  expect(await screen.findByRole("status")).toHaveTextContent(
    "正在打开课件工具",
  );
  const current = jest.fn();
  view.rerender(<Pending onClose={current} />);
  fireEvent.click(screen.getByRole("button", { name: "取消打开课件工具" }));
  expect(onClose).not.toHaveBeenCalled();
  expect(current).toHaveBeenCalledTimes(1);
  view.unmount();
  expect(screen.queryByRole("status")).toBeNull();
  const Fast = lazyModal(
    async () => ({ default: () => <div>就绪</div> }),
    "已缓存",
  );
  render(<Fast />);
  await screen.findByText("就绪");
  expect(screen.queryByRole("status")).toBeNull();
});
test("manual retry replaces a rejected React.lazy promise, then stays mounted across parent updates", async () => {
  const errors = jest.spyOn(console, "error").mockImplementation(() => {});
  type FixtureModule = { default: React.ComponentType<{ value: number }> };
  const loader = jest
    .fn<() => Promise<FixtureModule>>()
    .mockRejectedValueOnce(new Error("Loading chunk 7 failed"))
    .mockRejectedValueOnce(new Error("Loading chunk 7 failed"))
    .mockResolvedValue({
      default: ({ value }) => (
        <label>
          Loaded input
          <input defaultValue={String(value)} />
        </label>
      ),
    });
  const Safe = lazyModal(loader, "测试工具"),
    view = render(<Safe value={1} />);
  await screen.findByRole("button", { name: "重新加载组件" });
  expect(loader).toHaveBeenCalledTimes(2);
  fireEvent.click(screen.getByRole("button", { name: "重新加载组件" }));
  const input = await screen.findByLabelText("Loaded input");
  fireEvent.change(input, { target: { value: "keep draft" } });
  view.rerender(<Safe value={2} />);
  expect(screen.getByLabelText("Loaded input")).toHaveValue("keep draft");
  expect(loader).toHaveBeenCalledTimes(3);
  errors.mockRestore();
  sessionStorage.clear();
});
