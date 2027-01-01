<p align="center">
  <img src="assets/petra-logo.png" width="180" alt="Petra Logo" />
</p>

<h1 align="center">Petra</h1>

<p align="center">一个运行在 Windows 桌面的可自定义 AI 桌宠</p>

<p align="center">
  <a href="https://petra.xin/"><b>🌐 官方网站：petra.xin</b></a>
  &nbsp;·&nbsp;
  <a href="https://github.com/25lwww/petra/releases">下载最新版</a>
</p>

<p align="center">
  <img src="assets/wink.gif" height="200" alt="Petra Wink Demo" />
  <img src="assets/sleep.gif" height="200" alt="Petra Sleep Demo" />
  <img src="assets/sway.gif" height="200" alt="Petra Sway Demo" />
</p>

## 简介

Petra 是一个 Windows 桌面桌宠：一个会漫游、躲避鼠标、视线跟随的动态角色，内置一个可以聊天、调用系统能力、记住用户偏好的 AI 小助手。

核心特点：

- 拖入分层 PSD 即可生成 2.5D 动态角色（本地离线，无需 Cubism Editor）
- 支持标准 Live2D 模型（model3.json）
- 角色、AI 人格、行为、工具均可自定义

## 🥇 人升系统改版：本仓库加入的全部特性

> 本仓库是 [25lwww/petra](https://github.com/25lwww/petra) 的个人改版（默认分支 `life-system`），
> 基于上游 [ks-kbl/petra](https://github.com/ks-kbl/petra) v0.4.0 + master（`251fead`）合并而来。
> 以下为改版新增/修改的特性，上游原有功能全部保留。

### 1. 人升系统（右键菜单「🥇 人升系统」）

在右键菜单「🎮 小游戏」一排功能中加入 **🥇 人升系统** 入口，点击打开淡白色玻璃浮窗（与右键菜单同一风格），
内含 **待办 / 商店 / 我的 / 设置** 四个标签页，与桌宠左键信息板共用同一份待办数据。

**待办**

- 单次任务、无限任务（可重复完成）、周期任务（每天 / 每周 / 每月 / 每年 / 每 N 天）
- 重要度、难易度、截止时间、提醒时间、稍后提醒
- 周期任务按自然日翻页：过了当天 24:00 自动进入下一期，不残留昨天；未完成则**连续天数归零**
- 完成周期任务显示「连续 N 天 / 连续 N 次」
- **手动置顶 + ↑↓ 排序**：置顶优先，其次按手动顺序
- 30 秒调度器；严格模式提前 30 分钟 + 10 分钟两次提醒；逾期扣好感
- 免打扰时段内静默；左键信息板显示有时间的待办，可删除，与人升系统同源
- 聊天工具：`add_todo` / `list_todos` / `complete_todo` / `snooze_todo` / `delete_todo`；`set_reminder` 统一转为单次待办

**成长（我的）**

- **好感**：0–100，初始 60，下限 40；只作情绪反馈，**不锁定任何功能**；7 天不互动衰减；点击/聊天 +0.5，每日最多 +2
- **经验 / 等级 / 称号**，升级与完成结算
- 完成结算：迟交 70% 收益，无限任务系数；完成度影响金币与好感
- **激励语与升级台词**：本地模板，或接 AI 即兴生成（3 秒超时回退模板）
- 自动 AI 搭话可结合桌宠当前状态生成台词

**商店**

- 商品名称、价格、台词、冷却时间；购买记录
- 花费金币兑换桌宠的台词/互动反馈，金币与经验/好感互不挂钩

**设置**

- 陪伴风格：温柔 / 标准 / 严格三档，可高级覆盖
- 全屏应用策略（自动隐藏桌宠 / 只响提示音 / 降低资源占用）已迁到 **控制面板 → 外观 → 行为**，在人升系统设置里不再重复出现；控制面板里改完立即生效
- 台词与 TTS 朗读开关（提醒、完成台词、早晚简报）

**数据**

- **自定义备份文件夹**：通过 Windows 原生文件夹选择框挑选一个文件夹，手动导出与定时自动保存都写入该文件夹（不再固定写桌面）
- 未选择文件夹时不写文件；支持导入备份恢复（覆盖当前数据前会弹居中确认框）
- 删除、导入操作使用居中的确认框，替代浏览器原生 `confirm`

**界面**

- 人升系统浮窗整体采用**右键菜单同款淡白玻璃风格**：半透明白底、粉白高亮、细分割线
- 待办卡片、输入框、按钮、标签页全部按同一套淡白配色重写（旧版深色 UI 已废弃）

### 2. 提醒增强

- 桌宠头顶的大提醒气泡新增 **× 关闭按钮**，点气泡或 × 立即消失，不再只能等 2 秒
- Windows 居中提醒（PowerShell 弹窗）同样新增 **×**，点窗口任意处也可关闭
- 电话/全屏场景说明见下方「全屏与性能」

### 3. 小游戏（扫雷 / 五子棋 / 立直麻将）

三个小游戏统一使用**与双人立直麻将相同的窗口界面**：深靛蓝牌桌背景、月纹徽记标题栏、
比分/状态胶囊、图标工具栏、对家桌宠座位与桌宠气泡、底部动作条、结算浮层。
打开时窗口自动移到当前屏幕正中，标题栏空白处可拖动，关闭后恢复桌宠原位置；桌宠坐在棋盘对面。

- **扫雷**：9×9 雷区 / 10 颗雷，首点必安全；鼠标悬停显示行列；右键插旗；
  「让桌宠看一眼」有 72% 概率说真话、28% 说假话；踩雷/排完有结算浮层
- **五子棋**：15×15，玩家执黑先行、桌宠执白；四档难度（1 随机 / 2 会堵 / 3 认真 / 4 两层搜索）；
  显示累计胜负与手数，落子有最后一手标记
- **立直麻将**：上游原版玩法与 AI 对话保留，仅窗口定位/拖动与关闭恢复改进
- 游戏内桌宠缩放约 0.34 倍，说话框贴近人物显示

### 4. 全屏感知与性能

> 三项开关位于 **控制面板 → 外观 → 行为** 栏（`fullscreen.autoHide / dndOnlySound / reduceResources`），
> 由 Petra 主设置保存，改完立即生效（当前正在全屏也会立刻应用），人升系统面板里不再有这组设置。

- Windows 下通过 `foreground_fullscreen` 命令检测前台全屏（覆盖整个显示器、无标题栏/边框、非最大化），
  排除桌面、任务栏与自身窗口
- 全屏游戏/视频时：隐藏桌宠（可关）、渲染降到 4fps、暂停漫游与主动打扰、关闭小助手/气泡/TTS/歌词/整点播报；
  待办只响提示音，不弹居中弹窗
- 退出全屏自动恢复显示、置顶、30fps、歌词与整点播报
- 采样带**连续两次一致的防抖**，alt-tab / 全屏切换动画期间不会反复显隐

### 5. 手动隐藏优先级最高

- **托盘左键单击收起** 或 **右键菜单「重启 | 隐藏 | 退出」中的「隐藏」** 都视为“手动隐藏”
- 手动隐藏后，全屏检测退出、语音唤醒、面板唤起等**所有自动逻辑都不再显示桌宠**，直到用户再次手动显示：
  托盘左键展开、全局呼出快捷键、再次启动程序、面板「把桌宠叫到前面」
- 右键菜单底部动作行改为 **重启 | 隐藏 | 退出** 三个并排按钮
- 状态机在 Rust 侧（`hide_pet` / `show_pet` 与 `auto_hide_pet` / `auto_show_pet` / `is_pet_manually_hidden`），
  避免异步调用竞态

### 6. 构建与发布改进

- 修复 Windows 下 MSVC `ring` / `libsqlite3-sys` 的 `D8050` 报错（`src-tauri/.cargo/config.toml` 固定构建期临时目录 +
  依赖关闭调试信息）
- 修复 esbuild 临时文件删除被拒（`scripts/with-local-temp.mjs`）
- 默认 **release 构建**：`npm run build:release`（= `tauri build`，产出 exe + MSI + NSIS），
  也可双击 `构建Release.bat`
- **修复「重启」无效**：`app.restart()` 会在旧进程仍持有单实例互斥锁时启动新进程，导致新进程被判定为重复启动而退出；
  现在改为后台等待旧进程退出（约 2 秒）后再用 `start` 拉起当前 exe，右键菜单 / 托盘 / 控制面板的「重启」均走这一流程（开发模式仍为重载页面）
### 7. 模型调节：眼球移动范围限位

- 右键 / 控制面板进入「🎨 模型调节（测试）」→「物理 & 外观」底部有 **眼球移动范围**，**左眼、右眼分别设置**（画面左侧那只眼 = 左眼）：
  - 左眼 · 左移 / 右移 / 上移 / 下移范围（**0～2.0**，0 = 完全不动，1 = 原始幅度（默认），2 = 放大一倍）
  - 右眼 · 左移 / 右移 / 上移 / 下移范围（同上）
- 按方向缩放**最终视线偏移**（鼠标跟随、表情、随机小动作、动作池都会受限），两只眼睛互不影响；
  可缩小防止“一侧瞳孔滑出眼眶、看起来像翻白眼”，也可调大到 2.0 放大某只眼/某个方向的移动
- 参数按模型分别保存（`settings.modelParams[模型名]`），设置面板的「重置默认」会一并复位
- 旧版的「眼球左/右/上/下移范围」四项统一限位已移除

### 8. 自动更新（latest.json + 签名）

- 使用本仓库自有的 Tauri updater 签名密钥（公钥写在 `src-tauri/tauri.conf.json`，私钥不入库）
- Release 附带 `latest.json`（含版本号、下载地址与签名），客户端「检查更新」从
  `https://github.com/25lwww/petra/releases/latest/download/latest.json` 获取，并做签名验证后安装
- 构建时设置 `TAURI_SIGNING_PRIVATE_KEY_PATH` / `TAURI_SIGNING_PRIVATE_KEY` 后，`createUpdaterArtifacts: true` 会为安装包生成 `.sig`

### 9. 本地文件搜索（find_files，Everything 式内置索引）

- **后台索引服务**：随桌宠启动，在独立线程中索引**所有固定磁盘的全部可读目录**的文件名/路径元数据
  （AppData、Windows、Program Files、ProgramData、node_modules、target、$Recycle.Bin 等都纳入，不作排除）；
  启动后立即首扫并边扫边发布（搜索可即时查到已扫到的部分），之后每 5 分钟重扫一次保持索引新鲜。
  索引只保存在本机内存（最多 100 万条），**不读取文件内容、不写磁盘、不联网**。
- **只在你让桌宠找文件时才用**：给模型的 `find_files` 工具仅在用户明确请求「帮我找电脑里的 XX 文件」时被调用；
  平时聊天不会触发索引查询（索引线程只维护文件名）。
- **快而准**：文件名精确匹配（最高分）＞前缀＞片段包含；多关键词需同时命中文件名；支持中文/英文子序列与
  ASCII 拼写容错（Damerau 编辑距离，支持相邻字母写反），文件名不命中时回退到所在目录路径匹配；结果按相关度排序。
- **候选列表界面**：与右键菜单同款淡白玻璃风格的**独立弹窗**，在**主显示器屏幕正中**弹出（不移动桌宠主窗口，桌宠位置保持不变）；每行右侧各有 **「打开」**（系统默认程序）与
  **「定位」**（资源管理器打开并选中该文件）按钮；`Esc` / 点 × 关闭。
  没有任何匹配时**不弹窗口**，由桌宠直接文字回复没找到。
- **不会卡死**：候选弹窗通过 `spawn_blocking` 在独立线程创建，文件搜索也在阻塞线程池执行，不占用 Tauri 界面主线程。
  Windows 的 WebView2 窗口禁止在同步命令/事件处理器里创建（会等待主线程事件循环而自锁），后续维护请保持
  `show_file_results` / `search_files` 为异步命令，不要改回同步命令。
- **隐私**：
  - 只索引文件名与路径，不读任何文件内容；不写入磁盘；不联网上传索引；
  - 全盘目录均可搜索（包括系统、程序、缓存与隐藏/点开头目录）；只跳过符号链接/联接点（防止目录环）与无权限读取的目录，不读取文件内容；
  - **返回给模型的内容只有「找到几个」与提示语，不包含具体路径或文件名**；候选列表只在独立小窗给用户看；
  - 只有用户自己点「打开」或「定位」后，才会对所选文件执行系统操作。

### 10. 头发飘动幅度（模型调节 → 物理 & 外观，按模型保存）

- 位置：右键 / 控制面板进入「🎨 模型调节（测试）」→「物理 & 外观」→ **头发飘动幅度** 滑杆（0～2×，默认 1×）
  - 0 = 完全不飘动，1 = 默认幅度，2 = 放大到两倍
- 只影响发丝/呆毛（front/side/back hair、ahoge）的物理摆动位移，不影响身体物理与表情；拖完立即生效
- 按模型单独保存（`settings.modelParams[模型名].hairSway`），切换模型各自生效；「重置默认」恢复为 1×
- 控制面板「外观」里不再有这项设置（已移除）

## 安装与使用

普通用户无需安装任何开发环境，直接下载使用：

1. 前往 [Releases 页面](https://github.com/25lwww/petra/releases)，下载最新的 `Petra_*_x64-setup.exe`（中文版选文件名带 `zh-CN` 的那个）
2. 双击运行，按提示完成安装
3. 启动后右键桌宠打开菜单，菜单底部「⚙️ 控制面板」会在浏览器里打开设置页（也可从托盘图标打开），所有参数都在那里改、改完立刻生效
4. （可选）在控制面板「小助手 → API 设置」填入自己的 AI API Key 即可使用 AI 对话功能；不填写也可以作为普通桌宠使用

### macOS（实验性，暂无正式发布）

mac 版目前**没有签名/公证**（省掉 Apple 开发者账号 $99/年），所以首次打开会被 Gatekeeper 拦下，属正常现象。
会被拦下时提示词有两种，对应两种处理方式：

**① 提示「Apple 无法验证"Petra"是否包含可能危害 Mac 安全或泄漏隐私的恶意软件」**

系统设置 → 隐私与安全性 → **滑到最底部** → 点「仍要打开」→ 用指纹或密码确认（只需做一次）。

**② 提示「"Petra.app"已损坏，无法打开。您应该将它移到废纸篓」**

这一条是解压后文件带上了「隔离」标记（不是文件真的坏了）。打开「终端」，把下面命令里的路径换成你实际的 app 路径后执行：

```bash
sudo xattr -rd com.apple.quarantine /Applications/Petra.app
```

（输入密码时终端不显示任何字符，属正常；执行完再双击就能打开）

> 首次放行之后，走**应用内的自动更新**一般不会再出现这两种提示（更新是应用自己写文件，不会带隔离标记）。
> 想让用户完全零操作，需要 Apple 开发者账号做签名 + 公证 —— 等 mac 用户量上来再考虑。

mac 版与 Windows 版的功能差异（其余功能一致）：

| 功能 | macOS 状态 |
|---|---|
| PSD / Live2D 模型、待机、摸头、桌面漫游、小助手、日记、抽卡、整点播报 | ✅ 可用 |
| 打开软件 / 打开文件 / 锁屏 / 调音量 / 系统通知 | ✅ 可用（锁屏用系统自带的 CGSession，**不需要辅助功能权限**） |
| 在线歌词 + 歌词气泡 | ✅ 可用（AppleScript 读 **Apple Music / Spotify** 的曲目与进度，歌词取自 LRCLIB） |
| 歌词翻译 | ➖ 不提供（mac 侧数据源没有译文，菜单里不会出现这一项） |
| 读取"当前在用什么软件" | ✅ 可用（NSWorkspace，**不需要权限**；只给应用名，不给窗口标题） |
| 天气 | ✅ 可用（curl 取 wttr.in；按 IP 或你填的城市定位，不申请定位权限） |
| 定时关机 | ✅ 可用（应用内定时器 + AppleScript；**需要 Petra 保持运行**） |
| 跟随音乐（按节拍跟唱、声音驱动的摇摆） | ❌ 不提供（Windows 靠 WASAPI 系统回环录音；mac 需要装 BlackHole 虚拟声卡或调 CoreAudio 私有接口） |

mac 上有两处会弹系统权限，都是**用到才弹、拒绝了也不影响其它功能**：

- **自动化**：第一次读取 Apple Music / Spotify 的曲目时弹出（供歌词气泡使用）
- **通知**：第一次发系统通知时弹出

**在 mac 上跑开发版**（推荐先这样试，不需要签名）：Finder 里双击仓库根目录的 `启动桌宠.dev.command`
（等价于 Windows 的 `启动桌宠.dev*.bat`；它会检查 node/xcode 命令行工具、首次自动 `npm ci`，然后 `npm run tauri dev`）。

想自己编译：`npm ci` 后 `npx tauri build --target aarch64-apple-darwin`（Apple Silicon）；
也可以直接在 GitHub 的 Actions 页面手动跑 **Build macOS (unsigned)** 工作流，产物在 artifacts 里下载。

## 功能

**角色与模型**

- 拖入分层 PSD，自动装配生成 2.5D 角色（自动眨眼、发丝物理、表情）
- 支持标准 Live2D 模型（model3.json）
- 内置多个角色（deepseek、Elaina），可在控制面板「外观 → 模型」一键切换
- 控制面板「外观 → 模型」可导入、切换或删除已导入的 PSD 模型（拖 .psd 到桌宠窗口也能直接导入）
- 鼠标视线追踪：模型看向鼠标位置（带死区与平滑）

**桌宠行为**

- 桌面漫游，活动频率三档（低 / 中 / 高）
- 鼠标靠近自动躲避
- 逗猫棒模式：追着鼠标跑
- 动作系统：点头、摇头、歪头、挥手、打哈欠、伸懒腰等 14 个动作，按活动频率自动播放
- 待机模式：沉到就近屏幕边缘（上半倒挂 180°），拖动唤醒
- 拖拽互动：按住软乎乎晃动、拖拽惯性摆动、按住眯眼

**桌面能力**

- 拖拽移动桌宠
- 拖文件到桌宠身上 → 送进回收站
- 托盘图标，或 Alt+P 隐藏 / 唤出
- 开机自启
- 检查更新（启动自动检查 + 控制面板「关于」页手动检查）

**跟随音乐（未完善）**

- WASAPI 回环捕获系统音频，驱动身体律动、嘴型、眉毛、发丝
- BPM 节拍检测，随节奏摇摆、节拍眨眼

## 自定义角色

内置 Anime2.5DRig 技术（MIT）：**拖入分层 PSD 即自动生成 2.5D 角色**，无需 Cubism Editor、全本地离线运行。
基于Anime2.5DRig技术实现一键live2d效果，可自定义角色形象。

**推荐流程**

准备一张想要的角色正面视图，前往 https://modelscope.cn/studios/ljsabc/See-Through/ 一键拆分成psd，体验次数有限，也可以本地部署其see-through拆分。
再前往https://852wa.github.io/Anime2.5DRig/ 导入生成的psd看看效果，若有缺陷，则需使用软件修改图层（在线编辑网站：https://www.photopea.com/）
若效果不错，则可直接导入桌宠中替换。

**换模型**

1. **拖入 PSD**：把分层 PSD 文件直接拖到桌宠身上 → 自动装配并即时换皮（存应用数据目录，持久化）
2. **控制面板 → 外观 → 模型**：「＋ 导入 PSD 模型」选择文件，也可在此处切换内置 / 已导入模型；卡片顶部有视频教程
3. **打包默认模型**：PSD 放 `public/models/`，编辑 `public/models/manifest.json`：

```json
{ "type": "psd", "file": "deepseek.psd", "files": ["deepseek.psd", "Elaina.psd"] }
```
- `file`：默认加载的模型
- `files`：所有内置模型列表，用户可在控制面板「外观 → 模型」切换

标准 Live2D 模型（model3.json）仍支持，manifest 改为 `{ "active": "model" }`。使用标准 Live2D 模式需先放入官方 Cubism Core runtime（`live2dcubismcore.min.js`，Live2D 官网下载，见其许可）到 `public/vendor/`，并在 `index.html` 的 `<head>` 中以 `<script>` 引入。

**PSD 图层命名规范（Anime2.5DRig 约定）**

| 图层名 | 内容 | 说明 |
|---|---|---|
| `face` | 脸基 | 锚点基准，最好有 |
| `eyewhite` | 白目（左右同层） | 自动左右分离 |
| `irides` | 虹膜 | 视线 / 瞳缩放，白目内裁剪 |
| `eyelash` | 开眼睫毛 | |
| `eye_close` | 闭眼 | 缺省自动生成 |
| `eyebrow` | 眉毛 | 角度 / 上下可操作 |
| `mouth_open` | 开口 | 开度驱动 |
| `mouth_close` | 闭口 | 缺省自动生成 |
| `nose` / `ears` / `neck` / `topwear` / `bottomwear` / `handwear` / `headwear` | 五官 / 躯体 | |
| `front hair` / `back hair` | 前 / 后发 | 自动发丝物理；可分 `front hair_1`、`_2`… |

- 不符合命名规则的图层也会自动按位置归类（头部 / 躯体），仅跟随
- 图层需**扁平**（不支持图层组）；画布建议正方形 768~2048
- 完整规范见上游 [Anime2.5DRig README](https://github.com/852wa/Anime2.5DRig)

## AI 小助手

小助手不只聊天，还具备桌面环境中的部分系统能力：

- **流式对话**：点击桌宠弹出输入框，回复逐字输出
- **软件启动**：说「打开网易云」等，调用 `launch_application` 按应用名解析并启动（别名 + 开始菜单快捷方式 + ShellExecute），不依赖 AI 猜路径
- **关网页**：说「把 B站那个页面关了」，调用 `close_web_page`，经 UI Automation 找到对应标签页并点它自己的关闭按钮 —— 只关这一个标签页，不会把整个浏览器窗口带走，也不需要把浏览器切到前台（不打断你打字）。标题/地址栏匹配到多个时会先反问是哪一个，Linux 版如实不支持
- **文件能力（agent 式）**：说「在桌面建个文件夹叫笔记」「帮我看看那份 txt 写了什么」「把这里改成那样」，调用 `create_entry` / `read_text_file` / `edit_text_file` / `write_text_file` / `list_directory`。**边界画在 Rust 侧**：只能读写 桌面 / 文档 / 下载 之内（其余位置一律拒绝并如实回报），`.git` 与 AppData、`.ssh` 等敏感目录永远不碰，可执行/脚本类文件不许新建；改文件前自动备份成 `xxx.petra-bak`，写入前弹「允许 / 拒绝」（可勾「以后不再确认」）；可在控制面板「权限」页的文件禁止目录里再拉黑若干目录（例如项目源码目录）
- **Shell 能力**：必要时调用 `run_shell`，执行前弹出确认气泡（可勾选「免确认 shell」），危险命令与链式命令（`& | > <`）一律拦截，15 秒超时终止
- **联网搜索**：说「查一下最新的 xx」，调用 `search_web` 直接抓取真实网页的标题 / 链接 / 摘要交给模型；对时效性信息（新闻、版本号、价格、近期事件）模型会主动去查，不再凭记忆编造
- **长期记忆**：AI 自动归档用户偏好，也可说「记住 xx」
- **主动问候**：每 20 分钟识别当前前台窗口，结合上下文自然打招呼
- **人格设定**：控制面板「人设」页

**AI 配置**

| 项 | 说明 |
|---|---|
| 提供商 | DeepSeek（内置）/ 自定义（OpenAI Compatible） |
| API Key | DPAPI 加密存储于应用数据目录，不明文落盘 |
| API 端点 | 自定义模式下填写 Base URL，如 `https://your-api.example.com/v1` |
| 模型名 | 可点「自动获取模型」拉取端点支持的模型列表 |

## 开发者运行

> 普通用户请直接去 [Releases](https://github.com/25lwww/petra/releases) 下载安装包，无需源码。

环境要求：Windows 10/11、Node.js 18+、Rust（stable）、WebView2 Runtime。

```bash
git clone https://github.com/25lwww/petra.git
cd petra
npm install
npm run tauri dev      # 开发
npm run tauri build    # 打包
```

参与开发前请先看 [CONTRIBUTING.md](CONTRIBUTING.md)，里面有 issue / 关联分支 / PR 的流程约定。

## 项目结构

```
src/                        # 前端（Vite + TypeScript + Pixi.js）
├─ live2d/                  # 渲染层：PSD 运行时 / 标准 Live2D 后端 / 驱动映射
│  └─ psd/                  # Anime2.5DRig 运行时（GL 网格 / 变形 / 物理 / 裁剪）
├─ autonomous/              # 行为系统（漫游 / 追踪 / 待机 / 活动频率）
├─ assistant/               # AI 小助手（流式对话 / 工具调用 / 记忆 / 主动问候）
├─ asr/  tts/               # 语音输入与语音合成
├─ music/                   # 歌词跟随（播放器识别 / LRC 解析 / 时间轴微调）
├─ games/riichi/            # 立直麻将小游戏
├─ features/                # 日记 / 抽卡 / 天气 / 整点报时 / 公告
├─ plugins/                 # 插件运行时（Web Worker 宿主）+ 示例与 SDK
├─ updater/                 # 自动更新
├─ ui/                      # 菜单 / 面板 / 提示 / 浮层定位
└─ utils/                   # 设置、通用工具

src-tauri/                  # 后端（Tauri 2 + Rust）
├─ src/
│  ├─ lib.rs                # 命令注册 / 窗口 / 音频 / 语音 / 反馈
│  ├─ panel.rs              # 控制面板（127.0.0.1:47188）+ 本地 MCP / bridge
│  ├─ websearch.rs          # 内置联网搜索（抓取并解析搜索结果）
│  ├─ files.rs              # 文件读写沙箱
│  ├─ launch*.rs            # 应用名解析与启动
│  ├─ screen*.rs            # 窗口 / 光标 / 工作区
│  ├─ capture*.rs           # 截图与屏幕分析
│  ├─ audio*.rs             # WASAPI 回环捕获
│  └─ media*.rs             # 媒体控制（SMTC）
├─ icons/                   # 应用与托盘图标
├─ panel/index.html         # 控制面板前端（单文件，含卡片与视频教程入口）
└─ tauri.conf.json          # 窗口 / 打包 / updater 配置

plugins/                    # 插件示例 + SDK（petra-plugin-dsh-bridge 等）
dsh-petra-bridge/           # dsh 侧反向桥插件
scripts/                    # 辅助脚本（含 check-release-guard.mjs 发布守门）
public/models/              # 默认角色资源 + manifest.json
```

## 诊断

- 前端报错与启动埋点汇集到 `%APPDATA%\com.wumiu.petra\logs\pet.log`，格式为 `[本地时间] [级别] 内容`（INFO / WARN / ERROR / DEBUG）
- 高频埋点（拖动 / 交互 / 菜单开合 / 模型路径）在 dev 构建记录、release 默认不落盘；排查线上问题时可用环境变量 `PETRA_VERBOSE_LOG=1` 临时打开
- 日志超过 1MB 会在启动时轮转为 `pet.log.1`（只留一份），反馈邮件里附带的日志上限 120k 字符（超长保留开头+结尾）
- 反馈入口会自动附上本次启动的日志（`LOG_START_OFFSET` 之后的部分）
- dev 构建自带 WebView2 远程调试端口 9222，`node scripts/cdp-diag.mjs` 可抓取页面异常详情
- 排查启动问题先看 `pet.log`：`=== pet started vX.Y.Z === → boot:start → boot:view=<类型> → boot:loop=start → boot:audio=on`

**Astrobot 预留接口**

外部进程可通过 `src/bridges/astrobot.ts` 向桌宠派发指令：

```js
window.__ASTROBOT__.emit({ type: "speak" | "emote" | "gesture" | "move" | "react", payload: {} })
```

指令会触发对应反馈动画（speak → 吞咽、emote/gesture → 点击反应、move → 随机传送）。

## 开源许可与致谢

本项目基于 [MIT License](LICENSE) 开源。

内置并借鉴了以下开源项目，特此致谢：

- **Anime2.5DRig**（自动 PSD 装配 / 2.5D 运行时，内置 `src/vendor/anime2dr/`）：MIT License，作者 [852wa (hakoniwa)](https://github.com/852wa)，源码 <https://github.com/852wa/Anime2.5DRig>。许可证全文见 `src/vendor/anime2dr/LICENSE`。
- **See-through**（单图拆分层层 PSD 的技术方案与在线 Demo）：学术项目 [shitagaki-lab/see-through](https://github.com/shitagaki-lab/see-through)，在线 Demo <https://modelscope.cn/studios/ljsabc/See-Through/>（国内可直接访问）。
- **ag-psd**（PSD 解析）：MIT License。

## 免责声明

- 本软件与 Live2D 株式会社**无任何关联、授权或背书**；「Live2D」为 Live2D 株式会社的注册商标，此处仅用于说明本软件兼容其模型文件格式。
- 使用 See-through / Photopea 等工具处理图片时，请仅使用**自己拥有版权或已获得授权**的图片；因图片版权产生的纠纷与作者无关。
- 第三方链接仅为便利提供，作者不对第三方服务的内容与可用性负责。

## 隐私说明

- 长期记忆保存在本机应用数据目录。启用小助手时，后台记忆提炼会使用你配置的聊天模型，只发送待处理的用户文本和少量相关记忆，不自动上传旧聊天档案、附件或截图；空闲去重与话题归组在本地完成。关闭小助手后不运行后台提炼。
- 主动问候会读取**当前前台窗口标题 + 进程名**并发送给 AI 判断，标题可能包含文件名、聊天内容等敏感信息；介意可关闭小助手模式
- 「关网页」会读取浏览器里各标签页的**标题**与当前地址栏 **URL**（用于判断用户说的是哪个页面）；命中/候选的页面标题会作为工具结果发给 AI、并可能进入聊天记录，性质与上一条（主动问候读窗口标题）相同
- 「文件能力」只允许在 桌面 / 文档 / 下载 之内读写，且**读到的文件内容会作为工具结果发给 AI**（这是"让它帮你看/改文件"的必然代价）—— 别让它读你不想外发的文件；敏感目录可加进「文件禁止目录」
- API Key 经 Windows DPAPI 加密存储于应用数据目录，不明文落盘
