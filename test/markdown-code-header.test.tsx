import React from "react";
import { jest } from "@jest/globals";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";

const copy = jest.fn<(text: string) => Promise<boolean>>();
const config = { enableArtifacts: true, enableCodeFold: true };
const session = { mask: { enableArtifacts: true, enableCodeFold: true } };

jest.unstable_mockModule("@/app/utils", () => ({
  copyToClipboard: copy,
  useWindowSize: () => ({ width: 1000, height: 800 }),
}));
jest.unstable_mockModule("@/app/store", () => ({
  useChatStore: (
    select: (s: {
      currentSessionIndex: number;
      sessions: (typeof session)[];
    }) => unknown,
  ) => select({ currentSessionIndex: 0, sessions: [session] }),
}));
jest.unstable_mockModule("@/app/store/config", () => ({
  useAppConfig: (select: (s: typeof config) => unknown) => select(config),
}));
jest.unstable_mockModule("@/app/locales", () => ({
  default: { NewChat: { More: "展开代码" } },
}));
jest.unstable_mockModule("@/app/components/ui-lib", () => ({
  showImageModal: jest.fn(),
}));
jest.unstable_mockModule("@/app/components/artifacts", () => ({
  ArtifactsShareButton: () => <button>下载 HTML</button>,
}));
jest.unstable_mockModule("@/app/components/simulation-image", () => ({
  default: ({ alt }: { alt: string }) => <span>{alt}</span>,
}));
for (const name of ["three-dots", "copy", "confirm"]) {
  jest.unstable_mockModule(`@/app/icons/${name}.svg`, () => ({
    default: () => <svg />,
  }));
}

const { MarkdownContent, PreCode } = await import("../app/components/markdown");

test("streaming keeps earlier paragraphs and links mounted while adding later text", () => {
  const first = "复习要点 [教材](https://school.example/book)\n\n";
  const { container, rerender } = render(
    <MarkdownContent content={first + "下一段"} streaming />,
  );
  const para = container.querySelector("p")!;
  const link = container.querySelector("a")!;
  expect(para.getAttribute("dir")).toBe("auto");
  expect(link.getAttribute("rel")).toContain("noopener");
  rerender(<MarkdownContent content={first + "下一段继续"} streaming />);
  expect(container.querySelector("p")).toBe(para);
  expect(container.querySelector("a")).toBe(link);
  rerender(<MarkdownContent content={first + "下一段继续，回答完毕。"} />);
  expect(container.querySelector("p")).toBe(para);
  expect(link.isConnected).toBe(true);
});

beforeEach(() => {
  jest.useFakeTimers();
  copy.mockResolvedValue(true);
  config.enableArtifacts = true;
});
afterEach(() => {
  cleanup();
  jest.useRealTimers();
  jest.restoreAllMocks();
  jest.clearAllMocks();
});

test("renders a language header outside pre and copies only complete raw highlighted code", async () => {
  const code = "const answer = 42;\nconsole.log(answer);\n";
  const { container } = render(
    <MarkdownContent content={`\`\`\`typescript\n${code}\`\`\``} />,
  );
  expect(screen.getByText("TypeScript")).toBeInTheDocument();
  const button = screen.getByRole("button", { name: "复制代码" });
  expect(button.closest("pre")).toBeNull();
  expect(container.querySelector("pre > code")?.textContent).toBe(code);
  await act(async () => {
    fireEvent.click(button);
  });
  expect(copy).toHaveBeenCalledWith(code);
  expect(screen.getByRole("button", { name: "已复制" })).toBeInTheDocument();
  act(() => jest.advanceTimersByTime(2000));
  expect(screen.getByRole("button", { name: "复制代码" })).toBeInTheDocument();
});

test("shows plain text fallback without adding a header to inline code", () => {
  const { container } = render(
    <MarkdownContent
      content={"Use `inline` first.\n\n```\nplain words\n```"}
    />,
  );
  expect(screen.getByText("纯文本")).toBeInTheDocument();
  expect(container.querySelectorAll(".code-block-header")).toHaveLength(1);
  expect(container.querySelector("p > code")?.textContent).toBe("inline");
});

test("failed copy never claims success", async () => {
  copy.mockResolvedValueOnce(false);
  render(
    <PreCode>
      <code className="language-python">print(1)</code>
    </PreCode>,
  );
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "复制代码" }));
  });
  expect(screen.queryByRole("button", { name: "已复制" })).toBeNull();
});

test("streamed code updates reset copied state and copy the latest complete content", async () => {
  const { rerender } = render(
    <MarkdownContent content={"```js\nconst value ="} />,
  );
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "复制代码" }));
  });
  expect(screen.getByRole("button", { name: "已复制" })).toBeInTheDocument();
  rerender(<MarkdownContent content={"```js\nconst value = 42;\n```"} />);
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "复制代码" }));
  });
  expect(copy).toHaveBeenLastCalledWith("const value = 42;\n");
});

test("folding keeps raw code complete and expansion available", async () => {
  const height = jest
    .spyOn(HTMLElement.prototype, "scrollHeight", "get")
    .mockReturnValue(700);
  const code = "console.log('long');\n".repeat(60);
  const { container } = render(
    <MarkdownContent content={`\`\`\`js\n${code}\`\`\``} />,
  );
  const element = container.querySelector("pre > code");
  expect(element).toHaveStyle({ maxHeight: "400px" });
  const expand = container.querySelector(
    ".show-hide-button button",
  ) as HTMLElement;
  expect(expand).not.toBeNull();
  fireEvent.click(expand);
  expect(element).toHaveStyle({ maxHeight: "none" });
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "复制代码" }));
  });
  expect(copy).toHaveBeenCalledWith(code);
  height.mockRestore();
});

test("HTML preview stays separate from the code header and respects its setting", async () => {
  const code = "<div>Hello</div>\n";
  const { rerender } = render(
    <MarkdownContent content={`\`\`\`html\n${code}\`\`\``} />,
  );
  const preview = await screen.findByTitle("HTML 图表预览");
  expect(preview).toHaveAttribute("sandbox", "allow-scripts");
  expect(preview.getAttribute("srcdoc")).toContain("<div>Hello</div>");
  expect(screen.getByRole("tab", { name: "预览" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  fireEvent.click(screen.getByRole("tab", { name: "代码" }));
  expect(screen.getByRole("button", { name: "复制代码" })).toBeVisible();
  expect(preview).not.toBeVisible();
  fireEvent.click(screen.getByRole("tab", { name: "预览" }));
  expect(screen.getByTitle("HTML 图表预览")).toBe(preview);
  expect(screen.getByRole("button", { name: "下载 HTML" })).toBeInTheDocument();
  config.enableArtifacts = false;
  rerender(
    <MarkdownContent content={`\`\`\`html\n${code}<!-- updated -->\n\`\`\``} />,
  );
  expect(screen.queryByTitle("HTML 图表预览")).toBeNull();
});

test("a streaming fence mounts only after closure and keeps its frame through completion", async () => {
  const opening =
    '```svg\n<svg viewBox="0 0 10 10"><path d="M0 0L10 10"/></svg>\n';
  const closed = opening + "```\n";
  const { rerender } = render(<MarkdownContent streaming content={opening} />);
  expect(screen.getByText("图形生成中…")).toBeVisible();
  expect(screen.queryByTitle("SVG 图形预览")).toBeNull();
  rerender(<MarkdownContent streaming content={closed.trimEnd()} />);
  expect(screen.queryByTitle("SVG 图形预览")).toBeNull();
  const frame = await screen.findByTitle("SVG 图形预览");
  const source = frame.getAttribute("srcdoc");
  rerender(<MarkdownContent streaming content={closed + "\n说明"} />);
  rerender(<MarkdownContent content={closed + "\n说明完成。"} />);
  expect(screen.getByTitle("SVG 图形预览")).toBe(frame);
  expect(frame.getAttribute("srcdoc")).toBe(source);
});

test("completed messages show valid unclosed plots and leave plain HTML examples as code", async () => {
  const svg = "```svg\n<svg><text>R1</text></svg>";
  const { rerender } = render(<MarkdownContent streaming content={svg} />);
  expect(screen.queryByTitle("SVG 图形预览")).toBeNull();
  rerender(<MarkdownContent content={svg} />);
  expect(await screen.findByTitle("SVG 图形预览")).toBeInTheDocument();
  rerender(<MarkdownContent content={"```html\n这里没有 HTML 标签\n```"} />);
  expect(screen.queryByTitle("HTML 图表预览")).toBeNull();
  expect(screen.getByRole("button", { name: "复制代码" })).toBeVisible();
});

test("Mermaid preview receives raw diagram text and clears when its code becomes plain text", async () => {
  const { rerender } = render(
    <MarkdownContent content={"```mermaid\ngraph TD\n  A --> B\n```"} />,
  );
  const frame = await screen.findByTitle("Mermaid 图表预览");
  expect(frame.getAttribute("sandbox")).toBe("allow-scripts");
  expect(frame.getAttribute("srcdoc")).toContain("A --> B");
  expect(frame.getAttribute("srcdoc")).toContain("/toolkit/mermaid.min.js");
  rerender(<MarkdownContent content={"```text\nplain\n```"} />);
  await act(async () => {
    jest.advanceTimersByTime(600);
  });
  expect(screen.queryByTitle("Mermaid 图表预览")).toBeNull();
});

test("Mermaid waits for fence closure, then falls back to copyable source on a renderer error", async () => {
  const raw = "flowchart TD\nA --[";
  const { rerender } = render(
    <MarkdownContent streaming content={"```mermaid\n" + raw} />,
  );
  expect(screen.queryByTitle("Mermaid 图表预览")).toBeNull();
  rerender(<MarkdownContent content={"```mermaid\n" + raw + "\n```"} />);
  const frame = (await screen.findByTitle(
    "Mermaid 图表预览",
  )) as HTMLIFrameElement;
  const token = /const token = "([^"]+)"/.exec(frame.srcdoc)![1];
  await act(async () => {
    window.dispatchEvent(
      new MessageEvent("message", {
        source: frame.contentWindow,
        origin: "null",
        data: { type: "diagram-invalid", token },
      }),
    );
  });
  expect(screen.getByRole("alert")).toHaveTextContent("Mermaid 语法有误");
  expect(screen.getByRole("button", { name: "复制代码" })).toBeVisible();
  expect(document.querySelector("pre code")?.textContent).toContain(raw);
});

test("ordinary raw HTML and unsafe markdown links remain sanitized", () => {
  // react-markdown 8 replaces unsafe targets with an inert javascript:void(0).
  jest.spyOn(console, "error").mockImplementation(() => {});
  const { container } = render(
    <MarkdownContent
      content={"<script>alert(1)</script>\n\n[unsafe](javascript:alert(1))"}
    />,
  );
  expect(container.querySelector("script")).toBeNull();
  expect(container.querySelector("a")?.getAttribute("href")).toBe(
    "javascript:void(0)",
  );
});
