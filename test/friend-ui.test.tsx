import React from "react";
import { jest } from "@jest/globals";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";

const verifyAccessCode = jest.fn<(code: string) => Promise<void>>();
const navigate = jest.fn();
let requestedTool: string | undefined;
const state = {
  friendProfile: {
    name: "老王",
    greeting: "<script>never execute</script>",
    badge: "VIP 体验官",
  },
  verifyAccessCode,
  configReady: true,
  needCode: true,
};

jest.unstable_mockModule("@/app/store", () => ({
  useAccessStore: (select: (value: typeof state) => unknown) => select(state),
}));
jest.unstable_mockModule("react-router-dom", () => ({
  useNavigate: () => navigate,
  useLocation: () => ({ state: { tool: requestedTool } }),
}));

const { AuthPage } = await import("../app/components/auth");
const { WelcomeCard } = await import("../app/components/welcome-card");
const { WorkflowGrid } = await import("../app/components/workflow-grid");

afterEach(() => {
  cleanup();
  requestedTool = undefined;
  jest.clearAllMocks();
});

test("password errors keep the user on the login page without displaying key inputs", async () => {
  verifyAccessCode.mockRejectedValueOnce(new Error("访问密码不正确"));
  render(<AuthPage />);
  const password = screen.getByLabelText("访问密码");
  expect(password).toHaveAttribute("type", "password");
  fireEvent.change(password, { target: { value: "incorrect" } });
  fireEvent.submit(
    screen.getByRole("button", { name: /进入专属空间/ }).closest("form")!,
  );
  expect(await screen.findByRole("alert")).toHaveTextContent("访问密码不正确");
  expect(verifyAccessCode).toHaveBeenCalledWith("incorrect");
  expect(navigate).not.toHaveBeenCalled();
  expect(screen.queryByText(/API Key/i)).not.toBeInTheDocument();
});

test("waits for successful server verification before entering chat and blocks duplicate submissions", async () => {
  let complete!: () => void;
  verifyAccessCode.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        complete = resolve;
      }),
  );
  render(<AuthPage />);
  fireEvent.change(screen.getByLabelText("访问密码"), {
    target: { value: "private-code" },
  });
  const form = screen
    .getByRole("button", { name: /进入专属空间/ })
    .closest("form")!;
  fireEvent.submit(form);
  fireEvent.submit(form);
  expect(screen.getByRole("button", { name: "正在验证…" })).toBeDisabled();
  expect(navigate).not.toHaveBeenCalled();
  expect(verifyAccessCode).toHaveBeenCalledTimes(1);
  complete();
  await waitFor(() =>
    expect(navigate).toHaveBeenCalledWith("/chat", { replace: true }),
  );
});

test("personalized greeting is rendered as text and the card has usable feature hints", () => {
  const { container } = render(<WelcomeCard compact />);
  expect(screen.getByText("VIP 体验官")).toBeVisible();
  expect(screen.getByRole("heading", { name: "你好 老王" })).toBeVisible();
  expect(screen.getByText("<script>never execute</script>")).toBeVisible();
  expect(container.querySelector("script")).toBeNull();
  expect(screen.getByText("图片、PDF、Word、文本与代码")).toBeVisible();
  expect(screen.getByText("回复与代码，一键复制")).toBeVisible();
  expect(
    screen.queryByRole("region", { name: "灵感起点" }),
  ).not.toBeInTheDocument();
});

test("all inspiration cards fill their prompt via the callback without submitting or changing the profile", () => {
  const onPromptSelect = jest.fn();
  const onSubmit = jest.fn((event: React.FormEvent) => event.preventDefault());
  render(
    <form onSubmit={onSubmit}>
      <WelcomeCard compact onPromptSelect={onPromptSelect} />
    </form>,
  );
  const cases = [
    ["代码排错与安全审计", ["运行日志", "权限边界", "最小修复补丁", "复杂度"]],
    ["医药精读与病例对比", ["病理机制", "鉴别诊断", "不良反应", "禁忌"]],
    ["工程推导与实验报告", ["公式推导", "量纲", "MATLAB", "误差分析"]],
    ["课件划重点与自测", ["PPT", "quiz", "flashcard", "cloze"]],
  ] as const;
  expect(screen.getByRole("region", { name: "灵感起点" })).toBeVisible();
  expect(onPromptSelect).not.toHaveBeenCalled();
  for (const [title, prompt] of cases) {
    const button = screen.getByRole("button", { name: new RegExp(title) });
    expect(button).toHaveAttribute("type", "button");
    fireEvent.click(button);
    for (const requirement of prompt)
      expect(onPromptSelect).toHaveBeenLastCalledWith(
        expect.stringContaining(requirement),
      );
  }
  expect(onPromptSelect).toHaveBeenCalledTimes(4);
  expect(onSubmit).not.toHaveBeenCalled();
  expect(screen.getByText("VIP 体验官")).toBeVisible();
  expect(screen.getByText("<script>never execute</script>")).toBeVisible();
});

test("the welcome card still renders its children without exposing chat-only inspiration actions", () => {
  render(
    <WelcomeCard>
      <button type="button">开始新对话</button>
    </WelcomeCard>,
  );
  expect(screen.getByRole("button", { name: "开始新对话" })).toBeVisible();
  expect(
    screen.queryByRole("region", { name: "灵感起点" }),
  ).not.toBeInTheDocument();
});

test("workflow grid pins the major, collapses to six, and expands filters without sending", () => {
  const onSelect = jest.fn();
  render(<WorkflowGrid major="security" onSelect={onSelect} />);
  const toggle = screen.getByRole("button", { name: /展开全部 14 个模板/ });
  const cards = () =>
    within(
      document.getElementById(toggle.getAttribute("aria-controls")!)!,
    ).getAllByRole("button");
  expect(cards()).toHaveLength(6);
  expect(cards()[0]).toHaveTextContent("防御代码审计");
  expect(cards()[1]).toHaveTextContent("CTF 原理复盘");
  expect(within(cards()[0]).getByText("本专业推荐")).toBeVisible();
  fireEvent.click(toggle);
  expect(cards()).toHaveLength(14);
  expect(toggle).toHaveAttribute("aria-expanded", "true");
  fireEvent.click(screen.getByRole("button", { name: "电气" }));
  expect(cards()).toHaveLength(2);
  expect(
    screen.queryByRole("button", { name: /收起模板/ }),
  ).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "全部模板" }));
  expect(cards()).toHaveLength(6);
  expect(onSelect).not.toHaveBeenCalled();
});

test("the study home keeps two relevant templates handy and all specialties accessible", () => {
  const onSelect = jest.fn();
  render(<WorkflowGrid suggested major="ee" onSelect={onSelect} />);
  const toggle = screen.getByRole("button", { name: /全部 14 个模板/ });
  const templates = within(
    document.getElementById(toggle.getAttribute("aria-controls")!)!,
  );
  expect(templates.getAllByRole("button")).toHaveLength(2);
  expect(templates.getByRole("button", { name: /电路与频响/ })).toBeVisible();
  fireEvent.click(toggle);
  expect(templates.getAllByRole("button")).toHaveLength(14);
  fireEvent.click(screen.getByRole("button", { name: "医学" }));
  expect(templates.getByRole("button", { name: /病例学习/ })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: /收起模板/ }));
  expect(templates.getByRole("button", { name: /电路与频响/ })).toBeVisible();
  expect(onSelect).not.toHaveBeenCalled();
});

test("architecture card locks its specialist before opening the picker; selecting a valid file passes its image without auto-send", async () => {
  const onSelect = jest.fn();
  render(<WorkflowGrid major="architecture" onSelect={onSelect} />);
  const input = screen.getByLabelText("选择建筑精修图片") as HTMLInputElement;
  const click = jest.spyOn(input, "click");
  fireEvent.click(screen.getByRole("button", { name: /建筑图像精修/ }));
  expect(click).toHaveBeenCalledTimes(1);
  expect(onSelect).toHaveBeenCalledTimes(1);
  expect(onSelect).toHaveBeenCalledWith("arch-edit", expect.any(String));
  fireEvent.change(input, {
    target: {
      files: [new File(["test-image"], "building.png", { type: "image/png" })],
    },
  });
  await waitFor(() =>
    expect(onSelect).toHaveBeenCalledWith(
      "arch-edit",
      expect.any(String),
      expect.stringMatching(/^data:image\/png;base64,/),
    ),
  );
  click.mockRestore();
});

test.each([
  ["vault", "/chat?tool=vault"],
  ["models", "/chat?tool=models"],
  ["toolbox", "/chat?tool=toolbox"],
  ["viewer&submit=test", "/chat"],
  ["https://other.example", "/chat"],
])("opens only an allowed tool after sign-in for %s", async (tool, next) => {
  requestedTool = tool;
  verifyAccessCode.mockResolvedValueOnce(undefined);
  render(<AuthPage />);
  fireEvent.change(screen.getByLabelText("访问密码"), {
    target: { value: "fixture" },
  });
  fireEvent.submit(
    screen.getByRole("button", { name: /进入专属空间/ }).closest("form")!,
  );
  await waitFor(() =>
    expect(navigate).toHaveBeenCalledWith(next, { replace: true }),
  );
});
