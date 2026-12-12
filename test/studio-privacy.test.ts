import { hideCredentials, reviewAttachment } from "../app/utils/local-privacy";
const filler = "EXAMPLE".repeat(9);
test.each([
  "sk-" + "proj-" + filler,
  "github_" + "pat_" + filler,
  "npm_" + filler,
  "Authorization: Bearer " + filler,
  "OPENAI_API_KEY = '" + filler + "'",
  "-----BEGIN RSA PRIVATE KEY-----\n" +
    filler +
    "\n-----END RSA PRIVATE KEY-----",
  "-----BEGIN PRIVATE KEY-----\n" + filler,
])(
  "local redaction replaces a token, with no duplicate marking on a second pass (%#)",
  (value) => {
    const masked = hideCredentials("例子 " + value);
    expect(masked).not.toContain(filler);
    expect(masked).toContain("密钥已隐藏");
    expect(hideCredentials(masked)).toEqual(masked);
  },
);
test("logs and ordinary environment variable references are not rewritten", () => {
  const content =
    'OPENAI_API_KEY = os.getenv("OPENAI_API_KEY")\nfunction create(key){} // an exercise\nsk-short-sample';
  expect(hideCredentials(content)).toBe(content);
  const attachment = { text: content, images: [] };
  expect(reviewAttachment(attachment)).toBe(attachment);
});
test("redacting data also removes raw revision copies even when an excerpt looks safe", () => {
  const raw = "sk-" + "proj-" + filler;
  const data = {
    text: "已选段落",
    images: [],
    revisionText: "正文\n" + raw,
    selectedText: "已选段落",
    notice: "仅前 4 字",
  };
  const result = reviewAttachment(data);
  expect(result.text).toBe(data.text);
  expect(result.revisionText).toBeUndefined();
  expect(result.revisionUnavailable).toContain("密钥");
  expect(result.notice).toContain("仅前 4 字");
  expect(JSON.stringify(result)).not.toContain(filler);
  expect(data.revisionText).toContain(filler);
});
