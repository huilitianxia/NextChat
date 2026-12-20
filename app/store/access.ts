import {
  GoogleSafetySettingsThreshold,
  DEFAULT_CHAT_MODEL,
  ServiceProvider,
  StoreKey,
  ApiPath,
  OPENAI_BASE_URL,
  ANTHROPIC_BASE_URL,
  GEMINI_BASE_URL,
  BAIDU_BASE_URL,
  BYTEDANCE_BASE_URL,
  ALIBABA_BASE_URL,
  TENCENT_BASE_URL,
  MOONSHOT_BASE_URL,
  STABILITY_BASE_URL,
  IFLYTEK_BASE_URL,
  DEEPSEEK_BASE_URL,
  XAI_BASE_URL,
  CHATGLM_BASE_URL,
  SILICONFLOW_BASE_URL,
  AI302_BASE_URL,
} from "../constant";
import type { FriendProfile } from "../config/friend-profiles";
import { getClientConfig } from "../config/client";
import { createPersistStore } from "../utils/store";
import { useAppConfig } from "./config";
import { activateIdentity } from "../utils/identity-storage";
import { majorForName } from "../config/user-profiles";
import { ChatControllerPool } from "../client/controller";
import {
  AccessRejected,
  AccessUnavailable,
  requestAccess,
} from "../utils/access-request";

let fetchState = 0; // 0 not fetched, 1 fetching, 2 done
let verificationVersion = 0;

const isApp = getClientConfig()?.buildMode === "export";

const DEFAULT_OPENAI_URL = isApp ? OPENAI_BASE_URL : ApiPath.OpenAI;

const DEFAULT_GOOGLE_URL = isApp ? GEMINI_BASE_URL : ApiPath.Google;

const DEFAULT_ANTHROPIC_URL = isApp ? ANTHROPIC_BASE_URL : ApiPath.Anthropic;

const DEFAULT_BAIDU_URL = isApp ? BAIDU_BASE_URL : ApiPath.Baidu;

const DEFAULT_BYTEDANCE_URL = isApp ? BYTEDANCE_BASE_URL : ApiPath.ByteDance;

const DEFAULT_ALIBABA_URL = isApp ? ALIBABA_BASE_URL : ApiPath.Alibaba;

const DEFAULT_TENCENT_URL = isApp ? TENCENT_BASE_URL : ApiPath.Tencent;

const DEFAULT_MOONSHOT_URL = isApp ? MOONSHOT_BASE_URL : ApiPath.Moonshot;

const DEFAULT_STABILITY_URL = isApp ? STABILITY_BASE_URL : ApiPath.Stability;

const DEFAULT_IFLYTEK_URL = isApp ? IFLYTEK_BASE_URL : ApiPath.Iflytek;

const DEFAULT_DEEPSEEK_URL = isApp ? DEEPSEEK_BASE_URL : ApiPath.DeepSeek;

const DEFAULT_XAI_URL = isApp ? XAI_BASE_URL : ApiPath.XAI;

const DEFAULT_CHATGLM_URL = isApp ? CHATGLM_BASE_URL : ApiPath.ChatGLM;

const DEFAULT_SILICONFLOW_URL = isApp
  ? SILICONFLOW_BASE_URL
  : ApiPath.SiliconFlow;

const DEFAULT_AI302_URL = isApp ? AI302_BASE_URL : ApiPath["302.AI"];

const DEFAULT_ACCESS_STATE = {
  accessCode: "",
  friendProfile: null as FriendProfile | null,
  identityVerified: false,
  canSync: false,
  configReady: false,
  startupError: "",
  sessionExpired: false,
  useCustomConfig: false,

  provider: ServiceProvider.OpenAI,

  // openai
  openaiUrl: DEFAULT_OPENAI_URL,
  openaiApiKey: "",

  // azure
  azureUrl: "",
  azureApiKey: "",
  azureApiVersion: "2023-08-01-preview",

  // google ai studio
  googleUrl: DEFAULT_GOOGLE_URL,
  googleApiKey: "",
  googleApiVersion: "v1",
  googleSafetySettings: GoogleSafetySettingsThreshold.BLOCK_ONLY_HIGH,

  // anthropic
  anthropicUrl: DEFAULT_ANTHROPIC_URL,
  anthropicApiKey: "",
  anthropicApiVersion: "2023-06-01",

  // baidu
  baiduUrl: DEFAULT_BAIDU_URL,
  baiduApiKey: "",
  baiduSecretKey: "",

  // bytedance
  bytedanceUrl: DEFAULT_BYTEDANCE_URL,
  bytedanceApiKey: "",

  // alibaba
  alibabaUrl: DEFAULT_ALIBABA_URL,
  alibabaApiKey: "",

  // moonshot
  moonshotUrl: DEFAULT_MOONSHOT_URL,
  moonshotApiKey: "",

  //stability
  stabilityUrl: DEFAULT_STABILITY_URL,
  stabilityApiKey: "",

  // tencent
  tencentUrl: DEFAULT_TENCENT_URL,
  tencentSecretKey: "",
  tencentSecretId: "",

  // iflytek
  iflytekUrl: DEFAULT_IFLYTEK_URL,
  iflytekApiKey: "",
  iflytekApiSecret: "",

  // deepseek
  deepseekUrl: DEFAULT_DEEPSEEK_URL,
  deepseekApiKey: "",

  // xai
  xaiUrl: DEFAULT_XAI_URL,
  xaiApiKey: "",

  // chatglm
  chatglmUrl: DEFAULT_CHATGLM_URL,
  chatglmApiKey: "",

  // siliconflow
  siliconflowUrl: DEFAULT_SILICONFLOW_URL,
  siliconflowApiKey: "",

  // 302.AI
  ai302Url: DEFAULT_AI302_URL,
  ai302ApiKey: "",

  // server config
  needCode: true,
  hideUserApiKey: true,
  hideBalanceQuery: true,
  disableGPT4: false,
  disableFastLink: true,
  customModels: "",
  defaultModel: "",
  visionModels: "",

  // tts config
  edgeTTSVoiceName: "zh-CN-YunxiNeural",
};

export const useAccessStore = createPersistStore(
  { ...DEFAULT_ACCESS_STATE },

  (set, get) => ({
    enabledAccessControl() {
      this.fetch();

      return get().needCode;
    },
    getVisionModels() {
      this.fetch();
      return get().visionModels;
    },
    edgeVoiceName() {
      this.fetch();

      return get().edgeTTSVoiceName;
    },

    // This shared deployment never accepts browser-supplied provider keys.
    isValidOpenAI() {
      return false;
    },
    isValidAzure() {
      return false;
    },
    isValidGoogle() {
      return false;
    },
    isValidAnthropic() {
      return false;
    },
    isValidBaidu() {
      return false;
    },
    isValidByteDance() {
      return false;
    },
    isValidAlibaba() {
      return false;
    },
    isValidTencent() {
      return false;
    },
    isValidMoonshot() {
      return false;
    },
    isValidIflytek() {
      return false;
    },
    isValidDeepSeek() {
      return false;
    },
    isValidXAI() {
      return false;
    },
    isValidChatGLM() {
      return false;
    },
    isValidSiliconFlow() {
      return false;
    },
    async verifyAccessCode(code: string): Promise<void> {
      const revision = ++verificationVersion;
      if (typeof code !== "string" || code.length > 256) {
        throw new Error("访问密码格式不正确");
      }
      const normalized = code.trim();
      let data;
      try {
        data = await requestAccess("/api/auth/verify", normalized);
      } catch (error) {
        if (revision !== verificationVersion) throw new Error("登录操作已取消");
        if (error instanceof AccessRejected)
          useAccessStore.getState().clearIdentity();
        throw error;
      }
      if (revision !== verificationVersion) throw new Error("登录操作已取消");
      if (
        !data ||
        typeof data.name !== "string" ||
        typeof data.greeting !== "string" ||
        typeof data.badge !== "string" ||
        typeof data.identityId !== "string" ||
        !/^[a-zA-Z0-9_-]{1,100}$/.test(data.identityId)
      ) {
        throw new Error("验证服务返回异常，请稍后重试");
      }
      set({
        accessCode: normalized,
        friendProfile: {
          name: data.name,
          greeting: data.greeting,
          badge: data.badge,
          major: data.major ?? majorForName(data.name),
          identityId: data.identityId,
        },
        identityVerified: false,
        useCustomConfig: false,
        openaiApiKey: "",
        openaiUrl: ApiPath.OpenAI,
      });
      ChatControllerPool.stopAll();
      await activateIdentity(
        typeof data.identityId === "string" ? data.identityId : "public",
      );
      if (revision !== verificationVersion) throw new Error("登录操作已取消");
      useAppConfig
        .getState()
        .applyServerDefault(get().defaultModel || DEFAULT_CHAT_MODEL);
      // Campus defaults are pinned; per-conversation allowed model choices remain intact.
      useAppConfig.getState().setDefaultModel(DEFAULT_CHAT_MODEL);
      set({
        identityVerified: true,
        sessionExpired: false,
        canSync: data.canSync === true,
      });
    },
    clearIdentity() {
      verificationVersion++;
      ChatControllerPool.stopAll();
      void activateIdentity("locked");
      set({
        accessCode: "",
        friendProfile: null,
        canSync: false,
        identityVerified: false,
        sessionExpired: false,
        useCustomConfig: false,
        openaiApiKey: "",
        openaiUrl: ApiPath.OpenAI,
      });
    },
    isAuthorized() {
      this.fetch();
      return (
        get().configReady &&
        (!get().needCode || (get().identityVerified && !!get().friendProfile))
      );
    },
    retryStartup(): Promise<void> | undefined {
      if (fetchState !== 2 || !get().startupError) return;
      fetchState = 0;
      return useAccessStore.getState().fetch();
    },
    async fetch(): Promise<void> {
      if (fetchState > 0) return;
      fetchState = 1;
      set({ startupError: "", configReady: false });
      let startupError = "";
      try {
        const res: DangerConfig = await requestAccess("/api/config");
        if (typeof res?.needCode !== "boolean") {
          throw new AccessUnavailable("工作台配置暂时无法读取，请稍后重试。");
        }
        set({
          needCode: res.needCode !== false,
          hideUserApiKey: true,
          hideBalanceQuery: true,
          disableFastLink: true,
          customModels: res.customModels ?? "",
          defaultModel: res.defaultModel?.trim() || DEFAULT_CHAT_MODEL,
          visionModels: res.visionModels ?? "",
          disableGPT4: !!res.disableGPT4,
        });
        useAppConfig
          .getState()
          .applyServerDefault(res.defaultModel?.trim() || DEFAULT_CHAT_MODEL);
        // Revalidate on reload; local profile data never grants server access.
        if (get().accessCode || !get().needCode) {
          await useAccessStore.getState().verifyAccessCode(get().accessCode);
        }
      } catch (error) {
        if (error instanceof AccessRejected && get().needCode) {
          set({ identityVerified: false, sessionExpired: true });
        } else {
          startupError =
            error instanceof AccessUnavailable
              ? error.message
              : "暂时无法恢复学习空间，请重试。";
          set({ identityVerified: false });
        }
      } finally {
        fetchState = 2;
        set({ configReady: !startupError, startupError });
      }
    },
  }),
  {
    name: StoreKey.Access,
    version: 3,
    // Only this browser's identity is retained, never provider keys or URLs.
    partialize: (state) =>
      ({
        accessCode: state.accessCode,
        friendProfile: state.friendProfile,
        _hasHydrated: state._hasHydrated,
      }) as any,
    migrate: (persistedState) => persistedState as any,
    merge: (persistedState, currentState) => {
      const saved = (persistedState ?? {}) as Partial<
        typeof DEFAULT_ACCESS_STATE
      >;
      const profile = saved.friendProfile;
      return {
        ...currentState,
        accessCode:
          typeof saved.accessCode === "string" && saved.accessCode.length <= 256
            ? saved.accessCode
            : "",
        friendProfile:
          profile &&
          typeof profile.name === "string" &&
          typeof profile.greeting === "string" &&
          typeof profile.badge === "string"
            ? {
                name: profile.name,
                greeting: profile.greeting,
                badge: profile.badge,
                major: profile.major,
                identityId: profile.identityId,
              }
            : null,
        identityVerified: false,
        configReady: false,
        useCustomConfig: false,
        openaiApiKey: "",
        openaiUrl: ApiPath.OpenAI,
      };
    },
  },
);
