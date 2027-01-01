# HANDOFF — Petra v0.4.0 + 人升系统

- 日期：2026-12-28
- 上游基线：`ks-kbl/petra v0.4.0` + master 37 个提交（`251fead39d`，2026-12-22，已合并进 `life-system`）
- 上一基线：`Wumiu/Petra v0.3.6`（全部功能已重新移植到 0.4.0）
- 状态：功能已适配；`tsc` / 全部 `test:*` / `vite build` 通过；`cargo check --lib` 结果见第 4 节
- 运行：`npm install` → `npm run tauri dev`

---

## 1. 适配结论

0.4.0（新仓库 `ks-kbl/petra`，0.3.6 后原仓库停更）新增：聊天连续改图、联网证据增强、生图独立接入、
本地语音唤醒（sherpa-onnx KWS）、全局快捷键、浏览器控制面板、token 前缀缓存优化等。

我们的功能仍作为**主窗口模块**接入（Worker 插件拿不到 DOM，无法复用 TodoStore）：
58 个新增文件原样搬入，8 个接缝文件重新移植，0.4.0 的上游能力全部保留。

新增文件：

```text
src/app/FeaturePanel.ts          悬浮面板容器（avoid/near 定位）
src/app/featureRegistry.ts       功能注册表
src/app/registerFeatures.ts      功能装配 + registerToolSpec
src/features/todo/*              待办、调度、工具、左键桥、主动关心
src/features/shop/*              商店
src/features/progress/*          好感/等级/金币/结算/AI 台词
src/features/settings/*          风格/免打扰/台词/TTS/数据
src/features/data/*              导出/导入/自动保存
src/features/shared/storage.ts   localStorage 封装
src/ui/ConfirmDialog.ts          居中确认框
src/utils/fullscreen.ts          前台全屏轮询（防抖）
src/utils/fullscreenGate.ts      全屏状态防抖闸门（纯逻辑，可测）
src/utils/petVisibility.ts       手动/自动显隐统一入口
src/games/minesweeper/*          扫雷 + 桌宠提示
src/games/gomoku/*               五子棋 + 四档 AI
src/games/dock.ts                桌宠停到棋盘对面
src/games/window.ts              游戏窗口居中/恢复
src/games/board-games.css        两个棋类游戏共用样式
```

---

## 2. 接缝（0.4.0 版）

| 接缝 | 位置 | 我们加的入口 |
|---|---|---|
| 1 | `src/main.ts` | `registerFeatures()`、`await initFeatures()`、菜单追加 `getMenuItems()`、`ReminderBridge`、`setFeaturePanelModelRectProvider`、点击 `recordInteraction()`、全屏监听 |
| 2 | `src/assistant/AssistantPanel.ts` | `extraTools` 合并功能工具、`featureHandlers` 前置分发、`getProactiveContext()`、`set_reminder` 转 Todo、聊天 `recordInteraction()` |
| 3 | `src/tts/TTSPlayer.ts` | `speak(text)`（提醒/完成台词直接朗读） |
| 4 | `src-tauri/src/lib.rs` | `foreground_fullscreen` 命令；手动隐藏优先级状态机；`send_notification` 关闭按钮 |
| 5 | `src/games/riichi/index.ts` | `centerGameWindow()` 包裹挂载/卸载 |
| 6 | `src/style.css` | `.as-bubbles` z-index 300、`.big-toast` 关闭按钮 |

updater endpoint 保留 0.4.0 的真实地址，不再使用百度占位。

---

## 3. 功能清单

### 待办

- 单次 / 无限 / 周期（每天、每周、每月、每年、每 N 天）
- 重要度 / 难易度、提醒、稍后、逾期扣好感
- 手动置顶 / ↑↓ 排序；置顶优先，其次手动顺序
- 30s 调度器、提前提醒（严格模式 30 + 10 分钟两次）、催促、免打扰
- 周期任务按自然日/周/月翻页：过了当天 24:00 就进入下一期，不再挂昨天；未完成直接断连
- 完成周期任务显示「连续 N 天/次」
- 左键信息板与右键「人升系统」共用 TodoStore
- 聊天 5 个工具：`add_todo` / `list_todos` / `complete_todo` / `snooze_todo` / `delete_todo`
- `set_reminder` 统一创建单次 Todo，到点走大气泡 + 提示音
- 大气泡可点击 / 点 × 立即关闭；Windows 居中提醒（`send_notification`）也带 × 和点击任意处关闭
- 全屏应用时只响提示音，不弹大气泡、不发系统通知

### 成长

- 金币 / 经验 / 等级 / 称号
- 好感 0–100、起始 60、下限 40、7 天不互动衰减、互动 +0.5（每日 +2 上限）
- 完成结算、迟交 70%、无限任务系数；完成激励语 / 升级台词（本地模板或 AI 即兴，3 秒超时回退）

### 商店 / 设置 / 数据 / 语音

- 商品名称/价格/台词/冷却，购买记录
- 温柔/标准/严格三档 + 高级覆盖
- 备份：在「人升系统 → 设置 → 备份」用 Windows 原生文件夹选择框（Rust `pick_backup_folder`）指定备份文件夹（`FeatureSettings.autoSave.backupDir`）；手动导出与定时自动保存都经 `write_text_to_dir` 写入该文件夹，不再写桌面；未选择文件夹时不写文件
- TTS 朗读提醒/完成台词/早晚简报（依赖 Petra 语音输出配置）
- 左键快加面板 `near`，右键面板 `avoid`（宽度优先）
- 删除/导入确认框居中

### 全屏 / 性能 / 置顶（含本次 bug 修复）

> 全屏三项开关（自动隐藏 / 只响提示音 / 降低资源占用）现在保存在 Petra 主设置 `settings.fullscreen`
> （`src/utils/settings.ts`），控制面板「外观 → 行为」里有三个开关（panel/index.html 的 SECTIONS.look.行为）；
> 改动经 `/api/settings` → `applyPanelPatch` → `applyFullscreenNow()` 立即生效（正在全屏时也立即应用）。
> 人升系统设置（`FeatureSettings`）里已移除 fullscreen 字段与「全屏应用」卡片，相关读取统一改为 `loadSettings().fullscreen`。

- Rust `foreground_fullscreen`：前台窗口 + 显示器矩形判断全屏，排除最大化/桌面/任务栏
- 1.5s 轮询 + **连续两次采样一致才切换**（`fullscreenGate.ts`），避免 alt-tab/切换动画抖动导致反复显隐
- 全屏时：自动隐藏桌宠（可关）、暂停漫游/小助手/气泡/TTS/歌词/整点播报，帧率降到 4fps；
  待办只响提示音；退出全屏恢复显示、置顶、30fps、歌词/整点播报
- **手动隐藏优先级最高（新）**：
  - 托盘左键收起 / 右键菜单「隐藏」→ Rust 置 `PET_MANUALLY_HIDDEN = true`
  - 之后全屏退出、语音唤醒、面板唤起等**所有自动显示**一律被 `auto_show_pet` / `is_pet_manually_hidden` 拒绝，
    全屏/窗口检测不再影响显隐
  - 只有用户再次手动显示才解除：托盘左键展开、全局呼出快捷键、再次启动程序、
    右键菜单/左键信息板、面板「把桌宠叫到前面」、托盘菜单「控制面板」

### 小游戏

- 扫雷：9×9 / 10 雷，首点安全；悬停显示行列；「让桌宠看一眼」72% 真话 / 28% 骗你
- 五子棋：15×15，用户执黑、桌宠执白，四档难度（1 随机 / 2 会堵 / 3 认真 / 4 两层搜索）
- 三个小游戏打开时把主窗口移到当前显示器正中，关闭时恢复原位置；标题/空白处可拖动
- 游戏内桌宠放大到 0.36 倍，说话框加宽到 300px 并贴近人物
- 游戏注册：`registerRiichiGame(); registerMinesweeperGame(); registerGomokuGame();`

### 菜单

- 右键精简菜单追加 **「人升系统」**，与上游「控制面板」共存

---

## 4. 验证

| 项 | 结果 |
|---|---|
| `tsc --noEmit` | 通过 |
| 全部上游 `test:*`（39 个脚本） | 通过 |
| `test:todo` / `test:scheduler` / `test:tools` / `test:progress` / `test:settlement` / `test:shop` / `test:registry` / `test:data` | 通过 |
| `test:minesweeper` / `test:gomoku` | 通过 |
| `test:visibility`（全屏防抖闸门，新增） | 通过 |
| `npm run build`（vite） | 通过，333 modules |
| `cargo check --lib` | 见下方“Rust 构建环境”，本机补环境后通过/以最终记录为准 |

### 构建环境与已修复的构建问题（0.4.0）

0.4.0 引入 `sherpa-rs` 唤醒词，构建需要预编译库 + libclang；这些已写入仓库配置，不再依赖 shell 环境变量：

| 问题 | 原因 | 修复 |
|---|---|---|
| `ring` 构建报 `cl D8050 ... failed to get command line into debug records` | MSVC cl 往默认 `%TEMP%` 写 /Z7 调试记录失败 | `src-tauri/.cargo/config.toml` 把构建期 `TEMP/TMP` 指到 `src-tauri/build-tmp`（仓库内可写目录） |
| `[vite:esbuild-transpile] remove ...\Temp\esbuild-xxx: Access is denied` | 安全软件锁住系统临时目录里的 esbuild 临时文件 | `scripts/with-local-temp.mjs` 把 `TEMP/TMP` 指到 `Petra/.build-tmp` 再跑 vite；`npm run dev/build` 已自动使用 |
| `resource path 'dlls' doesn't exist` | 缺少 sherpa-onnx DLL 资源 | 已执行 `scripts/fetch-sherpa.ps1` 等价下载：DLL 在 `src-tauri/dlls/`，预编译库在 `~/petra-sherpa/prebuilt/sherpa-onnx-v1.12.9-win-x64-shared/` |
| bindgen 找不到 libclang | 未设 `LIBCLANG_PATH` | `src-tauri/.cargo/config.toml` 写死本机 IDA 的 libclang 目录（换机器需改成自己的路径） |
| 新版上游 `libsqlite3-sys` 的 sqlite3.c 也报 D8050 | `src-tauri/Cargo.toml` 追加 `[profile.dev.package."*"] debug = false`（仅关依赖调试信息，应用自身仍可调试） |
| 链接报 `SherpaOnnx*` unresolved external | `SHERPA_LIB_PATH` 指到了 `lib/` 子目录 | 应为解压根目录（其下含 `lib/`）：`...\sherpa-onnx-v1.12.9-win-x64-shared`，已写入 config |
| release 打包最后报 `A public key has been found, but no private key` | `createUpdaterArtifacts: true` 但本地无签名私钥 | `tauri.conf.json` 改为 `createUpdaterArtifacts: false`（本地构建不产更新签名；要发布更新时再打开并设置 `TAURI_SIGNING_PRIVATE_KEY`） |

构建命令（`build:release` / `build:app` 都是 release，不是 debug）：

```powershell
cd Petra
npm run build:release     # 等价 npm run tauri build —— release exe + MSI + NSIS 安装包
npm run dev:app           # 等价 npm run tauri dev —— debug 开发运行（同样已不依赖手工环境变量）
```

---

## 5. 本机验收

```powershell
cd "C:\Users\rwlwww\Documents\deepseek-harness\default-workspace\Petra"
npm install
npm run tauri dev
```

1. 右键 → 「人升系统」面板可开；左键信息板「＋ 添加」正常
2. 待办：新建（单次/周期）、完成、稍后、删除；置顶/↑↓ 排序；周期任务跨日翻页、连续天数
3. 聊天工具：`list_todos` 可读；`set_reminder` 进人升系统
4. 提醒：大气泡点 ×/点击立即关；Windows 居中提醒点 ×/任意处立即关
5. **手动隐藏优先级**：
   - 打开全屏游戏/视频 → 桌宠自动隐藏；退出全屏 → 自动恢复
   - 再进全屏，趁桌宠隐藏时点托盘图标手动关闭/或全屏中手动隐藏 → 之后退出全屏、切换窗口、
     语音唤醒都不应再显示桌宠
   - 点一下托盘图标（或按呼出快捷键/再次启动）→ 桌宠恢复，之后再全屏仍能自动隐藏/恢复
   - 反复 alt-tab 切换全屏/窗口 → 桌宠不应反复闪烁显示
6. 右键「🎮 小游戏」→ 三个游戏窗口居中、可拖动，关闭恢复原位；扫雷/五子棋桌宠在对面且够大
7. 0.4.0 新功能抽检：控制面板（浏览器）、语音唤醒、连续改图、生图独立接入、全局快捷键

---

## 6. 已知问题

1. 功能不是 Worker 插件，控制面板「插件」页不会列出。
2. TTS 未配置豆包 Key/Speaker 时静默；AI 台词只覆盖面板完成按钮。
3. `set_reminder` 创建的单次待办默认 1 重要/1 难，不弹确认；0.4.0 原生的 `completeReminderTask`
   （聊天摘要 openLoops 闭环）不再走到这一分支。
4. 左键信息板每行只有删除；待办排序是 ↑/↓ 按钮，不是拖拽。
5. 自动保存覆盖 `petra-autosave.json`，不保留历史。
6. 全屏检测只在 Windows 实现；判定为启发式（覆盖显示器 + 无标题/边框 + 非最大化）。
7. 全屏退出恢复显示时会强制恢复置顶（`persist:false`，不改用户保存的置顶偏好）。
8. 扫雷/五子棋每局状态只在内存；五子棋 AI 是启发式两层搜索。
9. 手动隐藏状态保存在进程内存，重启程序（含再次启动单实例唤起）会解除并显示。
10. 手动隐藏期间语音唤醒不会唤起桌宠（这是“手动隐藏优先”的预期行为）。
11. 安装包/自动更新未在本环境实际执行；updater 指向上游 `ks-kbl/petra` 的 latest.json。

---

## 7. 构建 release 安装包

```powershell
cd "C:\Users\rwlwww\Documents\deepseek-harness\default-workspace\Petra"
npm run build:release      # = tauri build（release profile）
```

产物（已在本机实测通过）：

- `src-tauri/target/release/petra.exe`
- `src-tauri/target/release/bundle/msi/Petra_0.4.0_x64_en-US.msi`
- `src-tauri/target/release/bundle/nsis/Petra_0.4.0_x64-setup.exe`

注意：

- `src-tauri/.cargo/config.toml` 中的 `LIBCLANG_PATH`、`SHERPA_LIB_PATH` 是本机绝对路径，换机器要改。
- `src-tauri/dlls/` 的 sherpa DLL 与 `~/petra-sherpa/prebuilt` 不可删；`src-tauri/.gitignore` 若忽略 dlls，重新运行 `scripts/fetch-sherpa.ps1`。
- 要重新启用更新签名：`tauri.conf.json` 的 `createUpdaterArtifacts` 改回 `true`，设置 `TAURI_SIGNING_PRIVATE_KEY`（以及 `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`），并换回自己的 updater pubkey/endpoint。
