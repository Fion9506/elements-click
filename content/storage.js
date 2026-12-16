/**
 * 元点 (Elements Click) 轻便无锁存储、会话优先留痕控制、自动过期清理与导出路径校验模块
 * - 无状态优先：批注默认仅驻留当前标签页内存会话（chrome.storage.session），关标签/关浏览器自动清空，不落硬盘留痕
 * - 可选定期清理：支持设置「仅本次会话 / 1 天 / 7 天 / 30 天」，打开面板时自动静默清理过期记录
 * - 轻便无锁：彻底移除沉重并发锁与冲突拦截，偏好与固定 Prompt 模板直写 chrome.storage.local
 * - URL 安全脱敏与严格备份导入校验，以及导出子目录安全清洗
 */
(() => {
  const rootNs = (globalThis.__PAGEAI__ = globalThis.__PAGEAI__ || {});

  const NOTES_KEY = 'ec_notes_v1';
  const SETTINGS_KEY = 'ec_settings_v1';

  const RETENTION_TTL_MS = {
    '1d': 24 * 60 * 60 * 1000,
    '7d': 7 * 24 * 60 * 60 * 1000,
    '30d': 30 * 24 * 60 * 60 * 1000
  };
  const VALID_RETENTIONS = new Set(['session', '1d', '7d', '30d']);

  const BUILTIN_PROMPT_IDS = new Set([
    'default_frontend',
    'default_visual',
    'default_copy',
    'default_extract'
  ]);

  const ALLOWED_OVERRIDE_KEYS = new Set([
    'default_frontend',
    'default_visual',
    'default_copy',
    'default_extract',
    'default_frontend:zh',
    'default_frontend:en',
    'default_visual:zh',
    'default_visual:en',
    'default_copy:zh',
    'default_copy:en',
    'default_extract:zh',
    'default_extract:en'
  ]);

  const SENSITIVE_PARAM_RE =
    /(?:^|[_-])(token|access[_-]?token|id[_-]?token|refresh[_-]?token|api[_-]?key|apikey|key|secret|password|passwd|pwd|code|auth|session|sid|jwt|sig|signature|credential|security[_-]?token|email|phone|ticket|nonce|csrf|bearer)$/i;

  const ALLOWED_STYLE_KEYS = [
    'fontSize',
    'fontWeight',
    'lineHeight',
    'color',
    'backgroundColor',
    'size',
    'display',
    'padding',
    'margin',
    'borderRadius'
  ];

  const DEFAULT_SETTINGS = {
    lang: 'zh', // 'zh' | 'en'
    activePromptId: 'default_frontend',
    promptOverrides: {},
    customPrompts: [],
    detailLevel: 'standard', // 'compact' | 'standard' | 'visual'
    contentImportMode: 'annotations_only', // 'annotations_only' | 'with_element_html' | 'with_page_text'
    pageTextMaxChars: 3000,
    defaultIncludeStyles: false,
    pickScope: 'fine', // 'fine' | 'block'
    scopeShortcut: 'Ctrl+E', // 精细/整块切换快捷键（空字符串表示禁用）
    drawerCollapsed: false,
    dockSide: 'right', // 'right' | 'left'
    retention: 'session', // 'session' | '1d' | '7d' | '30d'
    exportSubdir: '', // 位于浏览器默认下载目录下的相对子目录（如 ElementsClick 或 ElementsClick/prompts）
    exportSaveAs: false // 导出 .md 时是否弹出系统「另存为」选择任意目录
  };

  function safeDecode(str) {
    try {
      return decodeURIComponent(str);
    } catch {
      return str;
    }
  }

  function maskLocalUserPath(path) {
    return String(path || '')
      .replace(/^(\/[A-Za-z]:\/Users\/)([^/]+)/i, '$1[user]')
      .replace(/^(\/(?:Users|home)\/)([^/]+)/i, '$1[user]');
  }

  function sanitizeHash(rawHash) {
    if (!rawHash || rawHash.length <= 1) return '';
    const body = rawHash.slice(1);
    if (body.includes('=')) {
      const parts = body.split('&');
      let hasSensitive = false;
      for (const part of parts) {
        const eq = part.indexOf('=');
        if (eq === -1) continue;
        const k = safeDecode(part.slice(0, eq)).trim();
        if (SENSITIVE_PARAM_RE.test(k)) {
          hasSensitive = true;
          break;
        }
      }
      if (hasSensitive) return '';
    }
    return rawHash;
  }

  /**
   * URL 脱敏：移除 Basic Auth 凭据、剥离敏感或全部查询参数、过滤 OAuth Hash Token、掩码本地用户名。
   */
  function sanitizeUrl(rawUrl, options = {}) {
    if (typeof rawUrl !== 'string' || !rawUrl.trim()) return '';
    const stripQuery = options.stripQuery !== false;
    const maskFilePath = options.maskFilePath !== false;
    try {
      const u = new URL(rawUrl.trim());
      if (!['http:', 'https:', 'file:'].includes(u.protocol)) return '';
      u.username = '';
      u.password = '';
      const cleanHash = sanitizeHash(u.hash);
      if (u.protocol === 'file:') {
        const cleanPath = maskFilePath ? maskLocalUserPath(u.pathname) : u.pathname;
        return `file://${u.host}${cleanPath}${cleanHash}`;
      }
      let queryStr = '';
      if (!stripQuery && u.search) {
        const kept = new URLSearchParams();
        for (const [k, v] of u.searchParams.entries()) {
          if (!SENSITIVE_PARAM_RE.test(k)) kept.append(k, v);
        }
        const serialized = kept.toString();
        queryStr = serialized ? `?${serialized}` : '';
      }
      return `${u.origin}${u.pathname}${queryStr}${cleanHash}`;
    } catch {
      return '';
    }
  }

  /**
   * 清洗导出相对子目录（仅允许安全相对目录段，禁止 ..、盘符、前导斜杠与非法字符）
   */
  function sanitizeExportSubdir(raw) {
    if (typeof raw !== 'string') return '';
    const normalized = raw.replace(/\\/g, '/').trim();
    if (!normalized) return '';
    const parts = [];
    for (const seg of normalized.split('/')) {
      let s = seg.trim();
      if (!s || s === '.' || s === '..') continue;
      if (/^[A-Za-z]:/.test(s)) continue;
      s = s.replace(/[<>:"|?*\x00-\x1f]/g, '').replace(/[. ]+$/g, '').trim();
      if (!s || s === '.' || s === '..') continue;
      parts.push(s.slice(0, 48));
      if (parts.length >= 4) break;
    }
    return parts.join('/').slice(0, 120);
  }

  function sanitizeFilenameSegment(rawName) {
    const base = String(rawName || 'elements-click-export.md')
      .replace(/\\/g, '/')
      .split('/')
      .pop()
      .replace(/[<>:"|?*\x00-\x1f]/g, '')
      .replace(/[. ]+$/g, '')
      .trim();
    return base.slice(0, 100) || 'elements-click-export.md';
  }

  function buildExportFilename(filename, subdir = '') {
    const cleanFile = sanitizeFilenameSegment(filename);
    const cleanDir = sanitizeExportSubdir(subdir);
    return cleanDir ? `${cleanDir}/${cleanFile}` : cleanFile;
  }

  // 逐段解码以保留原有中文键，同时脱敏本地 OS 用户名并区分路径内的 %23 与路由分隔符。
  function fileKey(url) {
    const path = maskLocalUserPath(
      url.pathname.split('/').map((part) =>
        safeDecode(part).replace(/%/g, '%25').replace(/#/g, '%23').replace(/\//g, '%2F')
      ).join('/')
    );
    return `file://${url.host}${path}`;
  }

  function getPageKey(rawUrl) {
    const input = rawUrl || (typeof location !== 'undefined' ? location.href : '');
    try {
      const u = new URL(input);
      const hash = sanitizeHash(u.hash);
      if (u.protocol === 'file:') return fileKey(u) + hash;
      return `${u.origin}${u.pathname}${hash}`;
    } catch {
      return String(input || '').split('?')[0];
    }
  }

  function getPageBaseKey(rawUrl) {
    const input = rawUrl || (typeof location !== 'undefined' ? location.href : '');
    try {
      const u = new URL(input);
      if (u.protocol === 'file:') return fileKey(u);
      return `${u.origin}${u.pathname}`;
    } catch {
      return String(input || '').split('#')[0].split('?')[0];
    }
  }

  function sanitizePromptOverrides(raw) {
    const clean = Object.create(null);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    for (const [key, value] of Object.entries(raw)) {
      if (!ALLOWED_OVERRIDE_KEYS.has(key)) continue;
      if (typeof value !== 'string') continue;
      const trimmed = value.slice(0, 8000);
      if (trimmed.trim()) clean[key] = trimmed;
    }
    return { ...clean };
  }

  const SHORTCUT_CODE_MAP = {
    Backquote: '`',
    Minus: '-',
    Equal: '=',
    BracketLeft: '[',
    BracketRight: ']',
    Semicolon: ';',
    Quote: "'",
    Comma: ',',
    Period: '.',
    Slash: '/',
    Space: 'Space'
  };
  const VALID_SHORTCUT_KEYS = new Set([
    ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split(''),
    ...'0123456789'.split(''),
    'F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'F10', 'F11', 'F12',
    '`', '-', '=', '[', ']', ';', "'", ',', '.', '/', 'Space'
  ]);

  function normalizeShortcutKey(rawKey) {
    if (typeof rawKey !== 'string') return '';
    const trimmed = rawKey.trim();
    if (!trimmed) return '';
    if (Object.prototype.hasOwnProperty.call(SHORTCUT_CODE_MAP, trimmed)) {
      return SHORTCUT_CODE_MAP[trimmed];
    }
    if (/^Key[A-Za-z]$/.test(trimmed)) return trimmed.slice(3).toUpperCase();
    if (/^Digit[0-9]$/.test(trimmed)) return trimmed.slice(5);
    const upper = trimmed.toUpperCase();
    if (upper === 'SPACE' || upper === ' ') return 'Space';
    if (VALID_SHORTCUT_KEYS.has(upper)) return upper;
    if (VALID_SHORTCUT_KEYS.has(trimmed)) return trimmed;
    return '';
  }

  /**
   * 规范化快捷键字符串（如 "ctrl+e" -> "Ctrl+E"）。
   * 安全约束：须含 Ctrl / Alt / Meta 至少其一，或为 F1–F12 功能键，防止误绑普通字母阻塞输入与翻页。
   */
  function normalizeShortcut(raw) {
    if (typeof raw !== 'string') return '';
    const parts = raw.split('+').map((s) => s.trim()).filter(Boolean);
    if (!parts.length) return '';
    let ctrl = false;
    let alt = false;
    let shift = false;
    let meta = false;
    let mainKey = '';
    for (const part of parts) {
      const low = part.toLowerCase();
      if (low === 'ctrl' || low === 'control') ctrl = true;
      else if (low === 'alt' || low === 'option') alt = true;
      else if (low === 'shift') shift = true;
      else if (low === 'meta' || low === 'cmd' || low === 'command' || low === 'win') meta = true;
      else if (!mainKey) mainKey = normalizeShortcutKey(part);
      else return '';
    }
    if (!mainKey) return '';
    const isFnKey = /^F(?:[1-9]|1[0-2])$/.test(mainKey);
    if (!ctrl && !alt && !meta && !isFnKey) return '';
    const out = [];
    if (ctrl) out.push('Ctrl');
    if (alt) out.push('Alt');
    if (shift) out.push('Shift');
    if (meta) out.push('Meta');
    out.push(mainKey);
    return out.join('+');
  }

  function eventToShortcut(e) {
    if (!e) return '';
    const rawMain = (e.code && normalizeShortcutKey(e.code)) || normalizeShortcutKey(e.key);
    if (!rawMain) return '';
    const parts = [];
    if (e.ctrlKey) parts.push('Ctrl');
    if (e.altKey) parts.push('Alt');
    if (e.shiftKey) parts.push('Shift');
    if (e.metaKey) parts.push('Meta');
    parts.push(rawMain);
    return normalizeShortcut(parts.join('+'));
  }

  function normalizeSettings(raw) {
    const base = {
      ...DEFAULT_SETTINGS,
      ...(raw && typeof raw === 'object' ? raw : {})
    };
    base.lang = base.lang === 'en' ? 'en' : 'zh';
    base.promptOverrides = sanitizePromptOverrides(base.promptOverrides);
    if (!Array.isArray(base.customPrompts)) {
      base.customPrompts = [];
    } else {
      const seen = new Set(BUILTIN_PROMPT_IDS);
      const cleanPrompts = [];
      for (const p of base.customPrompts) {
        if (!p || typeof p !== 'object' || typeof p.id !== 'string' || typeof p.name !== 'string' || typeof p.template !== 'string') {
          continue;
        }
        const id = p.id.trim().slice(0, 80);
        if (!id || seen.has(id)) continue;
        seen.add(id);
        cleanPrompts.push({
          id,
          name: p.name.trim().slice(0, 64) || (base.lang === 'en' ? 'Custom prompt' : '自定义模板'),
          template: p.template.slice(0, 8000)
        });
        if (cleanPrompts.length >= 60) break;
      }
      base.customPrompts = cleanPrompts;
    }
    if (typeof base.activePromptId !== 'string' || !base.activePromptId.trim()) {
      base.activePromptId = 'default_frontend';
    }
    if (!['compact', 'standard', 'visual'].includes(base.detailLevel)) {
      base.detailLevel = 'standard';
    }
    if (!['annotations_only', 'with_element_html', 'with_page_text'].includes(base.contentImportMode)) {
      base.contentImportMode = 'annotations_only';
    }
    base.pageTextMaxChars = Math.max(400, Math.min(20000, Number(base.pageTextMaxChars) || 3000));
    base.defaultIncludeStyles = Boolean(base.defaultIncludeStyles);
    base.pickScope = base.pickScope === 'block' ? 'block' : 'fine';
    if (raw && typeof raw === 'object' && Object.prototype.hasOwnProperty.call(raw, 'scopeShortcut')) {
      if (raw.scopeShortcut === '') {
        base.scopeShortcut = '';
      } else {
        base.scopeShortcut = normalizeShortcut(raw.scopeShortcut) || DEFAULT_SETTINGS.scopeShortcut;
      }
    } else {
      base.scopeShortcut = DEFAULT_SETTINGS.scopeShortcut;
    }
    base.drawerCollapsed = Boolean(base.drawerCollapsed);
    base.dockSide = base.dockSide === 'left' ? 'left' : 'right';
    base.retention = VALID_RETENTIONS.has(base.retention) ? base.retention : 'session';
    base.exportSubdir = sanitizeExportSubdir(base.exportSubdir);
    base.exportSaveAs = Boolean(base.exportSaveAs);
    return base;
  }

  function sanitizeStyles(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const out = {};
    let count = 0;
    for (const key of ALLOWED_STYLE_KEYS) {
      const val = raw[key];
      if (typeof val === 'string' && val.trim()) {
        out[key] = val.trim().slice(0, 100);
        count += 1;
      }
    }
    return count > 0 ? out : null;
  }

  function sanitizeNote(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    if (typeof raw.id !== 'string' || !raw.id.trim()) return null;
    if (typeof raw.text !== 'string') return null;
    if (raw.sel !== undefined && raw.sel !== null && typeof raw.sel !== 'string') return null;

    const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
    const rawPageUrl = typeof raw.pageUrl === 'string' ? raw.pageUrl.trim() : '';
    const safePageUrl = rawPageUrl ? sanitizeUrl(rawPageUrl, { stripQuery: true, maskFilePath: true }) : '';
    const isFileUrl = rawPageUrl.startsWith('file:');

    const pageKey = isFileUrl
      ? getPageKey(rawPageUrl)
      : (str(raw.pageKey, 500) || (safePageUrl ? getPageKey(safePageUrl) : ''));
    const pageBaseKey = isFileUrl
      ? getPageBaseKey(rawPageUrl)
      : (str(raw.pageBaseKey, 500) || (safePageUrl ? getPageBaseKey(safePageUrl) : ''));

    const matchIndex = Number.isInteger(raw.matchIndex) && raw.matchIndex >= 0 ? raw.matchIndex : 0;
    const matchCount = Number.isInteger(raw.matchCount) && raw.matchCount >= 1 ? raw.matchCount : 1;
    const htmlRaw = typeof raw.htmlSnippet === 'string' ? raw.htmlSnippet : '';
    const htmlSnippet = htmlRaw.length <= 480 ? htmlRaw : htmlRaw.slice(0, 479) + '…';

    return {
      id: raw.id.trim().slice(0, 80),
      pageKey,
      pageBaseKey,
      pageUrl: safePageUrl,
      pageTitle: str(raw.pageTitle, 200),
      sel: str(raw.sel, 400) || '__PAGE__',
      matchIndex,
      matchCount,
      fallbackSel: str(raw.fallbackSel, 400),
      scopeSel: str(raw.scopeSel, 240),
      tag: str(raw.tag, 40),
      quoteLang: raw.quoteLang === 'en' ? 'en' : 'zh',
      label: str(raw.label, 160),
      shortLabel: str(raw.shortLabel, 100),
      quote: str(raw.quote, 160),
      domAnchor: str(raw.domAnchor, 200),
      landmark: str(raw.landmark, 120),
      component: str(raw.component, 360),
      pageContext: str(raw.pageContext, 240),
      htmlSnippet,
      styles: sanitizeStyles(raw.styles),
      includeStyles: Boolean(raw.includeStyles),
      text: str(raw.text, 20000),
      done: Boolean(raw.done),
      createdAt: Number.isFinite(raw.createdAt) ? raw.createdAt : 0,
      updatedAt: Number.isFinite(raw.updatedAt) ? raw.updatedAt : 0
    };
  }

  function normalizeNotes(raw) {
    if (!Array.isArray(raw)) return [];
    const out = [];
    const seenIds = new Set();
    for (const item of raw) {
      const clean = sanitizeNote(item);
      if (clean && !seenIds.has(clean.id)) {
        seenIds.add(clean.id);
        out.push(clean);
      }
    }
    return out;
  }

  /**
   * 按保留周期裁剪过期批注（session 模式不按时间裁剪，交由标签/浏览器关闭销毁）
   */
  function pruneExpiredNotes(rawNotes, retention, now = Date.now()) {
    const clean = normalizeNotes(rawNotes);
    const ttl = RETENTION_TTL_MS[retention];
    if (!ttl) return { notes: clean, prunedCount: 0 };
    const kept = clean.filter((n) => {
      const ts = n.updatedAt || n.createdAt;
      if (!ts) return true;
      return now - ts <= ttl;
    });
    return {
      notes: kept,
      prunedCount: clean.length - kept.length
    };
  }

  function errorCode(err) {
    const msg = String(err?.message || err);
    if (/quota|QUOTA_BYTES/i.test(msg)) return 'QUOTA';
    if (/context|receiving end|message port|connection/i.test(msg)) return 'CONTEXT';
    if (msg === 'IMPORT') return 'IMPORT';
    return 'STORAGE';
  }

  async function writeLocalWithQuota(values) {
    if (!globalThis.chrome?.runtime?.id) throw new Error('CONTEXT');
    const local = chrome.storage.local;
    const keys = Object.keys(values);
    let nearLimit = false;
    if (keys.length && typeof local.QUOTA_BYTES === 'number' && typeof local.getBytesInUse === 'function') {
      const encoder = new TextEncoder();
      const size = keys.reduce((n, key) => n + key.length + encoder.encode(JSON.stringify(values[key])).length, 0);
      const other = Math.max(0, (await local.getBytesInUse(null)) - (await local.getBytesInUse(keys)));
      const total = size + other;
      if (total > local.QUOTA_BYTES) throw new Error('QUOTA');
      nearLimit = total >= local.QUOTA_BYTES * 0.9;
    }
    await local.set(values);
    return { nearLimit };
  }

  async function sendSessionMessage(action, notes) {
    if (!globalThis.chrome?.runtime?.id) throw new Error('CONTEXT');
    if (typeof chrome.runtime.sendMessage !== 'function') {
      return { ok: true, notes: normalizeNotes(notes) };
    }
    const reply = await chrome.runtime.sendMessage({ type: 'PAGEAI_SESSION', action, notes });
    if (!reply?.ok) throw new Error(reply?.error || 'CONTEXT');
    return reply;
  }

  async function loadState() {
    if (!globalThis.chrome?.runtime?.id) throw new Error('CONTEXT');
    const res = await chrome.storage.local.get([SETTINGS_KEY, NOTES_KEY]);
    const settings = normalizeSettings(res[SETTINGS_KEY]);

    if (settings.retention === 'session') {
      const sessionRes = await sendSessionMessage('get');
      return {
        notes: normalizeNotes(sessionRes.notes),
        settings,
        prunedCount: 0
      };
    }

    const rawNotes = Array.isArray(res[NOTES_KEY]) ? res[NOTES_KEY] : [];
    const { notes, prunedCount } = pruneExpiredNotes(rawNotes, settings.retention);
    if (prunedCount > 0) {
      try {
        await chrome.storage.local.set({ [NOTES_KEY]: notes });
      } catch {
        // 清理回写失败不阻塞面板打开
      }
    }
    return { notes, settings, prunedCount };
  }

  async function saveNotes(nextNotes, retention = 'session') {
    const clean = normalizeNotes(nextNotes);
    if (retention === 'session') {
      await sendSessionMessage('set', clean);
      return { notes: clean, nearLimit: false };
    }
    const { nearLimit } = await writeLocalWithQuota({ [NOTES_KEY]: clean });
    return { notes: clean, nearLimit };
  }

  async function saveSettings(patchOrFull, options = {}) {
    if (!globalThis.chrome?.runtime?.id) throw new Error('CONTEXT');
    const prevSettings = normalizeSettings(options.prevSettings || {});
    const nextSettings = normalizeSettings({ ...prevSettings, ...patchOrFull });
    const prevRetention = prevSettings.retention;
    const nextRetention = nextSettings.retention;
    let nextNotes = normalizeNotes(options.currentNotes || []);
    let prunedCount = 0;
    let clearedLocalHistory = false;
    let nearLimit = false;

    if (prevRetention !== nextRetention) {
      if (nextRetention === 'session') {
        // 切回「仅本次会话」：立即清除硬盘上的历史批注痕迹，仅将当前批注保留在标签内存会话
        ({ nearLimit } = await writeLocalWithQuota({ [SETTINGS_KEY]: nextSettings }));
        await chrome.storage.local.remove(NOTES_KEY);
        await sendSessionMessage('set', nextNotes);
        clearedLocalHistory = true;
      } else {
        // 从会话切换为按天保留，或调整天数：按新周期裁剪并写入本地，同时清空会话内存副本
        const pruned = pruneExpiredNotes(nextNotes, nextRetention);
        nextNotes = pruned.notes;
        prunedCount = pruned.prunedCount;
        ({ nearLimit } = await writeLocalWithQuota({
          [SETTINGS_KEY]: nextSettings,
          [NOTES_KEY]: nextNotes
        }));
        if (prevRetention === 'session') {
          try { await sendSessionMessage('clear'); } catch { /* ignore */ }
        }
      }
    } else {
      ({ nearLimit } = await writeLocalWithQuota({ [SETTINGS_KEY]: nextSettings }));
    }

    return {
      settings: nextSettings,
      notes: nextNotes,
      prunedCount,
      clearedLocalHistory,
      nearLimit
    };
  }

  async function clearAllTraces() {
    if (!globalThis.chrome?.runtime?.id) throw new Error('CONTEXT');
    await chrome.storage.local.remove(NOTES_KEY);
    try {
      await sendSessionMessage('clear');
    } catch {
      // ignore
    }
    return { notes: [] };
  }

  async function exportDownload({ filename, content, mimeType, subdir, saveAs }) {
    if (!globalThis.chrome?.runtime?.id || typeof chrome.runtime.sendMessage !== 'function') {
      return { ok: false, error: 'NO_DOWNLOADS_API' };
    }
    return chrome.runtime.sendMessage({
      type: 'PAGEAI_DOWNLOAD',
      filename,
      content,
      mimeType,
      subdir: sanitizeExportSubdir(subdir),
      saveAs: Boolean(saveAs)
    });
  }

  function subscribeChanges(handler) {
    if (typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.onChanged) {
      return () => {};
    }
    const listener = (changes, areaName) => {
      if (areaName !== 'local') return;
      const update = {};
      if (Object.prototype.hasOwnProperty.call(changes, NOTES_KEY)) {
        update.notes = normalizeNotes(changes[NOTES_KEY].newValue);
      }
      if (Object.prototype.hasOwnProperty.call(changes, SETTINGS_KEY)) {
        update.settings = normalizeSettings(changes[SETTINGS_KEY].newValue);
      }
      if (Object.keys(update).length > 0) {
        handler(update);
      }
    };
    chrome.storage.onChanged.addListener(listener);
    return () => {
      try {
        chrome.storage.onChanged.removeListener(listener);
      } catch {
        // ignore
      }
    };
  }

  function buildBackupJson(notes, settings) {
    return JSON.stringify(
      {
        app: 'Elements Click',
        version: 1,
        exportedAt: new Date().toISOString(),
        notes: normalizeNotes(notes),
        settings: normalizeSettings(settings)
      },
      null,
      2
    );
  }

  /**
   * 解析导入的 JSON 备份或单条 Prompt 配置并安全合并。
   * 安全约束：禁止静默覆写现有内置 promptOverrides；导入的内置覆写转为非激活自定义预设并明确计数。
   */
  function mergeImportedBackup(rawJsonText, currentNotes, currentSettings) {
    const parsed = JSON.parse(rawJsonText);
    if (!parsed || typeof parsed !== 'object' ||
        !(Array.isArray(parsed) || Array.isArray(parsed.notes) || typeof parsed.template === 'string' ||
          Array.isArray(parsed.settings?.customPrompts) ||
          (parsed.settings?.promptOverrides && typeof parsed.settings.promptOverrides === 'object'))) {
      throw new Error('IMPORT');
    }

    const nextNotes = [...normalizeNotes(currentNotes)];
    const existingNoteIds = new Set(nextNotes.map((n) => n.id));
    let importedNotesCount = 0;

    if (Array.isArray(parsed.notes)) {
      for (const item of parsed.notes) {
        if (!item || typeof item !== 'object' || typeof item.id !== 'string' || typeof item.text !== 'string') {
          continue;
        }
        if (!item.id.trim() || (item.sel != null && typeof item.sel !== 'string')) continue;
        if (typeof item.pageUrl === 'string' && item.pageUrl.trim() &&
            !sanitizeUrl(item.pageUrl, { stripQuery: true, maskFilePath: true })) {
          continue;
        }
        const clean = sanitizeNote(item);
        if (!clean) continue;
        if (!existingNoteIds.has(clean.id)) {
          nextNotes.push(clean);
          existingNoteIds.add(clean.id);
          importedNotesCount += 1;
        }
      }
    }

    const nextSettings = normalizeSettings(currentSettings);
    const existingPromptIds = new Set([...BUILTIN_PROMPT_IDS, ...nextSettings.customPrompts.map((p) => p.id)]);
    let importedPromptsCount = 0;

    if (parsed.settings && typeof parsed.settings === 'object' && !Array.isArray(parsed.settings)) {
      if (parsed.settings.promptOverrides && typeof parsed.settings.promptOverrides === 'object' && !Array.isArray(parsed.settings.promptOverrides)) {
        const safeOverrides = sanitizePromptOverrides(parsed.settings.promptOverrides);
        for (const [k, v] of Object.entries(safeOverrides)) {
          const baseId = `imported_${k.replace(/[^a-z0-9_]/gi, '_')}`;
          let id = baseId;
          let seq = 1;
          while (existingPromptIds.has(id)) {
            seq += 1;
            id = `${baseId}_${seq}`;
          }
          const name = nextSettings.lang === 'en' ? `Imported (${k})` : `导入模板 (${k})`;
          nextSettings.customPrompts.push({ id, name: name.slice(0, 64), template: v });
          existingPromptIds.add(id);
          importedPromptsCount += 1;
        }
      }
      if (Array.isArray(parsed.settings.customPrompts)) {
        for (const p of parsed.settings.customPrompts) {
          if (!p || typeof p !== 'object' || typeof p.name !== 'string' || typeof p.template !== 'string') continue;
          const rawId = typeof p.id === 'string' && p.id.trim() ? p.id.trim().slice(0, 80) : '';
          let id = rawId && !BUILTIN_PROMPT_IDS.has(rawId) ? rawId : `custom_${Date.now()}_${importedPromptsCount}`;
          if (existingPromptIds.has(id)) continue;
          nextSettings.customPrompts.push({
            id,
            name: p.name.trim().slice(0, 64) || (nextSettings.lang === 'en' ? 'Imported prompt' : '导入的模板'),
            template: p.template.slice(0, 8000)
          });
          existingPromptIds.add(id);
          importedPromptsCount += 1;
        }
      }
    }

    const standalonePrompts = Array.isArray(parsed)
      ? parsed
      : typeof parsed.template === 'string'
        ? [parsed]
        : [];
    for (const p of standalonePrompts) {
      if (!p || typeof p !== 'object' || typeof p.template !== 'string') continue;
      const rawId = typeof p.id === 'string' && p.id.trim() ? p.id.trim().slice(0, 80) : '';
      const id = rawId && !BUILTIN_PROMPT_IDS.has(rawId) ? rawId : `custom_${Date.now()}_${importedPromptsCount}`;
      if (!existingPromptIds.has(id)) {
        nextSettings.customPrompts.push({
          id,
          name: (p.name && String(p.name).trim().slice(0, 64)) || (nextSettings.lang === 'en' ? 'Imported prompt' : '导入的模板'),
          template: p.template.slice(0, 8000)
        });
        existingPromptIds.add(id);
        importedPromptsCount += 1;
      }
    }

    return {
      notes: nextNotes,
      settings: normalizeSettings(nextSettings),
      importedNotesCount,
      importedPromptsCount
    };
  }

  const api = {
    NOTES_KEY,
    SETTINGS_KEY,
    RETENTION_TTL_MS,
    DEFAULT_SETTINGS,
    getPageKey,
    getPageBaseKey,
    sanitizeUrl,
    sanitizeHash,
    maskLocalUserPath,
    sanitizeExportSubdir,
    buildExportFilename,
    normalizeShortcut,
    eventToShortcut,
    normalizeSettings,
    sanitizeNote,
    normalizeNotes,
    pruneExpiredNotes,
    loadState,
    saveNotes,
    saveSettings,
    clearAllTraces,
    exportDownload,
    safeDecode,
    errorCode,
    subscribeChanges,
    buildBackupJson,
    mergeImportedBackup
  };

  rootNs.storage = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})();
