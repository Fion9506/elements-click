/**
 * 元点 (Elements Click) Shadow DOM 隔离样式表
 * 通过 :host { all: initial } 彻底隔绝宿主网页 CSS 继承与污染。
 * 适配 1920×1080、1366×768、1280×720 及 125%/150% 高缩放视口。
 */
(() => {
  const rootNs = (globalThis.__PAGEAI__ = globalThis.__PAGEAI__ || {});

  rootNs.UI_CSS = `
:host {
  all: initial;
  --pa-bg: #ffffff;
  --pa-bg-subtle: #f8fafc;
  --pa-bg-muted: #f1f5f9;
  --pa-border: #e2e8f0;
  --pa-border-strong: #cbd5e1;
  --pa-text: #0f172a;
  --pa-text-sub: #475569;
  --pa-text-muted: #64748b;
  --pa-primary: #2563eb;
  --pa-primary-hover: #1d4ed8;
  --pa-primary-soft: #eff6ff;
  --pa-primary-ring: rgba(37, 99, 235, 0.22);
  --pa-success: #059669;
  --pa-success-soft: #ecfdf5;
  --pa-danger: #dc2626;
  --pa-danger-soft: #fef2f2;
  --pa-amber: #d97706;
  --pa-amber-soft: #fffbeb;
  --pa-drawer-w: 376px;
  --pa-radius: 10px;
  --pa-radius-sm: 7px;
  --pa-shadow: -8px 0 28px rgba(15, 23, 42, 0.12), -1px 0 0 rgba(15, 23, 42, 0.06);
  --pa-font: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
  --pa-mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-family: var(--pa-font);
  color: var(--pa-text);
  font-size: 13px;
  line-height: 1.5;
  direction: ltr;
  color-scheme: light;
  -webkit-font-smoothing: antialiased;
}

:host::backdrop {
  background: transparent;
  pointer-events: none;
}

*, *::before, *::after {
  box-sizing: border-box;
}

[hidden] {
  display: none !important;
}

button, input, textarea, select {
  font-family: inherit;
  font-size: inherit;
  color: inherit;
}

button:disabled, select:disabled {
  opacity: 0.48;
  cursor: not-allowed;
}

:focus-visible {
  outline: 2px solid var(--pa-primary);
  outline-offset: 2px;
}

/* ---------- 浮层：悬浮框、选中框与编号图钉 ---------- */
.pa-overlay-layer {
  position: fixed;
  inset: 0;
  pointer-events: none;
  z-index: 2147483645;
}

.pa-hover-box,
.pa-selected-box {
  position: fixed;
  display: none;
  pointer-events: none;
  border-radius: 4px;
}

.pa-hover-box {
  border: 2px dashed var(--pa-primary);
  background: rgba(37, 99, 235, 0.08);
}

.pa-hover-label {
  position: absolute;
  left: -2px;
  top: -28px;
  max-width: 300px;
  padding: 3px 8px;
  border-radius: 5px;
  background: #0f172a;
  color: #ffffff;
  font-size: 11px;
  font-weight: 500;
  line-height: 1.35;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  box-shadow: 0 4px 12px rgba(15, 23, 42, 0.24);
}

.pa-hover-label.is-inside-top {
  top: 4px;
  left: 4px;
}

.pa-hover-label.is-align-right {
  left: auto;
  right: -2px;
}

.pa-hover-label.is-inside-top.is-align-right {
  right: 4px;
}

.pa-selected-box {
  border: 2px solid var(--pa-primary);
  background: rgba(37, 99, 235, 0.06);
  box-shadow: 0 0 0 4px var(--pa-primary-ring);
}

.pa-selected-box.is-pulse {
  animation: pa-pulse 0.7s ease-out 2;
}

@keyframes pa-pulse {
  0% { box-shadow: 0 0 0 0 rgba(37, 99, 235, 0.48); }
  100% { box-shadow: 0 0 0 12px rgba(37, 99, 235, 0); }
}

.pa-pins-layer {
  position: fixed;
  inset: 0;
  pointer-events: none;
  z-index: 2147483646;
}

.pa-pin {
  position: fixed;
  transform: translate(-50%, -50%);
  min-width: 24px;
  height: 24px;
  padding: 0 5px;
  border-radius: 999px;
  border: 2px solid #ffffff;
  background: var(--pa-primary);
  color: #ffffff;
  font-size: 11px;
  font-weight: 700;
  line-height: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  pointer-events: auto;
  box-shadow: 0 3px 10px rgba(37, 99, 235, 0.36);
  transition: transform 0.14s ease, background-color 0.14s ease;
}

.pa-pin:hover {
  transform: translate(-50%, -50%) scale(1.14);
  background: var(--pa-primary-hover);
}

.pa-pin.is-done {
  background: var(--pa-success);
  opacity: 0.72;
  box-shadow: 0 2px 6px rgba(5, 150, 105, 0.25);
}

/* ---------- 收起态边缘悬浮标签 ---------- */
.pa-collapsed-tab {
  position: fixed;
  right: 0;
  top: 50%;
  transform: translateY(-50%);
  z-index: 2147483647;
  display: none;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 12px 8px;
  border: 1px solid var(--pa-border-strong);
  border-right: none;
  border-radius: 10px 0 0 10px;
  background: var(--pa-bg);
  color: var(--pa-text);
  box-shadow: -4px 4px 18px rgba(15, 23, 42, 0.14);
  cursor: pointer;
  pointer-events: auto;
}

.pa-collapsed-tab.is-show {
  display: flex;
}

.pa-collapsed-tab.is-left {
  left: 0;
  right: auto;
  border-left: none;
  border-right: 1px solid var(--pa-border-strong);
  border-radius: 0 10px 10px 0;
  box-shadow: 4px 4px 18px rgba(15, 23, 42, 0.14);
}

.pa-collapsed-tab:hover {
  background: var(--pa-primary-soft);
  border-color: var(--pa-primary);
  color: var(--pa-primary);
}

.pa-collapsed-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--pa-primary);
}

.pa-collapsed-label {
  writing-mode: vertical-rl;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 1px;
}

.pa-collapsed-count {
  min-width: 20px;
  height: 20px;
  padding: 0 4px;
  border-radius: 999px;
  background: var(--pa-primary);
  color: #ffffff;
  font-size: 11px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

/* ---------- 展开态侧边栏中部外缘「收起」拉手 ---------- */
.pa-edge-collapse {
  position: fixed;
  top: 50%;
  right: calc(min(var(--pa-drawer-w), 92vw) - 1px);
  transform: translateY(-50%);
  z-index: 2147483647;
  width: 28px;
  padding: 12px 4px;
  border: 1px solid rgba(37, 99, 235, 0.36);
  border-right: none;
  border-radius: 10px 0 0 10px;
  background: var(--pa-bg);
  color: var(--pa-primary);
  box-shadow: -4px 4px 16px rgba(15, 23, 42, 0.12);
  cursor: pointer;
  pointer-events: auto;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  transition: background-color 0.14s ease, border-color 0.14s ease, color 0.14s ease, width 0.14s ease;
}

.pa-edge-collapse:hover {
  background: var(--pa-primary);
  border-color: var(--pa-primary);
  color: #ffffff;
  width: 32px;
}

.pa-edge-collapse.is-collapsed {
  display: none;
}

.pa-edge-collapse.is-left {
  left: calc(min(var(--pa-drawer-w), 92vw) - 1px);
  right: auto;
  border-left: none;
  border-right: 1px solid rgba(37, 99, 235, 0.36);
  border-radius: 0 10px 10px 0;
  box-shadow: 4px 4px 16px rgba(15, 23, 42, 0.12);
}

.pa-edge-arrow {
  font-size: 13px;
  font-weight: 800;
  line-height: 1;
}

.pa-edge-text {
  writing-mode: vertical-rl;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 1px;
  line-height: 1;
}

/* ---------- 右侧主批注抽屉 ---------- */
.pa-drawer {
  position: fixed;
  top: 0;
  right: 0;
  width: var(--pa-drawer-w);
  max-width: 92vw;
  height: 100vh;
  max-height: 100vh;
  z-index: 2147483647;
  display: flex;
  flex-direction: column;
  background: var(--pa-bg);
  border-left: 1px solid var(--pa-border);
  box-shadow: var(--pa-shadow);
  pointer-events: auto;
  overflow: hidden;
  overscroll-behavior: contain;
}

.pa-drawer.is-collapsed {
  display: none;
}

.pa-drawer.is-left {
  left: 0;
  right: auto;
  border-left: none;
  border-right: 1px solid var(--pa-border);
  box-shadow: 8px 0 28px rgba(15, 23, 42, 0.12), 1px 0 0 rgba(15, 23, 42, 0.06);
}

/* 收起态就近悬浮输入框浮层 */
.pa-float-layer {
  position: fixed;
  inset: 0;
  pointer-events: none;
  z-index: 2147483647;
}

.pa-composer-slot {
  display: contents;
}

/* 顶部标题栏 */
.pa-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 10px 14px;
  border-bottom: 1px solid var(--pa-border);
  background: var(--pa-bg);
  flex-shrink: 0;
}

.pa-brand {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.pa-brand-mark {
  width: 22px;
  height: 22px;
  border-radius: 6px;
  background: var(--pa-primary);
  color: #ffffff;
  font-size: 11px;
  font-weight: 800;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.pa-brand-title-wrap {
  min-width: 0;
}

.pa-brand-title {
  font-size: 14px;
  font-weight: 700;
  color: var(--pa-text);
  line-height: 1.2;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.pa-page-sub {
  font-size: 11px;
  color: var(--pa-text-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 196px;
}

.pa-header-actions {
  display: flex;
  align-items: center;
  gap: 3px;
  flex-shrink: 0;
}

.pa-icon-btn {
  min-width: 26px;
  min-height: 26px;
  padding: 0 4px;
  border: 1px solid transparent;
  border-radius: 6px;
  background: transparent;
  color: var(--pa-text-sub);
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 13.5px;
  line-height: 1;
  transition: background-color 0.12s ease, color 0.12s ease, scale 0.12s ease;
}

.pa-icon-btn:active,
.pa-btn-primary:active,
.pa-btn-ghost:active,
.pa-float-btn:active {
  scale: 0.97;
}

.pa-icon-btn:hover {
  background: var(--pa-bg-muted);
  color: var(--pa-text);
}

.pa-icon-btn[aria-expanded="true"] {
  background: var(--pa-primary-soft);
  border-color: rgba(37, 99, 235, 0.35);
  color: var(--pa-primary);
}

/* ---------- 轻量清理与导出目录设置面板 ---------- */
.pa-settings-panel {
  flex-shrink: 0;
  padding: 9px 12px 10px;
  border-bottom: 1px solid var(--pa-border);
  background: var(--pa-bg-subtle);
  display: flex;
  flex-direction: column;
  gap: 7px;
  max-height: 44vh;
  overflow-y: auto;
}

.pa-settings-title {
  font-size: 11.5px;
  font-weight: 700;
  color: var(--pa-text);
}

.pa-settings-field {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.pa-settings-label {
  font-size: 11px;
  font-weight: 600;
  color: var(--pa-text-sub);
}

.pa-settings-hint {
  font-size: 10.5px;
  color: var(--pa-text-muted);
  line-height: 1.35;
}

.pa-shortcut-row {
  display: flex;
  align-items: center;
  gap: 6px;
}

.pa-shortcut-input {
  flex: 1 1 auto;
  min-width: 0;
  font-family: var(--pa-mono);
  font-size: 11.5px;
  font-weight: 600;
  text-align: center;
  cursor: pointer;
}

.pa-shortcut-input.is-recording {
  border-color: var(--pa-primary);
  background: var(--pa-primary-soft);
  color: var(--pa-primary);
  box-shadow: 0 0 0 3px var(--pa-primary-ring);
}

.pa-settings-foot {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  padding-top: 2px;
}

.pa-lang-btn {
  min-width: 30px;
  height: 24px;
  padding: 0 7px;
  border: 1px solid var(--pa-border-strong);
  border-radius: 999px;
  background: var(--pa-bg-subtle);
  color: var(--pa-text-sub);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.3px;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.pa-lang-btn:hover {
  border-color: var(--pa-primary);
  color: var(--pa-primary);
  background: var(--pa-primary-soft);
}

.pa-quick-guide {
  padding: 5px 12px;
  border-bottom: 1px solid var(--pa-border);
  background: var(--pa-primary-soft);
  color: var(--pa-primary-hover);
  font-size: 11px;
  font-weight: 500;
  line-height: 1.35;
  text-align: center;
  flex-shrink: 0;
}

/* 模式与粒度工具条 */
.pa-toolbar {
  padding: 8px 14px;
  border-bottom: 1px solid var(--pa-border);
  background: var(--pa-bg-subtle);
  display: flex;
  flex-direction: column;
  gap: 6px;
  flex-shrink: 0;
}

.pa-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

.pa-seg {
  display: inline-flex;
  padding: 2px;
  border-radius: 8px;
  background: var(--pa-bg-muted);
  border: 1px solid var(--pa-border);
}

.pa-seg.is-disabled {
  opacity: 0.45;
  pointer-events: none;
}

.pa-seg-btn {
  border: none;
  background: transparent;
  color: var(--pa-text-sub);
  padding: 4px 9px;
  border-radius: 6px;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
}

.pa-seg-btn[aria-pressed="true"] {
  background: var(--pa-bg);
  color: var(--pa-primary);
  font-weight: 600;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.08);
}

.pa-hint-pill {
  font-size: 11px;
  color: var(--pa-text-muted);
  white-space: nowrap;
}

.pa-scope-group {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.pa-kbd-hint {
  font-family: var(--pa-mono);
  font-size: 10.5px;
  font-weight: 600;
  color: var(--pa-text-sub);
  background: var(--pa-bg);
  border: 1px solid var(--pa-border-strong);
  border-bottom-width: 2px;
  border-radius: 5px;
  padding: 1px 5px;
  line-height: 1.35;
  white-space: nowrap;
  flex-shrink: 0;
}

.pa-btn-ghost {
  border: 1px solid var(--pa-border-strong);
  background: var(--pa-bg);
  color: var(--pa-text-sub);
  padding: 4px 9px;
  border-radius: 6px;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
}

.pa-btn-ghost:hover:not(:disabled) {
  border-color: var(--pa-primary);
  color: var(--pa-primary);
  background: var(--pa-primary-soft);
}

/* 批注编辑器 */
.pa-composer {
  padding: 10px 14px;
  border-bottom: 1px solid var(--pa-border);
  background: #f8fbff;
  display: flex;
  flex-direction: column;
  gap: 7px;
  flex-shrink: 0;
  max-height: 38vh;
  overflow-y: auto;
  overscroll-behavior: contain;
}

.pa-composer.is-floating {
  position: fixed;
  width: 304px;
  max-width: calc(100vw - 24px);
  max-height: min(320px, calc(100vh - 24px));
  padding: 9px 11px 10px;
  gap: 6px;
  border: 1px solid var(--pa-border-strong);
  border-radius: 12px;
  background: var(--pa-bg);
  box-shadow: 0 14px 34px rgba(15, 23, 42, 0.18), 0 2px 8px rgba(15, 23, 42, 0.08);
  pointer-events: auto;
  animation: pa-float-in 140ms ease-out both;
}

@media (prefers-reduced-motion: no-preference) {
  .pa-composer.is-floating {
    animation: pa-float-pop 170ms ease-out both;
  }
}

@keyframes pa-float-in {
  from { opacity: 0; }
}

@keyframes pa-float-pop {
  from { opacity: 0; scale: 0.96; }
}

.pa-composer.is-floating .pa-meta-box {
  display: none;
}

.pa-composer.is-floating .pa-breadcrumb {
  flex-wrap: wrap;
  max-height: 48px;
  overflow-y: auto;
  scrollbar-width: thin;
  gap: 3px;
}

.pa-composer.is-floating .pa-crumb {
  padding: 1px 7px;
  font-size: 10.5px;
}

.pa-composer.is-floating .pa-textarea {
  min-height: 62px;
  max-height: 140px;
}

.pa-composer-head-actions {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  flex-shrink: 0;
}

.pa-float-btn {
  min-width: 22px;
  height: 22px;
  padding: 0 5px;
  border: 1px solid transparent;
  border-radius: 5px;
  background: transparent;
  color: var(--pa-text-muted);
  font-size: 12px;
  line-height: 1;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.pa-float-btn:hover {
  background: var(--pa-bg-muted);
  color: var(--pa-text);
}

.pa-composer > *,
.pa-prompt-editor > *,
.pa-card {
  flex-shrink: 0;
}

.pa-target-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.pa-target-tag {
  font-size: 12px;
  font-weight: 700;
  color: var(--pa-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pa-breadcrumb {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
}

.pa-breadcrumb:empty {
  display: none;
}

.pa-crumb {
  border: 1px solid var(--pa-border-strong);
  background: var(--pa-bg);
  color: var(--pa-text-sub);
  border-radius: 999px;
  padding: 2px 8px;
  font-size: 11px;
  cursor: pointer;
}

.pa-crumb:hover {
  border-color: var(--pa-primary);
  color: var(--pa-primary);
}

.pa-crumb.is-active {
  background: var(--pa-primary);
  border-color: var(--pa-primary);
  color: #ffffff;
  font-weight: 600;
}

.pa-crumb-sep {
  color: var(--pa-text-muted);
  font-size: 11px;
}

.pa-meta-box {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 6px 8px;
  border-radius: var(--pa-radius-sm);
  background: var(--pa-bg);
  border: 1px solid var(--pa-border);
  font-size: 11px;
}

.pa-meta-sel {
  font-family: var(--pa-mono);
  color: var(--pa-text-sub);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.pa-meta-comp {
  font-family: var(--pa-mono);
  color: #7c3aed;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.pa-meta-quote {
  color: var(--pa-text-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.pa-textarea {
  width: 100%;
  min-height: 64px;
  max-height: 150px;
  padding: 7px 10px;
  border: 1px solid var(--pa-border-strong);
  border-radius: var(--pa-radius-sm);
  background: var(--pa-bg);
  color: var(--pa-text);
  resize: vertical;
  outline: none;
  line-height: 1.5;
}

.pa-textarea:focus {
  border-color: var(--pa-primary);
  box-shadow: 0 0 0 3px var(--pa-primary-ring);
}

.pa-composer-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.pa-check {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  color: var(--pa-text-sub);
  cursor: pointer;
  user-select: none;
}

.pa-check input {
  accent-color: var(--pa-primary);
  margin: 0;
}

.pa-btn-row {
  display: flex;
  align-items: center;
  gap: 6px;
}

.pa-btn-primary {
  border: 1px solid var(--pa-primary);
  background: var(--pa-primary);
  color: #ffffff;
  padding: 5px 11px;
  border-radius: 7px;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
}

.pa-btn-primary:hover:not(:disabled) {
  background: var(--pa-primary-hover);
  border-color: var(--pa-primary-hover);
}

/* 列表筛选栏与批注卡片 */
.pa-list-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding: 7px 14px;
  border-bottom: 1px solid var(--pa-border);
  flex-shrink: 0;
}

.pa-list-right {
  display: flex;
  align-items: center;
  gap: 8px;
}

.pa-stat {
  font-size: 11px;
  font-weight: 600;
  color: var(--pa-primary);
  background: var(--pa-primary-soft);
  padding: 2px 7px;
  border-radius: 999px;
}

.pa-btn-danger-text {
  border: none;
  background: transparent;
  color: var(--pa-text-muted);
  font-size: 11px;
  cursor: pointer;
  padding: 3px 6px;
  border-radius: 5px;
  white-space: nowrap;
}

.pa-btn-danger-text:hover:not(:disabled),
.pa-btn-danger-text.is-armed {
  background: var(--pa-danger-soft);
  color: var(--pa-danger);
  font-weight: 600;
}

.pa-list {
  flex: 1 1 auto;
  min-height: 76px;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 8px 14px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.pa-empty {
  margin: 12px 2px;
  padding: 14px 12px;
  border: 1px dashed var(--pa-border-strong);
  border-radius: var(--pa-radius);
  background: var(--pa-bg-subtle);
  color: var(--pa-text-muted);
  text-align: center;
  font-size: 12px;
  line-height: 1.7;
}

.pa-card {
  border: 1px solid var(--pa-border);
  border-radius: var(--pa-radius);
  padding: 8px 10px;
  background: var(--pa-bg);
  display: flex;
  flex-direction: column;
  gap: 4px;
  transition: border-color 0.14s ease, box-shadow 0.14s ease;
}

.pa-card:hover {
  border-color: var(--pa-border-strong);
  box-shadow: 0 2px 8px rgba(15, 23, 42, 0.05);
}

.pa-card.is-done {
  background: var(--pa-bg-subtle);
  opacity: 0.72;
}

.pa-card.is-done .pa-card-note {
  text-decoration: line-through;
  color: var(--pa-text-muted);
}

.pa-card-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 6px;
}

.pa-card-jump {
  border: none;
  background: transparent;
  padding: 0;
  text-align: left;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  color: var(--pa-text);
  font-size: 12px;
  font-weight: 600;
}

.pa-card-jump:hover .pa-card-label {
  color: var(--pa-primary);
}

.pa-card-num {
  min-width: 18px;
  height: 18px;
  padding: 0 4px;
  border-radius: 999px;
  background: var(--pa-primary);
  color: #ffffff;
  font-size: 10px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.pa-card.is-done .pa-card-num {
  background: var(--pa-success);
}

.pa-card-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pa-card-actions {
  display: flex;
  align-items: center;
  gap: 3px;
  flex-shrink: 0;
}

.pa-mini-btn {
  border: 1px solid var(--pa-border);
  background: var(--pa-bg);
  color: var(--pa-text-sub);
  border-radius: 5px;
  padding: 2px 6px;
  font-size: 11px;
  cursor: pointer;
}

.pa-mini-btn:hover {
  border-color: var(--pa-primary);
  color: var(--pa-primary);
}

.pa-mini-btn[data-act="del"]:hover {
  border-color: var(--pa-danger);
  color: var(--pa-danger);
  background: var(--pa-danger-soft);
}

.pa-card-page {
  font-size: 10px;
  color: var(--pa-text-muted);
  background: var(--pa-bg-muted);
  padding: 1px 6px;
  border-radius: 4px;
  align-self: flex-start;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pa-card-meta {
  font-family: var(--pa-mono);
  font-size: 10.5px;
  color: var(--pa-text-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.pa-card-quote {
  font-size: 11.5px;
  color: var(--pa-text-muted);
  border-left: 2px solid var(--pa-border-strong);
  padding-left: 7px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.pa-card-note {
  font-size: 12.5px;
  color: var(--pa-text);
  white-space: pre-wrap;
  word-break: break-word;
}

.pa-load-more {
  width: 100%;
  padding: 6px 10px;
  border: 1px dashed var(--pa-border-strong);
  border-radius: 8px;
  background: var(--pa-bg-subtle);
  color: var(--pa-primary);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}

.pa-load-more:hover {
  background: var(--pa-primary-soft);
  border-color: var(--pa-primary);
}

/* ---------- 底部：固定 Prompt、网页内容导入与一键导出区 ---------- */
.pa-footer {
  border-top: 1px solid var(--pa-border);
  background: var(--pa-bg-subtle);
  padding: 9px 14px 11px;
  display: flex;
  flex-direction: column;
  gap: 7px;
  flex-shrink: 0;
}

.pa-field-row {
  display: flex;
  align-items: center;
  gap: 6px;
}

.pa-select {
  flex: 1 1 auto;
  min-width: 0;
  height: 30px;
  padding: 0 8px;
  border: 1px solid var(--pa-border-strong);
  border-radius: var(--pa-radius-sm);
  background: var(--pa-bg);
  color: var(--pa-text);
  font-size: 12px;
  outline: none;
}

.pa-select:focus {
  border-color: var(--pa-primary);
}

.pa-prompt-editor {
  border: 1px solid var(--pa-border-strong);
  border-radius: var(--pa-radius-sm);
  background: var(--pa-bg);
  padding: 8px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: 34vh;
  overflow-y: auto;
  overscroll-behavior: contain;
}

.pa-prompt-editor-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

.pa-prompt-editing-title {
  font-size: 11.5px;
  font-weight: 700;
  color: var(--pa-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pa-dirty-badge {
  font-size: 10px;
  font-weight: 700;
  color: #92400e;
  background: var(--pa-amber-soft);
  border: 1px solid #fde68a;
  padding: 1px 6px;
  border-radius: 999px;
  white-space: nowrap;
}

.pa-prompt-guard {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 6px 8px;
  border-radius: 6px;
  background: var(--pa-amber-soft);
  border: 1px solid #fcd34d;
  color: #92400e;
  font-size: 11px;
}

.pa-prompt-guard-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}

.pa-prompt-guard .pa-mini-btn {
  font-weight: 600;
}

.pa-prompt-guard .pa-guard-save {
  background: var(--pa-primary);
  border-color: var(--pa-primary);
  color: #ffffff;
}

.pa-prompt-stale {
  padding: 5px 8px;
  border-radius: 6px;
  background: var(--pa-primary-soft);
  border: 1px solid #bfdbfe;
  color: var(--pa-primary-hover);
  font-size: 11px;
}

.pa-prompt-tips {
  font-size: 11px;
  color: var(--pa-text-muted);
  line-height: 1.4;
}

.pa-prompt-tips code {
  font-family: var(--pa-mono);
  background: var(--pa-bg-muted);
  padding: 0 4px;
  border-radius: 3px;
  color: var(--pa-text-sub);
}

.pa-input {
  width: 100%;
  height: 28px;
  padding: 0 8px;
  border: 1px solid var(--pa-border-strong);
  border-radius: 6px;
  background: var(--pa-bg);
  font-size: 12px;
  outline: none;
}

.pa-input:focus {
  border-color: var(--pa-primary);
}

.pa-import-chip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding: 4px 8px;
  border-radius: 6px;
  background: var(--pa-amber-soft);
  border: 1px solid #fde68a;
  color: #92400e;
  font-size: 11px;
}

.pa-import-chip span {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.pa-import-chip button {
  border: none;
  background: transparent;
  color: #92400e;
  cursor: pointer;
  font-weight: 700;
  padding: 0 4px;
}

.pa-export-bar {
  display: flex;
  align-items: center;
  gap: 6px;
}

.pa-export-main {
  flex: 1 1 auto;
  min-height: 34px;
  border: 1px solid var(--pa-primary);
  background: var(--pa-primary);
  color: #ffffff;
  border-radius: 8px;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
}

.pa-export-main:hover {
  background: var(--pa-primary-hover);
}

.pa-export-main[data-copied] {
  background: var(--pa-success);
  border-color: var(--pa-success);
}

.pa-export-sub {
  min-height: 34px;
  padding: 0 9px;
  border: 1px solid var(--pa-border-strong);
  background: var(--pa-bg);
  color: var(--pa-text-sub);
  border-radius: 8px;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
}

.pa-export-sub:hover {
  border-color: var(--pa-primary);
  color: var(--pa-primary);
  background: var(--pa-primary-soft);
}

/* ---------- Toast 状态提示条 ---------- */
.pa-toast {
  position: fixed;
  right: calc(var(--pa-drawer-w) + 16px);
  bottom: 20px;
  z-index: 2147483647;
  max-width: 340px;
  padding: 8px 14px;
  border-radius: 8px;
  background: #0f172a;
  color: #ffffff;
  font-size: 12px;
  font-weight: 500;
  box-shadow: 0 8px 24px rgba(15, 23, 42, 0.24);
  pointer-events: none;
  opacity: 0;
  transform: translateY(6px);
  transition: opacity 0.16s ease, transform 0.16s ease;
}

.pa-toast.is-collapsed-pos {
  right: 48px;
}

.pa-toast.is-left-pos {
  left: calc(var(--pa-drawer-w) + 16px);
  right: auto;
}

.pa-toast.is-left-pos.is-collapsed-pos {
  left: 48px;
  right: auto;
}

.pa-toast.is-show {
  opacity: 1;
  transform: translateY(0);
}

/* ---------- 响应式宽度与小屏高缩放适配 ---------- */
@media (max-width: 1120px) {
  :host {
    --pa-drawer-w: 332px;
  }
  .pa-page-sub {
    max-width: 150px;
  }
}

@media (max-width: 940px) {
  :host {
    --pa-drawer-w: 304px;
  }
  .pa-page-sub {
    max-width: 122px;
  }
  .pa-kbd-hint {
    font-size: 10px;
    padding: 1px 4px;
  }
  .pa-seg-btn {
    padding: 3px 7px;
    font-size: 11.5px;
  }
  .pa-btn-ghost {
    padding: 3px 7px;
    font-size: 11.5px;
  }
}

@media (max-height: 820px) {
  .pa-header, .pa-toolbar, .pa-list-bar, .pa-footer, .pa-composer {
    padding: 6px 12px;
  }
  .pa-composer, .pa-toolbar, .pa-footer {
    gap: 5px;
  }
  .pa-drawer:has(.pa-composer:not([hidden]), .pa-prompt-editor:not([hidden])) .pa-quick-guide {
    display: none;
  }
  .pa-textarea {
    min-height: 54px;
  }
  .pa-list {
    padding-block: 6px;
  }
  .pa-breadcrumb {
    flex-wrap: nowrap;
    overflow-x: auto;
    white-space: nowrap;
    scrollbar-width: none;
  }
  .pa-empty {
    margin: 0;
    padding: 10px;
  }
  .pa-drawer:has(.pa-composer:not([hidden])):has(.pa-prompt-editor:not([hidden])) {
    .pa-composer, .pa-prompt-editor {
      max-height: clamp(110px, calc(50vh - 200px), 185px);
      gap: 4px;
    }
    .pa-target-head, .pa-prompt-tips {
      display: none;
    }
    .pa-meta-box {
      padding: 0;
      background: none;
      border: none;
    }
    .pa-meta-sel, .pa-meta-comp {
      display: none;
    }
    .pa-meta-quote:empty {
      display: none;
    }
    .pa-textarea {
      min-height: 46px;
      height: 50px;
    }
  }
}

/* 针对 1280×720@125%/150% 及 1366×768@150% 等极矮视口，确保主复制按钮绝不裁切 */
@media (max-height: 620px) {
  .pa-quick-guide {
    display: none;
  }
  .pa-header {
    padding: 5px 10px;
  }
  .pa-toolbar {
    padding: 5px 10px;
    gap: 4px;
  }
  .pa-list-bar {
    padding: 4px 10px;
  }
  .pa-footer {
    padding: 6px 10px 7px;
    gap: 4px;
  }
  .pa-select {
    height: 26px;
    font-size: 11.5px;
  }
  .pa-export-main,
  .pa-export-sub {
    min-height: 30px;
    font-size: 12px;
  }
  .pa-composer {
    padding: 6px 10px;
    gap: 4px;
    max-height: 34vh;
  }
  .pa-prompt-editor {
    padding: 6px;
    gap: 4px;
    max-height: 34vh;
  }
  .pa-settings-panel {
    padding: 6px 10px;
    gap: 5px;
    max-height: 36vh;
  }
  .pa-settings-hint {
    display: none;
  }
  .pa-prompt-tips {
    display: none;
  }
  .pa-textarea {
    min-height: 42px;
    height: 48px;
    padding: 5px 8px;
  }
  .pa-list {
    min-height: 54px;
    padding: 5px 10px;
    gap: 6px;
  }
}

@media (max-width: 740px) {
  .pa-toast {
    right: 12px;
    max-width: 85vw;
    bottom: 54px;
  }
  .pa-toast.is-left-pos {
    left: 12px;
    right: auto;
  }
}

@media (prefers-reduced-motion: reduce) {
  .pa-pin,
  .pa-card,
  .pa-toast,
  .pa-icon-btn,
  .pa-edge-collapse {
    transition: none;
  }
  .pa-selected-box.is-pulse,
  .pa-composer.is-floating {
    animation: none;
  }
  .pa-icon-btn:active,
  .pa-btn-primary:active,
  .pa-btn-ghost:active,
  .pa-float-btn:active {
    scale: none;
  }
}
`;
})();
