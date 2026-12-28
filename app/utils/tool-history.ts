import type { ChatSession } from "../store/chat";
import { isUtility } from "./studio-bridge";

// Route keys for this live conversation only. Do not persist file names,
// search terms, tool inputs or any other details of the user's work.
const history = new WeakMap<ChatSession, string[]>();
export function rememberTool(session: ChatSession, route: string) {
  if (
    !isUtility(route) &&
    !/^(?:study|model|cad|models|guide|offline|(?:chem|power|clinic|pharm|space)\/[a-z]{1,24})$/.test(
      route,
    )
  )
    return;
  const prior = history.get(session) ?? [];
  if (prior[0] === route) return;
  history.set(
    session,
    [route, ...prior.filter((it) => it !== route)].slice(0, 4),
  );
}

export function recentTools(session: ChatSession): readonly string[] {
  return history.get(session) ?? [];
}

export function clearRecentTools(session: ChatSession) {
  history.delete(session);
}
export const findToolEvent = "campus:find-tool";
export function findTool() {
  window.dispatchEvent(new Event(findToolEvent));
}
