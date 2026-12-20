import type { DocumentAttachment } from "./attachments";
import { isBackupText, redactHandoff } from "./handoff-entry";

// Conservative, local checks for common copy/paste mistakes. Never log, echo or
// persist a matching value. This does not inspect images or identify individuals.
const mask = "【密钥已隐藏】";
const knownToken =
  /(?:^|[^a-z\d_-])((?:sk-(?:(?:proj|svcacct|ant)-)?[A-Za-z\d_-]{28,}|gh[pousr]_[A-Za-z\d]{30,}|github_pat_[a-z\d_]{48,}|npm_[a-z\d]{32,}))(?![a-z\d_-])/gi;
const authorization =
  /(\b(?:authorization|proxy-authorization)\s*["']?\s*[:=]\s*["']?\s*bearer[ \t]+)[a-z\d._~+\/=-]{22,}/gi;
const assignment =
  /(\b(?:OPENAI_API_KEY|AWS_SECRET_ACCESS_KEY|GITHUB_TOKEN|ANTHROPIC_API_KEY)[ \t]*["']?[ \t]*[:=][ \t]*["']?)[a-z\d_+\/=.-]{24,}/gi;
const keyBlock =
  /-----BEGIN (?:[A-Z0-9]+ )?PRIVATE KEY-----[\s\S]*?(?:-----END (?:[A-Z0-9]+ )?PRIVATE KEY-----|(?![\s\S]))/g;
export const privacyReview =
  "检测到疑似密钥或续聊密文，已在本机隐藏。尚未发送，请核对后再提交。";
export function hideCredentials(value: string) {
  if (isBackupText(value)) return "【加密漫游包已隐藏】";
  if (value.includes("C1")) value = redactHandoff(value);
  if (
    !/(?:sk-|gh[pousr]_|github_pat_|npm_|authorization|api_key|secret_access_key|github_token|private key-----)/i.test(
      value,
    )
  )
    return value;
  return value
    .replace(keyBlock, mask)
    .replace(
      knownToken,
      (whole, secret) => whole.slice(0, whole.length - secret.length) + mask,
    )
    .replace(authorization, "$1" + mask)
    .replace(assignment, "$1" + mask);
}
export function reviewAttachment(
  input: DocumentAttachment,
): DocumentAttachment {
  const text = hideCredentials(input.text);
  if (
    text === input.text &&
    (!input.revisionText ||
      hideCredentials(input.revisionText) === input.revisionText) &&
    (!input.selectedText ||
      hideCredentials(input.selectedText) === input.selectedText)
  )
    return input;
  return {
    ...input,
    text,
    revisionText: undefined,
    selectedText: undefined,
    revisionUnavailable:
      "文件含疑似密钥。请先将原件脱敏，再上传完整文档进行修订。",
    notice: [
      input.notice,
      "检测到疑似密钥或续聊密文，已在本机隐藏后用于问答。请从预览核对，原文件未改动。",
    ]
      .filter(Boolean)
      .join(" "),
  };
}
