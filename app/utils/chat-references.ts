import type { SourceChunk } from "./campus-types";
import { currentIdentity, identityChanging } from "./identity-storage";

export const REFERENCE_MISSING =
  "本机资料库暂时无法读取，本次未引用库内资料。需要核对原文时，请直接添加对应文件。";

type Context = { sources: SourceChunk[]; context: string; unavailable?: true };
const empty = (): Context => ({ sources: [], context: "" });

// Optional retrieval must not strand ordinary questions in preparation. A
// missing reader chunk, blocked IndexedDB or stale identity is never a reason
// to reuse snippets from a different conversation.
export async function prepareReferences(
  sessionId: string,
  query: string,
): Promise<Context> {
  const owner = currentIdentity();
  if (owner === "locked" || !query.trim()) return empty();
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let result: Context;
  try {
    result = await Promise.race([
      import("./local-rag").then(
        async ({ retrieveReferences, referenceContext }) => {
          if (currentIdentity() !== owner || identityChanging()) return empty();
          const sources = await retrieveReferences(sessionId, query);
          return { sources, context: referenceContext(sources) };
        },
      ),
      new Promise<never>((_, reject) => {
        timeout = setTimeout(() => reject(new Error("资料库未就绪。")), 5000);
      }),
    ]);
  } catch {
    result = {
      sources: [],
      unavailable: true,
      context:
        "本轮无法访问本机资料库。不能声称核对过库内资料或编造文件引用。若问题需要原文且用户未直接提供，请提示用户添加文件。",
    };
  } finally {
    clearTimeout(timeout);
  }
  if (currentIdentity() !== owner || identityChanging())
    throw new Error("身份已切换，请重新发送。");
  return result;
}
