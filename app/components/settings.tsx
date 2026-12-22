import { lazyModal } from "./lazy-modal";
import {
  useWorkspacePreferences,
  AppearanceMode,
} from "../store/workspace-preferences";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Path, DEFAULT_CHAT_MODEL } from "../constant";
import { modelLabel } from "../utils/model-label";
import { Theme, useAccessStore, useAppConfig, useChatStore } from "../store";
import { downloadAs } from "../utils";
import { cacheImageToBase64Image } from "../utils/chat";
import { buildConversationExport } from "../utils/friend-export";
import { IconButton } from "./button";
import { showConfirm } from "./ui-lib";
import LeftIcon from "../icons/left.svg";
import ExportIcon from "../icons/export.svg";
import ClearIcon from "../icons/clear.svg";
import styles from "./settings.module.scss";
import dynamic from "next/dynamic";
const LegacyData = lazyModal(() => import("./legacy-data"), "旧版数据");
const VaultBackup = lazyModal(() => import("./vault-backup"), "加密漫游包");
const CapabilityCheck = dynamic(() => import("./capability-check"), {
  ssr: false,
});

export function Settings() {
  const preferences = useWorkspacePreferences();
  const navigate = useNavigate();
  const access = useAccessStore();
  const chatStore = useChatStore();
  const model =
    useAppConfig((state) => state.modelConfig.model) || DEFAULT_CHAT_MODEL;
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const themeNames = {
    [Theme.Auto]: "跟随系统",
    [Theme.Light]: "浅色",
    [Theme.Dark]: "深色",
  };

  async function exportChats() {
    setBusy(true);
    setStatus("");
    try {
      const data = await buildConversationExport(
        chatStore.sessions,
        async (url) => {
          const image = await Promise.race([
            cacheImageToBase64Image(url),
            new Promise<never>((_, reject) =>
              setTimeout(() => reject(new Error("附件读取超时")), 15000),
            ),
          ]);
          return image;
        },
      );
      await downloadAs(
        JSON.stringify(data, null, 2),
        "NextChat-对话-" + new Date().toISOString().slice(0, 10) + ".json",
      );
      setStatus("对话导出已准备好。");
    } catch {
      setStatus(
        "导出失败，可能有附件缓存无法读取。请检查历史图片后重试；本地对话仍然保留。",
      );
    } finally {
      setBusy(false);
    }
  }

  async function clearData() {
    if (
      !(await showConfirm(
        "将清除当前身份在此浏览器中的对话、资料库和设置，并退出登录，且无法撤销。其他身份与旧版未分区记录会保留。请先导出需要的对话。确定清除吗？",
      ))
    )
      return;
    setBusy(true);
    try {
      await chatStore.clearAllData();
    } catch {
      setStatus("部分数据未能清除，请检查浏览器存储权限后重试。");
      setBusy(false);
    }
  }

  return (
    <main className={styles.settings}>
      <header className={styles.header}>
        <IconButton
          icon={<LeftIcon />}
          text="返回对话"
          aria="返回对话"
          onClick={() => navigate(Path.Chat)}
        />
        <h1>偏好设置</h1>
        <a
          className={styles.guide}
          href="/tips.html"
          target="_blank"
          rel="noopener noreferrer"
        >
          图文上手卡 <span aria-hidden="true">↗</span>
        </a>
      </header>
      <section className={styles.card} aria-label="当前身份">
        <div className={styles.profile}>
          <div>
            <h2>{access.friendProfile?.name || "朋友"}</h2>
            <span className={styles.badge}>
              {access.friendProfile?.badge || "好友专属空间"}
            </span>
          </div>
          <button
            className={styles.link}
            onClick={() => {
              access.clearIdentity();
              navigate(Path.Auth, { replace: true });
            }}
          >
            切换访问身份
          </button>
        </div>
        <p>
          对话默认保存在此浏览器。换手机或电脑时，可在「最近的对话」旁点「
          {access.canSync ? "同步" : "续聊"}」。
        </p>
      </section>
      <section className={styles.card} aria-label="显示与模型">
        <div className={styles.row}>
          <label htmlFor="friend-theme">
            <strong>外观</strong>
            <span>浅色、深色或跟随系统</span>
          </label>
          <select
            id="friend-theme"
            value={preferences.mode}
            onChange={(event) =>
              preferences.setPreferences({
                mode: event.target.value as AppearanceMode,
              })
            }
          >
            {Object.values(Theme).map((theme) => (
              <option key={theme} value={theme}>
                {themeNames[theme]}
              </option>
            ))}
          </select>
        </div>
        <div className={styles.row}>
          <label htmlFor="friend-default-model">
            <strong>默认模型</strong>
            <span>在对话里换模型只影响当次会话。</span>
          </label>
          <output id="friend-default-model" title={model}>
            {modelLabel(model)}
          </output>
        </div>
      </section>
      <section className={styles.card} aria-label="本地数据">
        <h2>本地数据</h2>
        <div className={styles.row}>
          <div>
            <strong>跨设备续聊</strong>
            <span>
              {access.canSync
                ? "在自己的设备上开启自动同步，或用续聊码传一段对话。"
                : "选一段对话，扫码或用加密文件在另一台设备继续。"}
            </span>
          </div>
          <button
            type="button"
            className={styles.link}
            onClick={() => navigate(Path.Settings, { state: { handoff: "" } })}
          >
            打开续聊
          </button>
        </div>
        <LegacyData />
        <div className={styles.transfer}>
          <strong>跨设备迁移</strong>
          <span>用加密漫游包转移对话、手账和外观偏好。</span>
          <VaultBackup />
        </div>
        <div className={styles.row}>
          <div>
            <strong>导出对话</strong>
            <span>保存当前身份的全部对话记录</span>
          </div>
          <IconButton
            icon={<ExportIcon />}
            text="导出"
            aria="导出所有对话"
            bordered
            disabled={busy}
            onClick={exportChats}
          />
        </div>
        <div className={styles.row}>
          <div>
            <strong>清除本地数据</strong>
            <span>仅清空当前身份的对话、资料库和设置</span>
          </div>
          <IconButton
            icon={<ClearIcon />}
            text="清除"
            aria="清除本地数据"
            bordered
            type="danger"
            disabled={busy}
            onClick={clearData}
          />
        </div>
      </section>
      {status && (
        <p role="status" className={styles.status}>
          {status}
        </p>
      )}
      <details className={styles.diagnostics}>
        <summary>
          连接诊断 <span>测试会消耗 API 额度</span>
        </summary>
        <CapabilityCheck />
      </details>
    </main>
  );
}
