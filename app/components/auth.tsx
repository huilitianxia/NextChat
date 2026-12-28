import { FormEvent, useRef, useState } from "react";
import { isUtility } from "../utils/studio-bridge";
import { useLocation, useNavigate } from "react-router-dom";
import { Path } from "../constant";
import { useAccessStore } from "../store";
import { TideMark } from "./studio-symbol";
import styles from "./auth.module.scss";

export function AuthPage() {
  const navigate = useNavigate();
  const { tool, handoff } = useLocation().state ?? {};
  const destination =
    isUtility(tool) || tool === "models" || tool === "cad"
      ? Path.Chat + "?tool=" + tool
      : Path.Chat;
  const verifyAccessCode = useAccessStore((state) => state.verifyAccessCode);
  const sessionExpired = useAccessStore((state) => state.sessionExpired);
  const allowAnonymous = useAccessStore(
    (state) => state.configReady && !state.needCode,
  );
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const submitting = useRef(false);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    submitting.current = true;
    setPending(true);
    setError("");
    try {
      await verifyAccessCode(password);
      setPassword("");
      navigate(destination, {
        replace: true,
        ...(typeof handoff === "string" ? { state: { handoff } } : {}),
      });
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "暂时无法验证，请稍后重试。",
      );
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  return (
    <main className={styles["auth-page"]}>
      <div className={styles.gate}>
        <form className={styles["auth-card"]} onSubmit={signIn}>
          <div className={styles.brand}>
            <TideMark />
            NextChat
          </div>
          <h1>欢迎回来</h1>
          <p className={styles["intro"]}>
            {sessionExpired
              ? "之前的访问密码已失效，请重新输入。"
              : handoff
              ? "用原设备的访问密码登录，预览这段对话后再决定是否接收。"
              : handoff === ""
              ? "用两台设备共用的访问密码登录，打开跨设备续聊。"
              : "输入访问密码，进入你的学习空间。"}
          </p>
          <label htmlFor="friend-password">访问密码</label>
          <div className={styles.password}>
            <input
              id="friend-password"
              name="password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              placeholder="请输入密码"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              disabled={pending}
              required
              maxLength={256}
              aria-invalid={!!error}
              aria-describedby={error ? "friend-auth-error" : undefined}
            />
            <button
              type="button"
              disabled={pending}
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? "隐藏密码" : "显示密码"}
              aria-pressed={showPassword}
            >
              <svg
                width="21"
                height="21"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
                <circle cx="12" cy="12" r="3.1" />
                {showPassword && <path d="m4 4 16 16" />}
              </svg>
            </button>
          </div>
          {error && (
            <p id="friend-auth-error" className={styles["error"]} role="alert">
              {error}
            </p>
          )}
          <button
            className={styles["submit"]}
            type="submit"
            disabled={pending || !password.trim()}
          >
            {pending ? "正在验证…" : "进入专属空间"}
            {!pending && <span aria-hidden="true">→</span>}
          </button>
          {allowAnonymous && (
            <button
              className={styles["guest"]}
              type="button"
              onClick={() => navigate(destination, { replace: true })}
            >
              无需密码，直接进入 →
            </button>
          )}
        </form>
      </div>
    </main>
  );
}
