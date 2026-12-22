"use client";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import Fuse from "fuse.js";
import { INSPIRATIONS } from "../config/study-actions";
import { STUDY_TOOLS, TOOL_TERMS } from "../config/quick-tools";
import {
  listTools,
  TOOL_GROUPS,
  type ToolGroup,
} from "../config/tool-directory";
import { recentTools } from "../utils/tool-history";
import { useMobileScreen } from "../utils";
import { commandMatches } from "../utils/command-search";
import { StudyIcon } from "./study-icon";
import { HOME_ACTIONS } from "./studio-symbol";
import { Excerpt } from "./search-excerpt";
import { openCampus, openStudio } from "../utils/studio-bridge";
import { WORKFLOWS } from "../config/workflow-templates";
import { MAJOR_LABELS } from "../config/user-profiles";
import { Path } from "../constant";
import { useAccessStore, useChatStore } from "../store";
import { currentIdentity } from "../utils/identity-storage";
import { useCampusUI } from "../store/campus";
import { useWorkspacePreferences } from "../store/workspace-preferences";
import { EFFORTS, EFFORT_LABELS } from "../utils/reasoning";
import { CampusDialog } from "./campus-dialog";
import styles from "./polish.module.scss";
import { useFinale, FinaleTool } from "../store/finale";
const courseIcons = {
  建筑: "box",
  电气: "bolt",
  化学: "flask",
  药学: "capsule",
  临床: "clinic",
  通用: "tools",
} as const;
const toolIcons = {
  study: "library",
  models: "workbench",
  vault: "notebook",
  citations: "document",
  macros: "compose",
  encoder: "code",
  offline: "devices",
  guide: "outline",
} as const;
type Action = {
  icon?: React.ComponentProps<typeof StudyIcon>["name"];
  id: string;
  title: string;
  keywords: string;
  tag?: string;
  tip?: string;
  recent?: boolean;
  run: () => void | Promise<void>;
};
export default function WorkspaceCommands({
  onClose,
  toolsOnly = false,
}: {
  onClose: () => void;
  toolsOnly?: boolean;
}) {
  const mobile = useMobileScreen();
  const [group, setGroup] = useState<ToolGroup>("全部");
  const session = useChatStore(
    (state) => state.sessions[state.currentSessionIndex],
  );
  const history = toolsOnly && session ? recentTools(session) : [];
  const major = useAccessStore((state) => state.friendProfile?.major);
  const [query, setQuery] = useState(""),
    [index, setIndex] = useState(0),
    [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null),
    image = useRef<HTMLInputElement>(null);
  const navigate = useNavigate(),
    preferences = useWorkspacePreferences();
  const owner = currentIdentity();
  const handoffReady = useAccessStore(
    (state) => state.identityVerified && !!state.accessCode,
  );
  const list = useRef<HTMLDivElement>(null);
  function searchHistory(text = "") {
    useCampusUI.getState().dispatch({ kind: "history", query: text.trim() });
    navigate(Path.Chat);
    onClose();
  }
  const actions: Action[] = toolsOnly
    ? listTools(group, history, major).map((item) => ({
        id: "tool-" + item.key.replace("/", "-"),
        title: item.title,
        tag: item.group,
        icon:
          toolIcons[item.key as keyof typeof toolIcons] ||
          courseIcons[item.group],
        tip: item.tip,
        keywords: item.keywords,
        recent: !query.trim() && history.includes(item.key),
        run: () => openCampus(item.target),
      }))
    : [
        {
          id: "history",
          title: "搜索历史对话",
          keywords: "对话 聊天 提问 历史 记录 搜索 查找 全文",
          tag: "本机",
          run: () => searchHistory(),
        },
        ...HOME_ACTIONS.map((action) => ({
          id: "launch-" + action.id,
          title: action.name,
          tag: "对话",
          keywords: action.detail + " " + TOOL_TERMS[action.id],
          run: () => {
            useCampusUI
              .getState()
              .dispatch({ kind: "launch", action: action.id });
            navigate(Path.Chat);
          },
        })),
        {
          id: "study",
          title: "课件研读",
          keywords: "课件 PDF PPTX 扫描 OCR 期末 提纲 整份课件 文档 阅读",
          tag: "工具",
          run: () => openCampus({ page: "study" }),
        },
        {
          id: "model",
          title: "犀牛模型台",
          keywords: "Rhino 犀牛 3DM 建筑设计 参数化建模",
          tag: "工具",
          run: () => openCampus({ page: "model" }),
        },
        ...INSPIRATIONS.map((item) => ({
          id: "starter-" + item.kind,
          title: item.title,
          tag: "填入草稿",
          keywords: item.subtitle + " 常用任务 首页",
          run: () => {
            useCampusUI
              .getState()
              .dispatch({ kind: "append", text: "\n\n" + item.prompt });
            navigate(Path.Chat);
          },
        })),
        ...STUDY_TOOLS.map(([topic, title, keywords]) => ({
          id: "studio-" + topic.replace("/", "-"),
          title,
          keywords,
          tag: "专业练习",
          run: () => openStudio(topic),
        })),
        ...(
          [
            ["vault", "知识手账", "知识 笔记 收藏 课程 Anki 小抄"],
            ["citations", "参考文献格式化器", "DOI arxiv APA IEEE BibTeX 文献"],
            ["equations", "公式草稿本", "LaTeX 数学 公式 PNG"],
            [
              "toolbox",
              "专业百宝箱",
              "建筑 电路 化学 正则 计科 网安 CIDR 计算器",
            ],
            ["macros", "个人快捷指令库", "slash prompt 宏 快捷指令"],
          ] as const
        ).map(([id, title, keywords]) => ({
          id,
          title,
          keywords,
          run: () => {
            useFinale.getState().open(id as FinaleTool);
          },
        })),
        {
          id: "campus-workspace",
          title: "校园工作台",
          keywords: "工作站 学习工具 工具箱 专业练习 课件研读 犀牛模型 Rhino",
          run: () => openCampus(),
        },
        {
          id: "model-gallery",
          title: "课件与模型",
          keywords:
            "文件 软件 PDF Rhino 3DM Avogadro Origin Multisim Quartus MWORKS PPTX Excel",
          run: () => openCampus({ page: "models" }),
        },
        {
          id: "class-studio",
          title: "专业工作室",
          keywords:
            "物理化学 化工原理 反应级数 作图 药学 临床 模拟问诊 MWORKS Quartus Multisim 建筑声学 展板",
          run: () => openStudio(),
        },
        ...(handoffReady
          ? [
              {
                id: "handoff",
                title: "跨设备续聊",
                keywords: "手机 电脑 同步 扫码 迁移 传送 接收 续聊码",
                run: () => navigate(Path.Chat, { state: { handoff: "" } }),
              },
            ]
          : []),
        {
          id: "zen",
          title: "切换专注阅读",
          keywords: "zen 专注 沉浸 阅读",
          run: () => {
            useFinale.getState().toggleZen();
            navigate(Path.Chat);
          },
        },
        ...WORKFLOWS.map((flow) => ({
          id: flow.id,
          title: flow.title,
          tag: "专业模板",
          keywords: `${flow.description} ${flow.major} ${
            MAJOR_LABELS[flow.major]
          } 模板`,
          run: () => {
            // Cancelling the picker must leave this conversation untouched.
            if (flow.id === "arch-edit") {
              image.current?.click();
              return;
            }
            const store = useChatStore.getState();
            store.startBlankChat();
            store.updateTargetSession(store.currentSession(), (session) => {
              session.workflowId = flow.id;
            });
            useCampusUI
              .getState()
              .dispatch({ kind: "draft", text: flow.prompt });
            navigate(Path.Chat);
          },
        })),
        {
          id: "dark",
          title: "切换深色 / 浅色模式",
          keywords: "dark light theme 夜间",
          run: () =>
            preferences.setPreferences({
              mode:
                document.documentElement.dataset.theme === "dark"
                  ? "light"
                  : "dark",
            }),
        },
        {
          id: "search",
          title: "切换联网检索",
          keywords: "web search 搜索",
          run: () => {
            const s = useChatStore.getState();
            s.updateTargetSession(s.currentSession(), (session) => {
              session.webSearch = !session.webSearch;
            });
            navigate(Path.Chat);
          },
        },
        {
          id: "collection",
          title: "打开学习成果",
          keywords: "查找 PPT 文件 错题 自测 图片 报告",
          run: () => {
            useCampusUI.getState().dispatch({ kind: "collection" });
            navigate(Path.Chat);
          },
        },
        ...(["library", "encoder"] as const).map((kind) => ({
          id: kind,
          title: kind === "library" ? "打开本会话资料库" : "打开本地编码工具",
          keywords: "资料 编码 RAG Base64",
          run: () => {
            useCampusUI.getState().dispatch({ kind });
            navigate(Path.Chat);
          },
        })),
        {
          id: "export",
          title: "导出当前对话",
          keywords: "export JSON 备份",
          run: async () => {
            const session = useChatStore.getState().currentSession();
            const [
              { buildConversationExport },
              { cacheImageToBase64Image },
              { saveFile },
            ] = await Promise.all([
              import("../utils/friend-export"),
              import("../utils/chat"),
              import("../utils/doc-io"),
            ]);
            const data = await buildConversationExport(
              [session],
              cacheImageToBase64Image,
            );
            if (owner === currentIdentity())
              await saveFile(
                new Blob([JSON.stringify(data, null, 2)], {
                  type: "application/json",
                }),
                `${session.topic}.json`,
              );
          },
        },
        ...EFFORTS.map((effort) => ({
          id: `effort-${effort}`,
          title: `切换思考强度：${EFFORT_LABELS[effort]}`,
          keywords: `reasoning ${effort}`,
          run: () => preferences.setPreferences({ effort }),
        })),
      ];
  const direct = commandMatches(actions, query);
  const entries =
    !direct.length && query.trim().length >= 3
      ? new Fuse(actions, {
          keys: ["title", "keywords"],
          threshold: 0.31,
          ignoreLocation: true,
        })
          .search(query)
          .map((result) => result.item)
      : direct;
  const activeIndex = Math.min(index, Math.max(0, entries.length - 1));
  useEffect(() => {
    if (list.current) list.current.scrollTop = 0;
  }, [query, group]);
  useEffect(() => {
    const item = list.current?.children[activeIndex];
    if (item && item.matches('[role="option"]'))
      item.scrollIntoView({ block: "nearest" });
  }, [activeIndex, group]);
  function pickGroup(value: ToolGroup) {
    setGroup(value);
    setIndex(0);
    if (!mobile) input.current?.focus({ preventScroll: true });
  }
  function noResult() {
    if (toolsOnly && group !== "全部") pickGroup("全部");
    else searchHistory(query);
  }
  async function run(action?: Action) {
    if (!action) return;
    setError("");
    try {
      await action.run();
      if (action.id !== "arch-edit") onClose();
    } catch {
      setError("操作未完成，请稍后重试。");
    }
  }
  return (
    <>
      <input
        hidden
        ref={image}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        aria-label="命令面板建筑图片"
        onChange={async (event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (!file) return;
          if (
            file.size > 10 * 1024 * 1024 ||
            !["image/png", "image/jpeg", "image/webp"].includes(file.type)
          ) {
            setError("请选择不超过 10 MB 的 PNG、JPEG 或 WebP 图片。");
            return;
          }
          try {
            const src = await new Promise<string>((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () => resolve(String(reader.result));
              reader.onerror = reject;
              reader.readAsDataURL(file);
            });
            if (owner !== currentIdentity()) return;
            const store = useChatStore.getState();
            store.startBlankChat();
            store.updateTargetSession(store.currentSession(), (session) => {
              session.workflowId = "arch-edit";
            });
            useCampusUI
              .getState()
              .queueImageEdit(src, store.currentSession().id);
            navigate(Path.Chat);
            onClose();
          } catch {
            setError("图片读取失败。");
          }
        }}
      />
      <CampusDialog
        compact
        title={toolsOnly ? "查找工具" : "快捷命令"}
        onClose={onClose}
      >
        <div className={styles.finder}>
          <div className={styles.commandField}>
            <StudyIcon name="find" />
            <input
              ref={input}
              data-initial-focus={toolsOnly && mobile ? undefined : true}
              autoComplete="off"
              maxLength={100}
              className={styles.commandSearch}
              role="combobox"
              aria-label={toolsOnly ? "搜索课程和工具" : "搜索模板与操作"}
              aria-expanded="true"
              aria-controls="campus-command-list"
              aria-activedescendant={
                entries[activeIndex]
                  ? `command-${entries[activeIndex].id}`
                  : undefined
              }
              placeholder={
                toolsOnly
                  ? "搜课程、软件或「两列数据」"
                  : "搜工具、课程、软件或模板"
              }
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setIndex(0);
              }}
              onKeyDown={(event) => {
                if (event.nativeEvent.isComposing || event.keyCode === 229)
                  return;
                if (event.key === "Enter" && query.trim() && !entries.length) {
                  event.preventDefault();
                  noResult();
                  return;
                }
                if (!entries.length) return;
                if (["ArrowDown", "ArrowUp", "Enter"].includes(event.key))
                  event.preventDefault();
                if (event.key === "ArrowDown")
                  setIndex(Math.min(activeIndex + 1, entries.length - 1));
                if (event.key === "ArrowUp")
                  setIndex(Math.max(0, activeIndex - 1));
                if (event.key === "Enter") void run(entries[activeIndex]);
              }}
            />
            {query && (
              <button
                type="button"
                aria-label="清空搜索"
                onClick={() => {
                  setQuery("");
                  setIndex(0);
                  input.current?.focus();
                }}
              >
                <StudyIcon name="close" />
              </button>
            )}
          </div>
          {toolsOnly && (
            <div
              className={styles.groupStrip}
              role="group"
              aria-label="按专业筛选工具"
            >
              {TOOL_GROUPS.map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={group === value}
                  onClick={(event) => {
                    event.currentTarget.scrollIntoView({
                      inline: "nearest",
                      block: "nearest",
                    });
                    pickGroup(value);
                  }}
                >
                  {value}
                </button>
              ))}
            </div>
          )}
          <div
            ref={list}
            className={styles.commandList}
            role="listbox"
            id="campus-command-list"
            aria-label="命令结果"
          >
            {entries.map((action, i) => (
              <button
                id={`command-${action.id}`}
                type="button"
                role="option"
                aria-selected={i === activeIndex}
                key={action.id}
                data-recent={action.recent || undefined}
                data-course={toolsOnly ? action.tag : undefined}
                onMouseEnter={() => setIndex(i)}
                onClick={() => void run(action)}
              >
                {action.icon && (
                  <i aria-hidden="true">
                    <StudyIcon name={action.icon} />
                  </i>
                )}
                <strong>
                  <Excerpt text={action.title} term={query} />
                  {action.tip && <small>{action.tip}</small>}
                </strong>
                <span aria-hidden={!toolsOnly}>
                  {action.recent ? "最近" : action.tag || "快捷操作"}
                </span>
              </button>
            ))}
            {!entries.length && <p>没找到这个工具。可以试试课程名或软件名。</p>}
          </div>
          {query.trim() && (!toolsOnly || !entries.length) && (
            <button
              type="button"
              className={styles.chatSearchLink}
              onClick={noResult}
            >
              <StudyIcon
                name={toolsOnly && group !== "全部" ? "find" : "reply"}
              />
              <span>
                在{toolsOnly && group !== "全部" ? "全部专业" : "对话"}中查找「
                {query.trim()}」
              </span>
            </button>
          )}
          <p className={styles.commandKeys}>↑ ↓ 选择 · Enter 执行 · Esc 关闭</p>
          {error && <p role="alert">{error}</p>}
        </div>
      </CampusDialog>
    </>
  );
}
