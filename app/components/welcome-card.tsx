import { studyPrompt } from "../utils/study-prompt";
import { ReactNode } from "react";
import { useAccessStore } from "../store";
import styles from "./welcome-card.module.scss";
import clsx from "clsx";
import { WorkflowGrid } from "./workflow-grid";
import { WorkspaceQuote } from "./workspace-quote";

const INSPIRATIONS = [
  {
    kind: "writing",
    title: "医药精读与病例对比",
    subtitle: "临床医学 · 临床药学",
    prompt:
      "请基于我提供的教材或教学病例，梳理病理机制与鉴别诊断依据，再用表格对比同类药物的作用机制、不良反应和禁忌。标出材料页码、依据不足之处，最后给两条复习线索。\n\n",
  },
  {
    kind: "reasoning",
    title: "工程推导与实验报告",
    subtitle: "电气工程 · 智能建造",
    prompt:
      "请按实验目的、已知量与假设、公式推导、数据核验、误差分析组织报告。逐步核对量纲与单位，给出最短的 MATLAB 或 Python 验算代码。请使用我提供的电气或建造实验数据，缺失读数留空。\n\n",
  },
  {
    kind: "code",
    title: "代码排错与安全审计",
    subtitle: "计算机科学 · 网络安全",
    prompt:
      "请审查我提供的代码与运行日志。先定位报错行和触发条件，再检查输入校验、权限边界与数据处理，给出最小修复补丁、回归测试，以及修改前后的时间与空间复杂度。\n\n",
  },
  {
    kind: "document",
    title: "课件划重点与自测",
    subtitle: "PPT / PDF · 期末复习",
    prompt: studyPrompt(),
  },
] as const;

function InspirationIcon(props: {
  kind: (typeof INSPIRATIONS)[number]["kind"];
}) {
  const paths = {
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
        <path d="m15 4 5 5M4 20l5-1 11-11a2.1 2.1 0 0 0-5-5L4 14l-1 6h1ZM12 20h9" />
        <path d="m4 14 5 5" />
      </>
    ),
    reasoning: (
      <>
        <rect x="9" y="3" width="6" height="5" rx="1.5" />
        <rect x="2" y="16" width="6" height="5" rx="1.5" />
        <rect x="16" y="16" width="6" height="5" rx="1.5" />
        <path d="M12 8v4M5 16v-3a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v3" />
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
  children?: ReactNode;
  onPromptSelect?: (prompt: string) => void;
  onWorkflowSelect?: (id: string, prompt: string, image?: string) => void;
}) {
  const profile = useAccessStore((state) => state.friendProfile);
  return (
    <div className={clsx(styles.welcome, { [styles.compact]: props.compact })}>
      <section className={styles.card} aria-label="专属欢迎卡片">
        <div className={styles.eyebrow}>A LITTLE SPACE FOR BIG IDEAS</div>
        <div className={styles.emblem} aria-hidden="true">
          ✦
        </div>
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
        <h1>你好 {profile?.name || "朋友"}</h1>
        <p className={styles.greeting}>
          {profile?.greeting || "很高兴见到你。有什么想法，我们一起聊聊。"}
        </p>
        <div className={styles.features}>
          <div>
            <span aria-hidden="true">↥</span>
            <strong>把灵感拖进来</strong>
            <p title="支持 PPT、PDF、Word、Excel、CSV、源码与日志">
              图片、PDF、Word、文本与代码
            </p>
          </div>
          <div>
            <span aria-hidden="true">⧉</span>
            <strong>好答案，随手带走</strong>
            <p>回复与代码，一键复制</p>
          </div>
        </div>
        {props.children}
      </section>
      <WorkspaceQuote major={profile?.major} />
      {props.onWorkflowSelect && (
        <WorkflowGrid
          major={profile?.major}
          onSelect={props.onWorkflowSelect}
        />
      )}
      {props.onPromptSelect && (
        <section className={styles.inspirations} aria-label="灵感起点">
          {INSPIRATIONS.map((item) => (
            <button
              key={item.kind}
              type="button"
              className={styles.inspiration}
              onClick={() => props.onPromptSelect?.(item.prompt)}
            >
              <span className={styles["inspiration-icon"]}>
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
    </div>
  );
}
