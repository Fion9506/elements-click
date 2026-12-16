# Privacy Policy for Elements Click (元点)

Last updated: 2026-12-16

## Overview

**Elements Click (元点)** is a 100% free, open-source browser extension that processes the webpage content you select strictly locally on your device to create annotations and Markdown prompts. **Elements Click does not transmit your information to the developer, AI providers, or any third parties.**

## What Data Is Stored Locally

Elements Click follows a **stateless-first, low-trace** design:

- **Default Mode — Session Only (Zero Disk History)**: By default, annotations are kept solely in browser RAM (`chrome.storage.session`) scoped to the current tab and are **automatically erased when you close the tab or browser**. Only your saved custom prompt templates and lightweight preferences (language, dock side, scope shortcut, export verbosity, retention period, export subfolder, Save As toggle) are stored in `chrome.storage.local`.
- **Optional Timed Retention (`1 day` / `7 days` / `30 days`)**: If you opt in to multi-day retention via the panel's `⚙` settings, annotations are stored in `chrome.storage.local` and **expired notes are automatically pruned whenever you open the panel**. Switching back to Session Only immediately erases local annotation history from disk.

When you explicitly activate and use Elements Click on a webpage, active annotations may hold (in RAM by default, or locally if timed retention is enabled):

- Annotation notes you write and their pending/done status
- The page title and sanitized page URL (query parameter secrets, OAuth hash tokens, Basic Auth credentials, and local OS usernames in `file://` paths are automatically redacted before storage and export)
- For selected elements: visible text excerpts (excluding hidden DOM nodes, `aria-hidden` content, password/hidden/sensitive-autocomplete inputs, `<select>` option lists, and `contenteditable` user drafts), CSS selectors, a short sanitized HTML fragment (up to 480 characters), read-only framework component/source path hints (with local OS usernames masked), and computed styles when captured. Element details may be kept in active notes even if omitted from compact Markdown exports.
- Your saved custom prompt templates, prompt overrides, and display/export preferences

## How Data Is Used

Elements Click uses locally stored data strictly to:

1. Display numbered pins and re-locate your annotations within your active session (or configured retention window)
2. Generate Markdown prompts (pending notes in the selected scope) or JSON backups when you explicitly click Copy, Export `.md`, or Backup
3. Save exported `.md` files to your configured subfolder under Chrome Downloads or via the native Save As dialog using the Chrome `downloads` API

Additional behaviors:

- **Backup & Prompt Import**: Importing a `.json` backup or prompt file adds validated notes and custom templates locally. Imported overrides for built-in templates are added as separate non-active custom templates rather than silently overwriting your existing defaults.
- **Page Text & External Reference Import**: Page text is extracted only when you opt in and click Copy or Export. Imported external reference files (`.txt`, `.md`, `.html`) stay in memory for the current panel session only and are never saved to `chrome.storage.local`. Exported webpage text and external reference blocks are wrapped in `<untrusted_webpage_content>` delimiters to separate untrusted page content from your prompt instructions.
- **User Responsibility Before Sharing**: Automated redaction reduces accidental secret exposure, but you should still review URLs, excerpts, HTML fragments, and file paths before pasting into an AI tool or sharing an exported file.

## Network Requests & Third-Party Services

Elements Click makes **zero network requests**, includes **no analytics, ads, or telemetry**, and loads **no remote code or third-party SDKs**. Nothing leaves your browser unless you manually copy text or export a file yourself.

## Chrome Web Store Limited Use Compliance

Elements Click's use of information obtained from Chrome APIs strictly adheres to the [Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq), including the **Limited Use** requirements:

- **Single-Purpose Use**: User data is processed exclusively on-device to deliver Elements Click's sole user-facing purpose (annotating webpage elements and exporting structured prompts).
- **No Sale or Transfer**: Elements Click never sells, rents, or transfers user data to third parties, data brokers, or advertising networks.
- **No Unrelated Use or Profiling**: User data is never used for personalized advertising, tracking, creditworthiness, or lending decisions.
- **No Human Reading**: Because all processing is strictly local with zero outbound transmission, neither the developer nor any third party ever reads your data.

## Data Retention & User Control

By default, annotations are never written to disk and vanish when you close the tab or browser. At any time, you can configure timed auto-pruning (`1d` / `7d` / `30d`), delete individual notes, clear a page's notes, click **Clear all note history** inside `⚙` settings (keeping your custom prompts), or uninstall the extension to remove all locally stored data.

## Changes to This Policy

If this privacy policy changes in future releases, the updated version will be published in this repository with a revised "Last updated" date.

## 中文摘要

**元点（Elements Click）** 是一款 100% 免费开源的本地工具，仅在你主动开启时于本机处理选中的网页内容，**不向开发者、AI 服务或任何第三方发送数据，零网络请求、零埋点、零远程代码**。

- **无痕会话与定期清理**：默认采用「仅本次会话」模式——批注仅驻留当前标签页浏览器内存（`chrome.storage.session`），关闭标签或浏览器即自动清除、不写硬盘历史痕迹；仅固定 Prompt 模板与轻量偏好保存在 `chrome.storage.local`。若在顶部 `⚙` 设置中开启 `1 天 / 7 天 / 30 天` 保留，打开面板时会自动静默清理过期批注，切回「仅本次会话」或点击「清空全部批注痕迹」会立即清除硬盘记录。
- **自动脱敏与导入导出安全**：自动剥离 URL 中的 Basic Auth、常见敏感查询参数、OAuth Hash 令牌与本地系统用户名；排除隐藏节点、密码/隐藏/敏感自动填充输入框、`<select>` 选项及 `contenteditable` 草稿；导出 `.md` 仅在你点击导出时使用 Chrome `downloads` API 写入指定下载子目录或系统「另存为」目录；网页正文与参考文本导出时包裹 `<untrusted_webpage_content>` 隔离防注入。
- **Limited Use 承诺**：严格遵循 Chrome Web Store 用户数据与有限使用（Limited Use）政策——仅用于单一批注导出用途，绝不出售、不向第三方传输、不用于广告或信贷评估、无人工查阅。

## Contact

For privacy questions or feedback, please open an issue on the Elements Click GitHub repository (`https://github.com/Fion9506/elements-click/issues`) or contact the maintainer (Fion) at `chenhaofengCHF@163.com`.
