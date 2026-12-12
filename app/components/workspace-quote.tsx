"use client";
import { useEffect, useState } from "react";
import { MAJOR_QUOTES, WORKSPACE_QUOTES } from "../config/workflow-templates";
import { Major } from "../config/user-profiles";
import styles from "./campus.module.scss";
export function WorkspaceQuote({ major = "research" }: { major?: Major }) {
  const [index, setIndex] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden) setIndex((i) => i + 1);
    }, 45000);
    return () => clearInterval(timer);
  }, []);
  const quotes = [MAJOR_QUOTES[major], ...WORKSPACE_QUOTES];
  return (
    <div className={styles.quote}>
      <svg
        width="16"
        height="16"
        viewBox="0 0 20 20"
        fill="none"
        aria-hidden="true"
      >
        <path
          d="M8 2Q8 9 1 10Q8 11 8 18Q9 11 15 10Q9 9 8 2Z"
          fill="currentColor"
        />
        <circle cx="15.5" cy="4" r="2" fill="#D89436" />
      </svg>
      <span>{quotes[index % quotes.length]}</span>
      <button
        type="button"
        aria-label="换一句鼓励"
        title="换一句"
        onClick={() => setIndex((i) => i + 1)}
      >
        <svg
          width="15"
          height="15"
          viewBox="0 0 24 24"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
        >
          <path d="M20 6v5h-5M20 11a8.2 8.2 0 1 0-2.4 7.2" />
        </svg>
      </button>
    </div>
  );
}
