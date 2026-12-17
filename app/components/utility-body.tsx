"use client";
import { createContext, useContext, type ReactNode } from "react";
import {
  type Utility,
  utilityTitles,
  openCampus,
} from "../utils/studio-bridge";
import { StudyIcon } from "./study-icon";
import styles from "./campus-utilities.module.scss";

const meta = {
  toolbox: ["tools", "专业百宝箱", "选一门课，用示例数据算一遍。"],
  citations: ["library", "参考文献", "填入文献信息，核对引用格式。"],
  vault: ["notebook", "知识手账", "把零散的课堂笔记整理成自己的资料库。"],
  macros: ["reply", "快捷指令", "留住常问的问题，在对话里输入 / 就能调用。"],
  encoder: ["code", "本地编码", "在浏览器里转换文本、检查编码。"],
} as const;

export const CurrentTool = createContext<{
  active: boolean;
  session: string;
  page: Utility;
  append: (text: string) => void;
} | null>(null);
export function ToolSwitcher({ page }: { page: Utility }) {
  return (
    <nav className={styles.picker} aria-label="常用工具">
      {(Object.keys(meta) as Utility[]).map((key) => (
        <button
          key={key}
          type="button"
          aria-label={utilityTitles[key]}
          title={utilityTitles[key]}
          aria-current={key === page ? "page" : undefined}
          onClick={() => openCampus({ page: key })}
        >
          <StudyIcon name={meta[key][0]} />
          {meta[key][1]}
        </button>
      ))}
    </nav>
  );
}

export function UtilityBody({
  title,
  children,
  onClose,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  const tool = useContext(CurrentTool);
  if (!tool) return null;
  const [icon, , description] = meta[tool.page];
  return (
    <section className={styles.sheet} aria-label={title}>
      <header>
        <span className={styles.sign}>
          <StudyIcon name={icon} />
        </span>
        <div>
          <h2>{title}</h2>
          <p>{description}</p>
        </div>
        <button type="button" onClick={onClose}>
          <StudyIcon name="back" />
          返回总览
        </button>
      </header>
      <div className={styles.form}>{children}</div>
    </section>
  );
}

export function UseInChat({
  text,
  label = "加入对话草稿",
}: {
  text: string;
  label?: string;
}) {
  const tool = useContext(CurrentTool);
  if (!tool) return null;
  return (
    <button
      type="button"
      disabled={!text.trim() || text.length > 8000}
      title={
        text.length > 8000
          ? "请先精简到 8,000 字以内"
          : "只加到输入框，不会自动发送"
      }
      onClick={() => tool.append(text)}
    >
      {label}
    </button>
  );
}
