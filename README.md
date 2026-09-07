# Clawd 桌宠 (Clawd Virtual Pet)

Clawd 是一款基于 Electron 开发的跨平台、像素风桌面宠物软件，专门用作 **AI Coding Agent 的开发状态感知器与交互中介**。

它通过注入钩子（Hook）、日志增量轮询（Log Monitor）、内置插件（Plugin）或编辑器扩展（Extension）来实时感知 Claude Code、Codex CLI、Copilot CLI 等 AI 助手的执行状态（如思考中、使用工具、等待输入、报错等），在桌面同步播放精美的像素风动画。同时，它还内置了**阻塞式权限审查气泡**、**终端窗口聚焦**、**局域网 PWA 预览**以及**系统健康/虚拟宠物引擎**等功能。

---

## 目录

1. [项目愿景与支持的 Agent](#1-项目愿景与支持的-agent)
2. [最新特性：虚拟宠物与剪贴板监控](#2-最新特性虚拟宠物与剪贴板监控)
3. [核心架构与运行原理](#3-核心架构与运行原理)
4. [Agent 状态与集成机制](#4-agent-状态与集成机制)
5. [主题系统与动画规范](#5-主题系统与动画规范)
6. [局域网移动端 PWA 协议 (v1)](#6-局域网移动端-pwa-协议-v1)
7. [偏好设置与单向数据流](#7-偏好设置与单向数据流)
8. [环境安装与开发指南](#8-环境安装与开发指南)
9. [已知局限性与 FAQ](#9-已知局限性与-faq)
10. [v0.9 新子系统架构](#10-v09-新子系统架构)
10.0 [v0.9 新子系统架构](#100-v09-新子系统架构)
10.1 [新子系统 API 参考](#101-新子系统-api-参考)
10.2 [集成触点速查](#102-集成触点速查)
11. [开发贡献与版本发布规范](#11-开发贡献与版本发布规范)
11.0 [开发贡献与版本发布规范](#110-开发贡献与版本发布规范)
11.1 [运行单元测试](#111-运行单元测试)
11.2 [发包与构建命令](#112-发包与构建命令)
12. [贡献者与许可证](#12-贡献者与许可证)

---

## 1. 项目愿景与支持的 Agent

Clawd 不仅仅是一个简单的桌面玩具，它是将 AI 开发状态“具象化”的系统。通过捕获复杂的底层运行状态，它在不打扰开发者工作的前提下，让 AI 的思考与工作状态一目了然。

### 1.1 核心能力与 15 种 Agent 集成矩阵

当前项目原生支持 15 种 AI 编程工具，具备不同的状态上报与交互集成能力：

| Agent 标识符 | 工具名称 | 集成手段 | 状态同步 | 阻塞式权限气泡 | 终端自动聚焦 | 自动安装与同步 |
| :--- | :--- | :--- | :---: | :---: | :---: | :---: |
| `claude-code` | Claude Code | Command Hook | ✅ | ✅ (HTTP) | ✅ (stable PID) | ✅ |
| `codex` | Codex CLI | Command Hook + JSONL | ✅ | ✅ (Hook stdout) | ✅ (stable PID) | ✅ |
| `copilot-cli` | Copilot CLI | Command Hook | ✅ | ❌ | ❌ | ✅ (COPILOT_HOME) |
| `cursor-agent`| Cursor Agent | Command Hook | ✅ | ✅ (stdout) | ✅ (stable PID) | ✅ |
| `gemini-cli` | Gemini CLI | Command Hook | ✅ | ❌ | ❌ | ✅ |
| `antigravity-cli`| agy (Antigravity) | Hook-only (config.json) | ✅ | ❌ (agy 原生菜单) | ❌ | ✅ |
| `kimi-cli` | Kimi Code CLI | Hook-only (config.toml) | ✅ | ✅ | ❌ | ✅ |
| `qwen-code` | Qwen Code | Command Hook | ✅ | ✅ (Hook stdout) | ✅ (stable PID) | ✅ |
| `kiro-cli` | Kiro CLI | Config Injection | ✅ | ❌ | ❌ | ✅ (per-agent/clawd) |
| `codebuddy` | CodeBuddy | Hook (Claude 兼容) | ✅ | ✅ (HTTP) | ❌ | ✅ |
| `opencode` | opencode | In-process Plugin (Bun) | ✅ | ✅ (Reverse Bridge) | ✅ | ✅ (app.asar.unpacked) |
| `pi` | Pi | Global Extension | ✅ | ❌ (State-only) | ❌ | ✅ (TTY restriction) |
| `openclaw` | OpenClaw | ESM Default Plugin | ✅ | ❌ (State-only) | ❌ | ✅ (TUI local config) |
| `hermes` | Hermes Agent | Python Plugin (SDK) | ✅ | ❌ | ✅ (daemon walk) | ✅ |
| `qoder` | Qoder | PowerShell Hook | ✅ | ❌ (State-only) | ❌ (CLI validation) | ✅ (cmd quoting wrap) |

---

## 2. 最新特性：虚拟宠物与剪贴板监控

项目最近集成了极具趣味性的**虚拟宠物引擎**以及**剪贴板监控**联动功能，使桌宠能够感知主人的开发规律和电脑系统的实时状态。

### 2.1 剪贴板监控系统 (Clipboard Watcher)
由 [clipboard-watcher.js](src/clipboard-watcher.js) 模块实现：
*   **轮询与消抖**：每 `2000ms` 轮询一次剪贴板，应用 `500ms` 消抖，避免重复检测相同内容。
*   **启发式代码识别 (`looksLikeCode`)**：当剪贴板内新增文本长度达 `80 字节` 以上，且满足特定的正则模式（包含 `=>`，有缩进，包含 `function/const/let/var/def/class` 等关键字命中的模式数 $\ge 2$）时，判定用户复制了代码。
*   **动作联动**：成功复制代码时，桌宠在闲置状态下会切换至 `carrying`（搬运）动画，并说出相关台词。
*   **爆发监控（Burst）**：在 `10000ms` 的窗口期内发生 $\ge 3$ 次剪贴板变化，会判定为剪贴板爆发现象，并向虚拟宠物引擎注入 `clipboardBurst` 系统提示。

### 2.2 虚拟宠物引擎 (Virtual Pet Engine)
由 [virtual-pet.js](src/virtual-pet.js) 实现，支持三大基础属性及一套状态演变逻辑：
*   **饥饿值（Hunger）**：由 `hungerDecayRate` 驱动随时间增长（上限 100）。大于 80 时桌宠呈 `hungry`（饿了）状态，大于 95 时开始随时间额外扣减亲密度。
*   **疲劳度（Fatigue）**：
    *   当桌宠检测到用户正在活跃输入时，疲劳度由 `fatigueIncreaseRate` 随时间加速增长。
    *   当处于闲置或睡眠时，疲劳度以 `fatigueDecayRate` 衰减。
    *   若疲劳度大于 85，桌宠状态变为 `exhausted`（疲惫）。
*   **亲密度（Affection）**：
    *   抚摸（pet）或喂食（feed）可以增加亲密度（受 `affectionIncreaseRate` 控制）。如果桌宠疲劳度过高（>80）还强行抚摸，亲密度会降低，桌宠展现 `annoyed`（烦躁）状态。
    *   当亲密度低于 20% 时，桌宠会弹出泡泡进行低亲密度警告。
    *   当亲密度低于 10% 持续达 30 分钟，桌宠会发送一封“伤心信件”到主板的信箱（Mailbox），警告它可能会因为缺乏关注而离开。
*   **深夜工作守卫**：检测系统时间，如果在配置的深夜时间（默认 23:00 - 5:00）内用户仍在疯狂码字，桌宠会按配置 of 间隔弹出警告，且强行呈现 `dozing`（打瞌睡）或自定义的警告动画。
*   **小游戏互动**：支持在托盘中与桌宠玩**投骰子**或**剪刀石头布**，结果输赢将直接影响宠物的亲密度和疲劳值。
*   **眼部健康操**：桌宠会提示你进行远眺或眨眼练习，完成后可降低疲劳度并获取亲密度增益。

### 2.3 番茄工作法（Pomodoro）联动
*   **专注阶段**：番茄钟专注开始时，桌宠会协同进入 `working` 状态。专注结束时，依据配置的 `pomodoroFocusFatigueOffset` 给宠物增加疲劳值。
*   **休息阶段**：番茄钟处于休息状态时，疲劳衰减速度翻倍（`2.0` 倍乘数），帮助桌宠快速恢复。
*   **里程碑解锁与感谢信**：当累计专注数达到 10 次、20 次等里程碑时，将为主人解锁新的皮肤变体（如 `chill`、`party` 变体），并在信箱发放一封附赠亲密度的感谢信。

### 2.4 系统健康感知 (System Hints)
*   **CPU 高负载监测**：主进程每 15 秒检测一次系统 CPU 占用率。若 15 秒内均占用率 $\ge 85\%$，桌宠会提示“CPU在咆哮/电脑起飞”等高负载台词。
*   **网络断开检测**：检测 `electron.net.isOnline()` 状态，将 `networkBusy` 作为系统提示注入。

---

## 3. 核心架构与运行原理

Clawd 的稳定运行得益于它独树一帜的底层设计，特别是对操作系统窗口层级的兼容性处理。

### 3.1 渲染/输入双窗口解耦模型
在 Windows 上，普通的透明置顶窗口（layered window）如果开启鼠标穿透（`setIgnoreMouseEvents(true)`），同时要支持鼠标拖拽，极易导致 Chromium 的窗口激活顺序混乱（`WS_EX_NOACTIVATE` 锁焦点失效），造成后续拖拽无响应的 bug。

Clawd 采用以下结构彻底隔离了这一问题：
1.  **渲染窗口 (`win`)**：全屏透明窗口。`focusable` 设为 `false`，永久置于最顶层，且永久保持鼠标穿透（`setIgnoreMouseEvents(true)`）。仅渲染 SVG 动画及处理眼球追踪的重绘。
2.  **输入窗口 (`hitWin`)**：大小完全贴合宠物 hitbox 的透明小窗口。`focusable` 设为 `true`，拦截鼠标事件。
3.  **事件广播**：用户在 `hitWin` 上进行的按下、拖动、多击事件会被捕获，计算坐标并将其通过 IPC 瞬时推回给 `win`，由主窗口改变动画或改变双窗口在屏幕上的整体坐标。

### 3.2 本地 HTTP 服务器与端口轮询
Clawd 在启动时会在 `127.0.0.1:23333-23337` 范围内自增查找并占用一个空闲端口，并把端口写入到 `~/.clawd/runtime.json`。
*   `/state`：接口用于接收各个 Agent Hook 的状态事件并灌入状态机。
*   `/permission`：接口专门用来挂起阻塞式的权限确认请求。

### 3.3 状态机优先级与时间线守卫
由 [state.js](src/state.js) 控制。
*   **状态优先级排序**：
    $$\text{error (8)} > \text{notification (7)} > \text{sweeping (6)} > \text{attention (5)} > \text{carrying (4)} > \text{working (3)} > \text{thinking (2)} > \text{idle (1)} > \text{sleeping (0)}$$
*   **最小显示时间**：为了防止多个 Agent 在几毫秒内高频发送事件引发桌宠动画“鬼畜闪烁”，每种状态在切换后都受严格的锁定时长保护（例如：`error` 锁定 5s，`carrying` 3s，`working` 1s）。
*   **自动回退（Auto Return）**：`attention`、`carrying` 等一次性状态在锁定时长结束后，如果没有新的高优先级事件，会自动退回至 `idle` 或 `working`。

### 3.4 终端聚焦定位 (Terminal Focus)
桌宠提供了“Sessions Dashboard”以及右键会话菜单。当用户点击特定 Agent 会话时，Clawd 能自动将系统焦点切换回该 Agent 所处的那一个终端：
*   **进程树遍历定位（`getStablePid`）**：在 Hook 被拉起时，脚本利用 Node 内置的进程分析，逐步向上爬梳，过滤掉临时创建的 Shell 管道进程，准确定位到宿主 GUI 终端进程（如 Windows Terminal, VS Code, iTerm2）的稳定 PID 并上报。
*   **前台激活技术**：主进程收到 PID 后，在 macOS 上利用 `osascript` 唤醒应用；在 Windows 上，由于系统禁止非活跃进程强夺焦点，Clawd 使用 **Alt Key 模拟击键解除锁定**，配合 koffi 调用底层 Windows User32 FFI 接口将终端窗口强行推至最前台。

---

## 4. Agent 状态与集成机制

各 Agent 开发工具接入 Clawd 的原理与事件映射机制不尽相同。

### 4.1 注入机制分类

#### A. Command Hook 机制 (如 Claude Code / Codex / Copilot)
*   **原理**：Agent 在启动、发送 prompt、准备调用工具时，会拉起用户本地 `settings.json` 或 `hooks.json` 中配置的钩子命令行（如 [hooks/clawd-hook.js](hooks/clawd-hook.js)）。
*   **数据流**：钩子脚本是一个零依赖的 Node 脚本，从 `stdin` 读取 Agent 发出的 JSON 载荷，解析出 `session_id` 和 `source_pid`，通过 HTTP POST 推送给桌宠后立即退出。

#### B. In-process Plugin 机制 (如 opencode / OpenClaw)
*   **原理**：插件直接跑在 Agent 的原生运行时中（如 Bun、node.js）。
*   **数据流**：在会话创建（`session.created`）或状态发生更新时，直接在进程内异步向桌宠的 HTTP 端口发起 fire-and-forget 状态推送，延迟极低（接近 0ms）。

#### C. Extension 机制 (如 VS Code Extension / Pi Extension)
*   **原理**：扩展运行在专有宿主中。
*   **数据流**：[extensions/vscode/extension.js](extensions/vscode/extension.js) 辅助捕获 VS Code terminal 标签页的聚焦和失焦，从而实时告诉桌宠当前处于激活状态的是哪一个 Agent 的终端会话。

### 4.2 阻塞式权限决策流程

当 Agent 即将执行高危操作（如执行 Shell 命令、改动核心代码）时，如果是支持权限审批的 Agent，会走以下流程：

```text
AI Agent 准备调用工具
  --> 发送 POST /permission [tool_name, tool_input]
  --> Clawd 主进程挂起该 HTTP 连接
  --> 创建并弹出 Allow/Deny 确认气泡 (bubble.html)
  --> 用户点击 [Allow/Deny/Always Allow]
  --> 气泡窗口向主进程发送决策
  --> 主进程返回 HTTP 响应数据，携带决策 JSON
  --> Agent 钩子解析 stdout 并恢复 Agent 进程执行
```

*   **DND 免打扰下的安全降级**：当用户开启 DND 模式时，桌宠会被强行压制，不弹出任何气泡。此时，为了防止软件在后台代用户盲目授权敏感操作，Clawd 不会代替用户选择“同意”，而是直接切断连接（Claude Code）或返回空数据（Codex），迫使 Agent 返回各自的终端命令行进行原生 TUI 的二次人工确认，确保安全底线。

---

## 5. 主题系统与动画规范

Clawd 具备完整的主题加载、消毒与校验链条。

### 5.1 主题包结构
一个符合规格的主题包目录结构如下：
```text
themes/my-theme/
├── theme.json            # 主题配置文件，包含角色宽高、眼球坐标、碰撞判定、状态帧设置等
└── assets/
    ├── idle.svg          # 待机动画（必须包含 #eyes-js 内部 ID 以支持眼球追踪）
    ├── working.svg       # 专注工作动画
    ├── thinking.svg      # 思考动画
    └── ...
```

### 5.2 状态回退原则 (Visual Fallback)
如果用户定义的主题缺失了部分状态资源，[theme-loader.js](src/theme-loader.js) 会通过 `VISUAL_FALLBACK_STATES` 自动降级，避免应用崩溃：
*   `yawning` / `dozing` / `collapsing` $\rightarrow$ 回退到 `sleeping` 或直接降级到 `idle`。
*   `carrying` / `sweeping` $\rightarrow$ 降级到 `working`。

### 5.3 SVG 消毒安全沙箱
为了防止加载第三方外部主题时遭到 XSS 或恶意代码攻击，所有被加载的主题 SVG 文件在读取后都会经过 [theme-sanitizer.js](src/theme-sanitizer.js) 的强力洗白：
*   **移除高危元素**：剥离所有 `<script>`、`<style>`（外部链接）和 `<iframe>` 标签。
*   **过滤高危属性**：清除所有 `on*` 事件监听属性（如 `onload`、`onclick`），清除含有 `javascript:` 伪协议的属性。
*   **信任沙箱**：唯有被判定为内置受信任主题的文件，才被允许包含 `scriptedSvgFiles` 自定义脚本动画。

---

## 6. 局域网移动端 PWA 协议 (v1)

Clawd 提供了一个安全的、只读的 LAN 局域网桥接协议，允许同一路由器下的平板或手机扫码实时预览桌宠的工作会话状态。

*   **连接模型**：桌面端在 `0.0.0.0` 上开启 LAN WebSocket 服务。连接时必须携带存储在 `~/.clawd/mobile-token.json` 中的随机 32 位 Token，否则将拒绝连接（Close Code 1008）。
*   **安全沙箱**：PWA 接口完全是**只读**的。移动端协议不支持发送任何写入帧，也不暴露任何敏感的 Tool Input、完整路径名、系统进程或审批决定，避免了在不加密局域网环境下的提权漏洞。
*   **性能守卫**：针对每个连接客户端实施每 60 秒最大 60 帧的入站速率限制，并发连接上限为 10 个。

---

## 7. 偏好设置与单向数据流

Clawd 设置面板的实现结构非常清晰，采用高度可维护的四层架构，消除了 Electron 多窗口并发修改配置所产生的数据不同步与冲突（Race Conditions）：

```text
[settings-renderer.js] (UI 渲染与操作交互)
        |
  (Electron IPC)
        v
[settings-controller.js] (全局唯一的写入者，执行 Pre-commit Effect)
        |
        v
[settings-store.js] (内存只读不可变 Snapshot Store)
        |
    (Subscribe)
        +----> 广播给主进程 tick、状态机、各窗口进行界面重绘
        `----> [prefs.js] 写入磁盘持久化
```

*   **数据隔离**：UI 渲染进程中不包含任何写入磁盘的逻辑，只读取 Store 的 Snapshot。所有的修改必须组装成 `applyUpdate` 命令发送到主进程，由 Controller 进行验证、拦截（Effect Gate）并触发订阅广播。

---

## 8. 环境安装与开发指南

### 8.1 快速开始
安装依赖并运行：
```bash
npm install
npm start
```

### 8.2 常用集成与钩子同步指令
Clawd 会在启动时对已启用的 Agent 自动同步 integration。在开发与调试时，也可以通过以下脚本手动重装：
```bash
# Claude Code hooks 安装与卸载
npm run install:claude-hooks
npm run uninstall:claude-hooks

# Copilot CLI 钩子自动同步
npm run install:copilot-hooks

# Cursor Agent 注入
npm run install:cursor-hooks

# Gemini / Antigravity / Kiro / Kimi / Qwen / Qoder 等特定注入
npm run install:gemini-hooks
npm run install:antigravity-hooks
npm run install:kiro-hooks
npm run install:kimi-hooks
npm run install:qoder-hooks

# opencode / OpenClaw / Hermes 插件安装
node hooks/opencode-install.js
npm run install:openclaw-plugin
npm run install:hermes-plugin
```

### 8.3 远程 SSH 部署与调试
如果开发环境在远程 Linux/macOS 服务器，可以通过本地的反向 SSH 隧道将远程状态同步回本地 Electron 桌宠：
1.  **执行远程部署**：
    ```bash
    bash scripts/remote-deploy.sh user@your-remote-host
    ```
    该脚本会自动在远程主机上搜寻可用的 Node 环境，检测并安装对应 Agent 钩子文件。
2.  **隧道端口转发**：
    启动 SSH 隧道，把远程 `23333` 端口接收的请求反向转发到本地 `23333`：
    ```bash
    ssh -R 23333:127.0.0.1:23333 user@your-remote-host
    ```
    此时远程运行的 Claude Code 等状态将穿透隧道送达桌面端。

---

## 9. 已知局限性与 FAQ

*   **Q: Windows 终端无法聚焦，或者聚焦时闪一下就被盖过去？**
    *   **A**: 这是由于 Windows OS 的 `SetForegroundWindow` 焦点锁。Clawd 内置了 FFI 模拟发送 Alt 键来解锁（Alt Trick）。若仍失效，请确保未以管理员权限启动终端却以普通用户启动了 Clawd。
*   **Q: 为什么 Language 菜单的底部总是被遮挡或截断？**
    *   **A**: 此问题属于 Electron 透明无边框窗口与 Windows DWM 窗口管理器的底层兼容性缺陷。请勿尝试修改 `alwaysOnTop` 或透明度策略，此缺陷已被列为 **Do Not Fix**。
*   **Q: 远程服务器上检测不到 Node？**
    *   **A**: 部署脚本要求远程 Node 版本 $\ge 14$。如果 Node 安装在非标路径，可通过在远程的 `.bashrc` 中声明 `PATH`，或者通过 `remote-deploy.sh` 传递 `--node-path` 手动指定。

---

## 9.1 安全与稳定性子系统

除了面向用户的功能之外，Clawd 在 v0.9+ 引入了一组独立的安全 / 稳定性子系统，源码位于 `src/`：

| 模块 | 职责 |
|------|------|
| `safe-sqlite.js` | 把所有 SQLite 查询改为参数化绑定，避免命令注入。 |
| `instance-lock.js` | OS 级单实例锁 + 文件锁双层保护，第二个启动的副本会触发已运行窗口的"前置"操作而不是争抢。 |
| `error-watch.js` | 捕获 `uncaughtException` / `unhandledRejection`，写入 `~/.clawd/logs/crash-reports.jsonl`，可被 Doctor 面板读取。 |
| `svg-deep-sanitizer.js` | 处理 `foreignObject`、`data:`/HTTPS URL、CSS `expression()`/`behavior:`、`<animate attributeName="on…">`、`<use href>` 越界等隐蔽向量。 |
| `theme-signature.js` | `theme.json` 哈希签名 + 公钥验证，用于第三方主题的可选可信认证。 |
| `theme-lazy.js` | LRU 缓存 + 按需加载主题资产，由 `theme-loader.js#createLazyLoader()` 暴露。 |
| `state-throttle.js` / `state-throttle-bridge.js` | 状态机节流 / 防抖桥接。`state.js` 默认未启用，需要时通过 `ctx.useStateThrottleBridge = true` 开启。 |
| `ws-heartbeat.js` | 桌面 ↔ PWA 间 WebSocket 心跳保活，PWA 端 `pwa/app.js` 也内置了对应的应用层心跳。 |
| `usage-stats.js` | 每日 / 每周 AI 使用时长、Allow 次数、错误次数聚合。 |
| `display-bounds.js` | 多显示器几何识别（主屏优先 / 越界回拉），由 `pet-window-runtime.js#clampToVisibleDisplay()` 暴露。 |
| `weather.js` | 本地虚拟天气（季节 + 时段 + 电池电量）— 不联网。 |
| `festival-swap.js` | 节日主题自动切换（春节、万圣、圣诞、新年等），用户可在设置中关闭。 |

### 集成触点

下面是新模块与主链路的连接点，方便后续维护：

- `src/main.js` 第 73 行：`require("./usage-stats")` 全局引入；第 1850 行：`sound-playback-error` IPC 中调用 `usageStats.recordError()`
- `src/doctor-ipc.js`：新增 IPC `doctor:get-crashes` / `doctor:clear-crashes` / `doctor:get-usage` / `doctor:clear-usage`
- `src/preload-settings.js`：新增 `window.doctor.getCrashes` / `clearCrashes` / `getUsage` / `clearUsage`
- `src/settings-doctor-modal.js`：新增 `renderUsageSummary()` + `refreshUsageSummary()`，在打开 Doctor 面板时并行获取 usage 数据并渲染为 `doctor-usage-block`
- `src/state.js`：`applyState()` 顶端增加可选 throttle gate（默认关闭）
- `src/pet-window-runtime.js`：暴露 `clampToVisibleDisplay()` 给 `main.js#clampToVisibleDisplay` 包装
- `pwa/app.js`：`ConnectionManager` 加入 `_startHeartbeat / _stopHeartbeat / _noteHeartbeat`，25s 握手心跳 + 60s 超时
- `src/network/mobile-preview-server.js`：响应 `clawd-ping` 帧为 `clawd-pong`
- `src/theme-loader.js`：暴露 `createLazyLoader()` 用于未来按需加载（当前不替换 `loadTheme()` 的同步路径以保持行为一致）
- `src/festival-bridge.js` + `src/prefs.js` + `src/settings-tab-general.js` + `src/settings-i18n.js`：节日主题自动切换。设置新增 `festivalAutoSwap`（默认开）+ `customFestivals`，启动时通过 `themeLoader.resolveFestivalVariant()` 计算今天是否落在节日窗口、当前主题是否声明了对应 variant；满足则覆盖本次启动的 variant，但**不会**修改 `themeVariant[themeId]` 持久值
- `src/weather-bridge.js` + `src/weather-ipc.js` + `src/preload.js` + `src/renderer.js` + `src/index.html` + `src/styles.css`：本地虚拟天气 chip。`weather-bridge.startWeatherTicker()` 每 30 分钟一次把 snapshot 推送到 `weather:snapshot` 通道；preload 暴露 `onWeatherSnapshot`，renderer 写入 `weather-chip-emoji` + `weather-chip-text`。`weather:get-snapshot` / `weather:clear-location` 通过 `weather-ipc.js` 暴露给 Doctor / 设置面板

### 测试套件状态

| 指标 | 数值 |
|------|------|
| 总测试数 | 4297 |
| 通过数 | 4292 |
| 跳过数 | 5 |
| 覆盖率 | Lines 86% / Branches 74% / Functions 84% |
| CI 回归门槛 | 2pp（任一指标下降超过 2% → CI 失败） |

### CI 流水线（.github/workflows/build.yml）

| 阶段 | 内容 |
|------|------|
| `check:syntax` | 所有 .js/.mjs 语法检查（不含 lint） |
| `test:coverage` | 4297 个单元测试 + per-file 覆盖率门槛（lines 80% / branches 65% / functions 75%） |
| `check-coverage-regression.js` | 对比 `.github/coverage-baseline.json`，任何指标下降超过 2pp → CI 失败 |
| `npm audit --omit=dev` | 生产依赖树漏洞审计，发现任何漏洞 → CI 失败（dev 依赖不计入门槛） |
| test artifacts | `test.log` + `coverage-report.txt` 持久化 14 天 |
| `build` | test 通过后按 Windows / macOS / Linux 矩阵构建安装包并上传 artifacts（PR 不触发） |
| `release` | 推送 `v*` tag 时触发，将三平台构建产物汇总为 GitHub **draft release** |

覆盖率基准（baseline）保存在 `.github/coverage-baseline.json`，更新方式：
```bash
# 改善覆盖率后，刷新基准：
npm run check:coverage  # 打印当前数值
# 然后手动更新 baseline 文件，或 PR 中让 reviewer 确认
```



---

## 10. v0.9 新子系统架构

### 10.0 v0.9 新子系统架构

```
main.js (Electron 主进程)
├── instance-lock.js          OS 单实例锁 + 文件锁
├── error-watch.js            uncaughtException → crash-reports.jsonl
├── usage-stats.js            AI 会话时长 / allow 计数
├── weather-bridge.js         每 30min 推送天气 snapshot → renderer
├── festival-bridge.js        启动时节日 variant 解析
├── state.js
│   ├── state-priority.js     状态优先级（分数制）
│   └── state-throttle-bridge.js  可选节流门控（默认关闭）
├── pet-window-runtime.js
│   └── display-bounds.js     clampToVisibleDisplay()
├── theme-loader.js
│   ├── theme-lazy.js        LRU 按需加载
│   ├── festival-swap.js     节日窗口匹配
│   └── theme-signature.js    主题哈希签名
├── doctor-ipc.js
│   ├── error-watch.js        doctor:get-crashes / clear-crashes
│   └── usage-stats.js        doctor:get-usage / clear-usage
├── weather-ipc.js
│   └── weather.js           weather:get-snapshot / clear-location
├── ws-heartbeat.js           WebSocket 心跳逻辑
└── mobile-preview-server.js   PWA 服务器（ws-heartbeat 也在此）

renderer.js (Electron 渲染进程)
├── preload.js                onWeatherSnapshot, onVirtualPetStatsChange, …
├── renderer.js              speech-bubble, weather-chip
└── settings-doctor-modal.js  Doctor 面板（usage + crashes 汇总）

pwa/app.js (移动端 PWA)
└── ConnectionManager          _startHeartbeat / _stopHeartbeat (clawd-ping/pong)

test/                        4297 个单元测试
├── *.test.js               各模块独立测试
└── run-tests.js            统一入口（--coverage 支持）
```

### 10.1 新子系统 API 参考

下表列出每个新增模块的公开 API。`→` 表示返回类型，`?` 表示可选参数。

#### error-watch.js

| 导出 | 签名 | 说明 |
|---|---|---|
| `installCrashWatchers` | `(contextFn) => void` | 挂载 `uncaughtException` / `unhandledRejection` 处理器 |
| `recordCrash` | `(Error, context?) → record` | 追加一条 crash JSONL |
| `readAllCrashes` | `() → Crash[]` | 读取所有记录（最新优先） |
| `clearCrashes` | `() → void` | 删除 crash-reports.jsonl |
| `crashLogPath` | `() → string` | 返回日志文件路径 |

#### instance-lock.js

| 导出 | 签名 | 说明 |
|---|---|---|
| `initInstanceLock` | `(app, opts?) → {tookLock, secondInstanceCb?}` | OS 单实例 + 文件锁双保险 |

#### safe-sqlite.js

| 导出 | 签名 | 说明 |
|---|---|---|
| `query` | `(sql, ...params) → rows[]` | 参数化查询，防注入 |
| `run` | `(sql, ...params) → {changes}` | 参数化写操作 |
| `open` | `(path) → DB` | 打开/创建数据库 |

#### state-throttle.js

| 导出 | 签名 | 说明 |
|---|---|---|
| `debounceEvents` | `(fn, ms) → wrapped` | 防抖包装 |
| `throttleEvents` | `(fn, ms) → wrapped` | 节流包装 |
| `priorityGate` | `(fn, opts?) → wrapped` | 高优先级抢占门控 |

#### state-throttle-bridge.js

| 导出 | 签名 | 说明 |
|---|---|---|
| `deriveStateRank` | `(priorityMap) → rankMap` | 分数 → 整数 rank |
| `wrapStateApplier` | `(applier, opts?) → bridged` | 状态应用节流包装器 |

#### ws-heartbeat.js

| 导出 | 签名 | 说明 |
|---|---|---|
| `wrapServer` | `(wsServer, opts?) → {stop}` | 给 ws.Server 加心跳 |
| `wrapSocket` | `(ws, opts?) → void` | 给单个 socket 加心跳 |

#### weather.js

| 导出 | 签名 | 说明 |
|---|---|---|
| `queryWeather` | `(opts?) → WeatherSnapshot` | 纯函数推断天气 |
| `setCachedLocation` | `(label) → bool` | 缓存位置字符串 |
| `getCachedLocation` | `() → string?` | 读取缓存位置 |
| `clearCachedLocation` | `() → bool` | 删除缓存位置 |

> `WeatherSnapshot`: `{condition, temperatureC, isDaytime, mood, season, bands, darkMode, cachedLocation, date}`

#### weather-bridge.js

| 导出 | 签名 | 说明 |
|---|---|---|
| `captureSnapshot` | `(opts?) → Snapshot` | 标准化快照（含 `describe`) |
| `describeCondition` | `(condition) → {emoji, word}` | emoji + 人类可读标签 |
| `startWeatherTicker` | `(ctx) → stopFn` | 启动定时推送，返回停止函数 |

> `Snapshot` = `WeatherSnapshot + {describe: {emoji, word}, capturedAt: number}`

#### weather-ipc.js

| 导出 | 签名 | 说明 |
|---|---|---|
| `registerWeatherIpc` | `(ipcMain, getSettingsSnapshot) → void` | 注册 `weather:get-snapshot` / `weather:clear-location` |

#### festival-swap.js

| 导出 | 签名 | 说明 |
|---|---|---|
| `pickVariant` | `(manifest, prefs?, date?) → {variantId, festivalId}` | 选节日 variant |
| `activeFestivals` | `(date?, custom?) → Festival[]` | 当前匹配的节日列表 |
| `DEFAULT_FESTIVALS` | `Festival[]` | 内置节日表 |

#### festival-bridge.js

| 导出 | 签名 | 说明 |
|---|---|---|
| `resolveStartupVariant` | `(manifest, prefs, date?) → VariantResult` | 启动时 variant 解析 |
| `currentFestivalId` | `(prefs?, date?) → string?` | 当前是否在节日窗口 |

#### display-bounds.js

| 导出 | 签名 | 说明 |
|---|---|---|
| `getDisplaySnapshots` | `(screen?) → Display[]` | 所有显示器快照 |
| `petStaysInside` | `(rect, displays, preferredId?) → Rect` | 强制矩形在单屏内 |

#### theme-lazy.js

| 导出 | 签名 | 说明 |
|---|---|---|
| `ThemeLazyLoader` | `class { constructor(opts), load(themeId), preload(themeId), release(id) }` | LRU 缓存主题加载器 |

#### theme-signature.js

| 导出 | 签名 | 说明 |
|---|---|---|
| `signTheme` | `(themeDir, privateKeyPath) → Signature` | 对主题目录签名 |
| `verifySignature` | `(themeDir, signature, publicKey) → bool` | 验签 |

#### svg-deep-sanitizer.js

| 导出 | 签名 | 说明 |
|---|---|---|
| `sanitizeSvg` | `(svg, opts?) → string` | 深度清理 SVG（去除 script/data-uri 等） |

#### usage-stats.js

| 导出 | 签名 | 说明 |
|---|---|---|
| `recordSession` | `({agent, startedAt, endedAt, project})` | 记录一次 AI 会话 |
| `recordAllowance` | `({agent, tool})` | 记录一次工具放行 |
| `recordError` | `({agent, message})` | 记录一次错误 |
| `readDailySummary` | `({days}) → {days[], totals}` | 读取日聚合 |
| `formatDuration` | `(ms) → string` | 格式化时长（`2h 30m`） |
| `clear` | `() → void` | 清除所有统计 |

### 10.2 集成触点速查

| 新模块 | 接入位置 | 触发条件 |
|---|---|---|
| `error-watch.js` | `doctor-ipc.js` → `doctor:get-crashes` | Doctor 面板打开 |
| `usage-stats.js` | `main.js` → `sound-playback-error` IPC | 渲染进程报错 |
| `weather-bridge.js` | `main.js` → `did-finish-load` | 窗口加载完成 |
| `festival-bridge.js` | `main.js` → 启动初始化 | 每次启动 |
| `state-throttle-bridge.js` | `state.js` → `applyState` | `ctx.useStateThrottleBridge=true` |
| `display-bounds.js` | `pet-window-runtime.js` | 显示变化事件 |
| `ws-heartbeat.js` | `mobile-preview-server.js` | 每次连接 |
| `theme-lazy.js` | `theme-loader.js` | 调用 `createLazyLoader()` |

---

## 11. 开发贡献与版本发布规范

### 11.1 运行单元测试
项目使用 Node.js 原生的 test runner 进行高频自动化回归测试，任何提交前均需确保其通过：
```bash
npm test
```

### 11.2 发包与构建命令
在发版前，NSIS 打包脚本必须保证输出明确架构（x64 / ARM64）的专属安装包：
```bash
# 构建 Windows 特定架构安装包
npm run build:win:x64
npm run build:win:arm64
npm run build:win:all

# 构建 macOS / Linux
npm run build:mac
npm run build:linux

# 全部打包
npm run build:all
```
*   *注意*：在打包时，需要将 `win.artifactName` 保留 `${arch}` 占位符，且 `nsis.buildUniversalInstaller` 须设为 `false`，以产出干净、无冲突的架构专属二进制文件。
*   在生成发布物时，若要编辑任何内置图标、图片或音频素材，请严格先将源文件复制到 `assets/source/` 进行编辑留档，严禁直接在运行素材上原地覆写来源不明的数据。

#### Tag 驱动的自动发版（CI）

正式发包不需要手动跑上面的构建命令——推送 `v*` 形式的 tag 即可触发 `.github/workflows/build.yml` 的完整流水线：

```bash
npm version 0.9.0          # bump package.json 并自动创建 tag
git push origin main --follow-tags
```

CI 会依次完成：test job（语法检查 → 全量测试 + 覆盖率回归门禁 → 生产依赖审计）→ 三平台构建（Windows x64/ARM64、macOS x64/ARM64、Linux x64）→ 将构建产物汇总为 **GitHub draft release**。tag 名含 `-`（如 `v0.9.0-rc.2`）时 draft 自动标记为 prerelease，正式 tag（如 `v0.9.0`）则为普通版本。冒烟验证通过后手动 publish draft 即可。


---

## 12. 贡献者与许可证 (Contributors & License)

### 贡献者 (Contributors)

<table>
  <tr>
    <td align="center" valign="top" width="110"><a href="https://github.com/PixelCookie-zyf"><img src="https://github.com/PixelCookie-zyf.png" width="50" style="border-radius:50%" /><br /><sub>PixelCookie-zyf</sub></a></td>
    <td align="center" valign="top" width="110"><a href="https://github.com/yujiachen-y"><img src="https://github.com/yujiachen-y.png" width="50" style="border-radius:50%" /><br /><sub>yujiachen-y</sub></a></td>
    <td align="center" valign="top" width="110"><a href="https://github.com/AooooooZzzz"><img src="https://github.com/AooooooZzzz.png" width="50" style="border-radius:50%" /><br /><sub>AooooooZzzz</sub></a></td>
    <td align="center" valign="top" width="110"><a href="https://github.com/purefkh"><img src="https://github.com/purefkh.png" width="50" style="border-radius:50%" /><br /><sub>purefkh</sub></a></td>
    <td align="center" valign="top" width="110"><a href="https://github.com/Tobeabellwether"><img src="https://github.com/Tobeabellwether.png" width="50" style="border-radius:50%" /><br /><sub>Tobeabellwether</sub></a></td>
    <td align="center" valign="top" width="110"><a href="https://github.com/Jasonhonghh"><img src="https://github.com/Jasonhonghh.png" width="50" style="border-radius:50%" /><br /><sub>Jasonhonghh</sub></a></td>
    <td align="center" valign="top" width="110"><a href="https://github.com/crashchen"><img src="https://github.com/crashchen.png" width="50" style="border-radius:50%" /><br /><sub>crashchen</sub></a></td>
  </tr>
  <tr>
    <td align="center" valign="top" width="110"><a href="https://github.com/hongbigtou"><img src="https://github.com/hongbigtou.png" width="50" style="border-radius:50%" /><br /><sub>hongbigtou</sub></a></td>
    <td align="center" valign="top" width="110"><a href="https://github.com/InTimmyDate"><img src="https://github.com/InTimmyDate.png" width="50" style="border-radius:50%" /><br /><sub>InTimmyDate</sub></a></td>
    <td align="center" valign="top" width="110"><a href="https://github.com/NeizhiTouhu"><img src="https://github.com/NeizhiTouhu.png" width="50" style="border-radius:50%" /><br /><sub>NeizhiTouhu</sub></a></td>
    <td align="center" valign="top" width="110"><a href="https://github.com/xu3stones-cmd"><img src="https://github.com/xu3stones-cmd.png" width="50" style="border-radius:50%" /><br /><sub>xu3stones-cmd</sub></a></td>
    <td align="center" valign="top" width="110"><a href="https://github.com/androidZzT"><img src="https://github.com/androidZzT.png" width="50" style="border-radius:50%" /><br /><sub>androidZzT</sub></a></td>
    <td align="center" valign="top" width="110"><a href="https://github.com/Ye-0413"><img src="https://github.com/Ye-0413.png" width="50" style="border-radius:50%" /><br /><sub>Ye-0413</sub></a></td>
    <td align="center" valign="top" width="110"><a href="https://github.com/WanfengzzZ"><img src="https://github.com/WanfengzzZ.png" width="50" style="border-radius:50%" /><br /><sub>WanfengzzZ</sub></a></td>
  </tr>
  <tr>
    <td align="center" valign="top" width="110"><a href="https://github.com/TaoXieSZ"><img src="https://github.com/TaoXieSZ.png" width="50" style="border-radius:50%" /><br /><sub>TaoXieSZ</sub></a></td>
    <td align="center" valign="top" width="110"><a href="https://github.com/ssly"><img src="https://github.com/ssly.png" width="50" style="border-radius:50%" /><br /><sub>ssly</sub></a></td>
    <td align="center" valign="top" width="110"><a href="https://github.com/stickycandy"><img src="https://github.com/stickycandy.png" width="50" style="border-radius:50%" /><br /><sub>stickycandy</sub></a></td>
    <td align="center" valign="top" width="110"><a href="https://github.com/Rladmsrl"><img src="https://github.com/Rladmsrl.png" width="50" style="border-radius:50%" /><br /><sub>Rladmsrl</sub></a></td>
    <td align="center" valign="top" width="110"><a href="https://github.com/YOIMIYA66"><img src="https://github.com/YOIMIYA66.png" width="50" style="border-radius:50%" /><br /><sub>YOIMIYA66</sub></a></td>
    <td align="center" valign="top" width="110"><a href="https://github.com/Kevin7Qi"><img src="https://github.com/Kevin7Qi.png" width="50" style="border-radius:50%" /><br /><sub>Kevin7Qi</sub></a></td>
    <td align="center" valign="top" width="110"><a href="https://github.com/sefuzhou770801-hub"><img src="https://github.com/sefuzhou770801-hub.png" width="50" style="border-radius:50%" /><br /><sub>sefuzhou770801-hub</sub></a></td>
  </tr>
  <tr>
    <td align="center" valign="top" width="110"><a href="https://github.com/Tonic-Jin"><img src="https://github.com/Tonic-Jin.png" width="50" style="border-radius:50%" /><br /><sub>Tonic-Jin</sub></a></td>
    <td align="center" valign="top" width="110"><a href="https://github.com/seoki180"><img src="https://github.com/seoki180.png" width="50" style="border-radius:50%" /><br /><sub>seoki180</sub></a></td>
    <td align="center" valign="top" width="110"><a href="https://github.com/sophie-haynes"><img src="https://github.com/sophie-haynes.png" width="50" style="border-radius:50%" /><br /><sub>sophie-haynes</sub></a></td>
    <td align="center" valign="top" width="110"><a href="https://github.com/PeterShanxin"><img src="https://github.com/PeterShanxin.png" width="50" style="border-radius:50%" /><br /><sub>PeterShanxin</sub></a></td>
    <td align="center" valign="top" width="110"><a href="https://github.com/CHIANGANGSTER"><img src="https://github.com/CHIANGANGSTER.png" width="50" style="border-radius:50%" /><br /><sub>CHIANGANGSTER</sub></a></td>
    <td align="center" valign="top" width="110"><a href="https://github.com/JaeHyeon-KAIST"><img src="https://github.com/JaeHyeon-KAIST.png" width="50" style="border-radius:50%" /><br /><sub>JaeHyeon-KAIST</sub></a></td>
    <td align="center" valign="top" width="110"><a href="https://github.com/hhhzxyhhh"><img src="https://github.com/hhhzxyhhh.png" width="50" style="border-radius:50%" /><br /><sub>hhhzxyhhh</sub></a></td>
  </tr>
  <tr>
    <td align="center" valign="top" width="110"><a href="https://github.com/TVpoet"><img src="https://github.com/TVpoet.png" width="50" style="border-radius:50%" /><br /><sub>TVpoet</sub></a></td>
    <td align="center" valign="top" width="110"><a href="https://github.com/zeus6768"><img src="https://github.com/zeus6768.png" width="50" style="border-radius:50%" /><br /><sub>zeus6768</sub></a></td>
    <td align="center" valign="top" width="110"><a href="https://github.com/anhtrinh919"><img src="https://github.com/anhtrinh919.png" width="50" style="border-radius:50%" /><br /><sub>anhtrinh919</sub></a></td>
    <td align="center" valign="top" width="110"><a href="https://github.com/tomaioo"><img src="https://github.com/tomaioo.png" width="50" style="border-radius:50%" /><br /><sub>tomaioo</sub></a></td>
    <td align="center" valign="top" width="110"><a href="https://github.com/v-avuso"><img src="https://github.com/v-avuso.png" width="50" style="border-radius:50%" /><br /><sub>v-avuso</sub></a></td>
    <td align="center" valign="top" width="110"><a href="https://github.com/livlign"><img src="https://github.com/livlign.png" width="50" style="border-radius:50%" /><br /><sub>livlign</sub></a></td>
    <td align="center" valign="top" width="110"><a href="https://github.com/tongguang2"><img src="https://github.com/tongguang2.png" width="50" style="border-radius:50%" /><br /><sub>tongguang2</sub></a></td>
  </tr>
  <tr>
    <td align="center" valign="top" width="110"><a href="https://github.com/Ziy1-Tan"><img src="https://github.com/Ziy1-Tan.png" width="50" style="border-radius:50%" /><br /><sub>Ziy1-Tan</sub></a></td>
    <td align="center" valign="top" width="110"><a href="https://github.com/tatsuyanakanogaroinc"><img src="https://github.com/tatsuyanakanogaroinc.png" width="50" style="border-radius:50%" /><br /><sub>tatsuyanakanogaroinc</sub></a></td>
    <td align="center" valign="top" width="110"><a href="https://github.com/yeonhub"><img src="https://github.com/yeonhub.png" width="50" style="border-radius:50%" /><br /><sub>yeonhub</sub></a></td>
    <td align="center" valign="top" width="110"><a href="https://github.com/joshua-wu"><img src="https://github.com/joshua-wu.png" width="50" style="border-radius:50%" /><br /><sub>joshua-wu</sub></a></td>
    <td align="center" valign="top" width="110"><a href="https://github.com/nmsn"><img src="https://github.com/nmsn.png" width="50" style="border-radius:50%" /><br /><sub>nmsn</sub></a></td>
    <td align="center" valign="top" width="110"><a href="https://github.com/sunnysonx"><img src="https://github.com/sunnysonx.png" width="50" style="border-radius:50%" /><br /><sub>sunnysonx</sub></a></td>
    <td align="center" valign="top" width="110"><a href="https://github.com/YuChenYunn"><img src="https://github.com/YuChenYunn.png" width="50" style="border-radius:50%" /><br /><sub>YuChenYunn</sub></a></td>
  </tr>
  <tr>
    <td align="center" valign="top" width="110"><a href="https://github.com/jhseo-b"><img src="https://github.com/jhseo-b.png" width="50" style="border-radius:50%" /><br /><sub>jhseo-b</sub></a></td>
    <td align="center" valign="top" width="110"><a href="https://github.com/Hwasowl"><img src="https://github.com/Hwasowl.png" width="50" style="border-radius:50%" /><br /><sub>Hwasowl</sub></a></td>
    <td align="center" valign="top" width="110"><a href="https://github.com/XiangZheng2002"><img src="https://github.com/XiangZheng2002.png" width="50" style="border-radius:50%" /><br /><sub>XiangZheng2002</sub></a></td>
    <td align="center" valign="top" width="110"><a href="https://github.com/keiyo118"><img src="https://github.com/keiyo118.png" width="50" style="border-radius:50%" /><br /><sub>keiyo118</sub></a></td>
    <td align="center" valign="top" width="110"><a href="https://github.com/pan93412"><img src="https://github.com/pan93412.png" width="50" style="border-radius:50%" /><br /><sub>pan93412</sub></a></td>
    <td align="center" valign="top" width="110"><a href="https://github.com/taehwanis"><img src="https://github.com/taehwanis.png" width="50" style="border-radius:50%" /><br /><sub>taehwanis</sub></a></td>
    <td align="center" valign="top" width="110"><a href="https://github.com/linnin233"><img src="https://github.com/linnin233.png" width="50" style="border-radius:50%" /><br /><sub>linnin233</sub></a></td>
  </tr>
  <tr>
    <td align="center" valign="top" width="110"><a href="https://github.com/xiyouMc"><img src="https://github.com/xiyouMc.png" width="50" style="border-radius:50%" /><br /><sub>xiyouMc</sub></a></td>
    <td align="center" valign="top" width="110"><a href="https://github.com/Bynlk"><img src="https://github.com/Bynlk.png" width="50" style="border-radius:50%" /><br /><sub>Bynlk</sub></a></td>
    <td align="center" valign="top" width="110"><a href="https://github.com/zxypro1"><img src="https://github.com/zxypro1.png" width="50" style="border-radius:50%" /><br /><sub>zxypro1</sub></a></td>
    <td align="center" valign="top" width="110"><a href="https://github.com/NeroAyase"><img src="https://github.com/NeroAyase.png" width="50" style="border-radius:50%" /><br /><sub>NeroAyase</sub></a></td>
    <td align="center" valign="top" width="110"><a href="https://github.com/divergentD"><img src="https://github.com/divergentD.png" width="50" style="border-radius:50%" /><br /><sub>divergentD</sub></a></td>
    <td align="center" valign="top" width="110"><a href="https://github.com/Ne9roni"><img src="https://github.com/Ne9roni.png" width="50" style="border-radius:50%" /><br /><sub>Ne9roni</sub></a></td>
    <td align="center" valign="top" width="110"><a href="https://github.com/QingXB"><img src="https://github.com/QingXB.png" width="50" style="border-radius:50%" /><br /><sub>QingXB</sub></a></td>
  </tr>
  <tr>
    <td align="center" valign="top" width="110"><a href="https://github.com/29206394"><img src="https://github.com/29206394.png" width="50" style="border-radius:50%" /><br /><sub>钘ょ煡</sub></a></td>
  </tr>
</table>

## 许可证 (License)

This project is licensed under the GNU Affero General Public License v3.0 (AGPL-3.0). See the LICENSE file for details.
