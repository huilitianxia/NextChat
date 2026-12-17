import { protect } from "../engine/notes.js";
const scrub = (t) =>
  protect(String(t || "").normalize("NFC"))
    .replace(/[\u200b\ufeff]/g, "")
    .replace(/[\t \u3000]+/g, " ")
    .replace(/([\u3400-\u9fff]) +(?=[\u3400-\u9fff])/g, "$1")
    .trim();
const words = (t) =>
  Array.from(
    new Set(
      String(t)
        .split(/[，,、;；\n]/)
        .map(scrub)
        .filter(Boolean),
    ),
  );

export function keywords(raw) {
  const keys = words(raw);
  if (!keys.length) throw Error("先写一个要背的词，或点下方课件里的词。");
  if (keys.length > 16) throw Error("一次先练 16 个词以内，剩下的可以另存一组。");
  if (
    keys.some((w) => w.length < 2 || w.length > 32 || !/\p{L}/u.test(w) || w.includes("已遮挡疑似"))
  )
    throw Error("每个词请写 2 到 32 个字，至少含一个汉字或字母。多个词用逗号隔开。");
  return keys;
}
const pieces = (t) =>
  scrub(t)
    .split(/[\r\n]+|(?<=[。！？；!?])|(?<=\.) (?=[A-Z])/u)
    .map((s) => s.trim())
    .filter(Boolean);
const valid = (t) => t && !/已遮挡疑似|https?:\/\/|\/www\.|\bwww\.|\S+@\S+|1[3456789]\d{9}/i.test(t);
// Do not turn a small piece of a longer English word into a term.
function locate(s, term) {
  let i = s.indexOf(term);
  while (i >= 0) {
    const start = /^[A-Za-z0-9]/.test(term) && /[A-Za-z0-9]/.test(s[i - 1] || "");
    const end = /[A-Za-z0-9]$/.test(term) && /[A-Za-z0-9]/.test(s[i + term.length] || "");
    if (!start && !end) return i;
    i = s.indexOf(term, i + 1);
  }
  return -1;
}
function pair(line, term) {
  const found = locate(line, term);
  if (found < 0 || !valid(line)) return null;
  // Quote a contiguous excerpt. If cropped, mark both incomplete ends.
  let left = Math.max(0, Math.min(found - 57, line.length - 151)),
    right = Math.min(line.length, left + 151);
  if (left > 0 && /[\udc00-\udfff]/.test(line[left])) left--;
  if (right < line.length && /[\udc00-\udfff]/.test(line[right])) right++;
  const quote = (left ? "…" : "") + line.slice(left, right) + (right < line.length ? "…" : "");
  const parts = quote.split(term);
  if (parts.length > 5 || parts.join("").replace(/[^\p{L}\p{N}]/gu, "").length < 6) return null;
  const q = parts.join("＿＿＿").replace(/^(?:思考|练习|自测)(?:[：: ]+|(?=[\u3400-\u9fff]{3}))/, "");
  // Section instructions and lists rarely have a unique recoverable answer.
  if (/^(?:整理|预习|复习|阅读|背诵|请看|详见).*[、，].*[、，]/.test(q)) return null;
  if (q.length > 174 || q.includes(term)) return null;
  const rank =
    Number(
      /定义|是指|称为|用于|表示|称作|叫作|影响|相同|不同|描述|关系|等于|区别|因为|例如|导致|因此|需要/.test(
        line,
      ),
    ) *
      2 +
    Number(/[。.!！]$/.test(line)) +
    Number(parts.length === 2) +
    Number(line.length > 12) -
    Number(line.length > 145);
  return { q, quote, rank, term };
}

export function wordHints(entries) {
  const hints = new Set();
  for (const e of entries) {
    if (!e.usable || !e.title) continue;
    const x = scrub(e.title).replace(/^(?:第[一二三四五六七八九十\d]+[章节讲]|[0-9.、]+)\s*/, "");
    if (
      x.length < 2 ||
      x.length > 14 ||
      !valid(x) ||
      !/[a-zA-Z\u3400-\u9fff]/.test(x) ||
      /[，,、;；。?？:：]/.test(x)
    )
      continue;
    if (pieces(e.p.text).some((t) => pair(t, x))) hints.add(x);
    if (hints.size === 6) break;
  }
  return Array.from(hints);
}

export function clozeCards(entries, keys, allowUncertain = false) {
  const data = [],
    used = new Set(),
    found = new Set();
  let hidden = 0;
  for (const e of entries) {
    if (!e.usable || !e.p.text) continue;
    const sentences = pieces(e.p.text);
    for (const term of keys) {
      let best = null;
      for (const line of sentences) {
        const candidate = pair(line, term);
        if (!candidate || used.has(candidate.q)) continue;
        if (!best || candidate.rank > best.rank) best = candidate;
      }
      if (!best) continue;
      if (e.needs && !allowUncertain) {
        hidden++;
        continue;
      }
      used.add(best.q);
      found.add(term);
      const question = `第 ${e.p.n} 页${e.needs ? "（待核对）" : ""}　${best.q}`;
      const answer = term + "　｜　原文　" + best.quote;
      data.push({
        n: e.p.n,
        star: e.p.star,
        grade: 0,
        check: e.needs,
        row: [question, answer, "未练习"],
      });
      if (data.length > 300) return { data, hidden, overflow: true, absent: [] };
    }
  }
  return { data, hidden, absent: keys.filter((t) => !found.has(t)) };
}
