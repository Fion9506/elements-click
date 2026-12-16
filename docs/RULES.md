# 工程规则与红线 — 元点 (Elements Click)

> 任何人工修改或 AI Coding Agent 改动本仓库代码前，均必须遵守以下硬性约束。

---

## 1. 架构与运行时约束（不可违背）

1. **纯原生、零运行时依赖、免构建**：仅允许标准浏览器原生 HTML / CSS / JavaScript；禁止引入运行时 npm 包、打包器（Webpack/Vite/Plasmo 等仅可用于 `tmp/` 下独立测试夹具，严禁成为扩展依赖）。
2. **零网络请求与零远程代码**：扩展源码内禁止出现 `fetch`、`XMLHttpRequest`、`WebSocket`、`sendBeacon`、外链字体/CSS/脚本、`eval()`、`new Function()`、内联 HTML 事件处理器（`onclick=` 等）。
3. **MV3 最小权限红线**：`manifest.json` 权限严格限定为以下 4 项：
   - `activeTab`、`downloads`、`scripting`、`storage`
   - 禁止声明 `host_permissions`、`optional_host_permissions`、`content_scripts`、`<all_urls>`、`tabs` 或 `externally_connectable`。
4. **纯 `async/await` 与无锁轻便设计**：
   - 全仓异步代码统一使用 `async/await`（禁止 `.then()` 链式调用，单元测试已强校验）。
   - 禁止引入 `navigator.locks` 或跨标签冲突阻塞锁（单元测试已强校验）。
   - `background/service-worker.js` 不保留需要跨休眠存活的内存持久状态（仅允许极短期的 `togglingTabs` 防重入集合）。
5. **关闭即彻底卸载**：关闭面板后必须做到 0 残留宿主 DOM、0 页面/扩展事件监听、0 定时器、0 `MutationObserver`、0 `MAIN` World 探针监听。

---

## 2. 安全与隐私红线

1. **默认无痕留痕最小化**：
   - `retention` 默认值必须为 `'session'`（批注仅存 `chrome.storage.session` 按 `tabId` 隔离，绝不写入宿主可读取的 `window.sessionStorage` / `window.localStorage`）。
   - 切回 `'session'` 时必须立即清除 `chrome.storage.local` 中的 `ec_notes_v1`。
2. **URL 与本地路径默认脱敏**：
   - 任何写入存储或导出 Markdown/DOM 锚点的 URL 必须经 `storage.sanitizeUrl()` 剥离 Basic Auth、敏感查询参数、OAuth Hash 令牌与 `file://` 本地系统用户名。
   - `framework-probe.js` 提取的源码路径必须剥离本地 OS 用户名（`Users/<name>` / `home/<name>`）。
3. **敏感与不可见 DOM 严格过滤**：
   - 文本摘录、HTML 摘要、页面正文与导入 `.html` 解析必须排除：`display:none`、`visibility:hidden|collapse`、`opacity<=0.02`、零尺寸裁切、离屏元素、`aria-hidden="true"`、`<input type="password|hidden">`、敏感 `autocomplete` 控件、`<select>/<option>/<datalist>` 与 `contenteditable` 用户输入区。
4. **MAIN ↔ ISOLATED 安全边界**：
   - 禁止在 DOM 属性中写入 `chrome.runtime.id`。
   - 禁止暴露页面 JS 可触发的面板关闭/销毁全局事件。
   - 探针通信必须使用每会话一次性随机令牌（`__pa_p_<token>` / `__pa_r_<token>` / `__pa_d_<token>`），且 `locator.js` 必须对返回的 `framework`、`chain`、`source` 做严格白名单正则校验。
   - `locator.js` 全部 DOM 属性读取必须经原型绑定访问器（抵御 `<form>` DOM Clobbering）。
5. **防 Prompt 注入与导入安全**：
   - 导出的网页正文与外部参考内容必须包裹在转义后的 `<untrusted_webpage_content>` 标签内，标题与地标剥离换行符防止 Markdown 标题突破。
   - 导入 JSON 备份必须逐字段白名单清洗（`sanitizeNote`）、剔除原型特殊键（`__proto__`/`constructor`/`toString`）、限制体积（JSON ≤ 5MB、文本 ≤ 2MB），且**禁止静默覆写现有内置 `promptOverrides`**（转为非激活自定义模板并明确计数）。
6. **导出目录防路径穿越**：
   - 传入 `chrome.downloads.download` 的子目录与文件名必须经 `storage.sanitizeExportSubdir()` / `buildExportFilename()` 清洗，禁止 `..`、盘符（`C:`）、前导斜杠与非法字符。

---

## 3. 双语 1:1 与商店规范约束

1. **严格双语对齐**：
   - `content/i18n.js` 中 `DICT.zh` 与 `DICT.en` 的所有键名、类型及函数参数个数必须 1:1 完全一致。
   - `_locales/zh_CN/messages.json` 与 `_locales/en/messages.json` 键名 1:1 一致，且满足 Chrome Web Store 字符上限：`extName ≤ 75`、`extShortName ≤ 12`、`extDescription ≤ 132`。
2. **禁止编造开发者外部身份**：
   - 未经用户提供真实信息前，严禁在 `PRIVACY.md`、`CHROMEWEBSTORE.md`、`SECURITY.md` 中编造真实邮箱、组织名或线上 URL，须保留清晰占位符。
3. **隐私声明一致性**：
   - 涉及数据处理或权限变更时，必须同步更新 `PRIVACY.md`、`CHROMEWEBSTORE.md`、`README.md` 与 `docs/DATA-CONTRACTS.md`。

---

## 4. 测试、临时文件与发布包规则

1. **仓内临时文件纪律**：所有测试配置、浏览器 profile、临时下载、截图证据、盲测数据与候选 ZIP 必须置于 `tmp/test-runs/<run-id>/`（已被 `.gitignore` 忽略），严禁污染仓库根目录或写到宿主机桌面/默认下载目录。
2. **发布 ZIP 严格白名单**：仅允许打包 14 个运行时文件（`manifest.json`、`_locales/{zh_CN,en}/messages.json`、`background/service-worker.js`、`content/*.js` × 7、`icons/icon-{16,48,128}.png`），`manifest.json` 必须位于 ZIP 根目录；严禁将 `AGENTS.md`、`docs/`、`store-assets/`、`tests/`、`tmp/`、Markdown 文档打入扩展 ZIP。
3. **提交前必跑门禁**：
   - `node --check` 全部 `.js`/`.mjs`
   - `node --test tests/elements-click.test.js`（100% 通过）
   - 涉及交互、存储、下载或注入逻辑改动时，必须运行 `node tests/browser.mjs` 并在真实 Chrome 中 0 异常通过。
