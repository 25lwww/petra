# 上游同步说明（ks-kbl/petra）

- 上游仓库：`https://github.com/ks-kbl/petra`（原 `Wumiu/Petra` 在 0.3.6 后停更，代码迁到这里）
- 基线：`v0.4.0` + 其后 master 37 个提交（`251fead39d`，2026-12-22；已合并进 `life-system`）
- v0.4.0 tag commit：`d5f0e894f7f4a64ef1b41eaa098f64990c5006ab`（2026-11-22）
- 上一基线：`Wumiu/Petra v0.3.6`（`69b378a07d546300648a90533fe7878d1b94dea5`）
- 原则：新功能全部放在 `src/features/*`、`src/games/*`；只改少数接缝，保留上游修复。

---

## 1. 0.4.0 的接缝

| 接缝 | 位置 | 我们加的入口 |
|---|---|---|
| 1 | `src/main.ts` | `registerFeatures()`、`await initFeatures()`、右键菜单追加 `getMenuItems()`、`ReminderBridge`、`setFeaturePanelModelRectProvider`、点击 `recordInteraction()`、全屏监听（走 `autoHidePet/autoShowPet`） |
| 2 | `src/assistant/AssistantPanel.ts` | `extraTools` 合并功能工具、`featureHandlers` 前置分发、`getProactiveContext()`、`set_reminder` 转 Todo、聊天 `recordInteraction()` |
| 3 | `src/tts/TTSPlayer.ts` | `speak(text)` |
| 4 | `src-tauri/src/lib.rs` | `foreground_fullscreen` 命令；`hide_pet/show_pet` 改为手动显隐、新增 `auto_hide_pet/auto_show_pet/is_pet_manually_hidden`；`send_notification` 加关闭按钮 |
| 5 | `src/games/riichi/index.ts` | `centerGameWindow()` 包裹 |
| 6 | `src/style.css` | 气泡 z-index 300、`big-toast` 关闭按钮样式 |

`tauri.conf.json` 的 updater endpoint **保持上游 0.4.0 的真实地址**（`ks-kbl/petra`），不再指向百度。

`toolRuntime.ts` 与 `AssistantClient.ts` **不需要改**：上游自带 `registerToolSpec()` 动态工具表与 `extraTools` 选项。

---

## 2. 手动隐藏优先级（0.4.0 新增的关键约定）

问题：全屏/窗口检测（以及语音唤醒、面板唤起）会自动 `show_pet`；用户通过托盘或右键手动隐藏后，
下一次自动判定退出全屏又会把桌宠显示出来，甚至因采样抖动反复显隐。

方案（状态放 Rust，单一事实来源）：

- `lib.rs` 新增 `static PET_MANUALLY_HIDDEN: AtomicBool`。
- `hide_pet`（右键「隐藏」/托盘收起）→ 置 true 并隐藏窗口。
- `show_pet`（托盘展开/全局快捷键/再次启动/面板「把桌宠叫到前面」/托盘菜单打开控制面板）→ 置 false 并显示。
- 新增 `auto_hide_pet` / `auto_show_pet`：`PET_MANUALLY_HIDDEN == true` 时直接返回 false，什么都不做；
  返回值告诉调用方是否真的隐藏/显示了。
- `is_pet_manually_hidden` 供前端在语音唤醒、`ensurePetVisible()` 等自动路径前检查。
- 前端 `src/utils/petVisibility.ts` 统一封装自动/手动 API；全屏监听只用 auto 版本。
- `src/utils/fullscreenGate.ts`（纯逻辑）对全屏采样做「连续两次一致才切换」的防抖，
  避免 alt-tab / 全屏切换动画期间状态反复翻转导致桌宠被反复隐藏/显示；有单测 `test:visibility`。

**铁律**：新增任何“自动显示桌宠”的代码，必须走 `auto_show_pet`（或先查 `is_pet_manually_hidden`），
不要直接调用 `show_pet`——那只属于用户手动操作。

---

## 3. 日常开发

1. 新功能只放 `src/features/<name>/`，通过 `registerFeature()` 接入。
2. 工具定义放 `tools`，参数规格放 `toolSpecs`，执行器放 `handlers`。
3. 启动时 `registerFeatures()` 会把 `toolSpecs` 逐个 `registerToolSpec()` 进动态工具表。
4. 每次提交前跑：`npm run build`、`npm run test:assistant`、对应功能测试。

---

## 4. 上游发版时

```bash
git fetch upstream --tags
git checkout -b sync/upstream-vX.Y.Z upstream/main
git checkout feat/life-system
git rebase sync/upstream-vX.Y.Z
npm install
npm run build
npm run test:assistant
```

- 冲突原则：**保留上游修复，把自己的注册调用重新插回去**；不要回退上游。
- 合并后跑 `HANDOFF.md` 第 5 节冒烟清单，更新本文件与 `UPSTREAM.lock`。

### 4.1 `main.ts` 合并要点（0.4.0 结构）

- 启动：`registerFeatures()` 紧跟 `setModelRectProvider(getModelRect)`；`await initFeatures()` 紧跟 `setupReminder()`。
- 右键：`buildCompactMenu` 返回数组里 `...kept` 后追加 `getMenuItems()` 映射，保留上游 `COMPACT_MENU_KEEP`。
- 左键信息板：从 `./features/todo/ReminderBridge` 导入，`dataset.id` 用 `String(...)`（TodoStore 是字符串 id）。
- 全屏监听：放在 `setTickerFps` 之后，只用 `autoHidePet/autoShowPet`，并带 `petHiddenByFullscreen/fullscreenNow` 两个状态位。
- 语音唤醒 `onWakeWord`：先 `isPetManuallyHidden()`，用 `autoShowPet()` 替代 `invoke("show_pet")`。
- `ensurePetVisible(manual = false)`：`manual=true` 才直接 `show_pet`；自动路径先查手动隐藏状态。

### 4.2 `AssistantPanel.ts` 合并要点（0.4.0 结构）

0.4.0 用 `pushHistory(...)`（不再是 `history.push(...)`）。分发位置仍是 `validateToolArgs` 之后、插件工具分支之前：

```ts
const featureHandler = featureHandlers[tc.name];
if (featureHandler) { ...; pushHistory({ role: "tool", ... }); continue; }
```

保留：`buildChatContext()` 的 `getProactiveContext()`、主动问候 prompt 追加、`extraTools` 合并、
用户消息 `pushHistory` 后的 `recordInteraction()`、`set_reminder` → `createTodo`、`confirmFeatureAction`。

### 4.3 `lib.rs` 合并要点

- `foreground_fullscreen` 是独立命令，冲突时整段保留，并把命令名加回 `tauri::generate_handler!`。
- `PET_MANUALLY_HIDDEN` 与 4 个显隐命令成组保留；`toggle_window`、托盘 `open-control-panel`、
  快捷键回调、单实例回调都要同步置/清状态。
- `send_notification` 的 PowerShell 表单里保留 `$close` 按钮与 `$form.Add_Click`。

### 4.4 构建环境（0.4.0 新增依赖）

构建配置已固化在仓库里：

- `src-tauri/.cargo/config.toml`：构建期 `TEMP/TMP` → `src-tauri/build-tmp`（修 MSVC cl /Z7 的 D8050）、`LIBCLANG_PATH`、`SHERPA_LIB_PATH`（指向含 `lib/` 的解压根目录）。
- `scripts/with-local-temp.mjs`：`npm run dev/build` 用它跑 vite，把 `TEMP/TMP` 指到 `Petra/.build-tmp`，修 esbuild 临时文件删除被拒。
- `src-tauri/dlls/`：sherpa-onnx 1.12.9 DLL（来自 `scripts/fetch-sherpa.ps1`），tauri-build 的资源必需项。
- `tauri.conf.json`：`bundle.createUpdaterArtifacts = false`，本地 release 构建不需要签名私钥；要发布自动更新时改回 true 并配好 `TAURI_SIGNING_PRIVATE_KEY` 与自己的 pubkey/endpoint。
- 构建命令：`npm run build:release`（= `tauri build`，release profile + MSI/NSIS），`npm run dev:app`（= `tauri dev`，debug 调试）。
