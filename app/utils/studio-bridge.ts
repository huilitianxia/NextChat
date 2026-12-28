import { useEffect, type Dispatch, type SetStateAction } from "react";
import { currentIdentity, identityChanging } from "./identity-storage";
import type { Major } from "../config/user-profiles";

// Only the category keys go to the local tool. Shared medical profiles
// get both tracks, and the remaining models stay available to everyone.
export function modelPriority(major?: Major) {
  switch (major) {
    case "medicine":
      return "clinic pharm";
    case "architecture":
      return "space";
    case "ee":
      return "power";
    case "chemistry":
      return "chem";
  }
}

const shelfTopics = new Set([
  "study",
  "model",
  "cad",
  "power/filter",
  "power/syslab",
  "power/logic",
  "power/trace",
  "chem/mol",
  "chem/plot",
  "pharm/curve",
  "clinic/slide",
]);

export function modelTrail(prior: string[], route: string) {
  return [
    ...new Set([route, ...prior].filter((key) => shelfTopics.has(key))),
  ].slice(0, 3);
}

export const utilityTitles = {
  toolbox: "专业百宝箱",
  citations: "参考文献格式化器",
  vault: "知识手账",
  macros: "个人快捷指令库",
  encoder: "本地编码工具",
};
export type Utility = keyof typeof utilityTitles;
export function isUtility(key: unknown): key is Utility {
  return typeof key === "string" && Object.hasOwn(utilityTitles, key);
}
export function utilityFromSearch(search: string) {
  const key = new URLSearchParams(search).get("tool");
  return isUtility(key) || key === "models" || key === "cad" ? key : undefined;
}

export const campusTitles = {
  ...utilityTitles,
  home: "校园工作台",
  studio: "专业工作室",
  study: "课件研读",
  model: "犀牛模型台",
  cad: "CAD 读图",
  models: "课件与模型",
  guide: "五专业上手卡",
  offline: "离线包",
};
export type CampusPage = keyof typeof campusTitles;
export type CampusRequest = {
  page?: CampusPage;
  topic?: string;
  file?: File;
  onTransfer?: (accepted: boolean) => void;
  signal?: AbortSignal;
};
export const openRequest = "campus:open-workbench";
export const draftRequest = "campus:append-draft";
const topicPattern =
  /^(?:topics|inspect|(?:chem|pharm|clinic|space|power)\/[a-z]+)$/;

export function campusUrl(page: CampusPage) {
  if (page === "models") return "/campus-lab/index.html#models";
  if (isUtility(page)) return "/#/chat?tool=" + page;
  return `/campus-lab/${page === "home" ? "" : page + "/"}index.html`;
}

export function campusLink(
  url: URL,
  origin: string,
): CampusRequest | undefined {
  if (url.origin !== origin || url.search || url.username || url.password)
    return;
  if (url.pathname === "/" && url.hash.startsWith("#/chat?tool=")) {
    const key = url.hash.slice("#/chat?tool=".length);
    if (isUtility(key) || key === "cad") return { page: key };
  }
  const page = (Object.keys(campusTitles) as CampusPage[]).find(
    (key) => campusUrl(key) === url.pathname,
  );
  if (!page) return;
  const topic = url.hash.slice(1);
  if (!topic) return { page };
  if (page === "home" && topic === "models") return { page: "models" };
  if (page === "studio" && topicPattern.test(topic)) return { page, topic };
  if (page === "study" && /^(cards|chem|pharm|clinic|space|power)$/.test(topic))
    return { page, topic };
}

// No account, session, file or draft is ever encoded into a workbench URL.
export function openCampus(request: CampusRequest = {}) {
  if (request.page && !Object.hasOwn(campusTitles, request.page)) return;
  if (request.topic && !topicPattern.test(request.topic)) return;
  window.dispatchEvent(new CustomEvent(openRequest, { detail: request }));
}

export function openStudio(topic = "topics") {
  openCampus({ page: "studio", topic });
}

export function parseStudioDraft(value: unknown) {
  if (!value || typeof value !== "object") return;
  const item = value as { type?: unknown; text?: unknown };
  if (
    item.type !== "draft" ||
    typeof item.text !== "string" ||
    item.text.length > 8000
  )
    return;
  return item.text.trim() || undefined;
}

export function useStudioBridge(
  sessionId: string,
  setDraft: Dispatch<SetStateAction<string>>,
) {
  const owner = currentIdentity();
  useEffect(() => {
    if (!sessionId || owner === "locked") return;
    const receive = (event: Event) => {
      if (
        event.defaultPrevented ||
        !(event instanceof CustomEvent) ||
        event.detail?.session !== sessionId ||
        owner !== currentIdentity() ||
        identityChanging()
      )
        return;
      const text = parseStudioDraft(event.detail);
      if (!text) return;
      event.preventDefault();
      setDraft((previous) =>
        previous.trim() ? previous + "\n\n" + text : text,
      );
    };
    window.addEventListener(draftRequest, receive);
    return () => window.removeEventListener(draftRequest, receive);
  }, [owner, sessionId, setDraft]);
}

// A file selected on the model shelf can be handed only to a reader for that
// format. The destination still validates its contents and asks before a swap.
const materialRoutes: Record<string, readonly string[]> = {
  study: ["pdf", "pptx"],
  model: ["3dm"],
  cad: ["dxf", "dwg"],
  "power/filter": ["cir", "ms14", "xlsx", "csv", "tsv", "txt"],
  "power/syslab": ["xlsx", "csv", "tsv", "txt"],
  "power/trace": ["vcd", "csv"],
  "chem/mol": ["xyz", "mol", "sdf"],
  "chem/plot": ["xlsx", "csv", "tsv", "txt"],
  "chem/rate": ["xlsx", "csv", "tsv", "txt"],
  "pharm/curve": ["xlsx", "csv", "tsv", "txt"],
  "pharm/release": ["xlsx", "csv", "tsv", "txt"],
  "clinic/slide": ["pptx", "jpg", "jpeg", "png"],
  topics: ["xlsx"],
  inspect: ["xlsx", "csv", "tsv", "txt"],
};
export function materialTarget(
  route: string,
  filename: string,
  size: number,
): CampusRequest | undefined {
  const suffix = /\.([a-z0-9]+)$/i.exec(filename)?.[1]?.toLowerCase();
  if (
    !suffix ||
    !Object.hasOwn(materialRoutes, route) ||
    !materialRoutes[route].includes(suffix)
  )
    return;
  const mb: Record<string, number> = {
    pdf: 100,
    "3dm": 48,
    dxf: 32,
    dwg: 32,
    pptx: route === "study" ? 100 : 16,
    vcd: 5,
  };
  if (
    !Number.isSafeInteger(size) ||
    size <= 0 ||
    size > (mb[suffix] || 8) * 1024 * 1024
  )
    return;
  return route === "study" || route === "model" || route === "cad"
    ? { page: route }
    : { page: "studio", topic: route };
}
