"use client";
import { lazyModal } from "./lazy-modal";

require("../polyfill");

import { useEffect, useRef, useState } from "react";
import styles from "./home.module.scss";

import BotIcon from "./tide-mark";
import LoadingIcon from "../icons/three-dots.svg";

import { useMobileScreen } from "../utils";
import { useMobileViewport } from "../utils/mobile-viewport";
import { IosInstallHint } from "./ios-install-hint";

import { Path, SlotID, ServiceProvider, StoreKey } from "../constant";
import {
  PageBoundary,
  PagePending,
  StartupRecovery,
  lazyPage,
} from "./page-recovery";
import { ShareRoute } from "./share-route";
import FinaleHub from "./finale-hub";

import { getISOLang, getLang } from "../locales";

import {
  HashRouter as Router,
  Route,
  Routes,
  useLocation,
  useNavigate,
  Navigate,
} from "react-router-dom";
import { utilityFromSearch } from "../utils/studio-bridge";
import { findToolEvent } from "../utils/tool-history";
import { CampusWorkspace, useCampusWorkspace } from "./campus-workspace";
import { SideBar } from "./sidebar";
import { useWorkspacePreferences } from "../store/workspace-preferences";
import { useAppConfig } from "../store/config";
import { AuthPage } from "./auth";
import { getClientConfig } from "../config/client";
import { type ClientApi, getClientApi } from "../client/api";
import { useAccessStore, useChatStore } from "../store";
import { identityStorageKey } from "../utils/identity-storage";
import clsx from "clsx";
import { useFinale } from "../store/finale";
import { useCampusUI } from "../store/campus";
import {
  STORAGE_ERROR_EVENT,
  listenForHistory,
  takeStorageWarning,
} from "../utils/indexedDB-storage";
import { showToast } from "./ui-lib";

export function Loading(props: { noLogo?: boolean; startup?: boolean }) {
  return (
    <div className={clsx("no-dark", styles["loading-content"])}>
      {!props.noLogo && <BotIcon />}
      <LoadingIcon />
      {props.startup && (
        // The initial application bundle may never arrive. A native form works
        // before hydration and keeps the current hash (including share links).
        <form
          method="get"
          className={styles.bootRecovery}
          data-campus-bootstrap
        >
          <p>工作台还没加载完成，请检查网络后重试。</p>
          <button type="submit">重新加载工作台</button>
        </form>
      )}
    </div>
  );
}

const Artifacts = lazyPage("学习成果", async () => ({
  default: (await import("./artifacts")).Artifacts,
}));
const Settings = lazyPage("设置", async () => ({
  default: (await import("./settings")).Settings,
}));
const Chat = lazyPage("对话", async () => ({
  default: (await import("./chat")).Chat,
}));
const NewChat = lazyPage("新对话", async () => ({
  default: (await import("./new-chat")).NewChat,
}));
const WorkspaceCommands = lazyModal(
  () => import("./workspace-commands"),
  "快捷命令",
);
const ArtifactPreview = lazyModal(
  () => import("./artifact-preview"),
  "成果预览",
  () => useCampusUI.getState().closeArtifact(),
);
const PdfSplitViewer = lazyModal(
  () => import("./pdf-split-viewer"),
  "PDF 分屏精读器",
  () => useFinale.setState({ pdf: null }),
);

// Register the shortcut immediately, but fetch the palette only on demand.
// Closing the palette also discards a rejected import, so it can be reopened.
function CommandShortcut() {
  const [open, setOpen] = useState<"all" | "tools" | null>(null);
  useEffect(() => {
    const toggle = (event: KeyboardEvent) => {
      if (
        (event.ctrlKey || event.metaKey) &&
        !event.altKey &&
        !event.isComposing &&
        event.key.toLowerCase() === "k"
      ) {
        event.preventDefault();
        if (!event.repeat) setOpen((value) => (value ? null : "all"));
      }
    };
    const show = () => setOpen("all");
    const showTools = () => setOpen("tools");
    document.addEventListener("keydown", toggle);
    window.addEventListener("campus:commands", show);
    window.addEventListener(findToolEvent, showTools);
    return () => {
      document.removeEventListener("keydown", toggle);
      window.removeEventListener("campus:commands", show);
      window.removeEventListener(findToolEvent, showTools);
    };
  }, []);
  return open ? (
    <WorkspaceCommands
      key={open}
      toolsOnly={open === "tools"}
      onClose={() => setOpen(null)}
    />
  ) : null;
}

export function useSwitchTheme() {
  const mobile = useMobileScreen();
  const { mode, palette } = useWorkspacePreferences();
  const verified = useAccessStore((state) => state.identityVerified);
  const identity = useAccessStore((state) => state.friendProfile?.identityId);
  useEffect(() => {
    if (!verified || !identity) return;
    try {
      if (
        !localStorage.getItem(`nextchat:user:${identity}:workspace-preferences`)
      ) {
        useWorkspacePreferences
          .getState()
          .setPreferences({ mode: useAppConfig.getState().theme });
      }
    } catch {
      /* Preferences remain usable when storage is denied. */
    }
  }, [verified, identity]);
  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const dark = mode === "dark" || (mode === "auto" && media.matches);
      const root = document.documentElement;
      root.dataset.theme = dark ? "dark" : "light";
      root.dataset.palette = palette;
      root.style.colorScheme = dark ? "dark" : "light";
      document.body.classList.remove("light", "dark");
      const color = getComputedStyle(root)
        .getPropertyValue(mobile ? "--campus-top" : "--gray")
        .trim();
      document
        .querySelectorAll('meta[name="theme-color"]')
        .forEach((meta) => meta.setAttribute("content", color));
    };
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [mode, palette, mobile]);
}

function useHtmlLang() {
  useEffect(() => {
    const lang = getISOLang();
    const htmlLang = document.documentElement.lang;

    if (lang !== htmlLang) {
      document.documentElement.lang = lang;
    }
  }, []);
}

const useHasHydrated = () => {
  const [hasHydrated, setHasHydrated] = useState<boolean>(false);

  useEffect(() => {
    setHasHydrated(true);
  }, []);

  return hasHydrated;
};

export function WindowContent(props: {
  children: React.ReactNode;
  inactive?: boolean;
}) {
  const content = useRef<HTMLDivElement>(null);
  const { sheet } = useCampusWorkspace();
  useEffect(() => {
    if (content.current) content.current.inert = !!props.inactive;
  }, [props.inactive]);
  return (
    <div
      className={styles["window-content"]}
      id={SlotID.AppBody}
      ref={content}
      role={sheet ? "dialog" : undefined}
      aria-modal={sheet ? true : undefined}
      aria-label={sheet ? "边做边问" : undefined}
    >
      {props?.children}
    </div>
  );
}

const HandoffDialog = lazyModal(() => import("./chat-handoff"), "跨设备续聊");

function Screen() {
  const navigate = useNavigate();
  const config = useAppConfig();
  const zen = useFinale((state) => state.zen);
  const pdf = useFinale((state) => state.pdf);
  const hasArtifact = useCampusUI((state) => Boolean(state.artifact));
  const location = useLocation();
  const isArtifact = location.pathname.includes(Path.Artifacts);
  const isHome = location.pathname === Path.Home;
  const isAuth = location.pathname === Path.Auth;
  const access = useAccessStore();
  useEffect(() => {
    const onStorageError = () => {
      const warning = takeStorageWarning();
      if (warning) showToast(warning, undefined, 6500);
    };
    window.addEventListener(STORAGE_ERROR_EVENT, onStorageError);
    onStorageError();
    return () =>
      window.removeEventListener(STORAGE_ERROR_EVENT, onStorageError);
  }, []);

  const isMobileScreen = useMobileScreen();
  useMobileViewport(isMobileScreen);
  const drawer = isMobileScreen && isHome && !zen;
  const shouldTightBorder =
    getClientConfig()?.isApp || (config.tightBorder && !isMobileScreen);

  if (access.startupError) {
    return (
      <StartupRecovery
        message={access.startupError}
        onRetry={access.retryStartup}
      />
    );
  }
  if (!config._hasHydrated || !access._hasHydrated || !access.configReady) {
    return <PagePending title="工作台" />;
  }
  if (
    location.pathname === "/continue" ||
    location.pathname.startsWith("/continue=")
  ) {
    const token =
      location.pathname === "/continue"
        ? ""
        : location.pathname.slice("/continue=".length) || "invalid";
    return (
      <Navigate
        to={Path.Chat}
        replace
        state={{ handoff: token.length <= 6000 ? token : "invalid" }}
      />
    );
  }
  const handoff =
    typeof location.state?.handoff === "string"
      ? location.state.handoff
      : undefined;
  if (!isAuth && !access.isAuthorized()) {
    return (
      <Navigate
        to={Path.Auth}
        state={{ tool: utilityFromSearch(location.search), handoff }}
        replace
      />
    );
  }

  // A cold launch of the installed app starts at "/". After restoring a
  // session, only navigation to the explicit "#/" route should open history.
  if (isMobileScreen && isHome && !window.location.hash) {
    return <Navigate to={Path.Chat} replace />;
  }

  if (isArtifact) {
    return (
      <Routes>
        <Route path="/artifacts/:id" element={<Artifacts />} />
      </Routes>
    );
  }
  const renderContent = () => {
    if (isAuth) return <AuthPage />;
    return (
      <>
        {!zen && (
          <SideBar
            drawer={drawer}
            className={clsx({
              [styles["sidebar-show"]]: isHome,
            })}
          />
        )}
        <WindowContent
          inactive={drawer}
          key={`workspace-${access.friendProfile?.identityId || "public"}`}
        >
          <Routes>
            <Route path={Path.Home} element={<Chat />} />
            <Route path={Path.NewChat} element={<NewChat />} />
            <Route path={Path.Chat} element={<Chat />} />
            <Route path={Path.Settings} element={<Settings />} />
            <Route path="*" element={<Navigate to={Path.Chat} replace />} />
          </Routes>
        </WindowContent>
        {!zen &&
          (pdf ? (
            <PdfSplitViewer
              key={`pdf-${pdf.owner}-${pdf.sessionId}-${pdf.source.id}`}
            />
          ) : hasArtifact ? (
            <ArtifactPreview
              key={`artifact-${access.friendProfile?.identityId || "public"}`}
            />
          ) : null)}
        <CommandShortcut
          key={`commands-${access.friendProfile?.identityId || "public"}`}
        />
        <FinaleHub
          key={`finale-${access.friendProfile?.identityId || "public"}`}
        />
        {handoff !== undefined && (
          <HandoffDialog
            key={access.friendProfile?.identityId}
            token={handoff}
            onClose={() =>
              navigate(location.pathname + location.search, { replace: true })
            }
            onContinue={() => navigate(Path.Chat, { replace: true })}
          />
        )}
      </>
    );
  };

  const container = clsx(styles.container, {
    [styles["tight-container"]]: shouldTightBorder,
    [styles["rtl-screen"]]: getLang() === "ar",
  });
  if (isAuth)
    return (
      <div className={container} data-access-screen>
        {isMobileScreen && <IosInstallHint />}
        {renderContent()}
      </div>
    );
  return (
    <CampusWorkspace
      key={access.friendProfile?.identityId || "public"}
      className={container}
      drawer={drawer}
    >
      {renderContent()}
    </CampusWorkspace>
  );
}

export function useLoadData() {
  const access = useAccessStore();
  const authorized =
    access.configReady && (!access.needCode || access.identityVerified);
  useEffect(() => {
    if (!authorized) return;
    let active = true;
    const api: ClientApi = getClientApi(ServiceProvider.OpenAI);
    api.llm
      .models()
      .then((models) => {
        if (active) useAppConfig.getState().mergeModels(models);
      })
      .catch(() => {
        // The configured list remains available if model discovery is unavailable.
      });
    return () => {
      active = false;
    };
  }, [authorized]);
}

function WorkspaceApp() {
  useSwitchTheme();
  useLoadData();
  useHtmlLang();
  const accessHydrated = useAccessStore((state) => state._hasHydrated);
  const configHydrated = useAppConfig((state) => state._hasHydrated);
  const localOwner = useAccessStore((state) =>
    state.identityVerified ? state.friendProfile?.identityId : undefined,
  );
  useEffect(() => {
    if (!localOwner) return;
    return listenForHistory(
      identityStorageKey(StoreKey.Chat, localOwner),
      (raw) => {
        useChatStore.getState().followOtherTab(localOwner, raw);
      },
    );
  }, [localOwner]);
  const syncOwner = useAccessStore((state) =>
    state.identityVerified && state.canSync
      ? state.friendProfile?.identityId
      : null,
  );
  useEffect(() => {
    if (!syncOwner) return;
    let active = true;
    let stop: (() => void) | undefined;
    import("../store/chat-sync")
      .then(({ startChatSync }) => {
        if (active) stop = startChatSync(syncOwner);
      })
      .catch(() => {
        /* A missing optional chunk must not block local chat. */
      });
    return () => {
      active = false;
      stop?.();
    };
  }, [syncOwner]);

  useEffect(() => {
    if (accessHydrated && configHydrated) useAccessStore.getState().fetch();
  }, [accessHydrated, configHydrated]);

  if (!useHasHydrated()) {
    return <Loading startup />;
  }

  return (
    <Router>
      <ShareRoute>
        <Screen />
      </ShareRoute>
    </Router>
  );
}

export function Home() {
  return (
    <PageBoundary title="工作台">
      <WorkspaceApp />
    </PageBoundary>
  );
}
