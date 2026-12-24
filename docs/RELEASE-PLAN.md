# 发布计划与验收留痕 — 元点 (Elements Click) `v1.0.1`

- **产品名称**：元点 · Elements Click（短名 `元点` / `ElemClick`）
- **发布版本**：`v1.0.1`（纯免费开源 · MIT License）
- **目标渠道**：GitHub 公开开源仓库 + Chrome Web Store（全球公开、免费）
- **当前发布判定**：**`READY FOR CWS UPDATE`（`v1.0.1` 修复 Radix UI / JS 焦点陷阱弹窗兼容，全量 `EX-1`~`EX-5` 与真实 `@radix-ui/react-dialog@1.1.15` L4 Smoke 通过，待开发者上传 `ElementsClick-1.0.1.zip` 至 Chrome Web Store）**

---

## 1. 发布阶段与里程碑

| 阶段 | 核心内容 | 状态 | 关键产出 |
| :--- | :--- | :---: | :--- |
| **Phase 1：原型与核心实现** | 零侵入 MV3 架构、Shadow DOM 批注抽屉、双粒度点选、面包屑、框架探针、固定 Prompt 与中英切换 | ✅ 已完成 | 核心源码 + 初版回归测试 |
| **Phase 2：独立专家审查与深度验收** | 三路并行独立审查（Security / QA / Data）、修复全部代码侧 P0/P1/P2 缺陷、原生 `<dialog>` 适配、Prompt 状态机重构、1000 条批注性能优化、**30 例 × 4 组（120 次）真实盲测** | ✅ 已完成 | `tmp/test-runs/phase2-release-audit/PHASE2-REPORT.md` |
| **Phase 3：轻便无状态化、目录导出与品牌定型** | 全面去锁（0 `navigator.locks`）、默认 `chrome.storage.session` 关页即清、1/7/30 天自动清理、新增 `downloads` 自定义 `.md` 目录/另存为、查重定名 **元点 (Elements Click)** + `_locales` 双语、完整开源文档与实拍截图、发布 ZIP | ✅ 已完成 | `ElementsClick-1.0.0.zip`（14 文件）、`README.md`、`docs/GUIDE.md`、`CHROMEWEBSTORE.md`、`store-assets/`、`AGENTS.md` |
| **Phase 4：正式公开上线** | 推送 GitHub 公开仓库、替换真实开发者身份与公开隐私 URL、Chrome Developer Dashboard 提交审核与过审发布 | ⏳ 待用户执行 | GitHub 仓库地址 + Chrome 商店上线链接 |

---

## 2. 技术门禁与实证数据留痕

全部门禁均在真实 Chrome 148 (`Chrome/148.0.7778.96`) 与 Node `v24.14.0` 下实测通过：

| 门禁类别 | 验证方式 | 实测结果 |
| :--- | :--- | :--- |
| **语法与工程约束** | `node --check` 全量脚本 + 静态扫描 | `SYNTAX_OK`；0 `.then()`、0 `eval`/`new Function`、0 `navigator.locks`、0 网络请求 |
| **自动化单元测试** | `node --test tests/elements-click.test.js` | **`18 / 18 PASS`**（覆盖 4 权限、`_locales` 长度与双语 1:1、URL 脱敏、会话与过期清理、路径穿越清洗、DOM/BEM/Tailwind、地标图钉防错挂等） |
| **Chrome 148 端到端回归** | `node tests/browser.mjs` | **`PASS`（0 异常）**（覆盖原 16 项全流程回归 + `v1.0.1` 新增 T1–T12 焦点陷阱、宿主原生 `blur`/React `focusout` 数据完整性、Radix `FocusScope` + `DismissableLayer`、严格 `focus-trap` `Ctrl+Enter` 直调保存、真实滚轮/触控隔离及连续 3 轮 ISOLATED World 监听归零校验） |
| **真实框架与弹窗兼容性** | React 18/19、Vue 3、Next.js 15（开发 + 生产压缩）、原生 `<dialog>.showModal()` 及真实 `@radix-ui/react-dialog@1.1.15` + `react-remove-scroll@2.7.2` | 全部 **`PASS`**（生产构建 0 混淆单字母名泄露；原生模态框先开/后开均 0 惰性；真实 Radix Dialog 下 React 18 `onBlur`、展开/收起输入保存及 RemoveScroll 列表滚轮均 0 异常） |
| **AI 提示词价值盲测** | 39 文件 React 19 应用 × 30 例 Ground-Truth × 4 组 = **120 次真实盲测**（同模型 `gemini-4-hydrogen-tiered-high`） | 唯一选择器率 **`100%`**、超 EOF 虚高行号 **`0%`**；标准档首次修改成功率 **`100%`**、误修改率 **`0%`**、额外无关文件读取 **`-44.9%`**（同名组件/嵌套卡片 **`-60%~-80%`**、总 Token **`-28%~-32%`**） |
| **性能与资源释放** | 9 组视口×缩放 + 100/500/1000 条批注 + 50 次开关循环 | 9/9 视口 **`0` 裁切**；1,000 条筛选 `24.8 ms`（-89%）；50 次开关监听 `0 → 0`、堆内存 `+0.00 MB` |
| **安全与隐私复测** | 独立安全 PoC 复测套件 | URL 凭据/OS 用户名脱敏、隐藏/敏感 DOM 排除、一次性随机令牌隔离、防 DOM Clobbering、防注入边界全通过 |

---

## 3. 发布包规格（14 个运行时文件白名单）

- **最新验收候选包（`v1.0.1`）**：`tmp/test-runs/ElementsClick-1.0.1.zip`（`92,556 bytes`）
- **SHA-256（`v1.0.1`）**：`52CF5DD2AA7BB79DAA8AAA8CCC26611D41FAD02F60D16D502913AF51B18C95ED`
- **历史基线包（`v1.0.0`）**：`tmp/test-runs/phase2-release-audit/ElementsClick-1.0.0.zip`（`91,658 bytes`，SHA-256 `93D0C36E8FC976169577544AEA95E9D5308CECB55CA932D50502B34580C6FE37`）
- **权威可复现打包与校验命令**：见 [`docs/VERIFICATION.md`](./VERIFICATION.md) `EX-5`（任意新打候选包须以 EV 回执绑定对应 `HEAD` 与 SHA-256，不以文件名代替候选身份）。
- **白名单清单（`manifest.json` 位于 ZIP 根目录）**：
  - `manifest.json`
  - `_locales/zh_CN/messages.json`、`_locales/en/messages.json`
  - `background/service-worker.js`
  - `content/{app,framework-probe,i18n,locator,prompt-builder,storage,ui-styles}.js`
  - `icons/icon-{16,48,128}.png`
- **严格排除**：`AGENTS.md`、`docs/`、`store-assets/`、`tests/`、`tmp/`、`README.md`、`PRIVACY.md`、`CHROMEWEBSTORE.md`、`CHANGELOG.md`、`CONTRIBUTING.md`、`SECURITY.md`、`LICENSE`、`.gitignore`。

---

## 4. 上线前执行清单（Phase 4 — 由开发者本人完成）

- [x] 技术代码、测试、安全隐私、商店截图（`store-assets/screenshot-{1,2,3,4}-*.png`）与发布包全部验收通过
- [x] 查重确认 `元点` / `Elements Click` 在 Chrome Web Store 与 GitHub 无直接竞品重名
- [x] `README.md`、`README.en.md`、`docs/GUIDE.md`、`CHROMEWEBSTORE.md`、`PRIVACY.md`、`SECURITY.md`、`CONTRIBUTING.md`、`CHANGELOG.md`、`LICENSE` 与 `AGENTS.md` 索引落档完成，开发者真实信息（`Fion` / `Fion9506` / `chenhaofengCHF@163.com`）已就位
- [x] **步骤 1（GitHub）**：已在 `https://github.com/Fion9506/elements-click` 推送 `v1.0.0`（`ed14c17`）并同步推进 `v1.0.1` 与标签 `v1.0.1`。
- [ ] **步骤 2（验证隐私政策链接）**：无痕窗口确认 `https://github.com/Fion9506/elements-click/blob/main/PRIVACY.md` 公开可访问（本仓库离线核查未发起网络请求，留待外部人工确认）。
- [ ] **步骤 3–4（Chrome Web Store 提交与审核结果确认）**：按 `CHROMEWEBSTORE.md` 上传 14 文件 `ElementsClick-1.0.1.zip` 并确认审核通过上线（若 `v1.0.0` 仍在审核中，需先撤回或待其过审后再传 `1.0.1`）。

---

## 5. 发布后 `v1.0.x` 维护计划

1. **审核反馈响应**：若 Chrome 审核团队对 `downloads` 或 `world: 'MAIN'` 探针要求补充说明，直接参考 `CHROMEWEBSTORE.md` 第三节提供本地零远程代码复现步骤。
2. **首版社区反馈收集**：在 GitHub Issues 跟踪真实站点兼容性（特殊 Shadow DOM、复杂滚动容器、快捷键冲突）与高频 Prompt 模板需求。
3. **可选后续增强（`v1.1.0+` 候选，待社区需求驱动）**：
   - 在真实 Svelte 5 与 Angular 应用中补跑框架探针端到端实测。
   - 如需提升开源可见度，可补充 `.github/workflows/ci.yml` 自动运行 `node --check` 与 `node --test tests/elements-click.test.js`。
