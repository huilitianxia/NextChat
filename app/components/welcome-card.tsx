import { studyPrompt } from "../utils/study-prompt";
import { ReactNode, useState } from "react";
import { studyExamples } from "../config/study-examples";
import { useAccessStore } from "../store";
import styles from "./welcome-card.module.scss";
import clsx from "clsx";
import { WorkflowGrid } from "./workflow-grid";
import { HOME_ACTIONS, StudioSymbol, type HomeAction } from "./studio-symbol";
import { WorkspaceQuote } from "./workspace-quote";
import type { Major } from "../config/user-profiles";

const INSPIRATIONS = [
  {
    kind: "writing",
    majors: ["medicine", "chemistry"],
    title: "医药精读与病例对比",
    subtitle: "临床医学 · 临床药学",
    prompt:
      "请基于我提供的教材或教学病例，梳理病理机制与鉴别诊断依据，再用表格对比同类药物的作用机制、不良反应和禁忌。标出材料页码、依据不足之处，最后给两条复习线索。\n\n",
  },
  {
    kind: "reasoning",
    majors: ["ee", "architecture"],
    title: "工程推导与实验报告",
    subtitle: "电气工程 · 智能建造",
    prompt:
      "请按实验目的、已知量与假设、公式推导、数据核验、误差分析组织报告。逐步核对量纲与单位，给出最短的 MATLAB 或 Python 验算代码。请使用我提供的电气或建造实验数据，缺失读数留空。\n\n",
  },
  {
    kind: "code",
    majors: ["cs", "security"],
    title: "代码排错与安全审计",
    subtitle: "计算机科学 · 网络安全",
    prompt:
      "请审查我提供的代码与运行日志。先定位报错行和触发条件，再检查输入校验、权限边界与数据处理，给出最小修复补丁、回归测试，以及修改前后的时间与空间复杂度。\n\n",
  },
  {
    kind: "document",
    majors: [],
    title: "课件划重点与自测",
    subtitle: "PPT / PDF · 期末复习",
    prompt: studyPrompt(),
  },
] as const;

function studentTasks(major?: Major) {
  const priority = (item: (typeof INSPIRATIONS)[number]) => {
    if (item.majors.some((subject) => subject === major)) return 0;
    return item.kind === "document" ? 1 : 2;
  };
  return [...INSPIRATIONS].sort((a, b) => priority(a) - priority(b));
}

function InspirationIcon(props: {
  kind: (typeof INSPIRATIONS)[number]["kind"] | "cards" | "wave" | "slides";
}) {
  const paths = {
    slides: <path d="M3 4h18M5 4v12h14V4M12 16v5m-4 0h8M8 12V9m4 3V7m4 5v-2" />,
    cards: (
      <>
        <path d="M6 7V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-2" />
        <rect x="3" y="7" width="13" height="14" rx="2" />
        <path d="m6.5 14 2 2 4-4" />
      </>
    ),
    wave: <path d="M3 5v15h18M4 12c3 0 3-7 6-7s3 12 6 12 3-7 5-7" />,
    code: (
      <>
        <path d="m7 8-4 4 4 4m10-8 4 4-4 4M14 5l-4 14" />
      </>
    ),
    document: (
      <>
        <path d="M13 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h5M13 3v5h5l-5-5ZM18 8v3M8 11h3M8 15h2" />
        <circle cx="16" cy="16" r="3" />
        <path d="m18.2 18.2 2.8 2.8" />
      </>
    ),
    writing: (
      <>
        <path d="M8 5H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" />
        <rect x="8" y="3" width="8" height="4" rx="1.5" />
        <path d="M9 14h6m-3-3v6" />
      </>
    ),
    reasoning: (
      <>
        <path d="M3 4v16h18M6 15l4-6 4 4 6-9" />
        <path d="M16 4h4v4" />
      </>
    ),
  };
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {paths[props.kind]}
    </svg>
  );
}

export function WelcomeCard(props: {
  compact?: boolean;
  onAction?: (action: HomeAction) => void;
  children?: ReactNode;
  onPromptSelect?: (prompt: string) => void;
  onWorkflowSelect?: (id: string, prompt: string, image?: string) => void;
}) {
  const [example, setExample] = useState(false);
  const profile = useAccessStore((state) => state.friendProfile);
  return (
    <div className={clsx(styles.welcome, { [styles.compact]: props.compact })}>
      <section className={styles.card} aria-label="专属欢迎卡片">
        <div className={styles.intro}>
          <span className={styles.badge}>
            <svg
              width="13"
              height="13"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.2"
              strokeLinejoin="round"
              aria-hidden="true"
              focusable="false"
            >
              <path d="m8 1.5 1.7 4.8L14.5 8l-4.8 1.7L8 14.5 6.3 9.7 1.5 8l4.8-1.7L8 1.5Z" />
            </svg>
            {profile?.badge || "好友专属空间"}
          </span>
          <h1 aria-label={"你好 " + (profile?.name || "朋友")}>
            你好，<span>{profile?.name || "朋友"}</span>
          </h1>
          <p className={styles.greeting}>
            {profile?.greeting || "很高兴见到你。有什么想法，我们一起聊聊。"}
          </p>
        </div>
        <div aria-hidden="true" className={styles.artwork} />
        {props.children}
      </section>
      {props.onAction && (
        <section className={styles.launch} aria-label="学习与创作">
          {HOME_ACTIONS.map(({ id, name, detail }) => (
            <button
              key={id}
              type="button"
              onClick={() => props.onAction?.(id)}
              aria-label={name}
              title={detail}
            >
              <StudioSymbol kind={id} />
              <span>
                <strong>{name}</strong>
                <small>{detail}</small>
              </span>
            </button>
          ))}
        </section>
      )}
      {props.onPromptSelect && (
        <section className={styles.inspirations} aria-label="灵感起点">
          <div className={styles.ideaHeader}>
            <h2>{example ? "自带题目的示例" : "试试这样问"}</h2>
            {props.onAction && (
              <button
                type="button"
                aria-pressed={example}
                onClick={() => setExample((v) => !v)}
              >
                <svg
                  aria-hidden="true"
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M20 5v5h-5M4 19v-5h5M4.7 9A8 8 0 0 1 20 10M4 14a8 8 0 0 0 15.3 1" />
                </svg>
                {example ? "常用任务" : "体验示例"}
              </button>
            )}
          </div>
          {(example
            ? studyExamples(profile?.major)
            : studentTasks(profile?.major)
          ).map((item) => (
            <button
              key={item.title}
              type="button"
              className={styles.inspiration}
              onClick={() => props.onPromptSelect?.(item.prompt)}
            >
              <span
                className={clsx(styles["inspiration-icon"], styles[item.kind])}
              >
                <InspirationIcon kind={item.kind} />
              </span>
              <span className={styles["inspiration-copy"]}>
                <strong>{item.title}</strong>
                <span>{item.subtitle}</span>
              </span>
              <svg
                className={styles.arrow}
                width="15"
                height="15"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.3"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
                focusable="false"
              >
                <path d="M4 12 12 4M4 4h8v8" />
              </svg>
            </button>
          ))}
        </section>
      )}
      {props.onWorkflowSelect && (
        <WorkflowGrid
          major={profile?.major}
          suggested={props.compact}
          onSelect={props.onWorkflowSelect}
        />
      )}
      <WorkspaceQuote major={profile?.major} />
      {!props.onPromptSelect && (
        <div className={styles.features}>
          <span title="支持 PPT、PDF、Word、Excel、CSV、源码与日志">
            图片、PDF、Word、文本与代码
          </span>
          <span>回复与代码，一键复制</span>
        </div>
      )}
    </div>
  );
}
