import {
  captureTurn,
  pageStart,
  readingLocation,
  rememberReading,
  revealTurn,
  visibleHeadings,
} from "../app/utils/chat-navigation";

function windowFixture() {
  const list = document.createElement("div");
  list.innerHTML =
    '<div id="turn-above"></div><div id="turn-visible"><div class="markdown-body"><h2>章节</h2></div></div>';
  document.body.appendChild(list);
  Object.defineProperty(list, "clientHeight", { value: 650 });
  list.scrollTop = 450;
  const [above, visible] = Array.from(list.children);
  const heading = visible.querySelector("h2")!;
  const box = (top: number, height = 110) =>
    ({ top, bottom: top + height }) as DOMRect;
  list.getBoundingClientRect = () => box(50, 650);
  above.getBoundingClientRect = () => box(-120);
  visible.getBoundingClientRect = () => box(31);
  heading.getBoundingClientRect = () => box(322);
  return { list, visible, heading };
}

afterEach(() => document.body.replaceChildren());

test("only position pages containing real turns even after deletion or empty history", () => {
  expect(pageStart(100, 0, 15)).toBe(0);
  expect(pageStart(78, 100, 15)).toBe(78);
  expect(pageStart(112, 100, 15)).toBe(85);
  expect(pageStart(-10, 100, 15)).toBe(0);
});

test("prepending turns preserves the clipped first visible message even after clamping", () => {
  const { list, visible } = windowFixture();
  const restore = captureTurn(list);
  list.scrollTop = 200;
  visible.getBoundingClientRect = () =>
    ({ top: 2451, bottom: 2590 }) as DOMRect;
  restore?.();
  expect(list.scrollTop).toBe(2620);
  const again = captureTurn(list);
  visible.remove();
  again?.();
  expect(list.scrollTop).toBe(2620);
});

test("focuses only the requested heading, removes temporary markers and respects manual scroll", () => {
  const { list, heading } = windowFixture();
  const where = {
    sessionId: "course",
    messageId: "visible",
    kind: "全文" as const,
    heading: 0,
  };
  const cleanup = revealTurn(list, where, () => true);
  expect(list.scrollTop).toBe(708);
  expect(heading.hasAttribute("data-collected")).toBe(true);
  cleanup?.();
  expect(heading.hasAttribute("data-collected")).toBe(false);
  revealTurn(list, where, () => false)?.();
  expect(list.scrollTop).toBe(708);
});

test("a tab can restore its clipped position without storing conversation text or marking a search result", () => {
  const { list, visible } = windowFixture();
  const key = "reading-own-thread";
  rememberReading(key, list, false);
  const where = readingLocation(key, "own-thread");
  expect(where).toMatchObject({
    messageId: "visible",
    offset: -19,
    sessionId: "own-thread",
  });
  expect(sessionStorage.getItem(key)).not.toContain("章节");
  visible.getBoundingClientRect = () => ({ top: 500, bottom: 655 }) as DOMRect;
  const stop = revealTurn(list, where!, () => true);
  expect(list.scrollTop).toBe(919);
  expect(list.querySelector("[data-collected]")).toBeNull();
  stop?.();
  rememberReading(key, list, true);
  expect(readingLocation(key, "own-thread")).toBeUndefined();
});
test("heading order skips hidden reasoning, indented code and nested fences", () => {
  const text = [
    "<think>",
    "# 草稿",
    "</think>",
    "# 声学基础",
    "    ## 注释",
    "~~~~md",
    "## 代码中的例子",
    "~~~",
    "# 仍在代码内",
    "~~~~",
    "  ## 测量",
    "~~~",
    "## 未闭合代码",
  ].join("\n");
  expect(visibleHeadings(text)).toEqual(["声学基础", "测量"]);
});
