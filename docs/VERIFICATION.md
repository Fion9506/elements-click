# 验证、打包与证据协议 — 元点 (Elements Click)

> 本文件是本仓库全部**验证命令、打包命令、副作用边界、测试分层、风险升级门槛与验证回执（EV）**的唯一权威定义。其他文档引用本页，不再复制完整命令，避免多头漂移。

---

## 1. 权威命令绑定（EX 契约）

全部命令均以**仓库根目录**为工作目录（`cwd`），基于 Windows PowerShell 5.1+ 与 Node 22+（零外部 npm 依赖）。不要编造尚未实现的 CLI 参数（如 `--full`、`--scope`）。

### EX-1：全量脚本语法检查
```powershell
Get-ChildItem background/*.js, content/*.js, tests/*.js, tests/*.mjs | ForEach-Object {
  node --check $_.FullName
  if ($LASTEXITCODE) { throw $_.Name }
}
```
- **前置条件**：Node 22+。
- **副作用**：**纯只读**（0 文件写入、0 网络请求、0 常驻进程）。
- **退出语义**：任一脚本语法错误即抛错并非零退出。

### EX-2：上下文与发布白名单静态检查（Context-Lint）
```powershell
node tests/context-lint.mjs
```
- **前置条件**：Node 22+。
- **副作用**：**纯只读**（不修改、不格式化任何文件）。
- **检查范围**：① Git 受控 Markdown 相对路径链接有效；② Git 受控文件不含本机私密绝对路径或疑似密钥；③ 14 个扩展运行时文件存在且与 `manifest.json` 声明一致。
- **退出语义**：全部通过退出 `0`；发现任何违例逐条打印并退出 `1`。

### EX-3：自动化单元测试与红线断言
```powershell
node --test tests/elements-click.test.js
```
- **前置条件**：Node 22+（使用 Node 内置 `node:test` 与 `node:assert/strict`）。
- **副作用**：**纯只读**（纯内存执行，不落盘、不联网、不改源码）。
- **覆盖范围**：18 项断言（4 项 MV3 最小权限、`_locales` CWS 字数限制与双语 1:1、`content/` 与 `background/` 零 `.then()`/`eval`/`new Function`/`navigator.locks`/内联事件、URL 与本地路径脱敏、会话模式与过期裁剪、导出子目录防路径穿越、白名单备份导入、BEM/Tailwind 过滤、框架探针、防注入 `<untrusted_webpage_content>` 围栏、地标防错挂重定位）。
- **退出语义**：全部断言通过退出 `0`；任一失败或未捕获异常非零退出。

### EX-4：真实 Chrome 端到端回归套件
```powershell
$env:PAGEAI_CHROME = "C:\path\to\chrome.exe"
node tests/browser.mjs
```
- **前置条件**：Node 22+，且将 `PAGEAI_CHROME` 设为本机可用 Chrome / Chrome for Testing 可执行文件绝对路径。若环境变量未设置或可执行文件不存在，本次验收必须记录为 **`BLOCKED` / `NOT RUN`**，不得降级跳过。
- **副作用（显式隔离）**：
  - 在 `tmp/test-runs/browser-<rand>/` 下新建隔离运行根（`profile/`、`temp/`、`downloads/`、`cache/`、`extension/`），并将子进程 `TMP`/`TEMP`/`TMPDIR` 显式指向该 `temp/`；
  - 启动本地 `127.0.0.1` 随机端口临时 HTTP 服务器与 `--headless=new` Chrome 实例（绝不触碰宿主机浏览器 Profile 或系统默认下载目录）；
  - 结束时关闭浏览器进程与临时 HTTP 服务器；`tmp/test-runs/browser-<rand>/` 保留原始调试现场（已被 `.gitignore` 忽略，可按需手动清理）。
- **退出语义**：全流程断言通过且 `Runtime.exceptionThrown` 为空时退出 `0`；任意异常、超时或断言失败非零退出。

### EX-5：Chrome 商店 14 文件发布 ZIP 打包与校验
```powershell
$ver = (Get-Content manifest.json -Raw | ConvertFrom-Json).version
$stage = "tmp/test-runs/release-stage"
$zip = "tmp/test-runs/ElementsClick-$ver.zip"
Remove-Item -Recurse -Force $stage, $zip -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force "$stage/_locales/zh_CN", "$stage/_locales/en", "$stage/background", "$stage/content", "$stage/icons" | Out-Null
Copy-Item manifest.json "$stage/"
Copy-Item _locales/zh_CN/messages.json "$stage/_locales/zh_CN/"
Copy-Item _locales/en/messages.json "$stage/_locales/en/"
Copy-Item background/service-worker.js "$stage/background/"
Copy-Item content/*.js "$stage/content/"
Copy-Item icons/icon-16.png, icons/icon-48.png, icons/icon-128.png "$stage/icons/"
Compress-Archive -Path "$stage/*" -DestinationPath $zip -Force
Add-Type -AssemblyName System.IO.Compression.FileSystem
$entries = [System.IO.Compression.ZipFile]::OpenRead((Resolve-Path $zip)).Entries | Where-Object { $_.Length -gt 0 } | ForEach-Object { $_.FullName } | Sort-Object
if ($entries.Count -ne 14 -or ($entries -notcontains "manifest.json")) { throw "Invalid ZIP whitelist count: $($entries.Count)" }
$entries
Get-FileHash $zip -Algorithm SHA256
```
- **副作用**：写入 `tmp/test-runs/release-stage/` 与 `tmp/test-runs/ElementsClick-<ver>.zip`（均在 `.gitignore` 范围），不改源码，不上传商店。
- **退出语义**：必须严格包含 14 个运行时文件且 `manifest.json` 位于 ZIP 根目录，否则抛错非零退出。

---

## 2. 三层测试证明边界（不以一层代证整链）

| 层级 | 对应命令 | 能证明什么 | 不能代证什么 |
| :--- | :--- | :--- | :--- |
| **L1 静态与单元** | `EX-1`、`EX-2`、`EX-3` | 语法合法、无违禁 API/锁/网络代码、公开文档无断链与本机路径泄露、双语 1:1、纯逻辑算法与数据清洗契约 | 不能证明真实 Chrome Shadow DOM 交互、焦点/事件流、`<dialog>`/弹窗兼容或 `chrome.downloads` 真实落盘 |
| **L2 打包与契约** | `EX-2`、`EX-3`、`EX-5` | 14 文件白名单完整性、JSON/Markdown/探针数据协议边界与哈希可复现 | 不能证明已过 Chrome Web Store 审核或宿主站点零兼容问题 |
| **L3 真实浏览器场景** | `EX-4` | 真实 Chrome MV3 扩展加载、按需注入、会话存储与关页清理、下载引擎、UI 交互与彻底卸载 0 监听残留 | 不能替代未覆盖的真实第三方框架页面（如未搭建实测环境的 Svelte/Angular 真机）或跨版本 Chrome 差异 |
| **L4 宿主与外部验收** | 人工 / 目标宿主 Smoke | 特定 Agent 宿主实际发现并读取 `AGENTS.md`、真实网站体验、CWS 上架与外部下游消费联调 | 静态文件存在、单测绿或作者自评均不能冒充 L4 通过 |

---

## 3. 风险分级与按需升级矩阵

按**语义风险**而非改动行数决定验证选集；已有明确 AC 要求全验时不得自行降级。

| 变更类型 | 必跑门禁 | 说明与升级条件 |
| :--- | :--- | :--- |
| **纯文档 / 规范 / 公开说明**（不改 `.js`、`_locales/`、`manifest.json`） | `EX-2` | 不无故启动 `EX-4` 浏览器测试 |
| **文案与双语字段**（`_locales/`、`content/i18n.js`、内置 Prompt 模板） | `EX-1` + `EX-2` + `EX-3` | 若调整布局文案长度可能影响窄屏折行，升级 `EX-4` |
| **单模块纯逻辑**（`locator.js`、`storage.js`、`prompt-builder.js`、`framework-probe.js`） | `EX-1` + `EX-3` | 先局部 TDD 观察有效 RED 再 GREEN；若触及持久化、脱敏、备份导入、跨 World 白名单或重定位逻辑，交付前**必须升级** `EX-4` + `EX-2` |
| **交互 / UI / 弹窗 / 事件 / Service Worker / 下载 / 注入**（`app.js`、`ui-styles.js`、`service-worker.js`） | `EX-1` + `EX-2` + `EX-3` + `EX-4` | 必须实跑真实 Chrome 回归并核验关闭后 0 残留监听 |
| **发版 / 权限 / 数据契约 / 下游稳定面变更** | `EX-1` + `EX-2` + `EX-3` + `EX-4` + `EX-5` | 同步核对 [DATA-CONTRACTS.md](./DATA-CONTRACTS.md)、[CONSUMER-CONTRACT.md](./CONSUMER-CONTRACT.md)、[PRIVACY.md](../PRIVACY.md)、[CHROMEWEBSTORE.md](../CHROMEWEBSTORE.md)、[CHANGELOG.md](../CHANGELOG.md) |

---

## 4. 结果判定语义与证据复用规则

### 4.1 判定语义
- **`PASS`**：目标范围全部必验命令实际运行且关键断言通过，无未解决失败或阻断。
- **`FAIL`**：任一断言失败、异常退出或出现违例。
- **`SKIP`**：明确不适用或前置条件未触发，必须写明原因；**不得将 `SKIP` 当作 `PASS`**。
- **`NOT RUN`**：未执行（例如本轮未跑 `EX-4`），必须如实标出对交付结论的限制。
- **`BLOCKED`**：缺少必要运行条件或权限（如未提供 `PAGEAI_CHROME` 路径），必验项阻断时禁止给出整体 `PASS`。

### 4.2 证据复用规则
- 仅 `git HEAD` 相同不足以复用旧证据：必须确认受影响源码、测试、配置、staged/unstaged/untracked 改动及 Node/Chrome 版本均未变化。
- 复用历史结果时必须显式注明「引用 `<日期>` `<候选>` 回执」，严禁改写为本次实跑。

---

## 5. 最小验证回执模板（EV）

阶段验收或高风险改动完成后，在本地 `.context-local/receipts/<date>-<topic>.md`（不进 Git）留存回执：

```yaml
candidate: "<branch>@<short-sha> + dirty/untracked 摘要"
scope: "<本次 AC、变更范围与所选 EX 门禁>"
command: "<实际执行命令及工作目录>"
environment: "Windows PowerShell 5.1 / Node <ver> / Chrome <ver 或 NOT_USED>（不含密钥）"
result: "PASS | FAIL | SKIP | NOT RUN | BLOCKED"
exit_code: 0
evidence: "<命令摘要输出或 tmp/test-runs/<run-id>/ 证据路径与 ZIP SHA-256>"
limits: "<未验项及其对交付的影响，无则写无>"
next: "<下一条可执行动作或明确结束>"
```
