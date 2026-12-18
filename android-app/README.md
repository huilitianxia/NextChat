# 校园工作台 · Android

应用打开 [www.20060426.xyz](https://www.20060426.xyz)。网站更新后，重新打开即可看到新版。只有原生功能变更才需要更换 APK。

## 给同学安装

1. 解压下载的压缩包，把里面的 `CampusWorkbench-android.apk` 发给同学。安卓 7.0 及以上可以试用，建议保持系统 WebView 为新版本。
2. 用手机的文件管理器打开 APK，核对名称「校园工作台」和文件来源。首次进入请使用自己的访问码。
3. 「拍照识题」可选拍照或相册，「文件」可多选资料。首次使用语音时按系统提示允许访问麦克风。导出文件在系统的 Download 目录，拒绝通知权限仍可以保存。
4. 在工具里先按返回键回上一级，到首页后两秒内连续按两次才退出。网络中断时，恢复连接后点「重新加载」。

浏览器、主屏幕网页和安卓应用各自保存登录与本地数据。清除应用数据或卸载前，请先导出需要保留的对话和资料。应用不会把浏览器里已有的记录自动迁入手机。

iPhone 用 Safari 打开网站，点共享图标，选「添加到主屏幕」。

## 在 GitHub 打包

打开 [Build Android APK](https://github.com/huilitianxia/NextChat/actions/workflows/build-android-apk.yml)，选 **Run workflow → main → Run workflow**。推送涉及 `android-app/**` 或这个工作流文件的修改也会触发。运行成功后，打开该次运行的 **Summary → Artifacts → CampusWorkbench-android**。下载工作流产物需要登录 GitHub，文件校验值见当次运行摘要。

不配置密钥时会打可安装的 Debug 包。长期分发前，在 **Settings → Secrets and variables → Actions → New repository secret** 分别填写以下四项。

| 名称 | 内容 |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | 签名密钥库文件的 Base64 内容 |
| `ANDROID_KEYSTORE_PASSWORD` | 密钥库密码 |
| `ANDROID_KEY_ALIAS` | 签名条目别名 |
| `ANDROID_KEY_PASSWORD` | 签名条目密码 |

四项齐全才打签名 Release。密钥无效会使构建失败，避免误发其他签名的版本。请保留一份安全的密钥库备份，勿提交到仓库。临时 Debug 密钥在不同运行或电脑间可能不同。切换签名时 Android 无法直接覆盖旧包，务必先备份本地记录。使用同一正式密钥时，CI 以运行序号递增版本号。

## 本机检查

这个目录是独立 Gradle 根工程。使用 JDK 17、Android SDK Platform 35 和 Build Tools 34.0.0。在当前目录运行 `./gradlew testDebugUnitTest lintDebug assembleDebug`，Windows 用 `.\gradlew.bat`。文件位于 `app/build/outputs/apk/debug/app-debug.apk`。应用 ID 为 `xyz.a20060426.workbench`。

主入口在 `MainActivity.kt` 和 `CampusSite.kt`。改名请编辑 `app/src/main/res/values/strings.xml`。只允许工作台和根域的 HTTPS 来源使用文件导出与录音，其他子域可站内浏览。下载桥在 `CampusDownloads.kt` 和 `assets/campus-downloads.js`，通过应答逐块写入临时文件。旧设备仅在写入公共下载目录时申请存储授权。

复核更新时，至少试一次首次启动、拒绝再允许录音、拍照、文档多选、工具内导出、输入框弹出键盘、断网重试、后台关闭再打开和返回退出。
