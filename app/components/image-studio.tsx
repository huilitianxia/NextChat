"use client";
import { LocalPicture } from "./local-picture";
import { useEffect, useRef, useState } from "react";
import { CampusDialog } from "./campus-dialog";
import { StudioSymbol } from "./studio-symbol";
import { getHeaders } from "../client/api";
import type { ImageRevision } from "../utils/campus-types";
import { prepareImageAttachment } from "../utils/image-attachment";
import {
  startSessionRequest,
  type SessionRequest,
} from "../utils/request-usage";
import { currentIdentity } from "../utils/identity-storage";
import { hideCredentials, privacyReview } from "../utils/local-privacy";
import { assertSafePrompt } from "../utils/security-guard";
import {
  ART_PROMPT_LIMIT,
  artPromptLength,
  ART_SIZES,
  ART_QUALITY,
  type ArtSize,
  type ArtQuality,
  readArtResult,
  verifyArt,
} from "../utils/image-workspace";
import styles from "./studio.module.scss";

const examples = [
  [
    "答辩封面",
    "智能建造课程答辩的横版封面，右侧为晨光下的建筑结构剖面模型，左侧留出放标题的干净空间，雾蓝色建筑表现，不添加任何文字。",
    "1536x864",
  ],
  [
    "课程插画",
    "大学物理课件插画，俯拍视角，一组铜线圈和磁铁摆在浅色实验台上，简洁立体，留白充足，不添加公式或标注。",
    "1536x1024",
  ],
  [
    "社团海报",
    "春日校园音乐节海报，落日下的草坪、吉他与微亮的舞台，温暖复古丝网印刷感，上方留出活动标题区，不含文字。",
    "1024x1536",
  ],
  [
    "学习头像",
    "一只正在翻书的小白鲸，戴青绿色耳机，柔软羊毛毡质地，奶油白背景，圆形头像安全构图。",
    "1024x1024",
  ],
] as const;

export default function ImageStudio({
  sessionId,
  seed,
  images,
  onClose,
  onChat,
  onComplete,
  onEdit,
}: {
  sessionId: string;
  seed: string;
  images: string[];
  onClose: () => void;
  onChat?: () => void;
  onComplete: (revision: ImageRevision) => void;
  onEdit: (src: string) => void;
}) {
  const [editing, setEditing] = useState(!!images.length && !seed);
  const [prompt, setPrompt] = useState(seed),
    [size, setSize] = useState<ArtSize>(
      /16\s*[:：]\s*9|宽屏|课件封面/.test(seed)
        ? "1536x864"
        : /1\s*[:：]\s*1|正方形|头像/.test(seed)
        ? "1024x1024"
        : /横版|横向/.test(seed)
        ? "1536x1024"
        : /竖版|海报|手机壁纸/.test(seed)
        ? "1024x1536"
        : "1024x1024",
    ),
    [quality, setQuality] = useState<ArtQuality>("medium");
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [elapsed, setElapsed] = useState(0),
    [loading, setLoading] = useState(false);
  const abort = useRef<AbortController>(),
    picker = useRef<HTMLInputElement>(null);
  const [owner] = useState(currentIdentity);
  const characters = artPromptLength(prompt);
  const overLimit = characters > ART_PROMPT_LIMIT;
  useEffect(() => () => abort.current?.abort(), []);
  useEffect(() => {
    if (!busy) return;
    const start = Date.now();
    const t = setInterval(
      () => setElapsed(Math.round((Date.now() - start) / 1000)),
      1000,
    );
    return () => clearInterval(t);
  }, [busy]);
  async function choose(file: File | undefined) {
    if (!file || busy || loading) return;
    if (
      !/^image\/(png|jpeg|webp)$/i.test(file.type) ||
      file.size > 100 * 1024 * 1024 ||
      file.size < 1
    ) {
      setError("请选择不超过 100 MB 的 PNG、JPEG 或 WebP 图片。");
      return;
    }
    const controller = new AbortController();
    abort.current = controller;
    setLoading(true);
    setError("");
    try {
      const data = await prepareImageAttachment(file, controller.signal);
      if (!controller.signal.aborted && owner === currentIdentity())
        onEdit(data);
    } catch {
      if (!controller.signal.aborted)
        setError("无法读取这张图片，请尝试导出为 JPEG。");
    } finally {
      setLoading(false);
      abort.current = undefined;
    }
  }
  async function generate() {
    if (
      abort.current ||
      !characters ||
      overLimit ||
      currentIdentity() !== owner
    )
      return;
    const controller = new AbortController();
    abort.current = controller;
    let ticket: SessionRequest | undefined;
    setBusy(true);
    setElapsed(0);
    setError("");
    try {
      const safe = hideCredentials(prompt);
      if (safe !== prompt) {
        setPrompt(safe);
        setError(privacyReview);
        return;
      }
      assertSafePrompt(prompt);
      ticket = startSessionRequest(owner, sessionId);
      ticket.sent();
      const response = await fetch("/api/image-generate", {
        method: "POST",
        headers: { ...getHeaders(), Accept: "application/x-ndjson" },
        body: JSON.stringify({ prompt: prompt.trim(), size, quality }),
        signal: controller.signal,
        redirect: "error",
      });
      const result = await readArtResult(
        response,
        prompt.trim(),
        "",
        controller.signal,
      );
      await verifyArt(result.after);
      if (!controller.signal.aborted && owner === currentIdentity()) {
        onComplete(result);
        onClose();
      }
    } catch (e) {
      setError(
        controller.signal.aborted
          ? "已停止等待。请求若已开始，可能仍会计入用量。"
          : e instanceof TypeError
          ? "连接中断。请检查网络，重新生成可能会再次消耗额度。"
          : (e as Error).message,
      );
    } finally {
      ticket?.release();
      abort.current = undefined;
      setBusy(false);
    }
  }
  function close() {
    abort.current?.abort();
    onClose();
  }
  return (
    <CampusDialog title="画图改图" onClose={close}>
      <div className={styles.form}>
        <div className={styles.tabs} role="group" aria-label="图片任务">
          {["文字生图", "修改图片"].map((name, i) => (
            <button
              type="button"
              disabled={busy || loading}
              key={name}
              aria-pressed={editing === !!i}
              onClick={() => {
                setEditing(!!i);
                setError("");
              }}
            >
              {name}
            </button>
          ))}
        </div>
        {editing ? (
          <>
            <div className={styles.intro}>
              <StudioSymbol kind="image" />
              <div>
                <h3>选择一张需要修改的图</h3>
                <p>可直接描述整图调整，也可以用画笔圈出一小块。</p>
              </div>
            </div>
            {images.length > 0 && (
              <div className={styles.sources}>
                {images.map((src, i) => (
                  <button type="button" key={i} onClick={() => onEdit(src)}>
                    <LocalPicture
                      src={src}
                      alt={"编辑第 " + (i + 1) + " 张图"}
                    />
                  </button>
                ))}
              </div>
            )}
            <input
              hidden
              ref={picker}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => {
                void choose(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            <button
              type="button"
              className={styles.primary}
              disabled={loading}
              onClick={() => picker.current?.click()}
            >
              {loading ? "正在读取图片…" : "从设备选图"}
            </button>
            <p className={styles.note}>
              选图和涂抹留在本机，确认修改时才发送图片。请先遮住个人信息。
            </p>
          </>
        ) : (
          <>
            <label className={styles.field}>
              <span className={styles.artCaption}>
                画面描述
                <small>
                  {characters.toLocaleString("zh-CN")} /{" "}
                  {ART_PROMPT_LIMIT.toLocaleString("zh-CN")}
                </small>
              </span>
              <textarea
                aria-label="画面描述"
                disabled={busy}
                rows={4}
                aria-invalid={overLimit}
                placeholder="想画什么？试试描述主体、场景、风格和用途"
                value={prompt}
                onChange={(e) => {
                  setPrompt(e.target.value);
                  setError("");
                }}
              />
              {overLimit && (
                <span role="alert" className={styles.error}>
                  已保留全文，请再精简 {characters - ART_PROMPT_LIMIT}{" "}
                  字后生成。
                </span>
              )}
              {!overLimit && characters > 4000 && (
                <span className={styles.note}>
                  将发送完整描述。需要沿用底图时，请切到「修改图片」上传原图。
                </span>
              )}
            </label>
            <div className={styles.presets} role="group" aria-label="试试示例">
              {examples.map(([label, example, aspect]) => (
                <button
                  disabled={busy}
                  key={label}
                  onClick={() => {
                    setPrompt((previous) =>
                      previous.trim() &&
                      !examples.some(([, value]) => value === previous)
                        ? [previous.trim(), example].join("\n")
                        : example,
                    );
                    setSize(aspect);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className={styles.field} role="group" aria-label="图片比例">
              画幅
              <div className={styles.choices}>
                {(Object.keys(ART_SIZES) as ArtSize[]).map((key) => (
                  <button
                    disabled={busy}
                    key={key}
                    aria-pressed={size === key}
                    onClick={() => setSize(key)}
                  >
                    <i
                      className={styles.ratio}
                      style={{
                        aspectRatio: key.replace("x", "/"),
                        width:
                          key === "1024x1536"
                            ? 14
                            : key === "1024x1024"
                            ? 19
                            : 27,
                      }}
                    />
                    {ART_SIZES[key]}
                  </button>
                ))}
              </div>
            </div>
            <div className={styles.field} role="group" aria-label="图片质量">
              画质
              <div className={styles.three}>
                {(Object.keys(ART_QUALITY) as ArtQuality[]).map((key) => (
                  <button
                    disabled={busy}
                    key={key}
                    aria-pressed={quality === key}
                    onClick={() => setQuality(key)}
                  >
                    {ART_QUALITY[key]}
                  </button>
                ))}
              </div>
            </div>
            {busy ? (
              <div className={styles.footer}>
                <p role="status" className={styles.working}>
                  正在画图 · {elapsed} 秒
                </p>
                <button onClick={() => abort.current?.abort()}>停止生成</button>
              </div>
            ) : (
              <button
                className={styles.primary}
                disabled={!characters || overLimit}
                onClick={generate}
              >
                生成 1 张图片
              </button>
            )}
            <p className={styles.note}>
              {busy
                ? "保持页面打开，关闭面板会中止接收结果。"
                : "使用独立的图片模型，会消耗 API 额度。精细画质通常更慢、用量更高。与聊天推理档位无关。"}
            </p>
          </>
        )}
        {!!onChat && !busy && !loading && (
          <button type="button" onClick={onChat}>
            按原话发给对话模型
          </button>
        )}
        {error && (
          <p role="alert" className={styles.error}>
            {error}
          </p>
        )}
      </div>
    </CampusDialog>
  );
}
