import React from "react";
import { modelLabel } from "../app/utils/model-label";
import { jest } from "@jest/globals";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";

const state = {
  friendProfile: {
    name: "小林",
    major: "ee",
    badge: "电气工程",
    greeting: "今天想讨论什么？",
  },
};
jest.unstable_mockModule("@/app/store", () => ({
  useAccessStore: (select: (value: typeof state) => unknown) => select(state),
}));
const { WelcomeCard } = await import("../app/components/welcome-card");
const { WORKFLOWS } = await import("../app/config/workflow-templates");
afterEach(cleanup);

function welcome() {
  const onPromptSelect = jest.fn();
  const onAction = jest.fn();
  const onWorkflowSelect = jest.fn();
  render(
    <WelcomeCard compact {...{ onAction, onPromptSelect, onWorkflowSelect }} />,
  );
  return { onAction, onPromptSelect, onWorkflowSelect };
}

test("the first view offers exactly four launch actions and one set of suggestions", () => {
  const { onAction, onPromptSelect, onWorkflowSelect } = welcome();
  const actions = within(
    screen.getByRole("region", { name: "学习与创作" }),
  ).getAllByRole("button");
  expect(actions).toHaveLength(4);
  for (const action of actions) fireEvent.click(action);
  expect(onAction.mock.calls).toEqual([
    ["photo"],
    ["files"],
    ["slides"],
    ["image"],
  ]);
  expect(screen.getByRole("button", { name: "常用任务" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(
    screen.queryByRole("region", { name: "工作流模板" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "换一句鼓励" }),
  ).not.toBeInTheDocument();
  expect(onPromptSelect).not.toHaveBeenCalled();
  expect(onWorkflowSelect).not.toHaveBeenCalled();
});

test("switching suggestion sets leaves the composer alone until a specific item is chosen", () => {
  const { onPromptSelect, onWorkflowSelect } = welcome();
  const examples = screen.getByRole("button", { name: "体验示例" });
  fireEvent.click(examples);
  expect(examples).toHaveAttribute("aria-pressed", "true");
  expect(
    screen.queryByRole("button", { name: /工程推导与实验报告/ }),
  ).not.toBeInTheDocument();
  expect(onPromptSelect).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: /对比三组阶跃响应/ }));
  expect(onPromptSelect).toHaveBeenCalledWith(
    expect.stringContaining("峰值时间"),
  );
  fireEvent.click(screen.getByRole("button", { name: "常用任务" }));
  expect(
    screen.queryByRole("button", { name: /对比三组阶跃响应/ }),
  ).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /工程推导与实验报告/ }));
  expect(onPromptSelect).toHaveBeenLastCalledWith(
    expect.stringContaining("量纲"),
  );
  expect(onPromptSelect).toHaveBeenCalledTimes(2);
  expect(onWorkflowSelect).not.toHaveBeenCalled();
});

test("professional templates are revealed on demand, ranked by major, filterable and dismissible", () => {
  const { onWorkflowSelect, onPromptSelect } = welcome();
  fireEvent.click(screen.getByRole("button", { name: /全部 .* 个模板/ }));
  const shelf = within(screen.getByRole("region", { name: "工作流模板" }));
  expect(
    screen.queryByRole("button", { name: /课件划重点与自测/ }),
  ).not.toBeInTheDocument();
  const list = shelf
    .getAllByRole("button")
    .filter((b) => b.querySelector("strong"));
  expect(list).toHaveLength(WORKFLOWS.length);
  expect(list[0]).toHaveTextContent("电路与频响");
  fireEvent.click(shelf.getByRole("button", { name: "医学" }));
  expect(
    shelf.queryByRole("button", { name: /电路与频响/ }),
  ).not.toBeInTheDocument();
  expect(onWorkflowSelect).not.toHaveBeenCalled();
  fireEvent.click(shelf.getByRole("button", { name: /病例学习/ }));
  expect(onWorkflowSelect).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button", { name: "收起模板" }));
  expect(
    screen.queryByRole("region", { name: "工作流模板" }),
  ).not.toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: /课件划重点与自测/ }),
  ).toBeVisible();
  expect(onPromptSelect).not.toHaveBeenCalled();
});

test("model labels follow the configured name and retain custom display titles", () => {
  expect(modelLabel("gpt-6.3-astra")).toBe("6.3 Astra");
  expect(modelLabel("gpt-6.2-sol")).toBe("6.2 Sol");
  expect(modelLabel("gpt-6-luna")).toBe("6 Luna");
  expect(modelLabel("local-course-model", "课程模型")).toBe("课程模型");
  expect(modelLabel("local-course-model")).toBe("local-course-model");
});
