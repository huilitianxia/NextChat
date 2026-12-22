import type { ChatMessage, ChatSession } from "../store/chat";
import { conversationTitle } from "./conversation-title";
import { hideCredentials } from "./local-privacy";
import { attachmentPreview } from "./attachment-policy";
import { codeBlocks, hasTables } from "./doc-io";
import { presentationKey, readSlideReply } from "./deck-schema";
import { parseQuiz } from "./quiz";
import { quizKey, quizTotals } from "./quiz-progress";
import { reuseAnswer } from "./study-export";
import { splitReasoning } from "./reasoning";
import { readExportReport } from "./report-protocol";

export const KINDS = [
  "演示稿",
  "报告",
  "自测",
  "图片",
  "资料",
  "图表",
] as const;
export type StudyKind = (typeof KINDS)[number] | "全文";
export type StudyLocation = {
  sessionId: string;
  messageId: string;
  kind: StudyKind;
};
export type MessageFilters = {
  scope: "all" | "current" | "pinned";
  source: "any" | "user" | "assistant" | "files";
};
// Keep the search visit in memory, by IDs only. Nothing is added to chat
// history, the model context, synced transcripts or the browser address.
export type SearchVisit = MessageFilters & {
  query: string;
  count: number;
  positions: StudyLocation[];
  cursor: number;
  hasMore: boolean;
};
export type CollectedItem = StudyLocation & {
  topic: string;
  title: string;
  detail: string;
  date: string;
  sortTime: number;
  wrong?: number;
};
type CollectionSession = Pick<
  ChatSession,
  "messages" | "id" | "topic" | "lastUpdate" | "pinned"
>;
function words(m: ChatMessage) {
  return typeof m.content === "string"
    ? m.content
    : Array.isArray(m.content)
    ? m.content
        .filter((p) => p.type === "text")
        .map((p) => (p.type === "text" ? p.text : ""))
        .join("\n")
    : "";
}
function title(text: string, topic: string) {
  return (text.match(/^#{1,3}\s+(.+)$/m)?.[1] || topic || "学习记录")
    .replace(/[*_`]/g, "")
    .slice(0, 120);
}
export function savedWork(sessions: readonly CollectionSession[]) {
  const items: CollectedItem[] = [];
  for (const session of sessions) {
    let lastRequest = "";
    const topic = conversationTitle(session);
    for (const [i, m] of session.messages.entries()) {
      if (
        m.isError ||
        m.streaming ||
        !m.id ||
        !["assistant", "user"].includes(m.role)
      )
        continue;
      const raw = words(m);
      const date = String(m.date || "").slice(0, 40);
      const time = Date.parse(date);
      const add = (
        kind: StudyKind,
        title: string,
        detail: string,
        wrong?: number,
      ) => {
        items.push({
          sessionId: session.id,
          messageId: m.id,
          kind,
          topic,
          title: title.trim().slice(0, 150) || topic,
          detail,
          date,
          sortTime: Number.isFinite(time)
            ? time
            : session.lastUpdate - (session.messages.length - i),
          wrong,
        });
      };
      if (m.role === "user") {
        const material = raw.includes("[附件：")
          ? attachmentPreview(raw)
          : undefined;
        lastRequest = (material?.question || raw).slice(0, 500);
        if (material?.files.length)
          add(
            "资料",
            material.files.map((file) => file.name).join("、"),
            material.files.length +
              " 份已导入材料 · " +
              material.files
                .reduce((sum, file) => sum + file.characters, 0)
                .toLocaleString() +
              " 字符",
          );
        continue;
      }
      if (m.imageRevision?.after) {
        add(
          "图片",
          m.imageRevision.prompt || topic,
          m.imageRevision.before ? "图片精修" : "生成配图",
        );
        continue;
      }
      if (!raw.trim()) continue;
      const body = raw.includes("<think") ? splitReasoning(raw).answer : raw;
      const report = m.reportDraft
        ? { ...m.reportDraft, complete: true }
        : readExportReport(body, lastRequest);
      if (report?.complete)
        add(
          "报告",
          report.title,
          (m.reportDraft ? "已改稿 · " : "") + "可导出 Word 或 PDF",
        );
      const deck =
        m.presentationDraft &&
        (m.presentationDraft.source === presentationKey(report?.body || body) ||
          (report &&
            m.presentationDraft.source ===
              presentationKey(report.title + "\n" + report.body)))
          ? m.presentationDraft.deck
          : body.includes("slides")
          ? readSlideReply(body)?.deck
          : undefined;
      if (deck)
        add(
          "演示稿",
          deck.title,
          deck.slides.length +
            " 页原稿 · " +
            (m.presentationDraft ? "已改稿" : "含 PPT 预览"),
        );
      const blocks =
        body.includes("```") || body.includes("~~~") ? codeBlocks(body) : [];
      for (const block of blocks) {
        if (block.language !== "quiz") continue;
        try {
          const quiz = parseQuiz(block.code);
          const total = quizTotals(quiz, m.quizRecords?.[quizKey(block.code)]);
          add(
            "自测",
            quiz.title,
            "已做 " +
              total.answered +
              " / " +
              total.total +
              " · " +
              total.mistakes.length +
              " 道待复习",
            total.mistakes.length,
          );
          break;
        } catch {
          continue;
        }
      }
      if (!report && !deck) {
        const graph = blocks.find((b) =>
          ["svg", "html", "mermaid", "echarts"].includes(b.language),
        );
        if (graph)
          add(
            "图表",
            title(body, topic),
            graph.language === "mermaid" ? "流程图" : "图形预览",
          );
        else if (body.includes("|") && hasTables(body))
          add("图表", title(body, topic), "表格 · 可导出 Excel");
      }
    }
  }
  return items.sort((a, b) => b.sortTime - a.sortTime);
}
export function findWork(
  items: readonly CollectedItem[],
  kind: StudyKind | "全部",
  query: string,
  wrong = false,
) {
  const q = query.trim().toLowerCase().split(/\s+/u).filter(Boolean);
  return items.filter(
    (item) =>
      (kind === "全部" || kind === item.kind) &&
      (!wrong || !!item.wrong) &&
      q.every((w) =>
        [item.title, item.topic, item.kind, item.detail].some((s) =>
          s.toLowerCase().includes(w),
        ),
      ),
  );
}

// Search the current identity on demand. No second copy of sensitive notes or
// binary images is placed in storage. Stop after one page plus the next match.
export function findMessages(
  sessions: readonly CollectionSession[],
  query: string,
  limit = 24,
  options?: MessageFilters & { currentId?: string },
) {
  const tokens = query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 12);
  const results: CollectedItem[] = [];
  const source = options?.source ?? "any";
  const ordered = sessions
    .filter((s) =>
      options?.scope === "current"
        ? s.id === options.currentId
        : options?.scope === "pinned"
        ? s.pinned === true
        : true,
    )
    .sort((a, b) => b.lastUpdate - a.lastUpdate);
  for (const session of ordered) {
    const topic = conversationTitle(session);
    const title = topic.toLowerCase();
    const firstResult = results.length;
    let titleOnly: CollectedItem | undefined;
    for (let i = session.messages.length - 1; i >= 0; i--) {
      const m = session.messages[i];
      if (
        !m.id ||
        m.isError ||
        m.streaming ||
        !["user", "assistant"].includes(m.role)
      )
        continue;
      const assistant = m.role === "assistant";
      if (
        source === "files" ? assistant : source !== "any" && source !== m.role
      )
        continue;
      const raw = words(m);
      const photo =
        !assistant &&
        Array.isArray(m.content) &&
        m.content.some((part) => part.type === "image_url");
      const attached =
        photo || !!m.attachmentPageCount || /(?:^|\n)\[附件：/.test(raw);
      if (source === "files" && !attached) continue;
      const prepared = assistant
        ? m.imageRevision?.prompt ||
          (/<think>|<export_doc|\x60\x60\x60(?:slides|quiz|json)|~~~(?:slides|quiz|json)/i.test(
            raw,
          )
            ? reuseAnswer(raw, "", m.presentationDraft, m.reportDraft)
            : raw)
        : photo && !raw.trim()
        ? "图片附件"
        : raw;
      if (!prepared.trim()) continue;
      const text = hideCredentials(prepared)
        .replace(/data:image\/[\w.+-]+;base64,[a-z0-9+/=]+/gi, "[图片]")
        .replace(/\s+/g, " ")
        .trim();
      const lower = text.toLowerCase();
      if (!tokens.every((t) => title.includes(t) || lower.includes(t)))
        continue;
      const hits = tokens.map((t) => lower.indexOf(t)).filter((n) => n >= 0);
      // The first question can also be the display title. Never return an
      // unrelated reply above the actual message just because its title fits.
      if (
        tokens.length &&
        !hits.length &&
        (titleOnly || results.length > firstResult)
      )
        continue;
      const pos = hits.length ? Math.min(...hits) : 0;
      const start = Math.max(0, pos - 21),
        end = start + 98;
      const item: CollectedItem = {
        sessionId: session.id,
        messageId: m.id,
        kind: "全文",
        topic,
        title: topic.slice(0, 100),
        detail:
          (!hits.length && tokens.length
            ? "标题匹配 · "
            : assistant
            ? "回复 · "
            : "提问 · ") +
          (start ? "…" : "") +
          text.slice(start, end) +
          (text.length > end ? "…" : ""),
        date: String(m.date || ""),
        sortTime: session.lastUpdate,
      };
      if (!hits.length && tokens.length) {
        titleOnly = item;
        continue;
      }
      results.push(item);
      if (results.length > limit) return results;
      if (!tokens.length && source === "any") break;
    }
    if (titleOnly && results.length === firstResult) {
      results.push(titleOnly);
      if (results.length > limit) return results;
    }
  }
  return results;
}
