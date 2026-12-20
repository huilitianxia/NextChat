import { conversationTitle } from "../app/utils/conversation-title";
import type { ChatMessage } from "../app/store/chat";

const question = (content: ChatMessage["content"], topic = "新的聊天") => ({
  topic,
  messages: [{ role: "user" as const, content }],
});
test("disambiguates unnamed short chats without changing the stored title", () => {
  const s = question("  请解释声波\n  怎么传播？ ");
  expect(conversationTitle(s)).toBe("请解释声波 怎么传播？");
  expect(s.topic).toBe("新的聊天");
  expect(conversationTitle({ ...s, topic: "手动命名" })).toBe("手动命名");
  expect(conversationTitle({ topic: "", messages: [] })).toBe("新的聊天");
});
test("rendering sidebar names does not reveal file bodies or known keys", () => {
  expect(conversationTitle(question("[附件：班级花名册.xlsx]\n隐私内容"))).toBe(
    "文件问答",
  );
  expect(
    conversationTitle(question("请解读\n\n[附件：sample.pdf]\n第一章")),
  ).toBe("请解读");
  expect(conversationTitle(question("sk-" + "c".repeat(70)))).toBe(
    "【密钥已隐藏】",
  );
  expect(
    conversationTitle(question("参见 https://course.test/?token=abcdefgh")),
  ).toBe("参见 链接");
  expect(
    conversationTitle(
      question([
        {
          type: "image_url",
          image_url: { url: "data:image/jpeg;base64,BBBB" },
        },
      ]),
    ),
  ).toBe("图片问答");
  expect(Array.from(conversationTitle(question("🔍".repeat(65))))).toHaveLength(
    46,
  );
});
