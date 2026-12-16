# AGENTS.md — 元点 (Elements Click) 索引

> 本文件**仅作项目索引**，用于帮助开发者与 AI Coding Agent 快速定位规范、架构、数据契约、发布计划与代码入口。详细内容均已拆分落档至下方文档。

## 项目概览

- **名称**：元点 · Elements Click（Chrome Manifest V3 扩展 · `v1.0.0` · MIT 纯免费开源）
- **技术栈**：纯原生 HTML / CSS / JavaScript，零运行时外部依赖，免构建，零网络请求，无锁无状态优先
- **最小权限**：`activeTab`、`downloads`、`scripting`、`storage`（无 `host_permissions`，无静态 `content_scripts`）

---

## 核心工程与产品文档索引

| 主题 | 文档路径 | 包含内容 |
| :--- | :--- | :--- |
| **工程规则与红线** | [`docs/RULES.md`](./docs/RULES.md) | 架构约束、MV3 权限红线、安全/隐私红线、双语 1:1 规范、测试与 ZIP 白名单纪律（**改代码前必读**） |
| **需求说明** | [`docs/REQUIREMENTS.md`](./docs/REQUIREMENTS.md) | 产品定位、已实现功能需求、非目标与已知边界、`v1.0.0` 范围控制 |
| **开发文档与目录** | [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) | 系统架构流图、完整目录树与模块职责、生命周期、本地开发与验证指引 |
| **数据契约与协议** | [`docs/DATA-CONTRACTS.md`](./docs/DATA-CONTRACTS.md) | 存储键、`Settings`/`Note` 白名单 Schema、备份格式、SW 消息协议、跨 World 探针契约与导出变量 |
| **发布计划与留痕** | [`docs/RELEASE-PLAN.md`](./docs/RELEASE-PLAN.md) | Phase 1–4 里程碑、测试/盲测门禁证据、14 文件发布包 SHA-256、上线清单与 `v1.0.x` 维护计划 |

---

## 开源与商店上架文档索引

| 主题 | 文档路径 | 包含内容 |
| :--- | :--- | :--- |
| **开源主页介绍** | [`README.md`](./README.md) · [`README.en.md`](./README.en.md) | 中英双语开源主页介绍、4 图预览、实测省 Token 效果、3 步上手、权限表与打包脚本 |
| **用户使用教程** | [`docs/GUIDE.md`](./docs/GUIDE.md) | 安装与 `file://` 开启、点选技巧、固定 Prompt 定制、无痕清理与目录导出、AI 实战工作流与 FAQ |
| **Chrome 商店材料** | [`CHROMEWEBSTORE.md`](./CHROMEWEBSTORE.md) | 中英双语 Listing、4 项权限说明、Privacy Practices 勾选表与 6 步发布实操 |
| **隐私与安全** | [`PRIVACY.md`](./PRIVACY.md) · [`SECURITY.md`](./SECURITY.md) | 隐私政策（含 CWS Limited Use 承诺）、威胁模型与漏洞披露说明 |
| **贡献与变更** | [`CONTRIBUTING.md`](./CONTRIBUTING.md) · [`CHANGELOG.md`](./CHANGELOG.md) · [`LICENSE`](./LICENSE) | 贡献规范、版本日志、MIT 协议 |

---

## 源码与验证入口索引

| 区域 | 路径 | 说明 |
| :--- | :--- | :--- |
| **清单与本地化** | `manifest.json` · `_locales/{zh_CN,en}/messages.json` | MV3 清单与商店双语元信息（受 CWS 字数限制） |
| **后台调度** | `background/service-worker.js` | 按需注入、随机探针绑定、会话内存清理、下载导出、Badge |
| **核心内容模块** | `content/{i18n,storage,locator,framework-probe,prompt-builder,ui-styles,app}.js` | 全部扩展业务逻辑与 Closed Shadow DOM UI |
| **图标与商店素材** | `icons/icon-{16,48,128}.png` · `store-assets/screenshot-*.png` | 图标打入 ZIP；`store-assets/` 仅用于商店后台上传 |
| **自动化测试** | `tests/elements-click.test.js` · `tests/browser.mjs` | 18 项 Node 单元测试 + Chrome 148 端到端回归套件 |
| **验收原始证据** | `tmp/test-runs/phase2-release-audit/`（`.gitignore`） | 完整审计报告、120 次盲测原始数据与候选 ZIP 包 |

---

## 修改后必跑验证（PowerShell）

```powershell
Get-ChildItem background/*.js, content/*.js, tests/*.js, tests/*.mjs | ForEach-Object { node --check $_.FullName; if ($LASTEXITCODE) { throw $_.Name } }
node --test tests/elements-click.test.js
$env:PAGEAI_CHROME = "C:\path\to\chrome.exe"; node tests/browser.mjs
```
