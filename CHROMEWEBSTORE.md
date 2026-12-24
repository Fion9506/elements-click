# Chrome Web Store 上架资料与发布指南 — 元点 (Elements Click)

> Last Updated: 2026-12-24 · Version `1.0.1` · 100% Free & Open Source (MIT)

本文档包含两部分：
1. **商店填写内容**（可直接复制粘贴至 Chrome Developer Dashboard，已与 `_locales/zh_CN/messages.json` 和 `_locales/en/messages.json` 严格对齐）
2. **手把手发布操作步骤**（从零注册到提交审核的完整核对清单）

---

## 一、Store Listing（双语商店展示文案）

### 1. 中文主展示页（Primary Language: Chinese (Simplified) / `zh_CN`）

**Extension Name** [REQUIRED · ≤ 75 chars]
`元点 Elements Click - 网页元素点选与 AI 提示词工具`（33 字符，来自 `_locales/zh_CN/messages.json`）

**Short Description** [REQUIRED · ≤ 132 chars]
`点选网页元素写意见，自动提取精准定位与正文，套用固定 Prompt 一键复制给 AI 改前端或提取信息。纯免费开源，支持中英文与本地 HTML。`（73 字符）

**Detailed Description** [REQUIRED]
```text
元点（Elements Click）是一款纯免费、开源、零后端的网页元素点选批注工具，帮你把「看网页提意见」直接变成 AI 一眼定位源码的精准提示词——不用手动复制代码、不用截图圈画，3 步搞定前端修改与网页信息提取。

3 步秒上手：
1. 点击工具栏图标或按 Alt+Shift+E 打开右侧面板（关闭后完全卸载，对网页零干扰）。
2. 直接点击网页元素写下修改意见或提取要求（按住 Alt+点击可穿透按钮/控件；点击跳转链接请切换顶部「正常交互」模式）。
3. 选好内置或自定义固定 Prompt，点击「一键复制给 AI」或「导出 .md」即可交给任意 AI 助手（Claude / Cursor / Codex / ChatGPT 等）。

核心能力：
- 精准定位省 Token：自动提取唯一 CSS 选择器、前端组件链与开发态调用方→叶子源码路径线索（支持 React 18/19、Vue 3、Next.js 15）、精简 DOM 锚点与所属区块，大幅减少 AI 翻找无关文件的 Token 消耗。
- 零盲区元素点选与 HTML PPT 友好：支持标题、段落、按钮、装饰角标、表格、图片、SVG 及原生模态弹窗内元素；支持 Ctrl+E 一键切换精细/整块（可在设置自定义）、层级面包屑扩选、左右停靠一键切换，收起后点击元素就近弹出极简悬浮输入框（草稿互通），非输入态方向键直接透传原网页，审阅 HTML PPT 演示稿可边翻页边批注。
- 固定 Prompt 与网页导入：内置前端修改、视觉优化、文案校对、信息提取 4 套中英默认模板，支持新建、重命名、编辑与未保存变更保护；支持附带元素 HTML、导入本页正文或本地参考文件。
- 轻便无痕、定期清理与自定义导出目录：批注默认仅驻留当前标签页内存（关闭标签/浏览器即自动清空，不写硬盘留痕），支持在顶部设置按钮自定义保留 1/7/30 天自动清理、一键清空痕迹，以及设置 .md 导出子目录或弹出系统「另存为」选择任意目录。
- 中英文一键切换：面板右上角一键切换中/英文界面与导出格式，支持普通网站与本地 file:// HTML 文件（在扩展详情页开启「允许访问文件网址」即可）。

纯免费开源与隐私保护：
- 100% 免费开源（MIT 协议），无付费墙、无广告、无账号登录、零网络请求、零外部上传、零远程代码。
- 自动脱敏 URL 敏感参数与本地用户名，自动排除隐藏节点、密码框与敏感表单内容；导出网页正文采用隔离标签防止提示词注入。复制或分享前仍建议自行核对内容。

支持与开源反馈：
- 开源仓库与问题反馈：https://github.com/Fion9506/elements-click/issues
```

---

### 2. 英文展示页（Secondary Locale: English / `en`）

**Extension Name** [REQUIRED · ≤ 75 chars]
`Elements Click - Webpage Element Annotator for AI`（49 字符，来自 `_locales/en/messages.json`）

**Short Description** [REQUIRED · ≤ 132 chars]
`Click webpage elements to annotate, extract precise locators, and copy structured prompts for AI. Free, open-source & local-only.`（129 字符）

**Detailed Description** [REQUIRED]
```text
Elements Click (元点) is a 100% free, open-source, local-only Chrome extension that turns webpage clicks into high-signal Markdown prompts for AI coding assistants (Claude Code, Cursor, Codex, ChatGPT, and more)—no manual code copying, no screenshots, and no backend required.

3-Step Workflow:
1. Click the toolbar icon or press Alt+Shift+E to open the side drawer (fully unloads when closed with zero impact on the page).
2. Click any webpage element to write your edit note or extraction goal (Alt+Click passes through to controls; switch to Interact mode for navigation links).
3. Choose a built-in or custom fixed Prompt, then click "Copy for AI" or export ".md" to your preferred folder.

Key Features:
- High-Precision Locators That Save Tokens: Automatically extracts unique CSS selectors, React/Vue/Next.js dev component chains & caller-to-leaf source hints, clean DOM anchors, semantic landmarks, and optional computed styles—cutting unnecessary AI file reads.
- Zero-Blind-Spot Picking & Slide-Deck Friendly: Works on headings, buttons, decorative badges, tables, images, SVGs, and native modal dialogs. Toggle Fine/Block scope with Ctrl+E (customizable in settings), expand via hierarchy breadcrumbs, switch left/right dock sides, fold via the side pull-tab for an unobstructed inline popover (keeping drafts intact), and let Arrow/PageUp/PageDown keys pass through to HTML presentations.
- Fixed Prompts & Content Import: Includes 4 bilingual templates (Frontend Edit, Visual Polish, Copy Review, Page Extract) with safe unsaved-draft guards, custom preset renaming, element HTML snippets, page text extraction, and local file reference import.
- Stateless-First & Auto-Cleanup: Notes default to ephemeral per-tab RAM (cleared automatically when closing the tab or browser, leaving zero disk traces). Click the gear icon to set 1/7/30-day auto-pruning, clear all note history in one click, or configure a custom .md export subfolder / Save As dialog.
- Instant ZH/EN Switching & Local HTML Support: Toggle Chinese and English UI/export formats anytime; works on http/https and local file:// HTML pages.

100% Free, Open Source & Private:
- MIT licensed, completely free forever, zero ads, zero login, zero network requests, zero telemetry, zero remote code.
- Automatically redacts URL tokens, Basic Auth, and local OS usernames; excludes hidden DOM nodes, password/sensitive inputs, and contenteditable drafts; wraps webpage text in untrusted-content delimiters.

Support & Source Code:
- GitHub & Issues: https://github.com/Fion9506/elements-click/issues
```

---

### 3. 分类与单一用途声明

- **Category** [REQUIRED]: `Developer Tools`
- **Single Purpose** [REQUIRED]:
  `Annotate elements on web pages and export structured Markdown prompts with precise element locators for AI assistants.`
- **Primary Language** [REQUIRED]: `Chinese (Simplified)`（并启用 `en` 语言条目）

---

## 二、Graphics & Assets（商店图片素材清单）

| Asset | Dimensions & Format | Status | File Path |
| :--- | :--- | :---: | :--- |
| **Store Icon** [REQUIRED] | `128×128` RGBA PNG（`96×96` 主体 + `16px` 透明边距） | ✅ Ready | `icons/icon-128.png` |
| **Screenshot 1** [REQUIRED] | `1280×800` 24-bit RGB PNG（无透明通道） | ✅ Ready | `store-assets/screenshot-1-annotate.png` |
| **Screenshot 2** [RECOMMENDED] | `1280×800` 24-bit RGB PNG（无透明通道） | ✅ Ready | `store-assets/screenshot-2-prompt-editor.png` |
| **Screenshot 3** [RECOMMENDED] | `1280×800` 24-bit RGB PNG（无透明通道） | ✅ Ready | `store-assets/screenshot-3-bilingual-en.png` |
| **Screenshot 4** [RECOMMENDED] | `1280×800` 24-bit RGB PNG（无透明通道） | ✅ Ready | `store-assets/screenshot-4-floating-inline.png` |
| Small Promo Tile [OPTIONAL] | `440×280` 24-bit RGB PNG | ⬜ Optional | 可选补充 |

> `store-assets/` 仅用于商店后台单独上传，**打包扩展 `.zip` 时必须排除**。

---

## 三、Permissions Justification（后台权限逐项说明）

| Permission | Type | Justification（可直接复制到后台） |
| :--- | :--- | :--- |
| `activeTab` | permissions | Grants temporary access strictly to the active tab only when the user explicitly clicks the Elements Click toolbar icon or presses the keyboard shortcut (`Alt+Shift+E`), enabling element highlighting and annotation on that page without requesting broad host permissions across all websites. |
| `downloads` | permissions | Saves user-exported Markdown prompt files (`.md`) to a user-configured relative subfolder under the browser's Downloads directory or lets the user choose any destination folder via the native Save As dialog (`saveAs: true`) across `https://`, `http://`, and local `file://` pages. Never inspects, modifies, or monitors other browser downloads. |
| `scripting` | permissions | Injects the on-demand Shadow DOM annotation interface (`ISOLATED` world) and a local read-only framework component metadata probe (`MAIN` world, bound via a per-session random token; zero remote code, zero page state mutation) into the active tab exclusively after user activation, and cleanly removes all listeners and DOM nodes when closed. |
| `storage` | permissions | Stores active session annotations in ephemeral per-tab RAM (`chrome.storage.session`, automatically wiped when the tab or browser closes by default) and persists user-saved fixed prompt templates, preferences, and optional timed-retention notes (`1d`/`7d`/`30d` with auto-pruning) strictly in `chrome.storage.local`. |

*(No `host_permissions`, no static `content_scripts`, no `externally_connectable`, no remote code.)*

---

## 四、Privacy Practices（开发者后台隐私声明必勾表）

按 Google 官方 [Chrome Web Store User Data FAQ](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq)，**仅在本机处理或存储的数据仍须如实申报**，请确保后台勾选与 `PRIVACY.md` 完全一致：

| 后台类别 | 是否勾选 | 申报范围说明 |
| :--- | :---: | :--- |
| **Website content** | **勾选 Yes** | 仅在用户主动激活并点击元素时，于本机提取可见原文摘录（排除隐藏 DOM、密码/敏感控件、`<select>` 选项、`contenteditable` 草稿）、CSS 选择器、精简 HTML 片段（≤480 字）、可选计算样式及按需提取的正文。仅本机处理，零外传。 |
| **Web history** | **勾选 Yes** | 仅对用户主动批注的页面在会话内存（或用户开启按天保留后的本地存储）中保存脱敏后的网址与标题，用于图钉回位与页面分组。绝不追踪浏览历史，绝不外传。 |
| Personally identifiable information | 否 (No) | 不主动采集，自动脱敏 URL 凭据并过滤敏感表单字段。 |
| Health / Financial / Authentication / Communications / Location / User activity | 否 (No) | 不采集、不访问、不传输。 |

### Data Use Certification（后台三项承诺全勾）
- [x] I do not sell or transfer user data to third parties, outside of the approved use cases
- [x] I do not use or transfer user data for purposes that are unrelated to my item's single purpose
- [x] I do not use or transfer user data to determine creditworthiness or for lending purposes

---

## 五、开发者信息与公开链接

- **Publisher Name** [REQUIRED]: `Fion`
- **Contact Email** [REQUIRED]: `chenhaofengCHF@163.com`
- **Privacy Policy URL** [REQUIRED]: `https://github.com/Fion9506/elements-click/blob/main/PRIVACY.md`
- **Homepage URL** [RECOMMENDED]: `https://github.com/Fion9506/elements-click`
- **Support URL** [RECOMMENDED]: `https://github.com/Fion9506/elements-click/issues`
- **Distribution**: Public · All regions · Free（纯免费）

---

## 六、手把手 Chrome Web Store 上架发布 6 步清单

1. **推送 GitHub 开源仓库**：
   - 在 GitHub（`https://github.com/Fion9506`）创建公开仓库 `elements-click` 并推送 `main` 分支。
   - 用隐身窗口打开 `https://github.com/Fion9506/elements-click/blob/main/PRIVACY.md` 确认公开可访问。
2. **注册 Chrome Web Store 开发者账号**：
   - 访问 [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole)，使用 Google 账号登录，支付一次性 \$5 注册费并验证联系邮箱。
3. **上传扩展发布包（14 个运行时文件白名单）**：
   - 点击 **New Item**（或已有条目内点击 **Package → Upload new package**），上传 `ElementsClick-1.0.1.zip`（确认解压后根目录直接包含 `manifest.json`，仅含 `manifest.json`、`_locales/`、`background/`、`content/`、`icons/`，不含 `AGENTS.md`、`store-assets/`、`docs/`、`tests/`、`tmp/`、Markdown 文档）。
4. **填写 Store Listing 与多语言**：
   - 在 **Store listing** 页核对主语言 `Chinese (Simplified)` 的简介与详细说明，点击 **Add language → English** 粘贴上方英文描述。
   - 分类选择 **Developer Tools**，上传 `store-assets/screenshot-1-annotate.png`、`screenshot-2-prompt-editor.png`、`screenshot-3-bilingual-en.png`、`screenshot-4-floating-inline.png`。
5. **填写 Privacy Practices**：
   - 填入 Single Purpose、上方 4 项权限的英文 Justification、勾选 **Website content** + **Web history** + 三项 Limited Use 认证，填入公开 `PRIVACY.md` URL。
   - 明确声明 **No, I am not using remote code**（不使用任何远程代码）。
6. **提交审核**：
   - 点击 **Save draft → Submit for review**（通常 1–3 个工作日完成首次审核）。

---

## Version History

| Version | Date | Changes | Status |
| :--- | :--- | :--- | :--- |
| 1.0.1 | 2026-12-24 | 修复在现代前端弹窗（如 Radix UI / shadcn/ui、MUI、Ant Design 等焦点锁定弹窗）内点击元素后无法在批注框打字的问题，同时防止弹窗被误关闭、支持弹窗打开状态下顺畅滚动批注列表、完整保留原网页输入框失焦保存行为，并确保 `Ctrl+Enter` 快捷保存始终可靠。 | Release Ready |
| 1.0.0 | 2026-12-16 | 首个纯免费开源发布版（元点 / Elements Click）：零侵入按需挂载、无状态内存会话默认与 1/7/30 天自动清理、自定义 `.md` 导出目录与另存为、左右停靠与侧边收起拉手、收起态就近悬浮输入框、HTML PPT 方向键透传、`Ctrl+E` 可自定义精细/整块快捷键、精准唯一选择器与框架组件调用链线索、原生弹窗兼容、固定 Prompt 安全编辑器与 `_locales` 中英文原生适配。 | Published / Initial |
