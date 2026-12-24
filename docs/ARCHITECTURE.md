# 开发文档与目录结构 — 元点 (Elements Click)

> 面向开发者与 AI Coding Agent 的架构总览、文件职责地图、生命周期说明与构建测试指引。

---

## 1. 系统架构

**元点 (Elements Click)** 采用纯原生 Chrome Manifest V3 零依赖架构，所有模块通过共享命名空间 `globalThis.__PAGEAI__` 在 `ISOLATED` World 内协作，通过一次性随机令牌与 `MAIN` World 只读探针安全通信，无构建工具、无打包器、无后端服务。

```mermaid
flowchart LR
  User["点击图标 / Alt+Shift+E"] --> SW["background/service-worker.js\n(MV3 Service Worker)"]
  SW -- "executeScript(ISOLATED)" --> ISO["content/*.js\n(i18n / storage / locator /\nprompt-builder / ui-styles / app)"]
  SW -- "executeScript(MAIN) + random token" --> MAIN["content/framework-probe.js\n(只读 React/Vue/Svelte/Angular 探针)"]
  ISO -- "MouseEvent __pa_p_<token>" --> MAIN
  MAIN -- "CustomEvent __pa_r_<token>" --> ISO
  ISO --> UI["Closed Shadow DOM\n(右侧抽屉 / 图钉 / 设置 / Prompt 编辑器)"]
  ISO -- "PAGEAI_SESSION / PAGEAI_DOWNLOAD / PAGEAI_STATE" --> SW
  SW --> SESS["chrome.storage.session\n(默认每标签内存批注，关页即清)"]
  ISO --> LOCAL["chrome.storage.local\n(固定 Prompt / 偏好 / 可选按天批注)"]
  SW --> DL["chrome.downloads.download\n(自定义子目录 / 系统另存为)"]
```

---

## 2. 完整目录结构与模块职责

### 2.1 运行时白名单（Chrome 商店 ZIP 仅包含此 14 个文件）

| 路径 | 运行环境 | 核心职责与关键导出 |
| :--- | :--- | :--- |
| `manifest.json` | 扩展清单 | MV3 清单、`_locales` 绑定、4 项最小权限（`activeTab`, `downloads`, `scripting`, `storage`）、快捷键 `toggle-elements-click`。 |
| `_locales/zh_CN/messages.json` | 商店 / Chrome UI | 中文扩展名（`元点 Elements Click...`）、短名（`元点`）、简介与指令描述。 |
| `_locales/en/messages.json` | 商店 / Chrome UI | 英文扩展名（`Elements Click...`）、短名（`ElemClick`）、简介与指令描述。 |
| `background/service-worker.js` | Service Worker | 按需注入与幂等开关、一次性 `crypto.randomUUID()` 探针绑定、`chrome.tabs.onRemoved` 会话自动清理、`PAGEAI_SESSION` / `PAGEAI_DOWNLOAD` / `PAGEAI_STATE` 消息路由、Badge 同步。 |
| `content/i18n.js` | ISOLATED + SW | `zh`/`en` 1:1 双语字典（`DICT`、`SEMANTIC_NAMES`、`getStrings`、`getSemanticLabel`）。 |
| `content/storage.js` | ISOLATED + SW | 无锁存储引擎（`loadState`, `saveNotes`, `saveSettings`, `clearAllTraces`, `exportDownload`）、URL 脱敏（`sanitizeUrl`, `sanitizeHash`, `maskLocalUserPath`）、过期裁剪（`pruneExpiredNotes`）、导出路径清洗（`sanitizeExportSubdir`, `buildExportFilename`）、白名单备份导入（`mergeImportedBackup`）。 |
| `content/locator.js` | ISOLATED | 原型绑定防 DOM Clobbering 访问器、元素解析与面包屑链（`resolveTarget`, `buildTargetChain`）、唯一选择器与 BEM/Tailwind 过滤（`computeUniqueSelector`, `isStableClass`）、地标校验重定位（`findElementByNote`）、隐私过滤正文与 HTML 摘要提取（`extractVisibleText`, `extractCleanHtmlSnippet`, `extractPageContent`, `capturePageContext`）。 |
| `content/framework-probe.js` | MAIN World | 只读探测 React 18/19、Vue 3、Svelte、Angular 组件链与开发态 `调用方 → 叶子` 相对源码路径；过滤混淆 1–2 字符名与无映射 Vite HTTP 行号；经 `Symbol.for('pageai.bindProbe.v2')` 绑定一次性随机令牌事件。 |
| `content/prompt-builder.js` | ISOLATED | 4 套内置双语固定 Prompt 管理（`BUILTIN_PROMPTS`, `getAllPrompts`, `getActivePrompt`）与防注入 Markdown 构建（`buildExportMarkdown`, `formatAnnotationsMarkdown`）。 |
| `content/ui-styles.js` | ISOLATED | Shadow DOM 隔离样式表（`UI_CSS`），覆盖 `1920×1080` 至 `1280×720@150%` 响应式宽度与矮视口断点。 |
| `content/app.js` | ISOLATED | 主控制器：Shadow DOM 挂载与 `<dialog>.showModal()` 顶层适配、元素拾取与编号图钉、单委托 + 60 条分页列表、`promptDraft` 编辑器状态机、`⚙` 留痕与导出目录设置面板、导入导出与彻底卸载（`unmount`）。 |
| `icons/icon-16.png` | 扩展图标 | `16×16` RGBA 工具栏小图标。 |
| `icons/icon-48.png` | 扩展图标 | `48×48` RGBA 扩展管理页图标。 |
| `icons/icon-128.png` | 商店图标 | `128×128` RGBA 商店主图标（`96×96` 主体 + `16px` 透明边距）。 |

### 2.2 仓库文档、素材与测试（打包扩展 ZIP 时排除）

| 路径 | 用途 |
| :--- | :--- |
| `AGENTS.md` | Agent 专属精简入口与四步渐进披露路由。 |
| `README.md` / `README.en.md` | GitHub 中英双语开源主页介绍（4 图预览、实测数据、安装与打包）。 |
| `docs/REQUIREMENTS.md` | 产品需求说明与非目标边界。 |
| `docs/ARCHITECTURE.md` | 本文档（系统架构、目录职责与开发流程）。 |
| `docs/RULES.md` | 工程硬性规范与安全/隐私红线。 |
| `docs/DATA-CONTRACTS.md` | 存储键、对象 Schema、消息协议与导出格式契约。 |
| `docs/CONSUMER-CONTRACT.md` | 面向后续依赖项目的稳定消费面、跨目录只读隔离与反哺门禁。 |
| `docs/VERIFICATION.md` | 权威验证与 14 文件打包命令（`EX-1`~`EX-5`）、副作用、测试分层与 EV 回执模板。 |
| `docs/WORKFLOWS.md` | `self-dev-sop`、`self-fulltest-sop`、任务自检与跨会话交接规范。 |
| `docs/RELEASE-PLAN.md` | 版本发布计划、阶段验收证据与上线检查表。 |
| `docs/GUIDE.md` | 面向终端用户的图文使用教程与 AI 实战工作流。 |
| `CHROMEWEBSTORE.md` | Chrome Web Store 中英双语 Listing、权限声明、Privacy Practices 与 6 步发布指南。 |
| `PRIVACY.md` / `SECURITY.md` | 隐私政策（含 CWS Limited Use）与安全披露策略。 |
| `CONTRIBUTING.md` / `CHANGELOG.md` / `LICENSE` | 贡献指南、变更日志与 MIT 协议。 |
| `store-assets/screenshot-*.png` | 4 张 `1280×800` 24-bit RGB 无透明通道商店与 README 实拍截图。 |
| `tests/elements-click.test.js` | 18 项 Node 内置测试框架单元测试（零外部依赖）。 |
| `tests/context-lint.mjs` | 零依赖只读静态检查（Markdown 相对链接、公开文件无本机路径/密钥泄露、14 文件白名单一致性）。 |
| `tests/browser.mjs` / `tests/fixture.html` / `tests/pricing.html` | 基于真实 Chrome CDP 的端到端回归测试套件。 |
| `.context-local/`（已 `.gitignore`） | 本机唯一活跃任务账本（`current-task.md`）、历史交接与验证回执归档（严禁提交 Git）。 |
| `tmp/test-runs/`（已 `.gitignore`） | 本地测试隔离运行根、审查报告、120 次盲测原始数据与候选发布 ZIP 包。 |

---

## 3. 关键运行生命周期

1. **按需启动**：用户点击图标或按 `Alt+Shift+E` → `service-worker.js` 先做受限 URL 与 `file://` 权限检查 → 按顺序注入 6 个 `ISOLATED` 脚本。
2. **安全探针绑定**：`app.js` 挂载 Closed Shadow DOM，生成随机 `probeToken` 并作为 `executeScript` 返回值传给 `service-worker.js` → SW 注入 `content/framework-probe.js` 到 `MAIN` World，并紧接着通过 `func(token)` 调用一次性 `Symbol.for('pageai.bindProbe.v2')` 绑定私有事件名，随后立即删除全局绑定函数。
3. **动态弹窗防惰性**：`MutationObserver` 监听 `<dialog>` 的 `open` 属性与增删；出现 `dialog:modal` 时将 `hostEl` 临时迁入顶层 `<dialog>` 并调用 `showPopover()`，关闭后迁回 `document.documentElement`。
4. **彻底卸载**：再次点击图标、`Alt+Shift+E`、点 `×` 或无编辑态按 `Esc` → `unmount()` 派发 `__pa_d_<token>` 销毁 `MAIN` 探针、`controller.abort()` 移除全部监听、断开 `MutationObserver` 与 `chrome.storage.onChanged`、清理所有定时器与内存引用、移除 `hostEl` 并清空 Badge。
5. **会话无痕销毁**：默认 `retention === 'session'` 下批注仅存于 `chrome.storage.session`（`ec_session_<tabId>`）；标签关闭触发 `chrome.tabs.onRemoved` 立即删除，浏览器关闭自动销毁内存。

---

## 4. 本地开发与验证入口

- 修改 `background/` 或 `content/` 后，在 `chrome://extensions/` 点击「元点」卡片的重新加载图标，并刷新测试页面即可生效，无需任何构建编译步骤。
- 全量验证与 14 文件打包的唯一权威命令（`EX-1`~`EX-5`）、副作用边界、风险分级升级矩阵与 EV 回执模板请统一查阅 **[`docs/VERIFICATION.md`](./VERIFICATION.md)**；开发与全量验收流程见 **[`docs/WORKFLOWS.md`](./WORKFLOWS.md)**。
