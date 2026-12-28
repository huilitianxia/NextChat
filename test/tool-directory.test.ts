import {
  directory,
  TOOL_GROUPS,
  listTools,
} from "../app/config/tool-directory";
import { STUDY_TOOLS } from "../app/config/quick-tools";
import { commandMatches } from "../app/utils/command-search";
import { campusUrl, campusLink } from "../app/utils/studio-bridge";
import type { ChatSession } from "../app/store/chat";
import {
  rememberTool,
  recentTools,
  clearRecentTools,
} from "../app/utils/tool-history";

test("all study tasks, utilities and file views have explanations and existing destinations", () => {
  expect(new Set(directory.map((x) => x.key)).size).toBe(directory.length);
  for (const [key] of STUDY_TOOLS)
    expect(directory.filter((t) => t.key === key)).toHaveLength(1);
  for (const group of TOOL_GROUPS) {
    const tools = listTools(group, []);
    expect(tools.length).toBeGreaterThan(0);
    for (const item of tools) {
      expect(item.tip.length).toBeGreaterThan(6);
      expect(item.target.page).toBeDefined();
      const base = "https://school.example";
      const url = new URL(campusUrl(item.target.page!), base);
      if (item.target.topic) url.hash = item.target.topic;
      expect(campusLink(url, base)).toEqual(item.target);
    }
  }
});
test("recent work takes precedence over course suggestions without hiding other subjects", () => {
  expect(
    listTools("全部", [], "ee")
      .slice(0, 3)
      .map((t) => t.key),
  ).toEqual(["power/filter", "power/logic", "power/syslab"]);
  expect(
    listTools("全部", ["chem/plot"], "architecture")
      .slice(0, 2)
      .map((t) => t.key),
  ).toEqual(["chem/plot", "model"]);
  expect(listTools("全部", [], "medicine")).toHaveLength(directory.length);
  expect(listTools("全部", [], "chemistry")[0].key).toBe("chem/plot");
});
test("software aliases, everyday tasks and shared courses are discoverable", () => {
  const search = (term: string) =>
    commandMatches(listTools("全部", []), term)[0]?.key;
  expect(search("两列数据")).toBe("chem/plot");
  expect(search("复算 AUC")).toBe("pharm/curve");
  expect(search("MWORKS")).toBe("power/syslab");
  expect(search("真值表")).toBe("power/logic");
  expect(search("混响时间")).toBe("space/sound");
  expect(search("AutoCAD")).toBe("cad");
  expect(search("dwg")).toBe("cad");
  expect(search("DXF")).toBe("cad");
  expect(search("药理自测")).toBe("pharm/cards");
  expect(search("药学 实验作图")).toBe("pharm/plot");
  expect(search("电气复习卡片")).toBe("power/cards");
  expect(search("识图自测")).toBe("clinic/slide");
  expect(listTools("药学", []).some((x) => x.key === "chem/peak")).toBe(true);
});
test("recents are per live conversation, bounded and contain no filenames or query strings", () => {
  const thread = { id: "abc" } as ChatSession;
  for (const key of [
    "study",
    "power/filter",
    "clinic/slide",
    "pharm/curve",
    "chem/plot",
    "power/filter",
    "private.txt",
    "D:/secret.xlsx",
    "__proto__",
    "study?a=private",
    "chem/plot#private",
  ])
    rememberTool(thread, key);
  const recents = recentTools(thread);
  expect(recents).toEqual([
    "power/filter",
    "chem/plot",
    "pharm/curve",
    "clinic/slide",
  ]);
  expect(
    listTools("全部", recents)
      .slice(0, 4)
      .map((t) => t.key),
  ).toEqual(recents);
  expect(listTools("化学", recents)[0].key).toBe("chem/plot");
  expect(recentTools({ ...thread })).toEqual([]);
  expect(JSON.stringify(thread)).toBe('{"id":"abc"}');
  clearRecentTools(thread);
  expect(recentTools(thread)).toEqual([]);
});
