# Anvil 技术设计

## 桌面产品方案（2026-10-30）

### 问题与目标

用户需要在一个 macOS / Windows 桌面工作台中完成提出 coding 任务、查看代码、审阅差异、执行测试和 Git 交付。现有命令行原型验证了执行循环，但没有桌面文件编辑、Git 视图和交互终端。产品只面向 coding，不提供独立 Web 产品、npm CLI 产品、通用办公连接器或动态插件平台。

### 已确定的方案

- Electron + React + TypeScript；界面使用本地打包资源。
- Monaco Editor 负责文件编辑和只读 Diff；xterm.js + node-pty 负责交互终端。
- Harness 放在独立进程，通过类型化 IPC 连接界面；优先验证 OpenCode 2.0 执行内核复用，具体接入门槛见下文。
- Git 使用本机 Git CLI，复用用户已有远端凭据。首次使用检测 Git，缺失时给出指引。
- 后续用 SQLite 保存会话与任务事件；不为第一阶段提前建立空数据库、模型设置或假会话。
- 主进程只负责桌面生命周期和受限操作入口；renderer 开启 context isolation、禁用 Node 集成。终端命令拥有当前用户权限，进程分离不等于沙箱。

### 第一阶段范围

本阶段交付可操作真实仓库的桌面基础闭环：原生目录选择、仓库状态和分支、分层文件浏览、文本文件编辑与保存、工作区 / 暂存区 Diff、交互终端。保留命令行原型作为内部开发入口，不将其作为新产品分发形式。

Git 状态以 porcelain 输出为准。工作区 Diff 比较 index 与文件；暂存区 Diff 比较 HEAD 与 index。未跟踪文件、新增、删除、重命名分别处理；二进制、符号链接、子模块和过大文件明确显示限制。支持尚无首个提交的仓库及含空格、Unicode 的路径。

文件保存先验证读取时的版本，文件被外部修改时拒绝覆盖；切换文件、仓库或关闭窗口时保护未保存编辑。路径必须留在已打开的仓库内，不读取或覆盖符号链接目标。状态刷新保留未保存缓冲区，不把全部仓库差异归因给 agent。

终端绑定当前仓库，切换仓库或退出应用时终止旧 PTY；创建、输入、尺寸和销毁通过受限 IPC。界面刷新清理遗留终端。Git 与文件操作异步执行，Git 输出与文本读取设置大小上限。

### 界面设计

以对话为主的工作台：左侧项目与本地对话草稿，中央对话及输入区始终保留，文件 / Git Changes / 编辑器 / Diff 放在按需打开的右侧审阅面板。终端默认收起且首次打开才启动，收起时保持进程。顶部展示当前项目、分支和审阅入口。

当前尚未接入模型，允许准备并保存本地草稿；发送按钮明确禁用，不制造回复、执行日志或成功状态。草稿与仓库绑定，切换审阅面板不影响输入。右侧关闭只收起视图，保留未保存文件缓冲区；切换文件和退出时仍执行未保存保护。窄窗口保留对话与输入空间，Diff 可使用行内模式。

颜色：工作区 #171b22、侧栏 #1c222c、面板 #242c38、分隔线 #343e4d、正文 #dce4ef、强调 #87b7f5。界面使用系统 UI 字体，代码与终端使用系统等宽字体。用分隔线表达区域，不使用装饰性卡片、渐变或动画。保留清晰键盘焦点、可调整侧栏和终端、空状态和可恢复错误。

### 优先级调整

用户确认核心投入在 harness。桌面只提供执行观察、代码审阅和人工介入所需的基础能力；Git Graph、复杂历史及完整 Git 客户端不阻塞 harness 开发。布局可参考 VS Code 的 Changes / Diff，后续历史图参考 GitKraken、Fork 的信息组织，但不因此扩大当前实现范围。

### Harness 复用策略

优先验证 OpenCode **2.0.0** 作为执行底座，保留 Anvil 自己的 Electron / React 对话 UI。官方 `@opencode/sdk` 提供进程内 host，可以复用会话、模型适配、工具、权限和事件接口；将 host 放进独立执行进程，通过 Anvil IPC 连接界面，不要求用户安装 npm CLI。先验证运行时和打包依赖、会话恢复、取消和权限行为，再替换现有原型；版本与上游修改明确记录。

不同时引入两套 agent loop。DeepSeek 的 Cordis 插件组合不整体迁入，针对上下文派生、工具并发边界、取消和日志等具体机制择优借鉴。采用 OpenCode 自带模型适配时，不重复叠加 pi-ai。自研投入集中在可测量的 coding 行为、上下文与反馈策略，而非重写已有执行基础设施。

依据：[OpenCode 2.0 SDK](https://github.com/anomalyco/opencode/blob/v2.0.0/packages/sdk/README.md)、[DeepSeek agent loop](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.1-rc.5/packages/core/agent-loop/README.md)。当前是集成方向，尚未将 SDK 接入产品。

2026-10-30 隔离验证：npm 存在 `@opencode/sdk@2.0.0`，对应上游 tag 的提交为 `63f7ceecbed2d7d9a627518d935dd963b9d4ac9f`。在临时目录以 `--ignore-scripts` 安装后，Node 22.22.0 直接导入报 `ERR_MODULE_NOT_FOUND`（SDK 内部无扩展名引用）；加入 tsx 后遇到 server 包的目录导入错误。一次 Node ESM bundle 尝试又暴露 `ffi-rs` 原生模块打包要求。以上是该 npm 产物在本次 Node 路径下的结果，不代表其 Bun 或官方桌面运行时不可用。未调用模型、未读取用户凭据、未添加到 Anvil 产品依赖。

接入选择：先验证上游支持的构建和运行时组合；若 SDK 的 Electron 独立进程封装成本过高，再评估随应用捆绑同版本官方执行程序。两条路径都需通过 macOS / Windows 打包后启动、流式事件、批准/拒绝工具、取消任务、会话恢复测试，再决定正式采用。SDK 的数据库默认在内存，正式接入必须明确持久化路径。保持 MIT 许可证及第三方声明，记录补丁与版本，避免长期维护大范围 fork。

### 后续阶段

2. 先通过上述执行内核接入验证，再接入真实模型：会话、事件、权限、取消、恢复；验证第二个供应商和长任务上下文。现有 harness 保留作行为与评测原型，不并行运行两套生产循环。
3. 完成交付闭环：暂存（文件和文本块）、提交、分支、远端、冲突和历史。Git 写操作集中排队；默认不批量暂存用户已有修改，不用 reset 清理 agent 修改。并发写任务、任务变更归因、LSP、复杂分支图另行设计。

### 验收与风险

1. 测试仓库覆盖干净状态、脏 index、未跟踪、新增、删除、重命名、未出生分支、Unicode 路径、越界路径、二进制文件和外部修改冲突。
2. 类型检查、构建和已有 harness 测试通过；Electron 集成测试验证打开仓库、保存、Diff、真实 PTY 输入输出和未保存保护。
3. 生成当前平台安装包，验证打包后 Monaco workers、preload、node-pty 原生模块可运行。macOS 和 Windows 都需要各自的构建和运行验证；跨平台配置不视为 Windows 已验证。
4. 本地开发和未签名包可验证功能；正式分发的 macOS 公证、Windows 签名与自动更新渠道在发布阶段接入。包内不包含密钥、OAuth 调试数据或测试仓库。

### 第一阶段验证记录

2026-10-30：类型检查和生产构建通过；原有 16 项测试与新增 7 项仓库服务测试通过。Electron 集成测试在源码构建和 macOS ARM64 打包应用上均通过，覆盖打开仓库、实际键盘编辑/保存、外部修改冲突、未保存保护、暂存区/工作区 Diff、真实 PTY 以及重新打开同一仓库后的终端连续性。运行时依赖审计为零漏洞。

本地已生成未签名 macOS ARM64 DMG。Windows 与其他架构尚未在本地运行验证；新增 macOS / Windows CI 执行类型检查、仓库测试、桌面集成测试和打包后测试。模型接入、会话持久化与 harness 独立进程仍属于下一阶段；当前主进程只管理仓库操作和 PTY。

同日对话布局调整：本地类型检查、23 项测试、源码与 macOS ARM64 打包应用的 Electron 集成测试通过；增加草稿创建/切换/重载、对话与代码并存、关闭审阅面板后保留未保存编辑、终端延迟启动等验证。工作流补充安装 ripgrep 后，macOS CI 的测试、构建和打包后测试全部通过。

Windows PTY 排查更新（2026-10-30）：此前 CI 的真实 PTY 写文件用例失败，见 [CI 41040758955](https://github.com/bazingaedward/anvil/actions/runs/41040758955)。在本地 Windows x64 复现后确认，原测试命令 `Set-Content -NoNewline terminal-proof.txt ANVIL_PTY_OK` 会把文件名与内容绑定反，实际创建 `ANVIL_PTY_OK`、内容为 `terminal-proof.txt`；无 profile 的 Windows PowerShell 同样复现。改用显式 `-LiteralPath`、`-Value` 后通过，未改动 PTY 产品实现。另将测试的 Windows 提示符匹配从固定 `PS ` 改为行末 `>`，兼容本机 profile 的自定义提示符。

本轮 Windows 验证：标准 `npm run test:desktop` 的 7 项测试、类型检查、生产构建、源码 Electron 集成测试及打包后同一集成测试均通过，覆盖真实键盘输入、PTY 文件内容、重开同一仓库后的终端连续性、编辑保存、冲突保护、两种 Diff 和草稿恢复。当前机器缺少 Visual Studio C++ 构建工具，默认 `npm run package:dir` 在 node-pty 源码重建阶段失败。本轮本地包使用已下载的 Electron 45.1.0 和 node-pty 1.1.0 自带预编译模块，通过 `npm exec -- electron-builder --dir --config.npmRebuild=false --config.electronDist=node_modules/electron/dist` 生成 `release/win-unpacked/Anvil.exe`，再运行 `npm run test:packaged` 通过。未验证 NSIS 安装流程、签名、其他 Windows 架构或修改后的远端 CI；仓库默认打包配置保持原样。

## 命令行原型设计（历史与现有实现）

状态：首版最小闭环已实现并通过本地测试；真实模型执行尚未验证，ChatGPT 订阅授权实验暂缓。

## 问题定义

编程 agent 的任务表现不仅取决于模型本身，也取决于仓库上下文的组织方式、可用工具、执行反馈和错误恢复机制。若这些能力与单一模型深度耦合，更换模型就容易要求重写执行逻辑，也难以公平衡量模型与 harness 各自带来的收益。

Anvil 要构建一个专注 coding 的 harness，让模型可以替换，让执行流程可以验证，并通过真实任务评测持续改进。目标是在真实编程任务中超过 Claude，以 Claude Code 作为主要产品对标。该目标需要评测证据支持，不能作为初始版本已实现的结论。

## 解决方案

首版采用单 agent、单任务的执行循环，先验证最小闭环。

| 模块       | 职责                                                                             |
| ---------- | -------------------------------------------------------------------------------- |
| 模型适配层 | 将内部消息与工具定义转换为提供商协议，将响应转换为统一的文本、工具请求和结束状态 |
| 上下文管理 | 记录任务、必要的仓库内容、工具结果和执行历史；控制上下文体积                     |
| 代码工具   | 搜索、读取文件和应用修改；限制修改范围为授权工作目录                             |
| 命令执行   | 运行编程所需的检查与命令，记录退出码、输出和超时状态                             |
| 执行循环   | 调用模型、处理工具请求、反馈执行结果，并执行终止与重试限制                       |
| 结果记录   | 汇总修改、验证结果、耗时、用量及未完成事项                                       |

核心流程：接收任务 → 获取上下文 → 调用模型 → 执行工具 → 反馈结果 → 验证修改 → 完成或有界重试。

模型适配必须明确报告不支持的能力。首版先实现一个适配器，随后用第二个提供商验证边界是否合理，不为尚未出现的需求设计通用插件系统。

## 首版范围

- 面向已有本地代码仓库的一次编程任务。
- 支持搜索、读取、修改代码及执行相关测试。
- 配置明确的调用次数、重试次数和命令超时上限。
- 保留已有用户修改；执行中断或验证失败时清楚报告状态。
- 使用凭据注入方式接入模型，仓库、日志和任务记录中不保存密钥。
- 默认不自动提交、推送、部署或执行破坏性 Git 操作。

首版不包含通用办公、多 agent 编排、桌面 UI、账号计费或云端任务调度。

## 关键取舍与风险

- **先验证执行闭环**：优先处理工具反馈与验证质量；复杂 UI 和编排会增加早期调试成本。
- **保留提供商差异**：统一核心协议，但不假设所有模型都支持相同的工具调用和上下文能力。
- **限制自动重试**：避免错误循环持续消耗费用或重复破坏代码。
- **区分执行边界与安全沙箱**：工作目录限制无法隔离任意 shell 命令；首版不能宣称具备安全沙箱。具体命令权限与审批机制须在实现前明确。
- **防止误判成功**：工具运行成功或代码发生修改不等于任务完成，结果必须对应任务验收条件。

## 验证与验收

1. 在测试仓库中完成一个小型 bug 修复，目标测试通过，修改范围符合任务要求。
2. 模拟命令失败、工具错误和模型调用中断，确认状态可追踪，且达到限制后停止。
3. 使用第二个模型提供商执行相同类型任务，核心执行循环无需按提供商重写。
4. 检查最终报告能对应实际 diff、执行命令和验证结果，未验证事项明确列出。

后续与 Claude Code 比较时，固定任务集、起始代码、运行环境、权限和预算，记录双方版本、模型与配置。记录任务成功率、耗时、费用及人工干预次数，并重复运行以观察波动；可行时增加相同模型的对照，区分 harness 与模型本身的影响。

## 首版实现决策

- 入口：Node.js 22 命令行，沿用当前 ESM JavaScript，不引入前端、云服务或新构建工具。搜索使用 ripgrep。
- 模型：先接 OpenAI Responses API Key。用户显式指定模型；密钥通过 keygrant 注入。保留普通消息、工具调用和工具结果的内部协议，提供商状态由适配器保存。
- 工具：列出文件、搜索文本、读文件、精确替换、新建文件与运行命令。文件工具拒绝越界与符号链接；精确替换前必须读取文件，并确认读取后内容没有变化。
- 权限：读操作直接执行；每次修改和模型提出的命令由终端交互确认，非交互环境默认拒绝。用户通过 `--check` 指定的验收命令视为已授权，可重复执行。
- 验证：模型给出最终回答后，执行用户指定的验收命令；失败结果回传给模型继续修复。没有验收命令时返回 `unverified`，不能宣称已验证成功。
- 上限：限制模型轮数、每轮工具调用数、上下文字符数、文件大小、命令输出和执行时长。错误交给模型修正时也受同一轮数上限约束，不自动重试 API 失败。
- 凭据：子进程仅继承基本运行环境，不继承模型密钥；API 错误不打印原始响应。首版不持久化对话或工具输出。
- 边界：这是本地执行器，不是沙箱。批准的命令可以访问当前用户可访问的系统资源；文件路径检查无法约束 shell 命令，也不能隔离并行写入的全部竞态。

## 本轮验收

在临时目录中创建一个带失败测试的小项目，用脚本化模型返回驱动真实文件工具与命令执行，验证失败反馈后能够修复并通过测试。同时测试批准拒绝、路径越界、符号链接、读取后文件变化、命令超时、轮数耗尽和 API 历史回传。

脚本化模型只证明执行流程正确，不证明真实模型的编程能力。第二个真实提供商、真实模型端到端测试与 Claude 对照评测仍待完成。

2026-10-30 验证结果：`npm test` 共 16 项通过（包含此前的 7 项 OAuth 协议测试）；CLI 帮助入口与差异检查通过。失败测试反馈、真实文件修改、验收测试通过的完整流程已在临时项目中验证。本轮未调用真实模型服务。

Responses 工具调用协议参考：[官方说明](https://developers.openai.com/api/docs/guides/function-calling)。

### Windows 执行内核验证（2026-10-31）

新增独立实验 `experiments/opencode-runtime`：固定 OpenCode SDK 2.0.0 与 Bun 1.4.2，已通过 Windows x64 独立 EXE 的健康检查、会话创建、关闭和 SQLite 跨进程恢复；Electron 45.1.0 的 Node 模式父进程启动该 EXE 同样通过。源码、锁文件、复现命令和限制见实验 README。当前结论支持继续验证 Bun 独立执行进程路线，尚不代表真实模型、工具权限、任务取消、流式事件、桌面 IPC 或安装包接入已完成。产品依赖和打包配置尚未更改。

CI 补充：提交 `5bb5f41` 的 [运行 41106437444](https://github.com/bazingaedward/anvil/actions/runs/41106437444) 中 macOS 通过，Windows 仍在 PTY 文件断言超时。本机修正参数后通过的结果不能推广为 CI 已修复；CI 环境中的剩余原因仍待定位。

### 桌面真实模型接入（2026-10-31，后续验证）

以下为当时实现的历史记录。当前会话存储、目录切换与验收语义以本文后续记录、[运行说明](../runtime/opencode/README.md)和 [harness 架构分析](harness.md)为准。

已将上述实验推进到产品：`runtime/opencode` 固定 SDK 2.0.0 / Bun 1.4.2，编译 Windows x64 独立进程；Windows 安装目录包含该 EXE。`desktop/main/agent.ts` 持有 Anvil 自己的任务 ID、对话关联、状态、持久化和权限请求；渲染层只接触自有 DTO，SDK 类型与事件仅在执行进程适配。任务完成表示模型执行结束，暂不代表验收测试通过。

已接通发送、流式文本、逐次工具授权、取消、历史恢复及跨进程继续同一会话。每个仓库同时运行一项任务；切换仓库或关闭应用会停止任务，异常退出后的旧 running 状态恢复为 cancelled。取消先调用 SDK interrupt，五秒未退出则结束执行进程。密钥经 keygrant 注入启动进程，主进程与执行进程在启动下游进程前移除凭据环境变量；任务数据不包含凭据，原始 SDK stderr 不落盘或传给页面。SDK 状态隔离，项目 OpenCode 配置禁用。执行进程不是操作系统沙箱。

真实供应商验证：BytePlus Ark Responses + `deepseek-v4-1-flash-261017`。纯模型回复、授权后读取临时 proof.txt、跨轮记住上下文均通过；扫描本轮生成的 SDK/任务数据未发现 API key 明文。实际 Electron 桌面测试进一步验证了 pending 权限取消、重启历史恢复；打包后的 `release/win-unpacked/Anvil.exe` 同一测试也通过。

本轮检查：typecheck、10 项桌面单测、开发版常规 E2E、真实模型 E2E、打包版两项 E2E 全部通过。Windows 本机构建仍使用已验证的 node-pty 预编译文件（electron-builder npmRebuild=false）及本地 Electron；这不代表原有 Windows CI PTY 超时已修复。CI 已增加 Windows runtime 的安装与构建步骤，尚未推送触发远端验证。

限制：当前供应商/模型固定；macOS agent runtime 未打包；没有独立验收检查、成本预算或执行沙箱。原 CLI 继续保留为内部实验，桌面只走 OpenCode 内核。复现命令见 `runtime/opencode/README.md`；本轮未提交或推送。

### 会话与工作目录解耦、界面收敛（2026-10-31）

根据产品调整，会话不再按仓库分组存储或在切换目录时重建。任务索引改为用户数据目录下的全局 conversations；旧按仓库保存的历史在选择对应目录时导入，并保留原 SDK 数据库路径。草稿迁移到统一会话列表。每轮任务接收所有已添加工作目录的绝对路径；同一会话保留最初执行目录与 SDK session，切换浏览目录不中断任务。原生目录选择器支持多选，普通目录不依赖 Git，文件编辑边界严格保留所选目录，不再自动扩展到 Git 根目录。Git 分支和 Diff 仅在所选目录本身为仓库根目录时启用。

界面采用中性深灰、弱边框、较紧凑的顶栏和侧栏；删除重复标识与说明文案，对话和输入区统一阅读宽度，工具授权区分主次操作，增加 Ctrl/Command+Enter 发送。工作目录入口独立放在侧栏底部。

验证：typecheck、11 项桌面单测、构建通过；真实 DeepSeek 任务在同一会话中读取一个 Git 仓库和另一个普通目录的文件，并保留上一轮上下文，通过。目录选择提供任务上下文与文件浏览范围，不等同于 OS 沙箱，也不自动替代工具执行授权。本轮不运行浏览器视觉验收，视觉效果由用户在应用中查看。


### 本地对话管理与 SQLite（2026-11-01）

主进程通过内置 `node:sqlite` 管理 `userData/tasks/conversations.sqlite`，无需服务端或额外原生模块。conversations 保存标题、草稿、验收配置、归档状态和时间；tasks 按顺序保存每轮用户消息、助手回复、验收记录及私有 SDK 会话关联；metadata 保存迁移标记和当前选择。SDK 的运行数据库独立保留，渲染进程不接触其 sessionID 或路径。

支持新建、重命名、归档/恢复、删除、按标题及消息内容搜索，未选择目录时也能浏览历史和编辑草稿。归档中的对话只读，恢复后继续原 SDK 会话。删除采用原生确认框，若有运行中的模型或验收命令，先取消并等待退出，再事务删除对话及任务。已删除 ID 留下墓碑，阻止旧记录重新导入或迟到事件恢复历史。工作目录和项目文件不随对话删除。

迁移采用 SQLite 事务：读取旧全局任务 JSON；选择目录时导入旧目录级历史；首次加载界面时导入 localStorage 草稿。原始文件保留，一次性标记防止重复覆盖，格式损坏时回滚并显示错误。旧 JSON、localStorage 备份及 SDK 数据库不在删除操作中物理擦除，当前删除不等同于安全擦除。迁移后不要再用旧版本写同一用户目录，旧格式后续修改不会再次导入。

验证覆盖 SQLite 重启恢复、迁移回滚与幂等性、删除墓碑、私有字段隔离、SDK 会话续接、运行中删除及取消验收子进程。前端验证使用类型检查、纯函数测试和构建，不自动运行浏览器视觉验收。

### 侧栏对话操作（2026-11-01）

对话管理参考用户提供的 Claude 侧栏截图。每条对话右侧提供「…」菜单，在悬停、键盘聚焦、选中或菜单打开时显示；触屏保持可见。菜单提供重命名、归档/恢复和删除，不再放在主内容区顶部。操作目标始终是所在行的对话，而不是当前选中的对话。管理其他对话不切换正在阅读的会话；删除当前对话时才选择剩余会话，全部删除后创建空会话。

重命名在侧栏行内完成，支持 Enter 保存、Escape 取消、显式保存/取消按钮及失败提示。运行中的对话禁止归档；删除沿用主进程原生确认与取消执行流程。菜单通过 portal 渲染到文档根节点，以固定定位避开列表滚动容器裁切，并约束在窗口内；点击外部、滚动、窗口缩放时关闭。菜单支持方向键、Home/End、Escape 和 Tab。

验证：类型检查、7 项对话相关测试及构建通过；已生成并打开 `release/sidebar-actions-preview/win-unpacked/Anvil.exe` 供用户验收，未运行自动浏览器视觉测试。后续每轮界面改动完成并通过检查后，直接打开对应新版供用户验收；用户说「提交」表示 commit + push。

### 后续研究方向（2026-11-01）

用户将优先级转向理解 agent loop 和 harness，而非继续补齐界面功能。已整理 [harness 架构分析](harness.md)，区分源码确认的机制、产品公开行为和待验证建议。执行观测、固定任务评测、按失败类型优化是建议的后续方向，尚未作为新功能实现，也未据此替换 OpenCode 内核。


### 对话级目录授权（2026-11-03）

添加本地目录后通过原生对话框确认该会话的读取和修改授权，保存到 SQLite v2 的 folder_grants 表。旧版本的全局目录选择不会自动授予权限。输入区显示已授权目录及撤销按钮；不同对话的授权独立，重启后保留。发送任务使用该对话的授权目录，不再把全局浏览目录全部传给 agent。若原 SDK 会话的执行目录已移除，需要重新添加该目录后才能续接。

SDK 仍以 ask 规则运行。主进程在每次权限请求时检查已授权目录，仅为明确的 read/edit 文件路径自动回复 once。检查目录边界、实际目录路径及符号链接；通配符、未知动作、命令和范围外资源保留人工审批。撤销授权先取消本对话活动任务并等待结束。此机制是工具审批策略，不是 OS 沙箱，不能约束获准 shell 命令的全部副作用，也不能消除路径检查与执行之间的文件系统竞态。

验收命令移入默认折叠的 Advanced task settings，并说明其用途是执行测试及失败修复，与文件夹授权无关。默认普通对话不需要填写验收命令。


### 2026-11-03 — Conversation permission modes and compact composer

Three modes are persisted per conversation (SQLite schema v3), defaulting to Full access. Ask automatically approves explicit reads inside attached folders, but confirms edits and commands. Auto uses conservative deterministic rules to also approve explicit in-scope edits; commands, patterns, symlink escapes, outside access and unknown actions still ask. This is not a model-based risk classifier or an OS sandbox. Full access approves all SDK permission requests; manually switching to this mode requires native confirmation and can reach outside attached folders with the current OS account's permissions. Mode changes are rejected during a running task. Generic conversation patches cannot elevate permissions.

The composer has a plus menu, collapsed folder list and mode selector. Folder removal stops that conversation's running task. The advanced acceptance form was removed; ordinary composer sends no longer submit saved acceptance commands. Existing historical check results and the internal acceptance API remain available. Testing should be requested naturally in the task, and follows the same tool permission policy.


### 2026-11-03 — Resume conversations after changing folders

The active authorized folder now sets each task's working directory. When it differs from an existing SDK session location, the adapter calls `sessions.move` before prompting, preserving the session ID and its message history. Removing the original folder no longer blocks sending. The main process still validates the selected directory against current conversation grants; moving does not grant access to the old folder.


### 2026-11-03 — Local conversation groups

SQLite schema v4 adds conversation groups (stable UUID, name, collapsed state) and conversation organization (one optional group and pin state per conversation). Groups organize chats only: they do not bind repositories or grant folder access. Deleting a group uses `ON DELETE SET NULL`, preserving its conversations, tasks, drafts, pins and folder permissions. Conversation deletion cascades its organization record but retains the group. Group membership is validated before an atomic metadata update. Nested legacy draft imports use savepoints to retain all-or-nothing migration semantics.

The sidebar supports all/pinned/archived views, activity sorting, new groups, collapse, rename and confirmed group deletion. Conversation menus include pin/unpin, rename, move to group/ungrouped, archive and delete. Pinned conversations appear once at the top while keeping their group membership. Search reveals matching conversations inside collapsed groups without changing saved collapse state. All data stays local; no cloud service or project concept is introduced.


The conversation's Move to group action now opens a separate flyout beside the parent menu on hover or click. It lists existing groups, offers Ungrouped when applicable, and ends with New group. Creating a group from this flyout moves the targeted conversation in the same SQLite transaction. Keyboard right/left arrows enter/leave the flyout; outside click and Escape dismiss it. Flyouts clamp to the viewport and flip left when the right edge has insufficient space.
