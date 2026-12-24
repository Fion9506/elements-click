/**
 * 元点 (Elements Click) 主控制器（Shadow DOM 零侵入挂载与轻便无状态优先交互闭环）
 * - 默认关闭时对原网页 0 影响；关闭后彻底移除 Shadow Host 与全部事件监听与闭包引用
 * - 轻便无锁、无痕优先：批注默认仅驻留当前标签内存会话（关标签/关浏览器即清），可选 1/7/30 天自动清理
 * - 原生 <dialog>.showModal() 兼容；单一 promptDraft 编辑器状态机；支持自定义导出 .md 目录与「另存为」
 * - 单一委托列表监听 + 分页渐进渲染，1000 条批注下仍保持流畅响应
 */
(async () => {
  const rootNs = (globalThis.__PAGEAI__ = globalThis.__PAGEAI__ || {});
  if (rootNs.close) {
    rootNs.close();
    return { ok: true, active: false, pendingCount: 0 };
  }

  const { i18n, locator, storage, promptBuilder, UI_CSS } = rootNs;

  const LIST_PAGE_SIZE = 60;

  let active = false;
  const controller = new AbortController();
  const previousFocus = document.activeElement;
  const pinCache = new Map();
  let observer = null;
  let refreshTimer = null;
  let hoverRaf = null;
  let hoverPoint = null;
  let lastPointer = null;
  let flashTarget = null;
  let editSnapshot = null;
  let draftMeta = null;
  let returnFocus = null;
  let saving = false;
  let needsRelocation = false;
  let reparentingHost = false;
  const timers = new Set();

  let hostEl = null;
  let shadowRoot = null;
  let dom = {};
  let probeToken = '';

  let notes = [];
  let settings = storage.normalizeSettings(null);
  let pickMode = true;
  let filterOnlyCurrent = true;
  let listRenderLimit = LIST_PAGE_SIZE;
  let draftTarget = null;
  let draftChain = [];
  let editingNoteId = null;
  let clearArmed = false;
  let confirmedScope = null;
  let clearArmTimer = null;
  let settingsOpen = false;
  let clearTracesArmed = false;
  let clearTracesTimer = null;
  let toastTimer = null;
  let lastToastMsg = '';
  let pulseTimer = null;
  let syncRafId = null;
  let unsubscribeStorage = null;
  let lastRenderedHref = '';
  let draftClickPoint = null;
  let lastFloatingPos = null;

  const PAGE_NAV_KEYS = new Set([
    'ArrowLeft',
    'ArrowRight',
    'ArrowUp',
    'ArrowDown',
    'PageUp',
    'PageDown'
  ]);

  /**
   * 固定 Prompt 编辑器单一状态机（null 表示收起）
   * {
   *   mode: 'edit' | 'create',
   *   targetId: string | null,
   *   targetLang: 'zh' | 'en',
   *   isBuiltin: boolean,
   *   baseName: string,
   *   baseTemplate: string,
   *   saving: boolean,
   *   deleteArmed: boolean,
   *   deleteTimer: number | null,
   *   pendingAction: null | { type: 'switch'|'close'|'new'|'exit_new'|'copy', value?: any }
   * }
   */
  let promptDraft = null;

  // 用户手动导入的本地网页/文本参考内容（仅当前会话附加，可一键移除）
  let externalImport = null; // { name: string, content: string }

  function later(callback, ms) {
    const id = setTimeout(() => {
      timers.delete(id);
      if (active) callback();
    }, ms);
    timers.add(id);
    return id;
  }

  function lang() {
    return settings.lang === 'en' ? 'en' : 'zh';
  }

  function tr() {
    return i18n.getStrings(lang());
  }

  function escapeHtml(str) {
    return String(str || '').replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }[ch]));
  }

  function getCurrentPageMeta() {
    const safeUrl = storage.sanitizeUrl(location.href, { stripQuery: true, maskFilePath: true }) || location.origin + location.pathname;
    return {
      pageKey: storage.getPageKey(location.href),
      pageBaseKey: storage.getPageBaseKey(location.href),
      pageUrl: safeUrl,
      pageTitle:
        (document.title || '').trim() ||
        storage.safeDecode(location.pathname.split('/').pop() || tr().mdUntitledPage)
    };
  }

  function getCurrentPagePendingCount() {
    const { pageKey } = getCurrentPageMeta();
    return notes.filter((n) => n.pageKey === pageKey && !n.done).length;
  }

  async function notifyServiceWorkerState() {
    try {
      await chrome.runtime.sendMessage({
        type: 'PAGEAI_STATE',
        active,
        pendingCount: getCurrentPagePendingCount()
      });
    } catch {
      // 忽略扩展重载时的通道关闭错误
    }
  }

  function getAvailableBounds() {
    const vw = window.innerWidth;
    if (!active || settings.drawerCollapsed || !dom.drawer) {
      return { left: 0, right: vw };
    }
    const r = dom.drawer.getBoundingClientRect();
    if (settings.dockSide === 'left') {
      return { left: Math.max(0, r.right), right: vw };
    }
    return { left: 0, right: Math.max(0, r.left) };
  }

  function showToast(msg, nearLimit = false) {
    if (!dom.toast) return;
    let displayMsg = String(msg || '');
    if (nearLimit && displayMsg) {
      displayMsg += ' · ' + tr().nearLimit;
    }
    if (displayMsg === lastToastMsg) displayMsg += '\u00A0';
    lastToastMsg = displayMsg;

    dom.toast.classList.toggle('is-collapsed-pos', Boolean(settings.drawerCollapsed));
    dom.toast.classList.toggle('is-left-pos', settings.dockSide === 'left');
    dom.toast.textContent = '';
    queueMicrotask(() => {
      if (!dom.toast) return;
      dom.toast.textContent = displayMsg;
      dom.toast.classList.add('is-show');
    });
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      if (dom.toast) {
        dom.toast.classList.remove('is-show');
        dom.toast.textContent = '';
      }
    }, 2600);
  }

  function legacyCopy(text) {
    const previous = shadowRoot?.activeElement || document.activeElement;
    const field = document.createElement('textarea');
    field.value = text;
    field.setAttribute('readonly', '');
    field.setAttribute('data-pageai-ignore', 'true');
    field.style.cssText = 'position:fixed;inset-block-start:0;opacity:0;pointer-events:none;';
    if (!shadowRoot) return false;
    shadowRoot.append(field);
    field.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    } finally {
      field.remove();
      if (previous && typeof previous.focus === 'function') {
        try {
          previous.focus({ preventScroll: true });
        } catch {
          // ignore
        }
      }
    }
    return ok;
  }

  async function copyTextReliable(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      // 走降级复制通道（兼容 file:// 与非 HTTPS 站点）
    }
    return legacyCopy(text);
  }

  function downloadFile(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.setAttribute('data-pageai-ignore', 'true');
    shadowRoot.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /* ---------- 原生 <dialog>.showModal() 顶层防惰性挂载 ---------- */
  function getHostMountTarget() {
    try {
      const modals = document.querySelectorAll('dialog:modal');
      if (modals.length) return modals[modals.length - 1];
    } catch {
      // 旧版选择器回退
    }
    return document.documentElement;
  }

  function promoteHostPopover() {
    if (!hostEl || !hostEl.isConnected) return;
    if (hostEl.showPopover) {
      try {
        hostEl.popover = 'manual';
        if (hostEl.matches(':popover-open')) hostEl.hidePopover();
        hostEl.showPopover();
      } catch {
        // 某些场景下 popover 已处于打开态
      }
    }
  }

  function syncHostMount() {
    if (!active || !hostEl) return;
    const target = getHostMountTarget();
    if (!target) return;
    if (hostEl.parentNode !== target || !hostEl.isConnected) {
      reparentingHost = true;
      try {
        target.appendChild(hostEl);
        promoteHostPopover();
        syncZoom();
      } finally {
        reparentingHost = false;
      }
    }
  }

  // getBoundingClientRect 已含页面 zoom 和 transform。仅裁掉滚动容器外的区域。
  function visibleRect(el) {
    if (!el?.isConnected || el.checkVisibility?.({ checkOpacity: true, checkVisibilityCSS: true }) === false) return null;
    let { left, top, right, bottom } = el.getBoundingClientRect();
    let fixed = getComputedStyle(el).position === 'fixed';
    for (let p = el.parentElement; p && p !== document.documentElement; p = p.parentElement) {
      const cs = getComputedStyle(p);
      if (fixed && cs.transform === 'none' && cs.filter === 'none' && cs.perspective === 'none') continue;
      fixed = cs.position === 'fixed';
      if (cs.overflowX === 'visible' && cs.overflowY === 'visible') continue;
      const rect = p.getBoundingClientRect();
      const sx = rect.width / (p.offsetWidth || rect.width || 1);
      const sy = rect.height / (p.offsetHeight || rect.height || 1);
      const x = rect.left + p.clientLeft * sx;
      const y = rect.top + p.clientTop * sy;
      if (cs.overflowX !== 'visible') {
        left = Math.max(left, x);
        right = Math.min(right, x + p.clientWidth * sx);
      }
      if (cs.overflowY !== 'visible') {
        top = Math.max(top, y);
        bottom = Math.min(bottom, y + p.clientHeight * sy);
      }
    }
    return right > left && bottom > top ? { left, top, right, bottom, width: right - left, height: bottom - top } : null;
  }

  function positionBoxOver(boxEl, targetEl, isHover = false) {
    if (!boxEl || !targetEl) return;
    const rect = visibleRect(targetEl);
    if (!rect) {
      boxEl.style.display = 'none';
      return;
    }
    boxEl.style.display = 'block';
    boxEl.style.left = `${rect.left}px`;
    boxEl.style.top = `${rect.top}px`;
    boxEl.style.width = `${rect.width}px`;
    boxEl.style.height = `${rect.height}px`;

    if (isHover && dom.hoverLabel) {
      const avail = getAvailableBounds();
      dom.hoverLabel.classList.toggle('is-inside-top', rect.top < 32);
      dom.hoverLabel.classList.toggle('is-align-right', rect.left > avail.right - 260);
    }
  }

  function hideSelectionVisuals() {
    if (dom.hoverBox) dom.hoverBox.style.display = 'none';
    if (dom.selectedBox) {
      dom.selectedBox.style.display = 'none';
      dom.selectedBox.classList.remove('is-pulse');
    }
  }

  function scheduleOverlaySync() {
    if (!active || syncRafId !== null || (!pinCache.size && !draftTarget && !flashTarget)) return;
    syncRafId = requestAnimationFrame(() => {
      syncRafId = null;
      if (!active) return;
      renderPins();
      const selected = flashTarget || draftTarget?.el;
      if (selected) positionBoxOver(dom.selectedBox, selected);
      if (settings.drawerCollapsed && draftTarget) positionFloatingComposer();
    });
  }

  /* ---------- UI 模板 ---------- */
  function buildTemplate() {
    const tpl = document.createElement('template');
    tpl.innerHTML = `
      <div class="pa-overlay-layer">
        <div class="pa-hover-box" id="paHoverBox">
          <div class="pa-hover-label" id="paHoverLabel"></div>
        </div>
        <div class="pa-selected-box" id="paSelectedBox"></div>
      </div>

      <div class="pa-pins-layer" id="paPinsLayer"></div>
      <div class="pa-float-layer" id="paFloatLayer"></div>

      <button type="button" class="pa-collapsed-tab" id="paCollapsedTab">
        <span class="pa-collapsed-dot"></span>
        <span class="pa-collapsed-label" id="paCollapsedLabel">元点</span>
        <span class="pa-collapsed-count" id="paCollapsedCount">0</span>
      </button>

      <button type="button" class="pa-edge-collapse" id="paBtnCollapse">
        <span class="pa-edge-arrow" id="paCollapseArrow">»</span>
        <span class="pa-edge-text" id="paCollapseText">收起</span>
      </button>

      <aside class="pa-drawer" id="paDrawer" aria-label="Elements Click">
        <header class="pa-header">
          <div class="pa-brand">
            <span class="pa-brand-mark" id="paBrandMark" aria-hidden="true">元</span>
            <div class="pa-brand-title-wrap">
              <div class="pa-brand-title" id="paBrandTitle">元点</div>
              <div class="pa-page-sub" id="paPageSub"></div>
            </div>
          </div>
          <div class="pa-header-actions">
            <button type="button" class="pa-icon-btn" id="paBtnDock">⇄</button>
            <button type="button" class="pa-icon-btn" id="paBtnSettings" aria-expanded="false">⚙</button>
            <button type="button" class="pa-lang-btn" id="paBtnLang">EN</button>
            <button type="button" class="pa-icon-btn" id="paBtnClose">×</button>
          </div>
        </header>

        <div class="pa-quick-guide" id="paQuickGuide"></div>

        <section class="pa-settings-panel" id="paSettingsPanel" hidden>
          <div class="pa-settings-title" id="paSettingsTitle"></div>
          <div class="pa-settings-field">
            <label class="pa-settings-label" id="paRetentionLabel" for="paRetentionSelect"></label>
            <select class="pa-select" id="paRetentionSelect">
              <option value="session"></option>
              <option value="1d"></option>
              <option value="7d"></option>
              <option value="30d"></option>
            </select>
          </div>
          <div class="pa-settings-field">
            <label class="pa-settings-label" id="paShortcutLabel" for="paScopeShortcut"></label>
            <div class="pa-shortcut-row">
              <input type="text" class="pa-input pa-shortcut-input" id="paScopeShortcut" readonly autocomplete="off" spellcheck="false" />
              <button type="button" class="pa-btn-ghost" id="paScopeShortcutReset"></button>
            </div>
            <div class="pa-settings-hint" id="paShortcutHint"></div>
          </div>
          <div class="pa-settings-field">
            <label class="pa-settings-label" id="paExportDirLabel" for="paExportSubdir"></label>
            <input type="text" class="pa-input" id="paExportSubdir" autocomplete="off" spellcheck="false" />
            <div class="pa-settings-hint" id="paExportDirHint"></div>
          </div>
          <label class="pa-check">
            <input type="checkbox" id="paExportSaveAs" />
            <span id="paExportSaveAsText"></span>
          </label>
          <div class="pa-settings-foot">
            <button type="button" class="pa-btn-danger-text" id="paClearAllTraces"></button>
          </div>
        </section>

        <section class="pa-toolbar">
          <div class="pa-row">
            <div class="pa-seg" role="group">
              <button type="button" class="pa-seg-btn" id="paModePick" aria-pressed="true"></button>
              <button type="button" class="pa-seg-btn" id="paModeInteract" aria-pressed="false"></button>
            </div>
            <span class="pa-hint-pill" id="paAltHint"></span>
          </div>
          <div class="pa-row">
            <div class="pa-scope-group">
              <div class="pa-seg" id="paScopeBar" role="group">
                <button type="button" class="pa-seg-btn" id="paScopeFine" aria-pressed="true"></button>
                <button type="button" class="pa-seg-btn" id="paScopeBlock" aria-pressed="false"></button>
              </div>
              <kbd class="pa-kbd-hint" id="paScopeKeyHint"></kbd>
            </div>
            <button type="button" class="pa-btn-ghost" id="paAddPageNote"></button>
          </div>
        </section>

        <div class="pa-composer-slot" id="paComposerSlot">
          <section class="pa-composer" id="paComposer" hidden>
            <div class="pa-target-head">
              <div class="pa-target-tag" id="paTargetTag"></div>
              <div class="pa-composer-head-actions">
                <button type="button" class="pa-float-btn" id="paFloatExpand" hidden>⤢</button>
                <button type="button" class="pa-float-btn" id="paFloatClose" hidden>×</button>
              </div>
            </div>
            <div class="pa-breadcrumb" id="paBreadcrumb"></div>
            <div class="pa-meta-box" id="paMetaBox">
              <div class="pa-meta-comp" id="paMetaComp" hidden></div>
              <div class="pa-meta-sel" id="paMetaSel"></div>
              <div class="pa-meta-quote" id="paMetaQuote"></div>
            </div>
            <textarea class="pa-textarea" id="paInput"></textarea>
            <div class="pa-composer-foot">
              <label class="pa-check">
                <input type="checkbox" id="paIncludeStyles" />
                <span id="paIncludeStylesText"></span>
              </label>
              <div class="pa-btn-row">
                <button type="button" class="pa-btn-ghost" id="paCancelEdit"></button>
                <button type="button" class="pa-btn-primary" id="paSaveBtn"></button>
              </div>
            </div>
          </section>
        </div>

        <div class="pa-list-bar">
          <div class="pa-seg" role="group">
            <button type="button" class="pa-seg-btn" id="paFilterCurrent" aria-pressed="true"></button>
            <button type="button" class="pa-seg-btn" id="paFilterAll" aria-pressed="false"></button>
          </div>
          <div class="pa-list-right">
            <span class="pa-stat" id="paPendingStat"></span>
            <button type="button" class="pa-btn-danger-text" id="paClearBtn"></button>
          </div>
        </div>

        <div class="pa-list" id="paList"></div>

        <footer class="pa-footer">
          <div class="pa-field-row">
            <select class="pa-select" id="paPromptSelect"></select>
            <button type="button" class="pa-btn-ghost" id="paTogglePromptEditor"></button>
          </div>

          <div class="pa-prompt-editor" id="paPromptEditor" hidden>
            <div class="pa-prompt-editor-head">
              <span class="pa-prompt-editing-title" id="paPromptEditingTitle"></span>
              <span class="pa-dirty-badge" id="paPromptDirtyBadge" hidden></span>
            </div>
            <div class="pa-prompt-guard" id="paPromptGuard" hidden>
              <span id="paPromptGuardMsg"></span>
              <div class="pa-prompt-guard-actions">
                <button type="button" class="pa-mini-btn pa-guard-save" id="paPromptGuardSave"></button>
                <button type="button" class="pa-mini-btn" id="paPromptGuardDiscard"></button>
                <button type="button" class="pa-mini-btn" id="paPromptGuardStay"></button>
              </div>
            </div>
            <div class="pa-prompt-tips" id="paPromptTips"></div>
            <input type="text" class="pa-input" id="paPromptNameInput" hidden />
            <textarea class="pa-textarea" id="paPromptTextarea"></textarea>
            <div class="pa-row">
              <div class="pa-btn-row">
                <button type="button" class="pa-btn-primary" id="paPromptSave"></button>
                <button type="button" class="pa-btn-ghost" id="paPromptNew"></button>
              </div>
              <div class="pa-btn-row">
                <button type="button" class="pa-btn-ghost" id="paPromptReset"></button>
                <button type="button" class="pa-btn-danger-text" id="paPromptDelete" hidden></button>
              </div>
            </div>
          </div>

          <div class="pa-field-row">
            <select class="pa-select" id="paDetailSelect">
              <option value="compact"></option>
              <option value="standard"></option>
              <option value="visual"></option>
            </select>
            <select class="pa-select" id="paImportModeSelect">
              <option value="annotations_only"></option>
              <option value="with_element_html"></option>
              <option value="with_page_text"></option>
            </select>
            <button type="button" class="pa-btn-ghost" id="paImportFileBtn"></button>
            <input type="file" id="paFileInput" accept=".json,.html,.htm,.md,.txt" hidden />
          </div>

          <div class="pa-import-chip" id="paImportChip" hidden>
            <span id="paImportChipText"></span>
            <button type="button" id="paClearImportBtn" aria-label="Remove">×</button>
          </div>

          <div class="pa-export-bar">
            <button type="button" class="pa-export-main" id="paCopyBtn"></button>
            <button type="button" class="pa-export-sub" id="paExportMdBtn"></button>
            <button type="button" class="pa-export-sub" id="paExportJsonBtn"></button>
          </div>
        </footer>
      </aside>

      <div class="pa-toast" id="paToast" role="status" aria-live="polite"></div>
    `;
    return tpl;
  }

  /* ---------- 中英文静态文案同步 ---------- */
  function applyStaticStrings() {
    const s = tr();
    hostEl.lang = lang();
    dom.input.setAttribute('aria-label', s.noteLabel);
    dom.promptSelect.setAttribute('aria-label', s.fixedPromptBtn);
    dom.promptNameInput.setAttribute('aria-label', s.promptNamePlaceholder);
    dom.promptTextarea.setAttribute('aria-label', s.fixedPromptBtn);
    dom.detailSelect.setAttribute('aria-label', s.detailLabel);
    dom.importModeSelect.setAttribute('aria-label', s.importLabel);
    dom.clearImportBtn.setAttribute('aria-label', s.removeImport);
    dom.brandTitle.textContent = s.brandTitle;
    dom.brandMark.textContent = s.brandMark;
    dom.collapsedLabel.textContent = s.collapsedLabel;
    dom.drawer.setAttribute('aria-label', s.brandTitle);
    const isLeft = settings.dockSide === 'left';
    dom.btnDock.title = isLeft ? s.dockToRightTitle : s.dockToLeftTitle;
    dom.btnDock.setAttribute('aria-label', dom.btnDock.title);
    dom.btnSettings.title = s.settingsBtnTitle;
    dom.btnSettings.setAttribute('aria-label', s.settingsBtnTitle);
    dom.btnLang.textContent = s.langToggleText;
    dom.btnLang.title = s.langToggleTitle;
    dom.btnLang.setAttribute('aria-label', s.langToggleTitle);
    dom.collapseArrow.textContent = isLeft ? '«' : '»';
    dom.collapseText.textContent = s.collapseBtnText;
    dom.btnCollapse.title = isLeft ? s.collapseTitleLeft : s.collapseTitle;
    dom.btnCollapse.setAttribute('aria-label', dom.btnCollapse.title);
    dom.collapsedTab.setAttribute('aria-label', s.expandAria);
    dom.collapsedTab.title = settings.scopeShortcut
      ? `${s.expandAria} · ${s.scopeShortcutTitle(settings.scopeShortcut)}`
      : s.expandAria;
    dom.btnClose.title = s.closeTitle;
    dom.btnClose.setAttribute('aria-label', s.closeTitle);
    dom.floatExpand.title = s.floatExpandTitle;
    dom.floatExpand.setAttribute('aria-label', s.floatExpandTitle);
    dom.floatClose.title = s.floatCloseTitle;
    dom.floatClose.setAttribute('aria-label', s.floatCloseTitle);
    dom.quickGuide.textContent = s.quickGuide;

    dom.settingsTitle.textContent = s.settingsPanelTitle;
    dom.retentionLabel.textContent = s.retentionLabel;
    dom.retentionSelect.options[0].textContent = s.retentionSession;
    dom.retentionSelect.options[1].textContent = s.retention1d;
    dom.retentionSelect.options[2].textContent = s.retention7d;
    dom.retentionSelect.options[3].textContent = s.retention30d;
    dom.shortcutLabel.textContent = s.shortcutLabel;
    dom.shortcutHint.textContent = s.shortcutHint;
    dom.scopeShortcutReset.textContent = s.shortcutResetBtn;
    dom.exportDirLabel.textContent = s.exportDirLabel;
    dom.exportSubdir.placeholder = s.exportDirPlaceholder;
    dom.exportDirHint.textContent = s.exportDirHint;
    dom.exportSaveAsText.textContent = s.exportSaveAsLabel;
    if (!clearTracesArmed) {
      dom.clearAllTraces.textContent = s.clearAllTracesBtn;
    }

    dom.modePick.textContent = s.modePick;
    dom.modeInteract.textContent = s.modeInteract;
    dom.altHint.textContent = s.altHint;
    dom.scopeFine.textContent = s.scopeFine;
    dom.scopeBlock.textContent = s.scopeBlock;
    const scopeTitle = s.scopeShortcutTitle(settings.scopeShortcut);
    dom.scopeFine.title = scopeTitle;
    dom.scopeBlock.title = scopeTitle;
    dom.scopeKeyHint.textContent = settings.scopeShortcut || '';
    dom.scopeKeyHint.hidden = !settings.scopeShortcut;
    dom.scopeKeyHint.title = scopeTitle;
    dom.addPageNote.textContent = s.addPageNote;

    dom.input.placeholder = s.inputPlaceholder;
    dom.includeStylesText.textContent = s.includeStyles;
    dom.cancelEdit.textContent = s.cancel;
    dom.saveBtn.textContent = editingNoteId ? s.updateNote : s.saveNote;

    if (!clearArmed) {
      dom.clearBtn.textContent = s.clear;
    }

    dom.togglePromptEditor.textContent = s.fixedPromptBtn;
    dom.promptDirtyBadge.textContent = s.promptDirtyBadge;
    dom.promptGuardMsg.textContent = s.promptGuardMsg;
    dom.promptGuardSave.textContent = s.promptGuardSave;
    dom.promptGuardDiscard.textContent = s.promptGuardDiscard;
    dom.promptGuardStay.textContent = s.promptGuardStay;
    dom.promptNameInput.placeholder = s.promptNamePlaceholder;
    dom.promptTextarea.placeholder = s.promptTextareaPlaceholder;
    dom.promptResetBtn.textContent = s.promptReset;

    dom.detailSelect.options[0].textContent = s.detailCompact;
    dom.detailSelect.options[1].textContent = s.detailStandard;
    dom.detailSelect.options[2].textContent = s.detailVisual;

    dom.importModeSelect.options[0].textContent = s.importAnnotationsOnly;
    dom.importModeSelect.options[1].textContent = s.importWithElementHtml;
    dom.importModeSelect.options[2].textContent = s.importWithPageText;

    dom.importFileBtn.textContent = s.importFileBtn;
    dom.importFileBtn.title = s.importFileTitle;
    dom.exportMdBtn.textContent = s.exportMd;
    dom.exportMdBtn.title = settings.exportSaveAs
      ? s.exportMdTitleSaveAs
      : settings.exportSubdir
        ? s.exportMdTitleDir(settings.exportSubdir)
        : s.exportMdTitleDefault;
    dom.exportJsonBtn.textContent = s.backupJson;
  }

  /* ---------- 模式、粒度与轻便无锁持久化 ---------- */
  function setPickMode(enabled) {
    pickMode = Boolean(enabled);
    dom.modePick?.setAttribute('aria-pressed', String(pickMode));
    dom.modeInteract?.setAttribute('aria-pressed', String(!pickMode));
    dom.scopeBar?.classList.toggle('is-disabled', !pickMode);
    dom.scopeFine.disabled = dom.scopeBlock.disabled = !pickMode;
    clearHover();
  }

  async function saveNotesState(nextNotes, { skipRender = false } = {}) {
    try {
      const reply = await storage.saveNotes(nextNotes, settings.retention);
      if (!active) return null;
      notes = reply.notes;
      if (!skipRender) renderAll();
      return reply;
    } catch (err) {
      if (active) showToast(tr()['error' + storage.errorCode(err)]);
      return null;
    }
  }

  async function saveSettingsPatch(patch, { skipRender = false } = {}) {
    try {
      const reply = await storage.saveSettings(patch, { prevSettings: settings, currentNotes: notes });
      if (!active) return null;
      settings = reply.settings;
      notes = reply.notes;
      if (!skipRender) renderAll();
      return reply;
    } catch (err) {
      if (active) {
        renderPromptControls();
        renderSettingsPanel();
        showToast(tr()['error' + storage.errorCode(err)]);
      }
      return null;
    }
  }

  async function setPickScope(scope) {
    clearHover();
    await saveSettingsPatch({ pickScope: scope });
  }

  async function saveShortcutChange(nextShortcut) {
    const res = await saveSettingsPatch({ scopeShortcut: nextShortcut });
    if (!res || !active) return;
    const s = tr();
    showToast(nextShortcut ? s.toastShortcutSaved(nextShortcut) : s.toastShortcutDisabled);
  }

  async function togglePickScopeByShortcut() {
    const nextScope = settings.pickScope === 'block' ? 'fine' : 'block';
    const savedPointer = lastPointer;
    const res = await saveSettingsPatch({ pickScope: nextScope });
    if (!res || !active) return;
    const s = tr();
    const label = nextScope === 'block' ? s.scopeBlock : s.scopeFine;
    showToast(s.toastScopeSwitched(label, settings.scopeShortcut));
    // 立即按新粒度刷新当前鼠标位置的悬浮选框，无需挪动鼠标即可预览边界变化
    if (pickMode && savedPointer?.target?.isConnected && savedPointer.target !== hostEl) {
      let hit = null;
      try {
        hit = locator.resolveTarget(savedPointer.target, savedPointer, nextScope, false, lang());
      } catch {
        hit = null;
      }
      if (hit && dom.hoverLabel) {
        dom.hoverLabel.textContent = hit.label;
        positionBoxOver(dom.hoverBox, hit.el, true);
      } else {
        clearHover();
      }
    }
  }

  async function setDrawerCollapsed(collapsed, { restorePageFocus = false } = {}) {
    if (await saveSettingsPatch({ drawerCollapsed: collapsed })) {
      if (draftTarget) {
        dom.input?.focus({ preventScroll: true });
      } else if (collapsed && restorePageFocus) {
        shadowRoot?.activeElement?.blur?.();
      } else {
        (collapsed ? dom.collapsedTab : dom.btnCollapse)?.focus({ preventScroll: true });
      }
      scheduleOverlaySync();
    }
  }

  async function toggleDockSide() {
    const nextSide = settings.dockSide === 'left' ? 'right' : 'left';
    if (await saveSettingsPatch({ dockSide: nextSide })) {
      scheduleOverlaySync();
      showToast(nextSide === 'left' ? tr().toastDockedLeft : tr().toastDockedRight);
    }
  }

  async function toggleLanguage() {
    const nextLang = lang() === 'zh' ? 'en' : 'zh';
    if (!await saveSettingsPatch({ lang: nextLang }, { skipRender: true })) return;

    // 同步固定 Prompt 编辑器：若未修改且处于内置模板编辑态，平滑切换至新语言版本；若已有草稿则保留并锁定原 targetLang
    if (promptDraft && promptDraft.mode === 'edit') {
      if (!isPromptDirty()) {
        if (promptDraft.isBuiltin) {
          loadPromptIntoDraft(promptDraft.targetId, { resetScroll: false });
        } else {
          promptDraft.targetLang = nextLang;
        }
      }
    }

    if (draftTarget) {
      if (draftTarget.sel === '__PAGE__') {
        draftTarget.label = tr().wholePage;
        draftTarget.shortLabel = tr().wholePage;
      }
      if (!editingNoteId && draftTarget.el && document.contains(draftTarget.el)) {
        const refreshed = locator.describeElement(draftTarget.el, true, lang());
        draftTarget = refreshed;
        draftChain = locator.buildTargetChain(refreshed, lang());
      }
      syncComposerTargetView(draftTarget);
      renderBreadcrumb();
    }
    renderAll();
    showToast(tr().toastLangSwitched);
  }

  /* ---------- 固定 Prompt 编辑器状态机 ---------- */
  function isPromptDirty() {
    if (!promptDraft || !dom.promptTextarea) return false;
    if (promptDraft.mode === 'create') {
      return Boolean((dom.promptNameInput?.value || '').trim() || dom.promptTextarea.value.trim());
    }
    const textChanged = dom.promptTextarea.value !== promptDraft.baseTemplate;
    const nameChanged = !promptDraft.isBuiltin && (dom.promptNameInput?.value || '').trim() !== promptDraft.baseName;
    return textChanged || nameChanged;
  }

  function disarmPromptDelete() {
    if (!promptDraft) return;
    promptDraft.deleteArmed = false;
    if (promptDraft.deleteTimer) {
      clearTimeout(promptDraft.deleteTimer);
      promptDraft.deleteTimer = null;
    }
  }

  function resolvePromptById(id, forLang = lang()) {
    const list = promptBuilder.getAllPrompts({ ...settings, lang: forLang });
    return list.find((p) => p.id === id) || list[0];
  }

  function loadPromptIntoDraft(targetId, { resetScroll = true } = {}) {
    disarmPromptDelete();
    const targetLang = lang();
    const item = resolvePromptById(targetId || settings.activePromptId, targetLang);
    promptDraft = {
      mode: 'edit',
      targetId: item.id,
      targetLang,
      isBuiltin: item.isBuiltin,
      baseName: item.name,
      baseTemplate: item.template,
      saving: false,
      deleteArmed: false,
      deleteTimer: null,
      pendingAction: null
    };
    dom.promptNameInput.value = item.isBuiltin ? '' : item.name;
    dom.promptTextarea.value = item.template;
    if (resetScroll) {
      dom.promptTextarea.setSelectionRange(0, 0);
      dom.promptTextarea.scrollTop = 0;
    }
  }

  function enterCreatePromptMode() {
    disarmPromptDelete();
    promptDraft = {
      mode: 'create',
      targetId: settings.activePromptId,
      targetLang: lang(),
      isBuiltin: false,
      baseName: '',
      baseTemplate: '',
      saving: false,
      deleteArmed: false,
      deleteTimer: null,
      pendingAction: null
    };
    dom.promptNameInput.value = '';
    dom.promptTextarea.value = '';
  }

  function closePromptEditor(focusToggle = false) {
    disarmPromptDelete();
    promptDraft = null;
    renderPromptControls();
    if (focusToggle && dom.togglePromptEditor) {
      dom.togglePromptEditor.focus({ preventScroll: true });
    }
  }

  function updatePromptDirtyUi() {
    if (!promptDraft || !dom.promptDirtyBadge) return;
    const dirty = isPromptDirty();
    dom.promptDirtyBadge.hidden = !dirty;
    if (!dirty && promptDraft.pendingAction) {
      promptDraft.pendingAction = null;
      dom.promptGuard.hidden = true;
    }
    if (promptDraft.mode === 'edit' && promptDraft.isBuiltin) {
      const current = resolvePromptById(promptDraft.targetId, promptDraft.targetLang);
      dom.promptResetBtn.disabled = promptDraft.saving || (!current.isModified && !dirty);
    }
  }

  async function executePromptAction(action) {
    if (!action) return;
    if (action.type === 'switch') {
      const nextId = action.value;
      if (await saveSettingsPatch({ activePromptId: nextId }, { skipRender: true })) {
        if (promptDraft) {
          loadPromptIntoDraft(nextId, { resetScroll: true });
        }
        renderAll();
      }
      return;
    }
    if (action.type === 'close') {
      closePromptEditor(true);
      return;
    }
    if (action.type === 'new') {
      enterCreatePromptMode();
      renderPromptControls();
      dom.promptNameInput.focus();
      return;
    }
    if (action.type === 'exit_new') {
      loadPromptIntoDraft(settings.activePromptId, { resetScroll: true });
      renderPromptControls();
      dom.promptTextarea.focus();
      return;
    }
    if (action.type === 'copy') {
      await performCopyForAi();
    }
  }

  function guardDirtyPromptOrRun(action) {
    if (!promptDraft || !isPromptDirty()) {
      executePromptAction(action);
      return;
    }
    promptDraft.pendingAction = action;
    renderPromptControls();
    dom.promptGuardSave?.focus({ preventScroll: true });
  }

  async function savePrompt(action) {
    if (!promptDraft || promptDraft.saving) return false;
    const s = tr();
    const content = dom.promptTextarea.value.trim();
    const editingLang = promptDraft.targetLang;
    const current = resolvePromptById(promptDraft.targetId, editingLang);
    const patch = {};
    let message = '';
    let nextTargetId = promptDraft.targetId;
    const prevSelStart = dom.promptTextarea.selectionStart;
    const prevSelEnd = dom.promptTextarea.selectionEnd;
    const prevScroll = dom.promptTextarea.scrollTop;

    if (promptDraft.mode === 'create') {
      const name = dom.promptNameInput.value.trim();
      if (!name || !content) {
        showToast(s.toastNeedPromptNameAndBody);
        return false;
      }
      const id = 'custom_' + Date.now();
      patch.customPrompts = [...settings.customPrompts, { id, name, template: content }];
      patch.activePromptId = id;
      nextTargetId = id;
      message = s.toastPromptCreated(name);
    } else if (promptDraft.isBuiltin) {
      patch.promptOverrides = { ...settings.promptOverrides };
      if (action === 'reset' || !content || content === current.defaultTemplate) {
        delete patch.promptOverrides[current.overrideKey];
        if (editingLang === 'zh') delete patch.promptOverrides[current.id];
        message = s.toastPromptReset;
      } else {
        patch.promptOverrides[current.overrideKey] = content;
        message = s.toastPromptSaved;
      }
    } else if (action === 'delete') {
      if (!promptDraft.deleteArmed) {
        promptDraft.deleteArmed = true;
        clearTimeout(promptDraft.deleteTimer);
        promptDraft.deleteTimer = setTimeout(() => {
          disarmPromptDelete();
          if (active) renderPromptControls();
        }, 2800);
        renderPromptControls();
        return false;
      }
      disarmPromptDelete();
      patch.customPrompts = settings.customPrompts.filter((p) => p.id !== current.id);
      patch.activePromptId = 'default_frontend';
      nextTargetId = 'default_frontend';
      message = s.toastPromptDeleted(current.name);
    } else {
      const name = dom.promptNameInput.value.trim() || current.name;
      if (!content) {
        showToast(s.toastPromptEmpty);
        return false;
      }
      patch.customPrompts = settings.customPrompts.map((p) =>
        p.id === current.id ? { ...p, name, template: content } : p
      );
      message = s.toastPromptUpdated(name);
    }

    promptDraft.saving = true;
    renderPromptControls();
    const result = await saveSettingsPatch(patch, { skipRender: true });
    if (!active) return false;
    if (!result) {
      if (promptDraft) {
        promptDraft.saving = false;
        renderPromptControls();
      }
      return false;
    }

    const wasCreate = promptDraft.mode === 'create';
    const switchedPreset = nextTargetId !== promptDraft.targetId || action === 'delete' || action === 'reset';
    loadPromptIntoDraft(nextTargetId, { resetScroll: wasCreate || switchedPreset });
    if (!wasCreate && !switchedPreset) {
      const maxPos = dom.promptTextarea.value.length;
      dom.promptTextarea.setSelectionRange(Math.min(prevSelStart, maxPos), Math.min(prevSelEnd, maxPos));
      dom.promptTextarea.scrollTop = prevScroll;
    }
    renderAll();
    dom.promptTextarea.focus({ preventScroll: true });
    showToast(message, result.nearLimit);
    return true;
  }

  /* ---------- 编辑器与面包屑 ---------- */
  function syncComposerTargetView(target) {
    const s = tr();
    dom.targetTag.textContent = target.label || i18n.getSemanticLabel('element', lang());
    if (target.component) {
      dom.metaComp.hidden = false;
      dom.metaComp.textContent = `${s.labelComp}${target.component}`;
    } else {
      dom.metaComp.hidden = true;
      dom.metaComp.textContent = '';
    }
    dom.metaSel.textContent =
      target.sel === '__PAGE__' ? s.wholePageScope : `${s.labelLoc}${target.sel}`;
    dom.metaQuote.textContent = target.quote
      ? `${s.labelQuote}${lang() === 'en' ? `"${target.quote}"` : `“${target.quote}”`}`
      : target.sel === '__PAGE__'
        ? (target.pageContext || s.wholePageQuoteHint)
        : target.domAnchor
          ? `${s.labelAnchor}${target.domAnchor}`
          : '';

    if (target.el && document.contains(target.el)) {
      positionBoxOver(dom.selectedBox, target.el, false);
    } else if (dom.selectedBox) {
      dom.selectedBox.style.display = 'none';
    }
  }

  function renderBreadcrumb() {
    if (!dom.breadcrumb) return;
    const s = tr();
    dom.breadcrumb.innerHTML = '';
    if (!draftChain.length || draftChain.length <= 1) return;

    draftChain.forEach((item, idx) => {
      if (idx > 0) {
        const sep = document.createElement('span');
        sep.className = 'pa-crumb-sep';
        sep.textContent = '‹';
        dom.breadcrumb.appendChild(sep);
      }
      const btn = document.createElement('button');
      btn.type = 'button';
      const isCurrent = draftTarget === item;
      btn.className = `pa-crumb${isCurrent ? ' is-active' : ''}`;
      btn.dataset.crumbIdx = String(idx);
      btn.textContent = item.shortLabel || item.label;
      btn.title = `${s.switchToPrefix}${item.label}`;
      dom.breadcrumb.appendChild(btn);
    });
  }

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  function positionFloatingComposer() {
    if (!dom.composer || !settings.drawerCollapsed || !draftTarget || dom.composer.hidden) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 12;
    const gap = 10;
    const isLeftDock = settings.dockSide === 'left';
    const safeLeft = isLeftDock && vw > 440 ? 44 : margin;
    const safeRight = !isLeftDock && vw > 440 ? vw - 44 : vw - margin;
    const safeTop = margin;
    const safeBottom = vh - margin;

    const box = dom.composer.getBoundingClientRect();
    const pw = Math.min(box.width || 304, Math.max(200, safeRight - safeLeft));
    const ph = Math.min(box.height || 164, Math.max(120, safeBottom - safeTop));
    const maxLeft = Math.max(safeLeft, safeRight - pw);
    const maxTop = Math.max(safeTop, safeBottom - ph);

    const rect = draftTarget.el ? visibleRect(draftTarget.el) : null;
    let left;
    let top;
    let origin = 'top left';

    if (rect) {
      let preferX = rect.left;
      if (draftClickPoint && rect.width > pw) {
        preferX = clamp(draftClickPoint.x - pw / 2, rect.left, Math.max(rect.left, rect.right - pw));
      }
      const horizX = clamp(preferX, safeLeft, maxLeft);
      const preferY = draftClickPoint ? draftClickPoint.y - ph / 2 : rect.top;
      const vertY = clamp(preferY, safeTop, maxTop);

      if (rect.bottom + gap + ph <= safeBottom) {
        left = horizX;
        top = rect.bottom + gap;
        origin = 'top center';
      } else if (rect.top - gap - ph >= safeTop) {
        left = horizX;
        top = rect.top - gap - ph;
        origin = 'bottom center';
      } else if (rect.left - gap - pw >= safeLeft) {
        left = rect.left - gap - pw;
        top = vertY;
        origin = 'right center';
      } else if (rect.right + gap + pw <= safeRight) {
        left = rect.right + gap;
        top = vertY;
        origin = 'left center';
      } else {
        const cx = draftClickPoint ? draftClickPoint.x : rect.left + rect.width / 2;
        const cy = draftClickPoint ? draftClickPoint.y : rect.top + rect.height / 2;
        left = cx + 14 + pw <= safeRight ? cx + 14 : clamp(cx - pw - 14, safeLeft, maxLeft);
        top = cy + 14 + ph <= safeBottom ? cy + 14 : clamp(cy - ph - 14, safeTop, maxTop);
        origin = 'top left';
      }
    } else if (lastFloatingPos) {
      left = clamp(lastFloatingPos.left, safeLeft, maxLeft);
      top = clamp(lastFloatingPos.top, safeTop, maxTop);
    } else if (draftClickPoint) {
      left = draftClickPoint.x + 14 + pw <= safeRight
        ? draftClickPoint.x + 14
        : clamp(draftClickPoint.x - pw - 14, safeLeft, maxLeft);
      top = draftClickPoint.y + 14 + ph <= safeBottom
        ? draftClickPoint.y + 14
        : clamp(draftClickPoint.y - ph - 14, safeTop, maxTop);
    } else {
      left = clamp(Math.round((safeLeft + safeRight - pw) / 2), safeLeft, maxLeft);
      top = clamp(Math.round(vh * 0.18), safeTop, maxTop);
    }

    dom.composer.style.left = `${Math.round(left)}px`;
    dom.composer.style.top = `${Math.round(top)}px`;
    dom.composer.style.transformOrigin = origin;
    lastFloatingPos = { left, top };
  }

  function syncComposerHost() {
    if (!dom.composer || !dom.composerSlot || !dom.floatLayer) return;
    const shouldFloat = Boolean(settings.drawerCollapsed && draftTarget && !dom.composer.hidden);
    const targetParent = shouldFloat ? dom.floatLayer : dom.composerSlot;
    const focusedEl = shadowRoot && dom.composer.contains(shadowRoot.activeElement)
      ? shadowRoot.activeElement
      : null;
    const selStart = focusedEl === dom.input ? dom.input.selectionStart : null;
    const selEnd = focusedEl === dom.input ? dom.input.selectionEnd : null;

    dom.composer.classList.toggle('is-floating', shouldFloat);
    if (dom.floatExpand) dom.floatExpand.hidden = !shouldFloat;
    if (dom.floatClose) dom.floatClose.hidden = !shouldFloat;

    if (dom.composer.parentNode !== targetParent) {
      targetParent.appendChild(dom.composer);
      if (focusedEl && typeof focusedEl.focus === 'function') {
        focusedEl.focus({ preventScroll: true });
        if (focusedEl === dom.input && selStart !== null) {
          dom.input.setSelectionRange(selStart, selEnd);
        }
      }
    }

    if (shouldFloat) {
      positionFloatingComposer();
    } else {
      dom.composer.style.left = '';
      dom.composer.style.top = '';
      dom.composer.style.transformOrigin = '';
    }
  }

  function openComposer(target, existingNote = null, clickPoint = null) {
    const s = tr();
    if (draftTarget && dom.input.value !== (editSnapshot?.text || '') && dom.input.value.trim()) {
      dom.input.focus({ preventScroll: true });
      showToast(s.finishDraft);
      return;
    }
    if (!settings.drawerCollapsed) {
      // 极矮视口（如 1280×720@150%）下打开批注编辑器时自动收起设置面板与未脏的 Prompt 编辑器，确保底部复制按钮不被裁切
      if (settingsOpen && window.innerHeight < 720) {
        settingsOpen = false;
        renderSettingsPanel();
      }
      if (window.innerHeight < 620 && promptDraft && !isPromptDirty()) {
        closePromptEditor(false);
      }
    }
    if (!draftTarget || !dom.composer.contains(shadowRoot.activeElement)) returnFocus = shadowRoot.activeElement;
    editSnapshot = existingNote;
    draftMeta = getCurrentPageMeta();
    draftClickPoint = clickPoint || null;
    lastFloatingPos = null;
    flashTarget = null;
    draftTarget = target;
    draftChain = existingNote ? [] : locator.buildTargetChain(target, lang());
    editingNoteId = existingNote ? existingNote.id : null;

    dom.composer.hidden = false;
    syncComposerTargetView(target);
    renderBreadcrumb();

    dom.input.value = existingNote ? existingNote.text : '';
    dom.includeStyles.checked = existingNote
      ? Boolean(existingNote.includeStyles)
      : Boolean(settings.defaultIncludeStyles);
    dom.saveBtn.textContent = existingNote ? s.updateNote : s.saveNote;
    syncComposerHost();
    dom.input.focus({ preventScroll: true });
  }

  function closeComposer(restore = true) {
    const focus = returnFocus;
    const id = editingNoteId;
    editSnapshot = returnFocus = draftMeta = null;
    draftClickPoint = null;
    lastFloatingPos = null;
    draftTarget = null;
    draftChain = [];
    editingNoteId = null;
    if (dom.composer) dom.composer.hidden = true;
    if (dom.breadcrumb) dom.breadcrumb.innerHTML = '';
    if (dom.input) dom.input.value = '';
    syncComposerHost();
    if (active && restore) {
      if (settings.drawerCollapsed) {
        // 收起态关闭就近输入框后交还焦点给宿主网页，方向键/空格翻页零阻碍
        shadowRoot?.activeElement?.blur?.();
      } else {
        const fallback = id && Array.from(dom.list.children).find((card) => card.dataset.id === id);
        (focus?.isConnected ? focus : fallback?.querySelector('[data-act="edit"]') || dom.addPageNote).focus({ preventScroll: true });
      }
    }
    if (dom.selectedBox) {
      dom.selectedBox.style.display = 'none';
      dom.selectedBox.classList.remove('is-pulse');
    }
  }

  async function commitComposer() {
    const s = tr();
    if (!draftTarget || saving) return;
    const text = (dom.input?.value || '').trim();
    if (!text) {
      dom.input?.focus();
      showToast(s.toastEmptyInput);
      return;
    }

    const wantStyles = Boolean(dom.includeStyles?.checked);
    const now = Date.now();
    const wasEditing = Boolean(editingNoteId);

    const meta = draftMeta;
    let note;
    if (editSnapshot) {
      note = { ...editSnapshot, text, includeStyles: wantStyles, updatedAt: now };
      if (wantStyles && !note.styles && draftTarget.el) note.styles = locator.captureComputedStyles(draftTarget.el);
    } else {
      const stylesSnapshot = draftTarget.styles;
      note = {
        id: `pa_${now}_${Math.random().toString(36).slice(2, 7)}`,
        pageKey: meta.pageKey,
        pageBaseKey: meta.pageBaseKey,
        pageUrl: meta.pageUrl,
        pageTitle: meta.pageTitle,
        sel: draftTarget.sel,
        matchIndex: Number(draftTarget.matchIndex || 0),
        matchCount: Number(draftTarget.matchCount || 1),
        fallbackSel: draftTarget.fallbackSel || '',
        scopeSel: draftTarget.scopeSel || '',
        tag: draftTarget.tag || '',
        quoteLang: draftTarget.quoteLang || lang(),
        label: draftTarget.label || i18n.getSemanticLabel('element', lang()),
        shortLabel: draftTarget.shortLabel || draftTarget.label || i18n.getSemanticLabel('element', lang()),
        quote: draftTarget.quote || '',
        domAnchor: draftTarget.domAnchor || '',
        landmark: draftTarget.landmark || '',
        component: draftTarget.component || '',
        pageContext: draftTarget.pageContext || '',
        htmlSnippet: draftTarget.htmlSnippet || '',
        styles: stylesSnapshot,
        includeStyles: wantStyles,
        text,
        done: false,
        createdAt: now,
        updatedAt: now
      };
    }

    saving = true;
    const nextNotes = wasEditing
      ? notes.map((n) => (n.id === note.id ? note : n))
      : [...notes, note];
    const ok = await saveNotesState(nextNotes, { skipRender: true });
    if (ok && settings.defaultIncludeStyles !== wantStyles) {
      await saveSettingsPatch({ defaultIncludeStyles: wantStyles }, { skipRender: true });
    }
    saving = false;
    if (!ok || !active) return;
    renderAll();
    if (draftMeta !== meta) return;
    if (text !== dom.input.value.trim()) {
      editingNoteId = note.id;
      editSnapshot = notes.find((n) => n.id === note.id) || note;
      dom.saveBtn.textContent = tr().updateNote;
      return;
    }
    closeComposer();
    showToast(wasEditing ? s.toastUpdated : s.toastSaved, ok.nearLimit);
  }

  /* ---------- 编号图钉与高性能委托列表渲染 ---------- */
  function renderPins() {
    if (!dom.pinsLayer) return;
    const { pageKey } = getCurrentPageMeta();
    const pageNotes = notes.filter((n) => n.pageKey === pageKey && n.sel !== '__PAGE__');
    const avail = getAvailableBounds();
    const vh = window.innerHeight;
    const layout = [];
    const keep = new Set();
    for (const note of pageNotes) {
      keep.add(note.id);
      let entry = pinCache.get(note.id);
      if (!entry) {
        entry = {};
        pinCache.set(note.id, entry);
      }
      if (entry.dirty || entry.note !== note || entry.target?.isConnected === false) {
        entry.dirty = false;
        entry.note = note;
        entry.target = locator.findElementByNote(note);
      }
      const rect = visibleRect(entry.target);
      layout.push({ entry, rect });
    }
    for (const [id, entry] of pinCache) {
      if (!keep.has(id)) {
        entry.pin?.remove();
        pinCache.delete(id);
      }
    }
    const numbers = new Map(notes.filter((n) => n.pageKey === pageKey).map((n, i) => [n.id, i + 1]));
    for (const { entry, rect } of layout) {
      const { note } = entry;
      if (!rect || rect.bottom <= 0 || rect.top >= vh || rect.right <= avail.left || rect.left >= avail.right) {
        entry.pin?.remove();
        continue;
      }
      if (!entry.pin) {
        entry.pin = document.createElement('button');
        entry.pin.type = 'button';
        entry.pin.dataset.pinId = note.id;
      }
      const pin = entry.pin;
      const num = String(numbers.get(note.id));
      if (entry.displayed !== note || pin.textContent !== num) {
        pin.className = 'pa-pin' + (note.done ? ' is-done' : '');
        pin.textContent = num;
        pin.title = '#' + num + ' ' + note.label + ' · ' + String(note.text || '').slice(0, 120);
        pin.setAttribute('aria-label', pin.title);
        entry.displayed = note;
      }
      pin.style.left = Math.max(avail.left + 14, Math.min(avail.right - 14, rect.right - 4)) + 'px';
      pin.style.top = Math.max(14, Math.min(vh - 14, rect.top + 4)) + 'px';
      if (!pin.isConnected) dom.pinsLayer.appendChild(pin);
    }
  }

  function getExportScopeNotes() {
    const { pageKey } = getCurrentPageMeta();
    return filterOnlyCurrent ? notes.filter((n) => n.pageKey === pageKey) : notes;
  }

  function flashHighlightElement(el) {
    if (!el || !dom.selectedBox) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
    flashTarget = el;
    positionBoxOver(dom.selectedBox, el);
    dom.selectedBox.classList.add('is-pulse');
    clearTimeout(pulseTimer);
    pulseTimer = setTimeout(() => {
      flashTarget = null;
      if (dom.selectedBox) {
        dom.selectedBox.classList.remove('is-pulse');
        dom.selectedBox.style.display = 'none';
      }
      scheduleOverlaySync();
    }, 1800);
  }

  function renderList() {
    if (!dom.list) return;
    const s = tr();
    const meta = getCurrentPageMeta();
    lastRenderedHref = location.href;
    if (dom.pageSub) {
      dom.pageSub.textContent = meta.pageTitle;
      dom.pageSub.title = meta.pageUrl;
    }

    const currentNotes = notes.filter((n) => n.pageKey === meta.pageKey);
    const visibleNotes = filterOnlyCurrent ? currentNotes : notes;
    const pendingInScope = visibleNotes.filter((n) => !n.done).length;
    const currentPending = currentNotes.filter((n) => !n.done).length;

    dom.filterCurrent.textContent = `${s.filterCurrent} (${currentNotes.length})`;
    dom.filterAll.textContent = `${s.filterAll} (${notes.length})`;
    dom.pendingStat.textContent = s.pendingStat(pendingInScope);
    dom.collapsedCount.textContent = String(currentPending);

    const hasPageImport = settings.contentImportMode === 'with_page_text' || Boolean(externalImport);
    if (pendingInScope > 0) {
      dom.copyBtn.textContent = s.copyMain(pendingInScope);
    } else if (hasPageImport) {
      dom.copyBtn.textContent = s.copyPageOnly;
    } else {
      dom.copyBtn.textContent = s.copyMain(0);
    }

    const focused = shadowRoot.activeElement;
    const focusCard = focused?.closest('.pa-card')?.dataset.id;
    const focusAction = focused?.dataset.act;
    dom.list.innerHTML = '';

    if (!visibleNotes.length) {
      const empty = document.createElement('div');
      empty.className = 'pa-empty';
      empty.innerHTML = s.emptyHtml;
      dom.list.appendChild(empty);
      renderPins();
      notifyServiceWorkerState();
      return;
    }

    const pageIndexMap = new Map();
    currentNotes.forEach((n, idx) => pageIndexMap.set(n.id, idx + 1));

    const slice = visibleNotes.slice(0, listRenderLimit);
    const htmlParts = [];
    for (let listIdx = 0; listIdx < slice.length; listIdx += 1) {
      const note = slice[listIdx];
      const isCurrent = note.pageKey === meta.pageKey;
      const pinNo = isCurrent ? pageIndexMap.get(note.id) : listIdx + 1;
      const pageChip = !isCurrent
        ? `<div class="pa-card-page" title="${escapeHtml(note.pageUrl)}">${escapeHtml(note.pageTitle || note.pageUrl)}</div>`
        : '';
      const metaRow = note.component
        ? `<div class="pa-card-meta">${escapeHtml(s.labelComp)}${escapeHtml(note.component)}</div>`
        : note.sel && note.sel !== '__PAGE__'
          ? `<div class="pa-card-meta">${escapeHtml(note.sel)}</div>`
          : '';
      const quoteRow = note.quote
        ? `<div class="pa-card-quote">${lang() === 'en' ? `"${escapeHtml(note.quote)}"` : `“${escapeHtml(note.quote)}”`}</div>`
        : '';

      htmlParts.push(`
        <div class="pa-card${note.done ? ' is-done' : ''}" data-id="${escapeHtml(note.id)}">
          <div class="pa-card-top">
            <button type="button" class="pa-card-jump" data-act="jump" title="${escapeHtml(s.jumpTitle)}">
              <span class="pa-card-num">${pinNo}</span>
              <span class="pa-card-label">${escapeHtml(note.label)}</span>
            </button>
            <div class="pa-card-actions">
              <button type="button" class="pa-mini-btn" data-act="toggle">${note.done ? s.actReopen : s.actDone}</button>
              <button type="button" class="pa-mini-btn" data-act="edit">${s.actEdit}</button>
              <button type="button" class="pa-mini-btn" data-act="del">${s.actDel}</button>
            </div>
          </div>
          ${pageChip}
          ${metaRow}
          ${quoteRow}
          <div class="pa-card-note">${escapeHtml(note.text)}</div>
        </div>
      `);
    }

    const remaining = visibleNotes.length - slice.length;
    if (remaining > 0) {
      htmlParts.push(
        `<button type="button" class="pa-load-more" data-act="more">${escapeHtml(s.showMoreNotes(remaining))}</button>`
      );
    }

    dom.list.innerHTML = htmlParts.join('');

    if (focusCard) {
      const card = Array.from(dom.list.children).find((node) => node.dataset.id === focusCard);
      card?.querySelector(focusAction ? `[data-act="${focusAction}"]` : '.pa-card-jump')?.focus({ preventScroll: true });
    }
    renderPins();
    notifyServiceWorkerState();
  }

  /* ---------- 固定 Prompt 定制与导入区渲染 ---------- */
  function renderPromptControls() {
    const s = tr();
    const prompts = promptBuilder.getAllPrompts(settings);
    const activePrompt = promptBuilder.getActivePrompt(settings);
    const isOpen = Boolean(promptDraft);
    const isCreate = isOpen && promptDraft.mode === 'create';

    // 编辑态存在草稿时，下拉选中项锚定在草稿对应的 targetId，防止跨标签更新造成头/体错位
    const displayedSelectId = isOpen && !isCreate && promptDraft.targetId
      ? promptDraft.targetId
      : activePrompt.id;

    dom.togglePromptEditor.setAttribute('aria-expanded', String(isOpen));
    dom.promptSelect.disabled = isCreate || Boolean(promptDraft?.saving);
    dom.promptSelect.innerHTML = '';
    for (const p of prompts) {
      const opt = document.createElement('option');
      opt.value = p.id;
      const tag = p.isBuiltin
        ? (p.isModified ? s.tagBuiltinModified : s.tagBuiltinDefault)
        : s.tagCustom;
      opt.textContent = lang() === 'en' ? `${p.name} (${tag})` : `${p.name}（${tag}）`;
      if (p.id === displayedSelectId) opt.selected = true;
      dom.promptSelect.appendChild(opt);
    }

    dom.detailSelect.value = settings.detailLevel;
    dom.importModeSelect.value = settings.contentImportMode;

    if (externalImport) {
      dom.importChip.hidden = false;
      dom.importChipText.textContent = s.importedChip(externalImport.name, externalImport.content.length);
    } else {
      dom.importChip.hidden = true;
      dom.importChipText.textContent = '';
    }

    if (!isOpen) {
      dom.promptEditor.hidden = true;
      return;
    }

    dom.promptEditor.hidden = false;
    const dirty = isPromptDirty();
    dom.promptDirtyBadge.hidden = !dirty;
    dom.promptGuard.hidden = !promptDraft.pendingAction;

    dom.promptSaveBtn.disabled = promptDraft.saving;
    dom.promptNewBtn.disabled = promptDraft.saving;
    dom.promptDeleteBtn.disabled = promptDraft.saving;

    if (isCreate) {
      dom.promptEditingTitle.textContent = s.promptNew;
      dom.promptTips.innerHTML = s.promptTipsCustomHtml;
      dom.promptNameInput.hidden = false;
      dom.promptResetBtn.hidden = true;
      dom.promptDeleteBtn.hidden = true;
      dom.promptSaveBtn.textContent = s.promptCreateAndUse;
      dom.promptNewBtn.textContent = s.promptCancelNew;
    } else {
      const editingItem = resolvePromptById(promptDraft.targetId, promptDraft.targetLang);
      const langTag = promptDraft.isBuiltin && promptDraft.targetLang !== lang()
        ? ` [${promptDraft.targetLang.toUpperCase()}]`
        : '';
      dom.promptEditingTitle.textContent = `${editingItem.name}${langTag}`;
      dom.promptTips.innerHTML = promptDraft.isBuiltin ? s.promptTipsBuiltinHtml : s.promptTipsCustomHtml;
      dom.promptNameInput.hidden = promptDraft.isBuiltin;
      dom.promptResetBtn.hidden = !promptDraft.isBuiltin;
      dom.promptResetBtn.disabled = promptDraft.saving || (!editingItem.isModified && !dirty);
      dom.promptDeleteBtn.hidden = promptDraft.isBuiltin;
      dom.promptDeleteBtn.textContent = promptDraft.deleteArmed ? s.promptConfirmDelete : s.promptDelete;
      dom.promptDeleteBtn.classList.toggle('is-armed', Boolean(promptDraft.deleteArmed));
      dom.promptSaveBtn.textContent = s.promptSave;
      dom.promptNewBtn.textContent = s.promptNew;
    }
  }

  function disarmClearTraces() {
    clearTracesArmed = false;
    clearTimeout(clearTracesTimer);
    if (dom.clearAllTraces) {
      dom.clearAllTraces.textContent = tr().clearAllTracesBtn;
      dom.clearAllTraces.classList.remove('is-armed');
    }
  }

  function renderSettingsPanel() {
    if (!dom.settingsPanel) return;
    const s = tr();
    dom.settingsPanel.hidden = !settingsOpen;
    dom.btnSettings?.setAttribute('aria-expanded', String(settingsOpen));
    dom.retentionSelect.value = settings.retention;
    if (shadowRoot?.activeElement !== dom.scopeShortcut) {
      dom.scopeShortcut.classList.remove('is-recording');
      dom.scopeShortcut.value = settings.scopeShortcut || s.shortcutDisabled;
    }
    dom.scopeShortcutReset.disabled = settings.scopeShortcut === storage.DEFAULT_SETTINGS.scopeShortcut;
    if (shadowRoot?.activeElement !== dom.exportSubdir) {
      dom.exportSubdir.value = settings.exportSubdir || '';
    }
    dom.exportSaveAs.checked = Boolean(settings.exportSaveAs);
  }

  function renderAll() {
    if (!active) return;
    applyStaticStrings();
    const isLeft = settings.dockSide === 'left';
    dom.scopeFine?.setAttribute('aria-pressed', String(settings.pickScope === 'fine'));
    dom.scopeBlock?.setAttribute('aria-pressed', String(settings.pickScope === 'block'));
    dom.drawer?.classList.toggle('is-collapsed', Boolean(settings.drawerCollapsed));
    dom.drawer?.classList.toggle('is-left', isLeft);
    dom.btnCollapse?.classList.toggle('is-collapsed', Boolean(settings.drawerCollapsed));
    dom.btnCollapse?.classList.toggle('is-left', isLeft);
    dom.collapsedTab?.classList.toggle('is-show', Boolean(settings.drawerCollapsed));
    dom.collapsedTab?.classList.toggle('is-left', isLeft);
    dom.toast?.classList.toggle('is-collapsed-pos', Boolean(settings.drawerCollapsed));
    dom.toast?.classList.toggle('is-left-pos', isLeft);
    syncComposerHost();
    renderSettingsPanel();
    renderPromptControls();
    renderList();
  }

  /* ---------- 构建导出 Markdown 与复制 ---------- */
  function generatePromptMarkdown() {
    const meta = getCurrentPageMeta();
    const scopedNotes = getExportScopeNotes();
    const pageText =
      settings.contentImportMode === 'with_page_text'
        ? locator.extractPageContent(settings.pageTextMaxChars, lang())
        : '';

    return promptBuilder.buildExportMarkdown({
      notes: scopedNotes,
      settings,
      pageTitle: meta.pageTitle,
      pageUrl: meta.pageUrl,
      pageText,
      externalContent: externalImport ? externalImport.content : '',
      externalFileName: externalImport ? externalImport.name : ''
    });
  }

  async function performCopyForAi() {
    const s = tr();
    const md = generatePromptMarkdown();
    if (!md) {
      showToast(s.toastNothingToCopy);
      return;
    }
    const ok = await copyTextReliable(md);
    if (!active) return;
    if (ok) {
      dom.copyBtn.setAttribute('data-copied', '');
      later(() => dom.copyBtn?.removeAttribute('data-copied'), 1400);
      const pendingCount = getExportScopeNotes().filter((n) => !n.done).length;
      showToast(
        pendingCount > 0 ? s.toastCopiedNotes(pendingCount, md.length) : s.toastCopiedPage(md.length)
      );
    } else {
      showToast(s.toastCopyFailed);
    }
  }

  /* ---------- 本地文件导入（JSON 批注/Prompt 或 HTML/MD/TXT 网页内容） ---------- */
  async function handleFileImport(file) {
    if (!file) return;
    const s = tr();
    if (!globalThis.chrome?.runtime?.id) return showToast(s.errorCONTEXT);
    const lowerName = file.name.toLowerCase();
    const isJson = lowerName.endsWith('.json');
    const maxBytes = isJson
      ? Math.min(5 * 1024 * 1024, chrome.storage.local.QUOTA_BYTES)
      : 2 * 1024 * 1024;
    if (file.size > maxBytes) return showToast(s.errorIMPORT);

    let text;
    try { text = await file.text(); } catch { return showToast(s.errorIMPORT); }
    if (!active) return;

    if (isJson) {
      let merged;
      try {
        merged = storage.mergeImportedBackup(text, notes, settings);
      } catch {
        showToast(s.errorIMPORT);
        return;
      }
      const savedSettings = await saveSettingsPatch(merged.settings, { skipRender: true });
      if (!savedSettings) return;
      const savedNotes = await saveNotesState(merged.notes, { skipRender: true });
      if (!savedNotes) return;
      renderAll();
      showToast(
        s.toastImportJsonOk(merged.importedNotesCount, merged.importedPromptsCount),
        Boolean(savedSettings.nearLimit || savedNotes.nearLimit)
      );
      return;
    }

    let extracted = text;
    if (lowerName.endsWith('.html') || lowerName.endsWith('.htm')) {
      try {
        const doc = new DOMParser().parseFromString(text, 'text/html');
        if (!doc || !doc.body) return showToast(s.errorIMPORT);
        doc.body.querySelectorAll(
          'title, script, style, noscript, template, iframe, textarea, select, option, datalist, input, [hidden], [aria-hidden="true"]'
        ).forEach((n) => n.remove());
        // 移除显式隐藏的内联样式节点
        doc.body.querySelectorAll('[style]').forEach((n) => {
          const st = n.getAttribute('style') || '';
          if (/(?:display\s*:\s*none|visibility\s*:\s*(?:hidden|collapse)|opacity\s*:\s*0(?:\s*;|\s*$))/i.test(st)) {
            n.remove();
          }
        });
        extracted = (doc.body.textContent || '')
          .replace(/\s+\n/g, '\n')
          .replace(/[ \t]{2,}/g, ' ')
          .replace(/\n{3,}/g, '\n\n')
          .trim();
      } catch {
        return showToast(s.errorIMPORT);
      }
    }

    const cap = Math.max(4000, settings.pageTextMaxChars * 2);
    const trimmed =
      extracted.length > cap
        ? `${extracted.slice(0, cap)}\n${s.truncatedNote(cap)}`
        : extracted.trim();
    if (!trimmed) {
      showToast(s.toastImportEmpty);
      return;
    }

    externalImport = { name: file.name, content: trimmed };
    renderAll();
    showToast(s.toastImportTextOk(file.name));
  }

  /* ---------- 全局页面事件拦截 ---------- */
  function clearHover() {
    hoverPoint = null;
    if (hoverRaf !== null) cancelAnimationFrame(hoverRaf);
    hoverRaf = null;
    if (dom.hoverBox) dom.hoverBox.style.display = 'none';
  }

  function onDocumentMouseMove(e) {
    if (!active || !pickMode || e.altKey || e.target === hostEl) {
      if (e.target === hostEl) lastPointer = null;
      return clearHover();
    }
    lastPointer = { x: e.clientX, y: e.clientY, target: e.target };
    hoverPoint = lastPointer;
    if (hoverRaf !== null) return;
    hoverRaf = requestAnimationFrame(() => {
      hoverRaf = null;
      if (!hoverPoint?.target?.isConnected) return clearHover();
      let hit = null;
      try {
        hit = locator.resolveTarget(hoverPoint.target, hoverPoint, settings.pickScope, false, lang());
      } catch {
        hit = null;
      }
      if (!hit) return clearHover();
      dom.hoverLabel.textContent = hit.label;
      positionBoxOver(dom.hoverBox, hit.el, true);
    });
  }

  function enterShortcutRecording() {
    if (!active || !settingsOpen || !dom.scopeShortcut?.isConnected) return;
    dom.scopeShortcut.classList.add('is-recording');
    dom.scopeShortcut.value = tr().shortcutRecording;
  }

  function onFocusGuard(e) {
    if (!active || !hostEl || e.target !== hostEl) return;
    e.stopImmediatePropagation();
    if (e.type === 'focus' && shadowRoot?.activeElement === dom.scopeShortcut) {
      enterShortcutRecording();
    }
  }

  function onRootFocusOut(e) {
    if (!active || !hostEl) return;
    if (e.target !== hostEl && e.relatedTarget === hostEl) {
      e.stopPropagation();
    }
  }

  function blockPagePointer(e) {
    if (e.target === hostEl) {
      e.stopImmediatePropagation();
      return;
    }
    if (!pickMode || e.altKey || e.button !== 0 ||
        e.target === document.body || e.target === document.documentElement || locator.isIgnoredElement(e.target)) return;
    e.stopImmediatePropagation();
    if (e.type === 'mousedown') e.preventDefault();
  }

  function onHostTouchGuard(e) {
    if (e.target === hostEl) e.stopImmediatePropagation();
  }

  function onDocumentClick(e) {
    if (!active || e.target === hostEl) return;
    if (!pickMode || e.altKey) {
      later(() => {
        if (active && location.href !== lastRenderedHref) {
          onRouteChange();
        }
      }, 160);
      return;
    }
    if (e.button !== 0) return;
    const target = e.target;
    if (!target || locator.isIgnoredElement(target)) return;

    let hit = null;
    try {
      hit = locator.resolveTarget(target, { x: e.clientX, y: e.clientY }, settings.pickScope, true, lang());
    } catch {
      hit = null;
    }
    if (!hit) return;

    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
    clearHover();
    openComposer(hit, null, { x: e.clientX, y: e.clientY });
  }

  function isEditingControl(el) {
    if (!el) return false;
    const tag = el.localName;
    if (tag === 'textarea' || tag === 'select') return true;
    if (tag === 'input') {
      return !['checkbox', 'radio', 'button', 'submit', 'reset'].includes(el.type);
    }
    return Boolean(el.isContentEditable);
  }

  function onKey(e) {
    const focus = e.target === hostEl ? (shadowRoot?.activeElement || null) : null;

    // 正在设置面板录制「精细/整块」自定义快捷键
    if (e.target === hostEl && focus === dom.scopeShortcut) {
      e.stopImmediatePropagation();
      if (e.type !== 'keydown' || e.isComposing || e.keyCode === 229) return;
      if (['Control', 'Alt', 'Shift', 'Meta'].includes(e.key)) return;
      if (e.key === 'Tab') return;
      e.preventDefault();
      if (e.key === 'Escape') {
        dom.scopeShortcut.blur();
        return;
      }
      if (e.key === 'Backspace' || e.key === 'Delete') {
        dom.scopeShortcut.blur();
        saveShortcutChange('');
        return;
      }
      const combo = storage.eventToShortcut(e);
      if (!combo) {
        showToast(tr().toastShortcutInvalid);
        return;
      }
      dom.scopeShortcut.blur();
      saveShortcutChange(combo);
      return;
    }

    // 点选模式下任意非输入态触发「精细细节 ↔ 整块区域」快捷键（默认 Ctrl+E，支持展开与收起态）
    const inAnyEditor = e.target === hostEl
      ? isEditingControl(focus)
      : (isEditingControl(e.target) || isEditingControl(document.activeElement));
    if (
      e.type === 'keydown' &&
      !e.isComposing &&
      e.keyCode !== 229 &&
      pickMode &&
      settings.scopeShortcut &&
      !inAnyEditor &&
      storage.eventToShortcut(e) === settings.scopeShortcut
    ) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!e.repeat) togglePickScopeByShortcut();
      return;
    }

    if (e.target !== hostEl) {
      if (e.key === 'Alt') clearHover();
      if (e.type === 'keydown' && e.key === 'Escape' && draftTarget && settings.drawerCollapsed && !e.isComposing && e.keyCode !== 229) {
        e.preventDefault();
        e.stopImmediatePropagation();
        closeComposer(true);
      }
      return;
    }
    // 未在输入框或下拉框内编辑时，放行上下左右与翻页键给宿主网页（支持 HTML PPT 键盘翻页）
    if (!isEditingControl(focus) && !e.ctrlKey && !e.metaKey && !e.altKey && PAGE_NAV_KEYS.has(e.key)) {
      return;
    }
    // 在 window 捕获时拦下宿主 document 快捷键，保留浏览器原生输入、Tab 和组合键。
    e.stopImmediatePropagation();
    if (e.type !== 'keydown' || e.isComposing || e.keyCode === 229) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      if (settingsOpen && dom.settingsPanel.contains(focus)) {
        settingsOpen = false;
        disarmClearTraces();
        renderSettingsPanel();
        dom.btnSettings?.focus({ preventScroll: true });
      } else if (promptDraft && (dom.promptEditor.contains(focus) || !draftTarget)) {
        if (promptDraft.pendingAction) {
          promptDraft.pendingAction = null;
          renderPromptControls();
          dom.promptTextarea.focus();
        } else if (promptDraft.mode === 'create') {
          guardDirtyPromptOrRun({ type: 'exit_new' });
        } else {
          guardDirtyPromptOrRun({ type: 'close' });
        }
      } else if (draftTarget) {
        closeComposer();
      } else if (settingsOpen) {
        settingsOpen = false;
        disarmClearTraces();
        renderSettingsPanel();
      } else {
        unmount();
      }
    } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      if (focus === dom.input) {
        e.preventDefault();
        if (!e.repeat && !saving && !dom.saveBtn?.disabled) commitComposer();
      } else if (dom.promptEditor?.contains(focus)) {
        e.preventDefault();
        if (!e.repeat && promptDraft && !promptDraft.saving && !dom.promptSaveBtn?.disabled) {
          savePrompt('save');
        }
      }
    }
  }

  function onViewportChange(e) {
    if (e.target === hostEl) return;
    clearHover();
    scheduleOverlaySync();
  }

  function onRouteChange() {
    if (!active) return;
    disarmClear();
    clearHover();
    flashTarget = null;
    listRenderLimit = LIST_PAGE_SIZE;
    if (!dom.input.value.trim()) closeComposer(false);
    hideSelectionVisuals();
    renderAll();
  }

  function listen(target, type, handler) {
    target?.addEventListener(type, handler, { signal: controller.signal });
  }

  function disarmClear() {
    confirmedScope = null;
    clearArmed = false;
    clearTimeout(clearArmTimer);
    if (dom.clearBtn) {
      dom.clearBtn.textContent = tr().clear;
      dom.clearBtn.classList.remove('is-armed');
    }
  }

  function bindUiEvents() {
    listen(dom.btnDock, 'click', () => toggleDockSide());
    listen(dom.btnSettings, 'click', () => {
      settingsOpen = !settingsOpen;
      if (!settingsOpen) disarmClearTraces();
      if (settingsOpen && window.innerHeight < 680) {
        if (draftTarget && !dom.input.value.trim()) closeComposer(false);
        if (promptDraft && !isPromptDirty()) closePromptEditor(false);
      }
      renderSettingsPanel();
    });
    listen(dom.btnLang, 'click', () => toggleLanguage());
    listen(dom.btnClose, 'click', () => unmount());
    listen(dom.btnCollapse, 'click', (e) => setDrawerCollapsed(true, { restorePageFocus: e.detail > 0 }));
    listen(dom.collapsedTab, 'click', () => setDrawerCollapsed(false));
    listen(dom.floatExpand, 'click', () => setDrawerCollapsed(false));
    listen(dom.floatClose, 'click', () => closeComposer(true));

    /* 数据留痕周期、导出 .md 目录与一键清理痕迹 */
    listen(dom.retentionSelect, 'change', async () => {
      const nextRetention = dom.retentionSelect.value;
      const res = await saveSettingsPatch({ retention: nextRetention });
      if (!res) return;
      const s = tr();
      if (res.clearedLocalHistory) {
        showToast(s.toastRetentionSession);
      } else if (res.prunedCount > 0) {
        showToast(s.toastPrunedExpired(res.prunedCount));
      } else {
        const label = dom.retentionSelect.selectedOptions?.[0]?.textContent || nextRetention;
        showToast(s.toastRetentionSaved(label));
      }
    });

    listen(dom.scopeShortcut, 'focus', enterShortcutRecording);
    listen(dom.scopeShortcut, 'blur', () => {
      dom.scopeShortcut.classList.remove('is-recording');
      dom.scopeShortcut.value = settings.scopeShortcut || tr().shortcutDisabled;
    });
    listen(dom.scopeShortcutReset, 'click', () => {
      saveShortcutChange(storage.DEFAULT_SETTINGS.scopeShortcut);
    });

    const commitExportSubdir = async () => {
      const clean = storage.sanitizeExportSubdir(dom.exportSubdir.value);
      dom.exportSubdir.value = clean;
      if (clean === settings.exportSubdir) return;
      if (await saveSettingsPatch({ exportSubdir: clean })) {
        showToast(tr().toastExportDirSaved(clean));
      }
    };
    listen(dom.exportSubdir, 'change', commitExportSubdir);
    listen(dom.exportSubdir, 'blur', commitExportSubdir);

    listen(dom.exportSaveAs, 'change', async () => {
      const exportSaveAs = Boolean(dom.exportSaveAs.checked);
      if (await saveSettingsPatch({ exportSaveAs })) {
        showToast(tr().toastExportSaveAs(exportSaveAs));
      }
    });

    listen(dom.clearAllTraces, 'click', async () => {
      const s = tr();
      if (!clearTracesArmed) {
        clearTracesArmed = true;
        dom.clearAllTraces.textContent = s.clearAllTracesConfirm;
        dom.clearAllTraces.classList.add('is-armed');
        clearTimeout(clearTracesTimer);
        clearTracesTimer = setTimeout(disarmClearTraces, 3000);
        return;
      }
      disarmClearTraces();
      try {
        await storage.clearAllTraces();
        if (!active) return;
        notes = [];
        closeComposer(false);
        renderAll();
        showToast(s.toastClearedAllTraces);
      } catch (err) {
        if (active) showToast(s['error' + storage.errorCode(err)]);
      }
    });

    listen(dom.modePick, 'click', () => setPickMode(true));
    listen(dom.modeInteract, 'click', () => setPickMode(false));
    listen(dom.scopeFine, 'click', () => setPickScope('fine'));
    listen(dom.scopeBlock, 'click', () => setPickScope('block'));

    listen(dom.addPageNote, 'click', () => {
      const wholeLabel = tr().wholePage;
      const pageCtx = locator.capturePageContext(lang());
      openComposer({
        el: null,
        sel: '__PAGE__',
        matchIndex: 0,
        matchCount: 1,
        fallbackSel: '__PAGE__',
        label: wholeLabel,
        shortLabel: wholeLabel,
        quote: '',
        domAnchor: '',
        landmark: '',
        component: '',
        pageContext: pageCtx.pageContext,
        htmlSnippet: '',
        styles: pageCtx.styles
      });
    });

    listen(dom.breadcrumb, 'click', (e) => {
      const btn = e.target.closest('.pa-crumb');
      if (!btn) return;
      const item = draftChain[Number(btn.dataset.crumbIdx)];
      if (!item) return;
      if (!item.sel && item.el?.isConnected) Object.assign(item, locator.describeElement(item.el, true, lang()));
      if (!item.sel) return showToast(tr().toastNotFound);
      draftTarget = item;
      syncComposerTargetView(item);
      renderBreadcrumb();
      if (settings.drawerCollapsed) positionFloatingComposer();
      dom.input?.focus({ preventScroll: true });
    });

    listen(dom.pinsLayer, 'click', (e) => {
      const pin = e.target.closest('.pa-pin');
      if (!pin) return;
      const entry = pinCache.get(pin.dataset.pinId);
      if (entry?.note) openComposer({ ...entry.note, el: entry.target }, entry.note, { x: e.clientX, y: e.clientY });
    });

    listen(dom.saveBtn, 'click', () => commitComposer());
    listen(dom.cancelEdit, 'click', () => closeComposer());

    listen(dom.filterCurrent, 'click', () => {
      disarmClear();
      filterOnlyCurrent = true;
      listRenderLimit = LIST_PAGE_SIZE;
      dom.filterCurrent.setAttribute('aria-pressed', 'true');
      dom.filterAll.setAttribute('aria-pressed', 'false');
      renderList();
    });

    listen(dom.filterAll, 'click', () => {
      disarmClear();
      filterOnlyCurrent = false;
      listRenderLimit = LIST_PAGE_SIZE;
      dom.filterCurrent.setAttribute('aria-pressed', 'false');
      dom.filterAll.setAttribute('aria-pressed', 'true');
      renderList();
    });

    /* 单一事件委托处理全部批注卡片操作（1000 条批注下 0 逐卡监听开销） */
    listen(dom.list, 'click', async (e) => {
      const btn = e.target.closest('button[data-act]');
      if (!btn) return;
      const act = btn.dataset.act;
      if (act === 'more') {
        listRenderLimit += LIST_PAGE_SIZE;
        renderList();
        return;
      }
      const card = btn.closest('.pa-card');
      const noteId = card?.dataset.id;
      if (!noteId) return;
      const note = notes.find((n) => n.id === noteId);
      if (!note) return;

      const s = tr();
      const meta = getCurrentPageMeta();
      const isCurrent = note.pageKey === meta.pageKey;

      if (act === 'jump') {
        if (!isCurrent) {
          if (note.pageBaseKey && note.pageBaseKey === meta.pageBaseKey && note.pageUrl) {
            try {
              const targetHash = new URL(note.pageUrl).hash;
              if (targetHash && location.hash !== targetHash) {
                location.hash = targetHash;
                later(() => {
                  const elAfter = locator.findElementByNote(note);
                  if (elAfter) flashHighlightElement(elAfter);
                }, 180);
                return;
              }
            } catch {
              // fallback
            }
          }
          showToast(s.toastOtherPage(note.pageTitle || note.pageUrl));
          return;
        }
        if (note.sel === '__PAGE__') {
          showToast(s.toastWholePageNote);
          return;
        }
        const el = locator.findElementByNote(note);
        if (!el) {
          showToast(s.toastNotFound);
          return;
        }
        flashHighlightElement(el);
        return;
      }

      if (act === 'toggle') {
        const nextNotes = notes.map((n) => (n.id === note.id ? { ...n, done: !n.done, updatedAt: Date.now() } : n));
        await saveNotesState(nextNotes);
        return;
      }

      if (act === 'edit') {
        const el = isCurrent ? locator.findElementByNote(note) : null;
        openComposer({ ...note, el }, note);
        return;
      }

      if (act === 'del') {
        const nextNotes = notes.filter((n) => n.id !== note.id);
        if (!await saveNotesState(nextNotes)) return;
        if (editingNoteId === note.id) closeComposer();
        else dom.filterCurrent.focus();
        showToast(s.toastDeleted);
      }
    });

    listen(dom.clearBtn, 'click', async () => {
      const s = tr();
      const scopeNotes = getExportScopeNotes();
      if (!scopeNotes.length) return;
      if (!clearArmed) {
        confirmedScope = scopeNotes;
        clearArmed = true;
        dom.clearBtn.textContent = filterOnlyCurrent ? s.confirmClearPage : s.confirmClearAll;
        dom.clearBtn.classList.add('is-armed');
        clearTimeout(clearArmTimer);
        clearArmTimer = setTimeout(disarmClear, 2800);
        return;
      }

      const removeIds = new Set(confirmedScope.map((item) => item.id));
      disarmClear();
      const nextNotes = notes.filter((n) => !removeIds.has(n.id));
      if (!await saveNotesState(nextNotes)) return;
      if (removeIds.has(editingNoteId)) closeComposer(false);
      showToast(filterOnlyCurrent ? s.toastClearedPage : s.toastClearedAll);
    });

    /* 固定 Prompt 选择与定制（状态机统一管理） */
    listen(dom.promptSelect, 'change', () => {
      const nextId = dom.promptSelect.value;
      if (promptDraft && isPromptDirty()) {
        // 先还原下拉框显示到草稿所属预设，等待用户确认保存或放弃
        dom.promptSelect.value = promptDraft.targetId || settings.activePromptId;
        guardDirtyPromptOrRun({ type: 'switch', value: nextId });
        return;
      }
      executePromptAction({ type: 'switch', value: nextId });
    });

    listen(dom.togglePromptEditor, 'click', () => {
      if (promptDraft) {
        guardDirtyPromptOrRun({ type: 'close' });
        return;
      }
      if (settingsOpen && window.innerHeight < 720) {
        settingsOpen = false;
        renderSettingsPanel();
      }
      if (window.innerHeight < 620 && draftTarget && !dom.input.value.trim()) {
        closeComposer(false);
      }
      loadPromptIntoDraft(settings.activePromptId, { resetScroll: true });
      renderPromptControls();
      dom.promptTextarea.focus();
    });

    listen(dom.promptNewBtn, 'click', () => {
      if (!promptDraft) return;
      if (promptDraft.mode === 'create') {
        guardDirtyPromptOrRun({ type: 'exit_new' });
      } else {
        guardDirtyPromptOrRun({ type: 'new' });
      }
    });

    listen(dom.promptTextarea, 'input', updatePromptDirtyUi);
    listen(dom.promptNameInput, 'input', updatePromptDirtyUi);

    listen(dom.promptGuardSave, 'click', async () => {
      if (!promptDraft) return;
      const pending = promptDraft.pendingAction;
      promptDraft.pendingAction = null;
      const saved = await savePrompt('save');
      if (saved && pending) await executePromptAction(pending);
    });

    listen(dom.promptGuardDiscard, 'click', async () => {
      if (!promptDraft) return;
      const pending = promptDraft.pendingAction;
      promptDraft.pendingAction = null;
      if (pending?.type === 'copy') {
        loadPromptIntoDraft(promptDraft.targetId, { resetScroll: false });
        renderPromptControls();
      }
      await executePromptAction(pending);
    });

    listen(dom.promptGuardStay, 'click', () => {
      if (!promptDraft) return;
      promptDraft.pendingAction = null;
      renderPromptControls();
      dom.promptTextarea.focus();
    });

    listen(dom.promptSaveBtn, 'click', () => savePrompt('save'));
    listen(dom.promptResetBtn, 'click', () => savePrompt('reset'));
    listen(dom.promptDeleteBtn, 'click', () => savePrompt('delete'));

    listen(dom.detailSelect, 'change', () => saveSettingsPatch({ detailLevel: dom.detailSelect.value }));
    listen(dom.importModeSelect, 'change', async () => {
      const contentImportMode = dom.importModeSelect.value;
      if (await saveSettingsPatch({ contentImportMode }) && contentImportMode === 'with_page_text') {
        showToast(tr().toastPageTextEnabled);
      }
    });

    listen(dom.importFileBtn, 'click', () => {
      dom.fileInput.value = '';
      dom.fileInput.click();
    });

    listen(dom.fileInput, 'change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (file) await handleFileImport(file);
    });

    listen(dom.clearImportBtn, 'click', () => {
      externalImport = null;
      renderAll();
      showToast(tr().toastImportRemoved);
    });

    /* 一键复制、导出 .md、备份 .json */
    listen(dom.copyBtn, 'click', () => {
      if (promptDraft && isPromptDirty()) {
        guardDirtyPromptOrRun({ type: 'copy' });
        return;
      }
      performCopyForAi();
    });

    listen(dom.exportMdBtn, 'click', async () => {
      const s = tr();
      const md = generatePromptMarkdown();
      if (!md) {
        showToast(s.toastNothingToExport);
        return;
      }
      const stamp = new Date().toISOString().slice(0, 10);
      const baseName = `elements-click-prompt-${stamp}.md`;
      try {
        const res = await storage.exportDownload({
          filename: baseName,
          content: md,
          mimeType: 'text/markdown;charset=utf-8',
          subdir: settings.exportSubdir,
          saveAs: settings.exportSaveAs
        });
        if (!active) return;
        if (res?.ok) {
          showToast(res.filename && res.filename.includes('/') ? s.toastExportedMdPath(res.filename) : s.toastExportedMd);
          return;
        }
        if (res?.canceled) {
          showToast(s.toastExportCanceled);
          return;
        }
      } catch {
        // 降级到传统浏览器下载
      }
      downloadFile(baseName, md, 'text/markdown;charset=utf-8');
      showToast(s.toastExportedMd);
    });

    listen(dom.exportJsonBtn, 'click', () => {
      const json = storage.buildBackupJson(notes, settings);
      const stamp = new Date().toISOString().slice(0, 10);
      downloadFile(`elements-click-backup-${stamp}.json`, json, 'application/json;charset=utf-8');
      showToast(tr().toastExportedJson);
    });
  }

  /* ---------- 挂载与彻底卸载生命周期 ---------- */
  async function mount() {
    if (active) return;

    const pending = {};
    unsubscribeStorage = storage.subscribeChanges((update) => {
      if (!active) return Object.assign(pending, update);
      if (update.settings) {
        settings = update.settings;
        clearHover();
        if (promptDraft && !isPromptDirty() && promptDraft.mode === 'edit') {
          loadPromptIntoDraft(settings.activePromptId, { resetScroll: false });
        }
      }
      if (update.notes && settings.retention !== 'session') {
        notes = update.notes;
      }
      renderAll();
    });

    const loaded = await storage.loadState();
    settings = pending.settings || loaded.settings;
    notes = (settings.retention !== 'session' && pending.notes) ? pending.notes : loaded.notes;
    const prunedOnOpen = Number(loaded.prunedCount || 0);

    // 清理上一失效上下文遗留的旧宿主（仅直接移除 DOM，不再暴露可被宿主触发的全局 kill 事件）
    const stales = document.querySelectorAll('div[data-pageai-host="1"][data-pageai-ignore="true"]');
    for (const stale of stales) {
      stale.dataset.pageaiReplaced = '1';
      stale.remove();
    }

    probeToken = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '')
      : `${Date.now()}_${Math.random().toString(36).slice(2)}`;

    hostEl = document.createElement('div');
    hostEl.dataset.pageaiHost = '1';
    hostEl.setAttribute('data-pageai-ignore', 'true');
    hostEl.style.cssText = 'position:fixed!important;inset:0!important;z-index:2147483647!important;pointer-events:none!important;margin:0!important;padding:0!important;border:0!important;overflow:visible!important;background:none!important;display:block!important;transform:none!important;';

    rootNs.hostEl = hostEl;
    rootNs.probeToken = probeToken;

    shadowRoot = hostEl.attachShadow({ mode: 'closed' });

    try {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(UI_CSS);
      shadowRoot.adoptedStyleSheets = [sheet];
    } catch {
      const styleEl = document.createElement('style');
      styleEl.textContent = UI_CSS;
      shadowRoot.appendChild(styleEl);
    }

    shadowRoot.appendChild(buildTemplate().content.cloneNode(true));
    getHostMountTarget().appendChild(hostEl);
    promoteHostPopover();
    syncZoom();

    const $ = (id) => shadowRoot.getElementById(id);
    dom = {
      hoverBox: $('paHoverBox'),
      hoverLabel: $('paHoverLabel'),
      selectedBox: $('paSelectedBox'),
      pinsLayer: $('paPinsLayer'),
      floatLayer: $('paFloatLayer'),
      collapsedTab: $('paCollapsedTab'),
      collapsedLabel: $('paCollapsedLabel'),
      collapsedCount: $('paCollapsedCount'),
      drawer: $('paDrawer'),
      brandMark: $('paBrandMark'),
      brandTitle: $('paBrandTitle'),
      pageSub: $('paPageSub'),
      btnDock: $('paBtnDock'),
      btnSettings: $('paBtnSettings'),
      btnLang: $('paBtnLang'),
      btnCollapse: $('paBtnCollapse'),
      collapseArrow: $('paCollapseArrow'),
      collapseText: $('paCollapseText'),
      btnClose: $('paBtnClose'),
      quickGuide: $('paQuickGuide'),
      settingsPanel: $('paSettingsPanel'),
      settingsTitle: $('paSettingsTitle'),
      retentionLabel: $('paRetentionLabel'),
      retentionSelect: $('paRetentionSelect'),
      shortcutLabel: $('paShortcutLabel'),
      scopeShortcut: $('paScopeShortcut'),
      scopeShortcutReset: $('paScopeShortcutReset'),
      shortcutHint: $('paShortcutHint'),
      exportDirLabel: $('paExportDirLabel'),
      exportSubdir: $('paExportSubdir'),
      exportDirHint: $('paExportDirHint'),
      exportSaveAs: $('paExportSaveAs'),
      exportSaveAsText: $('paExportSaveAsText'),
      clearAllTraces: $('paClearAllTraces'),
      modePick: $('paModePick'),
      modeInteract: $('paModeInteract'),
      altHint: $('paAltHint'),
      scopeBar: $('paScopeBar'),
      scopeFine: $('paScopeFine'),
      scopeBlock: $('paScopeBlock'),
      scopeKeyHint: $('paScopeKeyHint'),
      addPageNote: $('paAddPageNote'),
      composerSlot: $('paComposerSlot'),
      composer: $('paComposer'),
      targetTag: $('paTargetTag'),
      floatExpand: $('paFloatExpand'),
      floatClose: $('paFloatClose'),
      breadcrumb: $('paBreadcrumb'),
      metaComp: $('paMetaComp'),
      metaSel: $('paMetaSel'),
      metaQuote: $('paMetaQuote'),
      input: $('paInput'),
      includeStyles: $('paIncludeStyles'),
      includeStylesText: $('paIncludeStylesText'),
      cancelEdit: $('paCancelEdit'),
      saveBtn: $('paSaveBtn'),
      filterCurrent: $('paFilterCurrent'),
      filterAll: $('paFilterAll'),
      pendingStat: $('paPendingStat'),
      clearBtn: $('paClearBtn'),
      list: $('paList'),
      promptSelect: $('paPromptSelect'),
      togglePromptEditor: $('paTogglePromptEditor'),
      promptEditor: $('paPromptEditor'),
      promptEditingTitle: $('paPromptEditingTitle'),
      promptDirtyBadge: $('paPromptDirtyBadge'),
      promptGuard: $('paPromptGuard'),
      promptGuardMsg: $('paPromptGuardMsg'),
      promptGuardSave: $('paPromptGuardSave'),
      promptGuardDiscard: $('paPromptGuardDiscard'),
      promptGuardStay: $('paPromptGuardStay'),
      promptTips: $('paPromptTips'),
      promptNameInput: $('paPromptNameInput'),
      promptTextarea: $('paPromptTextarea'),
      promptSaveBtn: $('paPromptSave'),
      promptNewBtn: $('paPromptNew'),
      promptResetBtn: $('paPromptReset'),
      promptDeleteBtn: $('paPromptDelete'),
      detailSelect: $('paDetailSelect'),
      importModeSelect: $('paImportModeSelect'),
      importFileBtn: $('paImportFileBtn'),
      fileInput: $('paFileInput'),
      importChip: $('paImportChip'),
      importChipText: $('paImportChipText'),
      clearImportBtn: $('paClearImportBtn'),
      copyBtn: $('paCopyBtn'),
      exportMdBtn: $('paExportMdBtn'),
      exportJsonBtn: $('paExportJsonBtn'),
      toast: $('paToast')
    };

    bindUiEvents();

    active = true;
    pickMode = true;
    setPickMode(true);
    renderAll();
    if (prunedOnOpen > 0) {
      showToast(tr().toastPrunedExpired(prunedOnOpen));
    }

    const { signal } = controller;
    const capture = { signal, capture: true };
    window.addEventListener('mousemove', onDocumentMouseMove, capture);
    window.addEventListener('click', onDocumentClick, capture);
    for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup']) {
      window.addEventListener(type, blockPagePointer, capture);
    }
    for (const type of ['touchstart', 'touchend']) {
      window.addEventListener(type, onHostTouchGuard, { ...capture, passive: true });
    }
    for (const type of ['focusin', 'focusout', 'focus']) {
      window.addEventListener(type, onFocusGuard, capture);
    }
    document.documentElement.addEventListener('focusout', onRootFocusOut, { signal });
    for (const type of ['keydown', 'keypress', 'keyup']) window.addEventListener(type, onKey, capture);
    for (const type of ['click', 'input', 'change', 'copy', 'paste']) {
      shadowRoot.addEventListener(type, (e) => e.stopPropagation(), { signal });
    }
    for (const type of ['wheel', 'touchmove']) {
      shadowRoot.addEventListener(type, (e) => e.stopPropagation(), { signal, passive: true });
    }
    window.addEventListener('scroll', onViewportChange, { ...capture, passive: true });
    window.addEventListener('resize', onViewportChange, { signal });
    window.addEventListener('hashchange', onRouteChange, { signal });
    window.addEventListener('popstate', onRouteChange, { signal });
    window.addEventListener('blur', () => {
      lastPointer = null;
      clearHover();
    }, { signal });

    observer = new MutationObserver((records) => {
      if (reparentingHost) return;
      if (hostEl?.dataset.pageaiReplaced === '1') return unmount(false);
      if (!hostEl?.isConnected) {
        if (!globalThis.chrome?.runtime?.id) return unmount(false);
        // 若宿主因所属 <dialog> 被移除而断开，平滑迁回 documentElement 而非意外卸载
        syncHostMount();
      } else {
        // 监测原生 <dialog>.showModal() 打开或关闭，确保抽屉始终处于活动顶层而非惰性态
        const modalChanged = records.some(
          (r) => r.target?.localName === 'dialog' ||
            (r.type === 'childList' && (
              Array.from(r.addedNodes).some((n) => n.nodeType === 1 && (n.localName === 'dialog' || n.querySelector?.('dialog'))) ||
              Array.from(r.removedNodes).some((n) => n.nodeType === 1 && (n.localName === 'dialog' || n.querySelector?.('dialog')))
            ))
        );
        if (modalChanged) syncHostMount();
      }

      if (location.href !== lastRenderedHref) onRouteChange();
      if (records.every((record) => record.target === hostEl)) return;
      if (records.some((record) => record.target === document.documentElement)) syncZoom();
      if (!pinCache.size && !draftTarget && !flashTarget) return;
      needsRelocation ||= records.some((record) =>
        record.type !== 'attributes' || !['style', 'hidden'].includes(record.attributeName));
      if (refreshTimer) return;
      refreshTimer = setTimeout(() => {
        refreshTimer = null;
        if (needsRelocation) {
          for (const entry of pinCache.values()) {
            if (!entry.target?.isConnected || !entry.note.sel.startsWith('#') ||
                !entry.target.matches(entry.note.sel)) entry.dirty = true;
          }
          needsRelocation = false;
        }
        if (draftTarget?.el && !draftTarget.el.isConnected) {
          draftTarget.el = locator.findElementByNote(draftTarget);
          if (!draftTarget.el && dom.selectedBox) dom.selectedBox.style.display = 'none';
        }
        scheduleOverlaySync();
      }, 120);
    });
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['class', 'style', 'id', 'hidden', 'open', 'data-id', 'data-testid']
    });
    if (!settings.drawerCollapsed) {
      dom.modePick.focus({ preventScroll: true });
    }
  }

  function syncZoom() {
    if (!hostEl) return;
    const rootZoom = Number.parseFloat(getComputedStyle(document.documentElement).zoom) || 1;
    hostEl.style.setProperty('zoom', String(1 / rootZoom), 'important');
  }

  function unmount(notify = true) {
    active = false;
    delete rootNs.close;
    delete rootNs.hostEl;
    delete rootNs.probeToken;
    observer?.disconnect();
    observer = null;
    controller.abort();
    unsubscribeStorage?.();
    unsubscribeStorage = null;
    clearHover();
    if (syncRafId !== null) {
      cancelAnimationFrame(syncRafId);
      syncRafId = null;
    }
    for (const id of timers) clearTimeout(id);
    timers.clear();
    clearTimeout(refreshTimer);
    refreshTimer = null;
    clearTimeout(toastTimer);
    clearTimeout(pulseTimer);
    clearTimeout(clearArmTimer);
    clearTimeout(clearTracesTimer);
    settingsOpen = false;
    clearTracesArmed = false;
    disarmPromptDelete();
    pinCache.clear();
    const restore = document.activeElement === hostEl;
    if (hostEl && probeToken) {
      hostEl.dispatchEvent(new Event(`__pa_d_${probeToken}`));
    }
    hostEl?.remove();
    hostEl = shadowRoot = null;
    dom = {};
    draftTarget = null;
    draftChain = [];
    editSnapshot = null;
    draftMeta = null;
    draftClickPoint = null;
    lastFloatingPos = null;
    lastPointer = null;
    flashTarget = null;
    promptDraft = null;
    externalImport = null;
    notes = [];
    probeToken = '';
    if (restore && previousFocus?.isConnected) previousFocus.focus?.({ preventScroll: true });
    if (notify) notifyServiceWorkerState();
  }

  try {
    await mount();
    rootNs.close = () => unmount(false);
    return { ok: true, active, pendingCount: getCurrentPagePendingCount(), probeToken };
  } catch (error) {
    unmount(false);
    return { ok: false, error: storage.errorCode(error) };
  }
})();
