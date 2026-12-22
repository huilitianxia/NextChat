import ReactMarkdown from "react-markdown";
import "katex/dist/katex.min.css";
import RemarkMath from "remark-math";
import { normalizeMarkdownMath } from "../utils/markdown-math";
import RemarkBreaks from "remark-breaks";
import RehypeKatex from "rehype-katex";
import RemarkGfm from "remark-gfm";
import RehypeHighlight from "rehype-highlight";
import {
  useContext,
  useRef,
  useState,
  RefObject,
  useEffect,
  useMemo,
} from "react";
import { copyToClipboard } from "../utils";
import { attachmentPreview, numberLabel } from "../utils/attachment-policy";
import { StudyIcon } from "./study-icon";
import fileStyles from "./attachment-preview.module.scss";
import Locale from "../locales";
import LoadingIcon from "../icons/three-dots.svg";
import CopyIcon from "../icons/copy.svg";
import ConfirmIcon from "../icons/confirm.svg";
import React from "react";
import MarkdownTable from "./markdown-table";
import EngineeringPlot, { PlotErrorBoundary } from "./engineering-plot";
import SimulationImage from "./simulation-image";
import { isSimulationImageUrl } from "../utils/python-stream";
import { useChatStore } from "../store";

import { useAppConfig } from "../store/config";
import clsx from "clsx";
import dynamic from "next/dynamic";
const CodeTools = dynamic(() => import("./code-tools"), { ssr: false });
const QuizCard = dynamic(() => import("./quiz-card"), { ssr: false });

const MarkdownSource = React.createContext({
  source: "",
  streaming: false,
  attachment: false,
});
const UploadImages = React.createContext<
  ReadonlyMap<string, string> | undefined
>(undefined);
type SourcePosition = {
  start: { offset?: number; line: number };
  end: { offset?: number; line: number };
};

function codeFenceState(source: string, position?: SourcePosition) {
  const start = position?.start.offset;
  const end = position?.end.offset;
  if (
    start === undefined ||
    end === undefined ||
    position?.start.line === position?.end.line
  )
    return "open";
  const opening = /^(`{3,}|~{3,})/.exec(source.slice(start))?.[1];
  const startOfLastLine =
    Math.max(
      source.lastIndexOf("\n", end - 1),
      source.lastIndexOf("\r", end - 1),
    ) + 1;
  const closing = /^(?:[ \t]*>[ \t]*)*[ \t]*(`{3,}|~{3,})[ \t]*$/.exec(
    source.slice(startOfLastLine, end),
  )?.[1];
  if (!opening || !closing?.startsWith(opening)) return "open";
  if (end === source.length) return "terminal";
  return /^[\r\n]/.test(source.slice(end, end + 1)) ? "closed" : "open";
}

function plotLanguage(language: string, code: string) {
  if (language === "svg" || language === "html") return language;
  if (!language || language === "xml") {
    if (/^\s*(?:<\?xml[^?]*\?>\s*)?<svg\b/i.test(code)) return "svg";
    if (/^\s*(?:<!doctype\s+html\b|<html[\s>])/i.test(code)) return "html";
  }
}

function hasPlotMarkup(kind: "svg" | "html", code: string) {
  if (kind === "svg") {
    return /<svg\b[^>]*\/>|<svg\b[^>]*>[\s\S]*<\/svg\s*>/i.test(code);
  }
  return /<(?:html|head|body|main|section|article|iframe|div|p|span|pre|ul|ol|form|button|canvas|svg|script|style|img|table|h[1-6])(?:\s[^<>]*)?\/?>/i.test(
    code,
  );
}

export function PreCode(props: {
  children: any;
  node?: { position?: SourcePosition };
}) {
  const blockChild = React.Children.toArray(props.children).find((child) =>
    React.isValidElement<{ className?: string }>(child),
  );
  const rawLanguage = React.isValidElement<{ className?: string }>(blockChild)
    ? blockChild.props.className?.match(/language-([^\s]+)/)?.[1] || ""
    : "";
  const textOf = (node: React.ReactNode): string =>
    React.Children.toArray(node)
      .map((child) =>
        typeof child === "string" || typeof child === "number"
          ? String(child)
          : React.isValidElement<{ children?: React.ReactNode }>(child)
          ? textOf(child.props.children)
          : "",
      )
      .join("");
  const blockText = textOf(props.children).replace(/\n$/, "");
  const { source, streaming } = useContext(MarkdownSource);
  const ref = useRef<HTMLPreElement>(null);
  const [copied, setCopied] = useState(false);
  const sessionArtifacts = useChatStore(
    (state) =>
      state.sessions[state.currentSessionIndex]?.mask?.enableArtifacts !==
      false,
  );
  const language = useMemo(() => {
    const code = React.Children.toArray(props.children).find((child) =>
      React.isValidElement<{ className?: string }>(child),
    );
    const className = React.isValidElement<{ className?: string }>(code)
      ? code.props.className ?? ""
      : "";
    const name = className.match(/(?:^|\s)language-([^\s]+)/)?.[1] ?? "";
    const labels: Record<string, string> = {
      js: "JavaScript",
      javascript: "JavaScript",
      ts: "TypeScript",
      typescript: "TypeScript",
      jsx: "JSX",
      tsx: "TSX",
      python: "Python",
      py: "Python",
      html: "HTML",
      svg: "SVG",
      css: "CSS",
      json: "JSON",
      xml: "XML",
      sql: "SQL",
      bash: "Bash",
      sh: "Shell",
      shell: "Shell",
      md: "Markdown",
      markdown: "Markdown",
      mermaid: "Mermaid",
      cpp: "C++",
      "c++": "C++",
      cs: "C#",
      "c#": "C#",
      txt: "纯文本",
      text: "纯文本",
      plaintext: "纯文本",
    };
    return labels[name.toLowerCase()] ?? (name || "纯文本");
  }, [props.children]);

  const allowArtifacts = useAppConfig((state) => state.enableArtifacts);
  const enableArtifacts = sessionArtifacts && allowArtifacts;
  const kind =
    rawLanguage.toLowerCase() === "mermaid"
      ? "mermaid"
      : plotLanguage(rawLanguage.toLowerCase(), blockText);
  const showPlot = kind === "mermaid" || enableArtifacts;
  const quizBlock = rawLanguage.toLowerCase() === "quiz";
  const fence =
    ((kind && showPlot) || quizBlock) && streaming
      ? codeFenceState(source, props.node?.position)
      : "closed";
  const [stableTerminalCode, setStableTerminalCode] = useState<string>();
  useEffect(() => {
    // The answer formatter trims final newlines. Give terminal fences time
    // to settle before creating the iframe, in case another chunk extends one.
    if (fence !== "terminal") return;
    const timer = setTimeout(() => setStableTerminalCode(blockText), 180);
    return () => clearTimeout(timer);
  }, [fence, blockText]);

  //Wrap the paragraph for plain-text
  useEffect(() => {
    if (ref.current) {
      const codeElements = ref.current.querySelectorAll(
        "code",
      ) as NodeListOf<HTMLElement>;
      const wrapLanguages = [
        "",
        "md",
        "markdown",
        "text",
        "txt",
        "plaintext",
        "tex",
        "latex",
      ];
      codeElements.forEach((codeElement) => {
        let languageClass = codeElement.className.match(/language-([^\s]+)/);
        let name = languageClass ? languageClass[1] : "";
        if (wrapLanguages.includes(name)) {
          codeElement.style.whiteSpace = "pre-wrap";
        }
      });
    }
    setCopied(false);
  }, [props.children]);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  const codeView = (
    <div className="code-block">
      <div className="code-block-header">
        <span className="code-block-language">{language}</span>
        <button
          type="button"
          aria-label={copied ? "已复制" : "复制代码"}
          className="copy-code-button"
          onClick={async () => {
            const code = ref.current?.querySelector("code")?.textContent ?? "";
            const success = await copyToClipboard(code);
            if (
              success &&
              ref.current?.querySelector("code")?.textContent === code
            )
              setCopied(true);
          }}
        >
          {copied ? (
            <ConfirmIcon className="code-copied-icon" aria-hidden="true" />
          ) : (
            <CopyIcon className="code-copy-icon" aria-hidden="true" />
          )}
          <span aria-live="polite">{copied ? "已复制" : "复制代码"}</span>
        </button>
      </div>
      <pre ref={ref}>{props.children}</pre>
    </div>
  );
  if (quizBlock) {
    if (
      fence === "open" ||
      (fence === "terminal" && stableTerminalCode !== blockText)
    )
      return <p role="status">正在生成自测题…</p>;
    return <QuizCard key={blockText} code={blockText} fallback={codeView} />;
  }
  if (kind && showPlot) {
    if (
      fence === "open" ||
      (fence === "terminal" && stableTerminalCode !== blockText)
    ) {
      return (
        <>
          <p role="status">图形生成中…</p>
          {codeView}
        </>
      );
    }
    if (kind === "mermaid" || hasPlotMarkup(kind, blockText)) {
      return (
        <PlotErrorBoundary fallback={codeView}>
          <EngineeringPlot
            key={kind === "mermaid" ? blockText : kind}
            kind={kind}
            code={blockText}
            codeView={codeView}
          />
          {kind === "mermaid" && (
            <CodeTools language={rawLanguage} code={blockText} />
          )}
        </PlotErrorBoundary>
      );
    }
  }
  return (
    <>
      {codeView}
      <CodeTools language={rawLanguage} code={blockText} />
    </>
  );
}

function CustomCode(props: { children: any; className?: string }) {
  const { streaming, attachment } = useContext(MarkdownSource);
  const sessionFold = useChatStore(
    (state) =>
      state.sessions[state.currentSessionIndex]?.mask?.enableCodeFold !== false,
  );
  const allowFold = useAppConfig((state) => state.enableCodeFold);
  const enableCodeFold = !attachment && sessionFold && allowFold;

  const ref = useRef<HTMLPreElement>(null);
  const [collapsed, setCollapsed] = useState(true);
  const [showToggle, setShowToggle] = useState(false);

  useEffect(() => {
    if (ref.current) {
      const codeHeight = ref.current.scrollHeight;
      setShowToggle(codeHeight > 400);
      // Static excerpts start at the beginning. The containing attachment
      // already has its own scroller and must not be folded a second time.
      if (streaming && collapsed && enableCodeFold)
        ref.current.scrollTop = ref.current.scrollHeight;
    }
  }, [props.children, streaming, collapsed, enableCodeFold]);

  const toggleCollapsed = () => {
    setCollapsed((collapsed) => !collapsed);
  };
  const renderShowMoreButton = () => {
    if (showToggle && enableCodeFold && collapsed) {
      return (
        <div
          className={clsx("show-hide-button", {
            collapsed,
            expanded: !collapsed,
          })}
        >
          <button onClick={toggleCollapsed}>{Locale.NewChat.More}</button>
        </div>
      );
    }
    return null;
  };
  return (
    <>
      <code
        className={clsx(props?.className)}
        ref={ref}
        style={{
          maxHeight: enableCodeFold && collapsed ? "400px" : "none",
          overflowY: enableCodeFold && collapsed ? "auto" : "hidden",
        }}
      >
        {props.children}
      </code>

      {renderShowMoreButton()}
    </>
  );
}

function tryWrapHtmlCode(text: string) {
  // try add wrap html code (fixed: html codeblock include 2 newline)
  // ignore embed codeblock
  if (text.includes("```")) {
    return text;
  }
  return text
    .replace(
      /([`]*?)(\w*?)([\n\r]*?)(<!DOCTYPE html>)/g,
      (match, quoteStart, lang, newLine, doctype) => {
        return !quoteStart ? "\n```html\n" + doctype : match;
      },
    )
    .replace(
      /(<\/body>)([\r\n\s]*?)(<\/html>)([\n\r]*)([`]*)([\n\r]*?)/g,
      (match, bodyEnd, space, htmlEnd, newLine, quoteEnd) => {
        return !quoteEnd ? bodyEnd + space + htmlEnd + "\n```\n" : match;
      },
    );
}

function MarkdownImage({
  node,
  src,
  alt,
  ...props
}: React.ImgHTMLAttributes<HTMLImageElement> & {
  node?: { properties?: { src?: unknown } };
}) {
  const originalSrc = node?.properties?.src;
  const uploads = useContext(UploadImages);
  if (typeof originalSrc === "string" && originalSrc.startsWith("upload://")) {
    const image = uploads?.get(originalSrc);
    return image ? (
      <img src={image} alt={alt || "上传图片"} />
    ) : (
      <span>图片未关联 · {alt || "上传图片"}</span>
    );
  }
  if (typeof originalSrc === "string" && originalSrc.startsWith("sandbox:/"))
    return <span>{alt}</span>;
  if (src && isSimulationImageUrl(src)) {
    return <SimulationImage src={src} alt={alt || "仿真图表"} />;
  }
  // eslint-disable-next-line @next/next/no-img-element
  return <img {...props} src={src} alt={alt || ""} />;
}

// Keep component types stable while an answer streams. Defining these
// functions inline remounts every paragraph, link and media player per chunk.
// WebKit can then clamp the reader's scroll position to zero during a commit.
const renderers: React.ComponentProps<typeof ReactMarkdown>["components"] = {
  table: MarkdownTable,
  pre: PreCode,
  code: CustomCode,
  img: MarkdownImage,
  p: ({ node: _, ...props }) => <p {...props} dir="auto" />,
  a: ({ node, ...props }) => {
    const originalHref = node.properties?.href;
    if (
      typeof originalHref === "string" &&
      originalHref.startsWith("sandbox:/")
    )
      return <span>{props.children}</span>;
    const href = props.href || "";
    if (/\.(aac|mp3|opus|wav)$/.test(href))
      return (
        <figure>
          <audio controls src={href} />
        </figure>
      );
    if (/\.(3gp|3g2|webm|ogv|mpeg|mp4|avi)$/.test(href))
      return (
        <video controls width="99.9%">
          <source src={href} />
        </video>
      );
    const target = /^\/#/i.test(href) ? "_self" : props.target ?? "_blank";
    return (
      <a
        {...props}
        target={target}
        rel={target === "_blank" ? "noopener noreferrer" : props.rel}
      />
    );
  },
};

function _MarkDownContent(props: {
  content: string;
  streaming?: boolean;
  attachment?: boolean;
  uploads?: ReadonlyMap<string, string>;
}) {
  const escapedContent = useMemo(() => {
    return normalizeMarkdownMath(tryWrapHtmlCode(props.content));
  }, [props.content]);
  const streaming = props.streaming === true;
  const source = useMemo(
    () => ({
      source: escapedContent,
      streaming,
      attachment: props.attachment === true,
    }),
    [escapedContent, streaming, props.attachment],
  );

  return (
    <UploadImages.Provider value={props.uploads}>
      <MarkdownSource.Provider value={source}>
        <ReactMarkdown
          remarkPlugins={[RemarkMath, RemarkGfm, RemarkBreaks]}
          rehypePlugins={[
            RehypeKatex,
            [
              RehypeHighlight,
              {
                detect: false,
                ignoreMissing: true,
              },
            ],
          ]}
          components={renderers}
        >
          {escapedContent}
        </ReactMarkdown>
      </MarkdownSource.Provider>
    </UploadImages.Provider>
  );
}

export const MarkdownContent = React.memo(_MarkDownContent);

function SentFile({
  file,
}: {
  file: NonNullable<ReturnType<typeof attachmentPreview>>["files"][number];
}) {
  const [open, setOpen] = useState(false);
  return (
    <details
      data-sent-file
      className={fileStyles.file}
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary
        title={file.name}
        aria-label={`${open ? "收起" : "查看"}附件原文：${file.name}`}
      >
        <StudyIcon name="document" />
        <span>{file.name}</span>
        <small>{numberLabel(file.characters)} 字符</small>
        <StudyIcon name="down" />
      </summary>
      {open && (
        <div data-file-source className={fileStyles.source} tabIndex={0}>
          <MarkdownContent content={file.source} attachment />
        </div>
      )}
    </details>
  );
}

export function Markdown(
  props: {
    content: string;
    loading?: boolean;
    streaming?: boolean;
    fontSize?: number;
    fontFamily?: string;
    parentRef?: RefObject<HTMLDivElement>;
    defaultShow?: boolean;
    uploads?: ReadonlyMap<string, string>;
    foldAttachments?: boolean;
  } & React.DOMAttributes<HTMLDivElement>,
) {
  const mdRef = useRef<HTMLDivElement>(null);
  const preview = useMemo(
    () =>
      props.foldAttachments ? attachmentPreview(props.content) : undefined,
    [props.foldAttachments, props.content],
  );

  return (
    <div
      className="markdown-body"
      style={{
        fontSize: `${props.fontSize ?? 14}px`,
        fontFamily: props.fontFamily || "inherit",
      }}
      ref={mdRef}
      onContextMenu={props.onContextMenu}
      onDoubleClickCapture={props.onDoubleClickCapture}
      dir="auto"
    >
      {props.loading ? (
        <LoadingIcon />
      ) : preview ? (
        <>
          {preview.question && <MarkdownContent content={preview.question} />}
          {preview.files.map((file, index) => (
            <React.Fragment key={index + file.name}>
              <SentFile file={file} />
              {file.notice && <small>{file.notice}</small>}
            </React.Fragment>
          ))}
        </>
      ) : (
        <MarkdownContent
          content={props.content}
          streaming={props.streaming}
          uploads={props.uploads}
        />
      )}
    </div>
  );
}
