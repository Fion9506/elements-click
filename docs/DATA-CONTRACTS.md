# 数据契约与通信协议 — 元点 (Elements Click)

> 精确对照源码落档所有存储键、对象 Schema、消息协议、跨 World 探针接口与导出格式契约。任何字段增删或校验规则调整须同步更新本文档及 `tests/elements-click.test.js`。

---

## 1. 浏览器存储键布局

| 存储区域 | Key | 默认是否写入 | 生命周期 | 说明 |
| :--- | :--- | :---: | :--- | :--- |
| `chrome.storage.session` | `ec_session_<tabId>` | **是（默认）** | 标签关闭（`tabs.onRemoved`）或浏览器关闭自动销毁 | 当前标签页的纯内存批注数组 `Note[]`；宿主网页完全不可访问。 |
| `chrome.storage.local` | `ec_settings_v1` | 是 | 持久（用户卸载扩展时清除） | 固定 Prompt 模板、语言、保留周期、导出目录及轻量界面偏好 `Settings`。 |
| `chrome.storage.local` | `ec_notes_v1` | **否**（仅选 `1d`/`7d`/`30d` 时写入） | 打开面板时按 TTL 自动清理；切回 `session` 或点「清空全部批注痕迹」立即 `remove` | 多日保留模式下的批注数组 `Note[]`。 |

---

## 2. `Settings` 对象契约（`ec_settings_v1`）

由 `content/storage.js` 中 `normalizeSettings()` 强制归一化：

| 字段 | 类型 | 默认值 | 允许值 / 校验约束 |
| :--- | :--- | :--- | :--- |
| `lang` | `'zh' \| 'en'` | `'zh'` | 非 `'en'` 一律归一化为 `'zh'` |
| `activePromptId` | `string` | `'default_frontend'` | 非空字符串；无效时回退 `'default_frontend'` |
| `promptOverrides` | `Record<string, string>` | `{}` | 仅允许 12 个白名单键：`default_{frontend,visual,copy,extract}` 及 `:zh` / `:en` 后缀；单值 ≤ 8,000 字符；阻断 `__proto__`/`constructor`/`toString` |
| `customPrompts` | `CustomPrompt[]` | `[]` | 最多 60 条；禁止与 4 个内置 ID 重名；每条 `{ id (≤80), name (≤64), template (≤8000) }` |
| `detailLevel` | `'compact' \| 'standard' \| 'visual'` | `'standard'` | 枚举白名单 |
| `contentImportMode` | `'annotations_only' \| 'with_element_html' \| 'with_page_text'` | `'annotations_only'` | 枚举白名单 |
| `pageTextMaxChars` | `number` | `3000` | 钳位 `[400, 20000]` |
| `defaultIncludeStyles` | `boolean` | `false` | 布尔值 |
| `pickScope` | `'fine' \| 'block'` | `'fine'` | 枚举白名单 |
| `scopeShortcut` | `string` | `'Ctrl+E'` | 经 `normalizeShortcut()` 规范化：须含 `Ctrl`/`Alt`/`Meta` 至少其一或为 `F1`–`F12`，空字符串 `''` 表示禁用 |
| `drawerCollapsed` | `boolean` | `false` | 布尔值（收起态点击元素弹出就近悬浮输入框，不强行展开侧边栏） |
| `dockSide` | `'right' \| 'left'` | `'right'` | 抽屉与侧边浮签停靠方向（非 `'left'` 一律归一化为 `'right'`） |
| `retention` | `'session' \| '1d' \| '7d' \| '30d'` | `'session'` | 枚举白名单；TTL 对应 `1d=86400s`, `7d=604800s`, `30d=2592000s` |
| `exportSubdir` | `string` | `''` | 经 `sanitizeExportSubdir()` 清洗：最多 4 级相对目录、单段 ≤ 48 字符、总长 ≤ 120、禁止 `..`/盘符/前导斜杠/非法字符 |
| `exportSaveAs` | `boolean` | `false` | 导出 `.md` 是否弹出系统「另存为」窗口 |

---

## 3. `Note` 对象契约（25 字段白名单）

由 `content/storage.js` 中 `sanitizeNote()` 严格按白名单提取，**丢弃一切未声明的额外字段**：

| 字段 | 类型 | 上限 / 规则 | 说明 |
| :--- | :--- | :--- | :--- |
| `id` | `string`（必填） | ≤ 80 字符，非空，数组内去重 | 批注唯一 ID（如 `pa_<ts>_<rand>`） |
| `pageKey` | `string` | ≤ 500 字符 | 页面分组键（保留非敏感 Hash；`file://` 保留 UNC 主机、脱敏本地 OS 用户名并区分编码 `%23`） |
| `pageBaseKey` | `string` | ≤ 500 字符 | 不含 Hash 的文档基础键（用于判断同页跨 Hash 跳转） |
| `pageUrl` | `string` | 仅允许 `http:`/`https:`/`file:` | 经 `sanitizeUrl(..., { stripQuery: true, maskFilePath: true })` 脱敏 |
| `pageTitle` | `string` | ≤ 200 字符 | 页面标题（导出时剥离换行符） |
| `sel` | `string` | ≤ 400 字符，缺省 `'__PAGE__'` | 唯一 CSS 选择器，或整页标记 `'__PAGE__'` |
| `matchIndex` | `number` | 非负整数，默认 `0` | 多匹配时的 0-based 序号 |
| `matchCount` | `number` | 正整数 ≥ 1，默认 `1` | 采集时页面匹配总数（`> 1` 时导出显式标注 `(k/N)`） |
| `fallbackSel` | `string` | ≤ 400 字符 | 纯结构回退路径（含 `:nth-of-type`） |
| `scopeSel` | `string` | ≤ 240 字符 | 最近唯一祖先作用域选择器（防跨行误借） |
| `tag` | `string` | ≤ 40 字符 | 小写标签名 |
| `quoteLang` | `'zh' \| 'en'` | 默认 `'zh'` | 采集时界面语言（用于重定位地标比对） |
| `label` | `string` | ≤ 160 字符 | 人类可读元素描述（如 `文章卡片 › 按钮`） |
| `shortLabel` | `string` | ≤ 100 字符 | 面包屑短标签 |
| `quote` | `string` | ≤ 160 字符 | 可见原文摘录（过滤隐藏与敏感控件） |
| `domAnchor` | `string` | ≤ 200 字符 | 精简开标签骨架（如 `<button class="..." data-slot="button" type="button">`） |
| `landmark` | `string` | ≤ 120 字符 | 所属语义区块（如 `「Pro 专业版」区块`），同时参与图钉重定位防错挂 |
| `component` | `string` | ≤ 360 字符 | 框架组件链与源码路径（如 `[React] App > PricingPage > ... (src/a.jsx → src/b.jsx)`） |
| `pageContext` | `string` | ≤ 240 字符 | 整页批注上下文（视口尺寸、主题属性、根类名、`h1`） |
| `htmlSnippet` | `string` | ≤ 480 字符（超长截断加 `…`） | 清洗后的精简元素 HTML |
| `styles` | `Record<string, string> \| null` | 仅允许 10 个白名单键，单值 ≤ 100 字符 | 允许键：`fontSize`, `fontWeight`, `lineHeight`, `color`, `backgroundColor`, `size`, `display`, `padding`, `margin`, `borderRadius` |
| `includeStyles` | `boolean` | 默认 `false` | 该条批注是否强制附带样式（极简档亦生效） |
| `text` | `string`（必填） | ≤ 20,000 字符 | 用户批注意见或 AI 提取要求 |
| `done` | `boolean` | 默认 `false` | 是否已改（仅 `done === false` 参与 Markdown 导出） |
| `createdAt` | `number` | 有限时间戳，默认 `0` | 创建时间（ms） |
| `updatedAt` | `number` | 有限时间戳，默认 `0` | 最后更新时间（ms，用于 TTL 过期裁剪） |

---

## 4. JSON 备份导入/导出契约

### 导出格式（`elements-click-backup-YYYY-MM-DD.json`）
```json
{
  "app": "Elements Click",
  "version": 1,
  "exportedAt": "2026-12-15T12:00:00.000Z",
  "notes": [ /* Note[] */ ],
  "settings": { /* Settings */ }
}
```

### 导入规则（`storage.mergeImportedBackup`）
- **文件大小上限**：`.json` ≤ `min(5 MB, QUOTA_BYTES)`；`.html/.htm/.md/.txt` ≤ `2 MB`。
- **兼容形态**：完整备份对象（`{ notes, settings }`）、独立单条模板对象（`{ name, template }`）或模板数组（`[{ name, template }, ...]`）。
- **安全约束**：
  - 丢弃非 `http:/https:/file:` 协议 `pageUrl` 的批注与重复 `id` 批注。
  - 导入对象中的 `settings.promptOverrides` **绝不覆写**本地内置覆写，一律转为非激活 `customPrompts`（ID 前缀 `imported_`）并计入 `importedPromptsCount`。

---

## 5. `chrome.runtime.sendMessage` 扩展内部通信契约

`background/service-worker.js` 严格校验 `sender?.tab && sender.id === chrome.runtime.id`，拒绝其他来源。

| `message.type` | 请求载荷 | 成功响应 | 错误 / 取消响应 |
| :--- | :--- | :--- | :--- |
| `PAGEAI_SESSION` | `{ type, action: 'get' \| 'set' \| 'clear', notes?: Note[] }` | `{ ok: true, notes: Note[] }` | `{ ok: false, error: 'QUOTA' \| 'CONTEXT' \| 'STORAGE' }` |
| `PAGEAI_DOWNLOAD` | `{ type, filename: string, content: string, mimeType: string, subdir?: string, saveAs?: boolean }` | `{ ok: true, downloadId: number, filename: string }` | `{ ok: false, canceled: true }` 或 `{ ok: false, error: string }` |
| `PAGEAI_STATE` | `{ type, active: boolean, pendingCount: number }` | `{ ok: true }` | — |

---

## 6. `ISOLATED ↔ MAIN` 框架探针契约

1. **一次性绑定**：`framework-probe.js` 在 `MAIN` World 注册 `globalThis[Symbol.for('pageai.bindProbe.v2')] = (token) => { ... }`；SW 立即注入一次性 `func(token)` 调用并 `delete` 该全局引用。
2. **宿主定位**：匹配最新 `div[data-pageai-host="1"][data-pageai-ignore="true"]`（DOM 不含 `chrome.runtime.id`）。
3. **私有随机事件通道**：
   - 查询（ISOLATED → MAIN）：在 `hostEl` 同步派发 `new MouseEvent('__pa_p_' + token, { relatedTarget: el })`
   - 返回（MAIN → ISOLATED）：同步派发 `new CustomEvent('__pa_r_' + token, { detail: JSON.stringify({ framework, chain, source }) })`
   - 销毁（ISOLATED → MAIN）：卸载时派发 `new Event('__pa_d_' + token)` 触发 `AbortController.abort()`
4. **ISOLATED 侧白名单校验（`locator.js`）**：
   - `detail.length <= 2048`
   - `framework ∈ { 'React', 'Vue', 'Vue2', 'Svelte', 'Angular' }`
   - `chain`：最多 5 项，每项满足 `/^[A-Za-z0-9_$-]{1,72}$/`
   - `source`：长度 ≤ 180，不含 `<`、`>`、`` ` ``，剥离换行/制表符

---

## 7. Markdown 导出与模板变量契约

- **5 个支持变量**（单遍正则替换，防止批注正文中的 `$&`、`$`、`{{PAGE_CONTENT}}` 二次展开）：
  - `{{ANNOTATIONS}}`、`{{COUNT}}`、`{{PAGE_CONTENT}}`、`{{PAGE_TITLE}}`、`{{PAGE_URL}}`
  - 若模板未显式包含 `{{ANNOTATIONS}}` 或 `{{PAGE_CONTENT}}`，非空内容将自动追加至末尾。
- **防注入边界**：`pageText` 与外部导入文件正文必须包裹在 `<untrusted_webpage_content>...</untrusted_webpage_content>` 内（正文内部若含闭合标签则转义为 `&lt;/untrusted_webpage_content&gt;`）。
- **导出文件名**：
  - Markdown：`elements-click-prompt-YYYY-MM-DD.md`（若配置 `exportSubdir`，最终路径为 `<cleanSubdir>/elements-click-prompt-YYYY-MM-DD.md`）
  - JSON 备份：`elements-click-backup-YYYY-MM-DD.json`
