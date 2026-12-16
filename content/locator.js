/**
 * 元点 (Elements Click) 通用元素点选与高价值上下文提取引擎
 * - 零项目耦合：适用于任意 http/https 与本地 file:// 网页
 * - 抵抗 <form> DOM Clobbering：全部 DOM 属性读取经原型绑定安全访问
 * - 隐私防护：严格过滤隐藏节点、aria-hidden、密码/隐藏/敏感自动填充控件、<select> 选项及 contenteditable 用户草稿
 * - 高精度定位：重复属性自动补 :nth-of-type 确保唯一性、保留 BEM 语义类并过滤 Tailwind 原子类噪声
 */
(() => {
  const rootNs = (globalThis.__PAGEAI__ = globalThis.__PAGEAI__ || {});
  const i18n =
    rootNs.i18n || (typeof require === 'function' ? require('./i18n.js') : null);
  const storageMod =
    rootNs.storage || (typeof require === 'function' ? require('./storage.js') : null);

  function t(lang) {
    return i18n ? i18n.getStrings(lang) : null;
  }

  function semName(key, lang) {
    return i18n ? i18n.getSemanticLabel(key, lang) : key;
  }

  /* ---------- 抵抗 <form> DOM Clobbering 的原型安全访问器 ---------- */
  const elProto = typeof Element !== 'undefined' ? Element.prototype : null;
  const nodeProto = typeof Node !== 'undefined' ? Node.prototype : null;
  const htmlProto = typeof HTMLElement !== 'undefined' ? HTMLElement.prototype : null;

  const descLocalName = elProto && Object.getOwnPropertyDescriptor(elProto, 'localName')?.get;
  const descTagName = elProto && Object.getOwnPropertyDescriptor(elProto, 'tagName')?.get;
  const descId = elProto && Object.getOwnPropertyDescriptor(elProto, 'id')?.get;
  const descAttrs = elProto && Object.getOwnPropertyDescriptor(elProto, 'attributes')?.get;
  const descChildren = elProto && Object.getOwnPropertyDescriptor(elProto, 'children')?.get;
  const descParentEl = nodeProto && Object.getOwnPropertyDescriptor(nodeProto, 'parentElement')?.get;
  const descChildNodes = nodeProto && Object.getOwnPropertyDescriptor(nodeProto, 'childNodes')?.get;
  const descHidden = htmlProto && Object.getOwnPropertyDescriptor(htmlProto, 'hidden')?.get;
  const descEditable = htmlProto && Object.getOwnPropertyDescriptor(htmlProto, 'isContentEditable')?.get;

  function safeLocalName(el) {
    if (!el || el.nodeType !== 1) return '';
    try {
      if (descLocalName && el instanceof Element) return String(descLocalName.call(el) || '').toLowerCase();
      if (descTagName && el instanceof Element) return String(descTagName.call(el) || '').toLowerCase();
    } catch { /* fallback for plain mock objects in Node unit tests */ }
    const raw = typeof el.localName === 'string' ? el.localName : (typeof el.tagName === 'string' ? el.tagName : '');
    return raw.toLowerCase();
  }

  function safeTagUpper(el) {
    return safeLocalName(el).toUpperCase();
  }

  function safeId(el) {
    if (!el || el.nodeType !== 1) return '';
    try {
      if (descId && el instanceof Element) return String(descId.call(el) || '');
    } catch { /* fallback */ }
    return typeof el.id === 'string' ? el.id : '';
  }

  function safeGetAttr(el, name) {
    if (!el || el.nodeType !== 1) return '';
    try {
      if (elProto?.getAttribute && el instanceof Element) return elProto.getAttribute.call(el, name) || '';
    } catch { /* fallback */ }
    if (typeof el.getAttribute === 'function') {
      try { return el.getAttribute(name) || ''; } catch { return ''; }
    }
    return '';
  }

  function safeHasAttr(el, name) {
    if (!el || el.nodeType !== 1) return false;
    try {
      if (elProto?.hasAttribute && el instanceof Element) return elProto.hasAttribute.call(el, name);
    } catch { /* fallback */ }
    if (typeof el.hasAttribute === 'function') {
      try { return Boolean(el.hasAttribute(name)); } catch { return false; }
    }
    return false;
  }

  function safeMatches(el, selector) {
    if (!el || el.nodeType !== 1) return false;
    try {
      if (elProto?.matches && el instanceof Element) return elProto.matches.call(el, selector);
    } catch { return false; }
    if (typeof el.matches === 'function') {
      try { return Boolean(el.matches(selector)); } catch { return false; }
    }
    return false;
  }

  function safeClosest(el, selector) {
    if (!el || el.nodeType !== 1) return null;
    try {
      if (elProto?.closest && el instanceof Element) return elProto.closest.call(el, selector);
    } catch { return null; }
    if (typeof el.closest === 'function') {
      try { return el.closest(selector); } catch { return null; }
    }
    return null;
  }

  function safeParent(el) {
    if (!el) return null;
    try {
      if (descParentEl && el instanceof Node) return descParentEl.call(el);
    } catch { /* fallback */ }
    return el.parentElement || null;
  }

  function safeChildren(el) {
    if (!el || el.nodeType !== 1) return [];
    try {
      if (descChildren && el instanceof Element) return Array.from(descChildren.call(el));
    } catch { /* fallback */ }
    return el.children && typeof el.children.length === 'number' ? Array.from(el.children) : [];
  }

  function safeChildNodes(el) {
    if (!el) return [];
    try {
      if (descChildNodes && el instanceof Node) return Array.from(descChildNodes.call(el));
    } catch { /* fallback */ }
    return el.childNodes && typeof el.childNodes.length === 'number' ? Array.from(el.childNodes) : [];
  }

  function safeAttrs(el) {
    if (!el || el.nodeType !== 1) return [];
    try {
      if (descAttrs && el instanceof Element) return Array.from(descAttrs.call(el));
    } catch { /* fallback */ }
    return el.attributes && typeof el.attributes.length === 'number' ? Array.from(el.attributes) : [];
  }

  function safeIsHiddenAttr(el) {
    if (!el || el.nodeType !== 1) return false;
    try {
      if (descHidden && el instanceof HTMLElement) return Boolean(descHidden.call(el));
    } catch { /* fallback */ }
    return Boolean(el.hidden) || safeHasAttr(el, 'hidden');
  }

  function safeIsContentEditable(el) {
    if (!el || el.nodeType !== 1) return false;
    try {
      if (descEditable && el instanceof HTMLElement) return Boolean(descEditable.call(el));
    } catch { /* fallback */ }
    const attr = safeGetAttr(el, 'contenteditable').toLowerCase();
    return Boolean(el.isContentEditable) || attr === '' && safeHasAttr(el, 'contenteditable') || attr === 'true' || attr === 'plaintext-only';
  }

  function sanitizeLinkUrl(raw) {
    const trimmed = String(raw || '').trim();
    if (!trimmed || /^(javascript|data|blob):/i.test(trimmed)) return '';
    if (storageMod && typeof storageMod.sanitizeUrl === 'function' && /^[a-z][a-z0-9+.-]*:/i.test(trimmed)) {
      const cleaned = storageMod.sanitizeUrl(trimmed, { stripQuery: true, maskFilePath: true });
      if (cleaned) return cleaned;
    }
    // 相对路径或无法 URL 解析的链接，剥离查询参数、Hash 和潜在 user:pass@ 片段
    return trimmed
      .replace(/^([a-z][a-z0-9+.-]*:\/\/)[^/@]+@/i, '$1')
      .split(/[?#]/)[0];
  }

  const INLINE_LIFT_TAGS = new Set([
    'STRONG', 'EM', 'B', 'I', 'U', 'S', 'DEL', 'INS', 'MARK', 'SMALL', 'SUB', 'SUP', 'BR', 'WBR', 'ABBR'
  ]);

  const PROSE_PARENT_TAGS = new Set([
    'P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'LI', 'TD', 'TH', 'BUTTON', 'A', 'LABEL', 'BLOCKQUOTE', 'CITE', 'FIGCAPTION'
  ]);

  const SVG_PRIMITIVE_TAGS = new Set([
    'path', 'rect', 'line', 'polyline', 'polygon', 'circle', 'ellipse', 'use', 'stop', 'lineargradient', 'radialgradient'
  ]);

  const SEMANTIC_BLOCK_TAGS = new Set([
    'article', 'section', 'aside', 'nav', 'header', 'footer', 'main', 'form', 'figure', 'table', 'tr', 'dialog', 'fieldset', 'details'
  ]);

  const SEMANTIC_BLOCK_ROLES = new Set([
    'dialog', 'alertdialog', 'region', 'article', 'navigation', 'tablist', 'tabpanel',
    'toolbar', 'listitem', 'row', 'banner', 'contentinfo', 'complementary', 'form', 'search', 'menu'
  ]);

  const SENSITIVE_AUTOCOMPLETE_RE =
    /\b(current-password|new-password|one-time-code|cc-number|cc-csc|cc-exp|cc-exp-month|cc-exp-year|cc-name)\b/i;

  const STABLE_ATTRS = [
    'data-testid',
    'data-test-id',
    'data-cy',
    'data-qa',
    'data-test',
    'data-slot',
    'data-component',
    'data-section',
    'data-id',
    'name',
    'aria-label'
  ];

  const STATE_CLASS_PREFIXES = [
    'is-', 'has-', 'js-', 'ng-', 'v-', 'active', 'hover', 'focus', 'selected',
    'checked', 'disabled', 'open', 'closed', 'visible', 'hidden', 'show', 'hide', 'current', 'enter', 'leave'
  ];

  const TAILWIND_EXACT_UTILITIES = new Set([
    'flex', 'inline-flex', 'grid', 'inline-grid', 'block', 'inline-block', 'inline', 'contents',
    'relative', 'absolute', 'fixed', 'sticky', 'static', 'truncate', 'underline', 'italic',
    'uppercase', 'lowercase', 'capitalize', 'antialiased', 'sr-only', 'grow', 'shrink', 'border',
    'rounded', 'shadow', 'transition', 'container', 'mx-auto', 'my-auto', 'flex-1', 'flex-col', 'flex-row', 'flex-wrap'
  ]);

  const TAILWIND_PREFIX_RE =
    /^(?:-?(?:p|px|py|pt|pb|pl|pr|m|mx|my|mt|mb|ml|mr|gap|gap-x|gap-y|space-x|space-y|inset|top|right|bottom|left|z|translate-x|translate-y|scale|rotate|order)-(?:\d+(?:\.\d+)?|px|auto|full|first|last|none)|(?:w|h|min-w|max-w|min-h|max-h)-(?:\d+(?:\.\d+)?|px|auto|full|screen|min|max|fit|xs|sm|md|lg|xl|\d+xl)|(?:items|justify|self|place-items|place-content)-(?:start|end|center|between|around|evenly|stretch|baseline)|(?:text)-(?:xs|sm|base|lg|xl|\d+xl|left|center|right|justify|white|black|transparent|current|(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3})|(?:bg|border|ring|divide|from|via|to)-(?:white|black|transparent|current|\d+|(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3})|(?:font)-(?:thin|extralight|light|normal|medium|semibold|bold|extrabold|black|sans|serif|mono)|(?:rounded|shadow)-(?:none|sm|md|lg|xl|\d+xl|full|inner)|(?:grid-cols|grid-rows|col-span|row-span|opacity|duration|delay)-\d+|(?:overflow|whitespace|cursor|pointer-events|select|leading|tracking|transition)-(?:auto|hidden|visible|scroll|clip|nowrap|normal|pointer|none|all|colors|opacity|shadow|transform|tight|snug|relaxed|loose|wide|wider|widest|\d+))$/i;

  // badge 必须位于 card 之前，避免 card-badge 被误判为卡片容器
  const SEMANTIC_CLASS_HINTS = [
    { re: /\b(badge|chip|tag|pill|ribbon|seal|stamp)\b/i, key: 'badge' },
    { re: /\b(modal|dialog|popup)\b/i, key: 'modal' },
    { re: /\b(drawer|offcanvas)\b/i, key: 'drawer' },
    { re: /\b(card|tile|widget)\b/i, key: 'card' },
    { re: /\b(banner|hero|jumbotron)\b/i, key: 'banner' },
    { re: /\b(sidebar|sidenav)\b/i, key: 'aside' },
    { re: /\b(navbar|topbar|header)\b/i, key: 'topbar' },
    { re: /\b(footer|bottombar)\b/i, key: 'bottombar' },
    { re: /\b(toolbar|actions|controls)\b/i, key: 'toolbar' },
    { re: /\b(tabs?|tabbar)\b/i, key: 'tabs' },
    { re: /\b(btn|button|cta)\b/i, key: 'button' },
    { re: /\b(avatar|portrait)\b/i, key: 'avatar' },
    { re: /\b(icon|ico)\b/i, key: 'icon' },
    { re: /\b(alert|notice|toast|callout)\b/i, key: 'alert' },
    { re: /\b(price|pricing|plan)\b/i, key: 'pricing' },
    { re: /\b(search)\b/i, key: 'searchBox' },
    { re: /\b(panel|section|block|pane|box)\b/i, key: 'block' }
  ];

  const BLOCK_CLASS_PATTERN =
    /(?:^|[-_])(card|panel|modal|drawer|dialog|banner|hero|header|footer|sidebar|nav|toolbar|section|block|pane|item|cell|row|tile|widget|entry|post|comment|pricing|plan|feature|stat|table|chart|media|figure|quote|alert|callout)(?:$|[-_])/i;

  const ALLOWED_FRAMEWORKS = new Set(['React', 'Vue', 'Vue2', 'Svelte', 'Angular']);

  function cssEscape(value) {
    if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
      return CSS.escape(String(value));
    }
    return String(value).replace(/([^\w-])/g, '\\$1');
  }

  function isStableId(id) {
    if (!id || typeof id !== 'string') return false;
    const trimmed = id.trim();
    if (!trimmed || trimmed.length > 60) return false;
    if (/^(?::r[0-9a-z]+:|_r_[0-9a-z]+_)$/i.test(trimmed)) return false; // React useId
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(trimmed)) return false; // UUID
    if (/^\d+$/.test(trimmed)) return false;
    if (/^[a-z]{0,4}[-_]?[0-9a-f]{7,}$/i.test(trimmed)) return false; // 随机哈希
    if (/[0-9]{6,}/.test(trimmed)) return false;
    return true;
  }

  function isTailwindUtility(c) {
    const lower = c.toLowerCase();
    if (TAILWIND_EXACT_UTILITIES.has(lower)) return true;
    return TAILWIND_PREFIX_RE.test(lower);
  }

  function isStableClass(cls) {
    if (!cls || typeof cls !== 'string') return false;
    const c = cls.trim();
    if (!c || c.length < 2 || c.length > 48) return false;
    if (c.includes(':') || c.includes('[') || c.includes(']') || c.includes('/')) return false;
    const lower = c.toLowerCase();
    for (const prefix of STATE_CLASS_PREFIXES) {
      if (lower === prefix || (prefix.endsWith('-') && lower.startsWith(prefix))) return false;
    }
    if (isTailwindUtility(c)) return false;
    // 过滤 CSS-in-JS 哈希
    if (/^(css|sc|emotion|styled|jsx|tw|svelte|astro)-[a-z0-9]{4,}$/i.test(c)) return false;
    // 仅过滤包含数字或大小写混合熵值的 CSS Modules 哈希，保留纯语义 BEM 类名（如 dash-metric__value）
    const dunder = c.lastIndexOf('__');
    if (dunder !== -1) {
      const suffix = c.slice(dunder + 2);
      const hasDigit = /\d/.test(suffix);
      const hasMixedCase = /[a-z]/.test(suffix) && /[A-Z]/.test(suffix);
      if (suffix.length >= 5 && (hasDigit || hasMixedCase) && !suffix.includes('-')) return false;
    }
    if (/_[a-zA-Z0-9]{5,}$/.test(c) && /\d/.test(c.slice(-5))) return false;
    if (/^[a-z]{1,2}\d{3,}$/i.test(c)) return false;
    return true;
  }

  function getElementClasses(el) {
    const raw = safeGetAttr(el, 'class');
    return raw ? raw.trim().split(/\s+/).filter(Boolean) : [];
  }

  function getStableClasses(el) {
    return getElementClasses(el).filter(isStableClass);
  }

  function isIgnoredElement(el) {
    if (!el || el.nodeType !== 1) return true;
    if (safeClosest(el, '[data-pageai-ignore="true"]')) return true;
    return false;
  }

  function isSensitiveControl(el) {
    if (!el || el.nodeType !== 1) return false;
    const tag = safeLocalName(el);
    if (tag === 'select' || tag === 'option' || tag === 'datalist') return true;
    if (tag === 'input') {
      const type = safeGetAttr(el, 'type').toLowerCase();
      if (type === 'password' || type === 'hidden') return true;
    }
    if (SENSITIVE_AUTOCOMPLETE_RE.test(safeGetAttr(el, 'autocomplete'))) return true;
    if (safeIsContentEditable(el)) return true;
    return false;
  }

  function isHiddenByComputedStyle(el) {
    if (!el || el.nodeType !== 1 || typeof getComputedStyle !== 'function') return false;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || cs.visibility === 'collapse') return true;
    if (parseFloat(cs.opacity) <= 0.02) return true;
    if (cs.color === 'rgba(0, 0, 0, 0)' && !safeChildren(el).length) return true;
    if (parseFloat(cs.fontSize) < 1 && !safeChildren(el).length) return true;
    if (cs.clipPath && /inset\(\s*100%/i.test(cs.clipPath)) return true;
    if (typeof el.getBoundingClientRect === 'function') {
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 && rect.height <= 0) return true;
      if ((rect.width <= 1 || rect.height <= 1) && (cs.overflowX !== 'visible' || cs.overflowY !== 'visible')) return true;
      if ((cs.position === 'absolute' || cs.position === 'fixed') && (rect.right < -200 || rect.bottom < -200)) {
        return true;
      }
    }
    return false;
  }

  function isElementVisible(el) {
    if (!el || el.nodeType !== 1) return false;
    if (safeIsHiddenAttr(el) || safeGetAttr(el, 'aria-hidden') === 'true') return false;
    if (isHiddenByComputedStyle(el)) return false;
    if (typeof el.getBoundingClientRect === 'function') {
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    }
    return true;
  }

  /**
   * 提取可见文本（严格过滤隐藏节点、aria-hidden、密码/敏感控件、<select> 选项与 contenteditable 用户草稿）
   */
  function extractVisibleText(el, maxLen = 72, lang = 'zh') {
    if (!el) return '';
    const s = t(lang);
    const tag = safeLocalName(el);

    if (tag === 'img') {
      const alt = safeGetAttr(el, 'alt').trim();
      const imgPrefix = s ? s.imgPrefix : '图片：';
      if (alt) return `${imgPrefix}${truncateText(alt, maxLen)}`;
      const src = sanitizeLinkUrl(safeGetAttr(el, 'src'));
      const file = !src
        ? (s ? s.inlineImgFallback : '内联图片')
        : (src.split('/').pop() || (s ? s.defaultImgFallback : '配图'));
      return `${imgPrefix}${truncateText(file, maxLen)}`;
    }

    if (tag === 'svg') {
      const aria = safeGetAttr(el, 'aria-label').trim();
      const titleEl = el.querySelector?.('title');
      const titleTxt = titleEl ? (titleEl.textContent || '').trim() : '';
      const textTxt = el.querySelectorAll
        ? Array.from(el.querySelectorAll('text')).map((n) => (n.textContent || '').trim()).filter(Boolean).join(' ')
        : '';
      const desc = aria || titleTxt || textTxt;
      return desc
        ? `${s ? s.svgPrefix : '矢量图：'}${truncateText(desc, maxLen)}`
        : (s ? s.svgFallback : '矢量图示');
    }

    if (tag === 'input' || tag === 'textarea') {
      const type = (safeGetAttr(el, 'type') || 'text').toLowerCase();
      const ph = safeGetAttr(el, 'placeholder').trim();
      const aria = safeGetAttr(el, 'aria-label').trim();
      const name = safeGetAttr(el, 'name').trim();
      if (type === 'password' || SENSITIVE_AUTOCOMPLETE_RE.test(safeGetAttr(el, 'autocomplete'))) {
        return aria || (s ? s.pwdFallback : '密码输入框');
      }
      if (type === 'hidden') return '';
      return truncateText(ph || aria || name || '', maxLen);
    }

    if (tag === 'select' || tag === 'option' || tag === 'datalist') {
      const aria = safeGetAttr(el, 'aria-label').trim();
      const name = safeGetAttr(el, 'name').trim();
      return truncateText(aria || name || '', maxLen);
    }

    // 富文本可编辑区绝不采集用户输入草稿，仅取语义标签/占位提示
    if (safeIsContentEditable(el) || safeClosest(el, '[contenteditable="true"], [contenteditable=""], [contenteditable="plaintext-only"]')) {
      const editableHost = safeClosest(el, '[contenteditable]') || el;
      const hint = safeGetAttr(editableHost, 'aria-label') || safeGetAttr(editableHost, 'data-placeholder') || safeGetAttr(editableHost, 'placeholder');
      return truncateText(hint.trim(), maxLen);
    }

    const chunks = [];
    const SKIP_TAGS = new Set(['script', 'style', 'noscript', 'template', 'iframe', 'textarea', 'select', 'option', 'datalist', 'input']);

    let length = 0;
    let visited = 0;
    function walk(node, depth = 0) {
      if (!node || depth > 80 || ++visited > 2500 || length > maxLen) return;
      if (node.nodeType === 3) {
        const text = (node.nodeValue || '').replace(/\s+/g, ' ').trim();
        if (text) {
          chunks.push(text);
          length += text.length + 1;
        }
        return;
      }
      if (node.nodeType !== 1) return;
      const nodeTag = safeLocalName(node);
      if (SKIP_TAGS.has(nodeTag) || isIgnoredElement(node)) return;
      if (safeIsHiddenAttr(node) || safeGetAttr(node, 'aria-hidden') === 'true') return;
      if (node !== el && (safeIsContentEditable(node) || isHiddenByComputedStyle(node))) return;
      const children = safeChildNodes(node);
      for (let i = 0; i < children.length; i += 1) {
        if (length > maxLen || visited >= 2500) break;
        walk(children[i], depth + 1);
      }
    }

    walk(el);
    const merged = chunks.join(' ').replace(/\s+/g, ' ').trim();
    if (merged) return truncateText(merged, maxLen);

    const ariaFallback = safeGetAttr(el, 'aria-label') || safeGetAttr(el, 'title');
    return truncateText(ariaFallback.trim(), maxLen);
  }

  function truncateText(text, maxLen = 72) {
    const clean = String(text || '').replace(/\s+/g, ' ').trim();
    if (!clean) return '';
    return clean.length > maxLen ? `${clean.slice(0, maxLen)}…` : clean;
  }

  function hasIndependentBoxStyle(el) {
    if (!el || el.nodeType !== 1 || typeof getComputedStyle !== 'function') return false;
    const cs = getComputedStyle(el);
    const hasBg = cs.backgroundColor && cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && cs.backgroundColor !== 'transparent';
    const hasBorder =
      (parseFloat(cs.borderTopWidth) > 0 && cs.borderTopStyle !== 'none') ||
      (parseFloat(cs.borderLeftWidth) > 0 && cs.borderLeftStyle !== 'none');
    const hasShadow = cs.boxShadow && cs.boxShadow !== 'none';
    return Boolean(hasBg || hasBorder || hasShadow);
  }

  function hasDirectText(el) {
    const nodes = safeChildNodes(el);
    for (let i = 0; i < Math.min(nodes.length, 64); i += 1) {
      const n = nodes[i];
      if (n.nodeType === 3 && (n.nodeValue || '').trim().length > 0) return true;
    }
    return false;
  }

  /**
   * 针对装饰角标 / 徽章类 pointer-events: none 元素的无侵入坐标命中探测
   */
  function findPointerNoneBadge(rawEl, point) {
    if (!rawEl || !point || typeof point.x !== 'number' || typeof point.y !== 'number') return null;

    let scope = rawEl;
    for (let hop = 0; hop < 2; hop += 1) {
      const parent = safeParent(scope);
      if (!parent || parent === document.body) break;
      const pRect = parent.getBoundingClientRect();
      if (pRect.width * pRect.height > window.innerWidth * window.innerHeight * 0.65) break;
      scope = parent;
    }

    const scopeRect = scope.getBoundingClientRect();
    const walker = document.createTreeWalker(scope, NodeFilter.SHOW_ELEMENT);
    let best = null;
    let bestArea = Infinity;

    for (let i = 0; i < 80; i += 1) {
      const node = walker.nextNode();
      if (!node) break;
      if (node === rawEl) continue;
      const cs = getComputedStyle(node);
      if (cs.pointerEvents !== 'none' || isIgnoredElement(node)) continue;
      if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) <= 0.05) continue;

      const rect = node.getBoundingClientRect();
      if (rect.width < 8 || rect.height < 8) continue;
      if (point.x < rect.left || point.x > rect.right || point.y < rect.top || point.y > rect.bottom) continue;

      const area = rect.width * rect.height;
      const isFullCover =
        scopeRect.width > 0 &&
        scopeRect.height > 0 &&
        rect.width >= scopeRect.width * 0.9 &&
        rect.height >= scopeRect.height * 0.9;
      if (isFullCover && !hasDirectText(node)) continue;

      const nodeTag = safeLocalName(node);
      const firstChild = safeChildren(node)[0];
      const hasContent =
        hasDirectText(node) ||
        nodeTag === 'svg' ||
        nodeTag === 'img' ||
        (firstChild && hasDirectText(firstChild) && area < 180000);
      if (!hasContent) continue;

      if (area < bestArea) {
        bestArea = area;
        best = node;
      }
    }

    return best;
  }

  function isLayoutShell(el) {
    if (!el || el === document.body || el === document.documentElement) return true;
    const tag = safeLocalName(el);
    if (tag === 'html' || tag === 'body') return true;

    const role = safeGetAttr(el, 'role').toLowerCase();
    if (SEMANTIC_BLOCK_ROLES.has(role) || SEMANTIC_BLOCK_TAGS.has(tag)) return false;

    if (tag === 'div' || tag === 'span') {
      if (hasDirectText(el)) return false;
      if (hasIndependentBoxStyle(el)) return false;
      const stableCls = getStableClasses(el).join(' ');
      if (BLOCK_CLASS_PATTERN.test(stableCls)) return false;
      if (safeChildren(el).length > 0) return true;
    }
    return false;
  }

  function isSemanticBlock(el) {
    if (!el || el === document.body || el === document.documentElement) return false;
    const tag = safeLocalName(el);
    const rect = el.getBoundingClientRect();
    if (rect.width < 24 || rect.height < 20) return false;

    const tooHuge =
      rect.width >= window.innerWidth * 0.97 &&
      rect.height >= Math.max(window.innerHeight * 0.95, document.documentElement.scrollHeight * 0.85);
    if (tooHuge && tag === 'div') return false;

    const role = safeGetAttr(el, 'role').toLowerCase();
    if (SEMANTIC_BLOCK_TAGS.has(tag) || SEMANTIC_BLOCK_ROLES.has(role)) return true;

    if (tag === 'li' && rect.height >= 40) return true;

    if (tag === 'div') {
      const cls = getStableClasses(el).join(' ');
      if (BLOCK_CLASS_PATTERN.test(cls)) return true;
      if (hasIndependentBoxStyle(el) && safeChildren(el).length >= 1 && rect.width >= 90 && rect.height >= 48) {
        return true;
      }
    }
    return false;
  }

  function normalizeFineNode(rawEl, point) {
    if (!rawEl || isIgnoredElement(rawEl)) return null;
    let node = rawEl.nodeType === 1 ? rawEl : safeParent(rawEl);
    if (!node || node === document.body || node === document.documentElement) return null;

    const badgeHit = findPointerNoneBadge(node, point);
    if (badgeHit) node = badgeHit;

    const lowerTag = safeLocalName(node);

    if (lowerTag === 'tspan') {
      node = safeClosest(node, 'text') || safeParent(node);
    } else if (SVG_PRIMITIVE_TAGS.has(lowerTag)) {
      const semanticG = safeClosest(node, 'g[id], g[aria-label], g[data-name], g[data-node], g[class]');
      const svg = safeClosest(node, 'svg');
      node = semanticG || svg || node;
    }

    while (node && node !== document.body && INLINE_LIFT_TAGS.has(safeTagUpper(node))) {
      node = safeParent(node);
    }

    if (node && safeTagUpper(node) === 'SPAN') {
      const p = safeParent(node);
      const isBadgeLike =
        isStableId(safeId(node)) ||
        hasIndependentBoxStyle(node) ||
        SEMANTIC_CLASS_HINTS.some((h) => h.re.test(getElementClasses(node).join(' '))) ||
        safeHasAttr(node, 'data-testid') ||
        safeHasAttr(node, 'role');
      if (!badgeHit && !isBadgeLike && p && PROSE_PARENT_TAGS.has(safeTagUpper(p))) {
        node = p;
      }
    }

    if (!node || node === document.body || node === document.documentElement) return null;

    if (isLayoutShell(node)) {
      let cur = safeParent(node);
      while (cur && cur !== document.body && cur !== document.documentElement) {
        if (isSemanticBlock(cur)) return cur;
        cur = safeParent(cur);
      }
      return null;
    }

    return node;
  }

  function getSemanticName(el, lang = 'zh') {
    if (!el || el.nodeType !== 1) return semName('element', lang);
    const tag = safeLocalName(el);
    const role = safeGetAttr(el, 'role').toLowerCase();

    if (tag === 'h1') return semName('h1', lang);
    if (tag === 'h2') return semName('h2', lang);
    if (/^h[3-6]$/.test(tag)) return semName('heading', lang);
    if (tag === 'p') return semName('p', lang);
    if (tag === 'blockquote') return semName('blockquote', lang);
    if (tag === 'cite') return semName('cite', lang);
    if (tag === 'pre' || tag === 'code') return semName('code', lang);
    if (tag === 'a') return semName('a', lang);
    if (tag === 'button' || role === 'button') return semName('button', lang);
    if (tag === 'img' || tag === 'picture') return semName('img', lang);
    if (tag === 'video') return semName('video', lang);
    if (tag === 'canvas') return semName('canvas', lang);
    if (tag === 'svg') return semName('svg', lang);
    if (tag === 'text') return semName('svgText', lang);
    if (tag === 'g') return semName('svgGroup', lang);
    if (tag === 'li') return semName('li', lang);
    if (tag === 'tr') return semName('tr', lang);
    if (tag === 'th') return semName('th', lang);
    if (tag === 'td') return semName('td', lang);
    if (tag === 'table') return semName('table', lang);
    if (tag === 'nav' || role === 'navigation') return semName('nav', lang);
    if (tag === 'header' || role === 'banner') return semName('header', lang);
    if (tag === 'footer' || role === 'contentinfo') return semName('footer', lang);
    if (tag === 'aside' || role === 'complementary') return semName('aside', lang);
    if (tag === 'article' || role === 'article') return semName('article', lang);
    if (tag === 'section' || role === 'region') return semName('section', lang);
    if (tag === 'form' || role === 'form') return semName('form', lang);
    if (tag === 'dialog' || role === 'dialog' || role === 'alertdialog') return semName('dialog', lang);
    if (tag === 'figure') return semName('figure', lang);
    if (tag === 'figcaption') return semName('figcaption', lang);
    if (tag === 'label') return semName('label', lang);
    if (tag === 'textarea') return semName('textarea', lang);
    if (tag === 'select') return semName('select', lang);
    if (tag === 'input') {
      const type = (safeGetAttr(el, 'type') || 'text').toLowerCase();
      if (type === 'checkbox') return semName('checkbox', lang);
      if (type === 'radio') return semName('radio', lang);
      if (type === 'search') return semName('search', lang);
      if (type === 'submit' || type === 'button') return semName('button', lang);
      return semName('input', lang);
    }

    const clsStr = getElementClasses(el).join(' ');
    for (const hint of SEMANTIC_CLASS_HINTS) {
      if (hint.re.test(clsStr)) return semName(hint.key, lang);
    }

    if (tag === 'span') return hasIndependentBoxStyle(el) ? semName('tag', lang) : semName('inlineText', lang);
    if (tag === 'div') return isSemanticBlock(el) ? semName('block', lang) : semName('container', lang);
    return semName('element', lang);
  }

  function escapeAttribute(value) {
    return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
      .replace(/[\r\n\f]/g, (ch) => '\\' + ch.charCodeAt(0).toString(16) + ' ');
  }

  function buildSegment(el, includeNth) {
    const tag = safeLocalName(el);
    const id = safeId(el);
    let seg = '';

    if (isStableId(id)) {
      seg = `#${cssEscape(id)}`;
    } else {
      for (const attr of STABLE_ATTRS) {
        const val = safeGetAttr(el, attr);
        if (val && val.trim().length > 0 && val.trim().length <= 48) {
          seg = `${tag}[${attr}="${escapeAttribute(val)}"]`;
          break;
        }
      }
      if (!seg) {
        seg = tag;
        const stableClasses = getStableClasses(el);
        if (stableClasses.length > 0) {
          seg += stableClasses.slice(0, 2).map((c) => `.${cssEscape(c)}`).join('');
        }
      }
    }

    // 即使存在重复 data-slot / name / aria-label，也允许在 includeNth=true 时追加 :nth-of-type 确保唯一
    const parent = safeParent(el);
    if (includeNth && parent && !seg.startsWith('#')) {
      const sameTagSibs = safeChildren(parent).filter((ch) => safeLocalName(ch) === tag);
      if (sameTagSibs.length > 1) {
        const pos = sameTagSibs.indexOf(el) + 1;
        if (pos > 0) seg += `:nth-of-type(${pos})`;
      }
    }
    return seg;
  }

  function isUniqueSelector(selector, targetEl) {
    try {
      const list = document.querySelectorAll(selector);
      return list.length === 1 && list[0] === targetEl;
    } catch {
      return false;
    }
  }

  function uniqueIdentity(el) {
    const id = safeId(el);
    if (isStableId(id)) {
      const sel = '#' + cssEscape(id);
      if (isUniqueSelector(sel, el)) return sel;
    }
    for (const attr of STABLE_ATTRS) {
      const val = safeGetAttr(el, attr);
      if (val && val.trim().length > 0 && val.trim().length <= 48) {
        const directSel = `[${attr}="${escapeAttribute(val)}"]`;
        if (isUniqueSelector(directSel, el)) return directSel;
      }
    }
    return '';
  }

  function computeUniqueSelector(el) {
    if (!el || el === document.body || el === document.documentElement) {
      return { sel: '__PAGE__', matchIndex: 0, matchCount: 1, fallbackSel: '__PAGE__' };
    }
    const identity = uniqueIdentity(el);
    if (identity) {
      return { sel: identity, matchIndex: 0, matchCount: 1, fallbackSel: computeStructuralPath(el) };
    }

    for (const name of getStableClasses(el).slice(0, 2)) {
      const sel = '.' + cssEscape(name);
      if (isUniqueSelector(sel, el)) {
        return { sel, matchIndex: 0, matchCount: 1, fallbackSel: computeStructuralPath(el) };
      }
    }

    // 逐层上溯构建唯一路径：优先尝试无序号短路径，不唯一则补 :nth-of-type 继续上溯直至命中唯一祖先
    const parts = [];
    let cur = el;
    let depth = 0;
    while (cur && cur !== document.body && cur !== document.documentElement && cur.nodeType === 1 && depth < 8) {
      const uniqAncestor = cur !== el ? uniqueIdentity(cur) : '';
      const segNoNth = uniqAncestor || buildSegment(cur, false);
      parts.unshift(segNoNth);
      const candNoNth = parts.join('>');
      if (isUniqueSelector(candNoNth, el)) {
        return { sel: candNoNth, matchIndex: 0, matchCount: 1, fallbackSel: computeStructuralPath(el) };
      }

      if (!uniqAncestor) {
        const segWithNth = buildSegment(cur, true);
        if (segWithNth !== segNoNth) {
          parts[0] = segWithNth;
          const candWithNth = parts.join('>');
          if (isUniqueSelector(candWithNth, el)) {
            return { sel: candWithNth, matchIndex: 0, matchCount: 1, fallbackSel: computeStructuralPath(el) };
          }
        }
      } else {
        // 已到达唯一祖先但子链仍不唯一，停止继续向上并尝试对子链补充精确序号
        break;
      }

      cur = safeParent(cur);
      depth += 1;
    }

    const finalSel = parts.join('>') || computeStructuralPath(el);
    let matchIndex = 0;
    let matchCount = 1;
    try {
      const all = Array.from(document.querySelectorAll(finalSel));
      matchCount = Math.max(1, all.length);
      matchIndex = Math.max(0, all.indexOf(el));
    } catch {
      matchIndex = 0;
      matchCount = 1;
    }
    if (matchCount > 1) {
      const struct = computeStructuralPath(el);
      if (struct && isUniqueSelector(struct, el)) {
        return { sel: struct, matchIndex: 0, matchCount: 1, fallbackSel: struct };
      }
    }
    return { sel: finalSel, matchIndex, matchCount, fallbackSel: computeStructuralPath(el) };
  }

  function computeStructuralPath(el) {
    const parts = [];
    let cur = el;
    let depth = 0;
    while (cur && cur !== document.body && cur !== document.documentElement && cur.nodeType === 1 && depth < 10) {
      const tag = safeLocalName(cur);
      const id = safeId(cur);
      if (isStableId(id)) {
        parts.unshift(`#${cssEscape(id)}`);
        break;
      }
      let seg = tag;
      const parent = safeParent(cur);
      if (parent) {
        const same = safeChildren(parent).filter((ch) => safeLocalName(ch) === tag);
        if (same.length > 1) {
          seg += `:nth-of-type(${same.indexOf(cur) + 1})`;
        }
      }
      parts.unshift(seg);
      cur = parent;
      depth += 1;
    }
    return parts.join('>');
  }

  function findEnclosingBlock(el) {
    let cur = safeParent(el);
    while (cur && cur !== document.body && cur !== document.documentElement) {
      if (isSemanticBlock(cur)) return cur;
      cur = safeParent(cur);
    }
    return null;
  }

  function findNearestLandmark(el, lang = 'zh') {
    const s = t(lang);
    // 从父容器开始查找，避免元素自身掩蔽所属地标
    let cur = safeParent(el);
    for (let depth = 0; depth < 8 && cur && cur !== document.body; depth += 1) {
      const aria = safeGetAttr(cur, 'aria-label').trim();
      if (aria) return truncateText(aria, 32);
      const heading = cur.querySelector?.(
        ':scope > h1, :scope > h2, :scope > h3, :scope > h4, :scope > header h1, :scope > header h2, :scope > header h3, :scope > [class*="head"] h2, :scope > [class*="head"] h3, :scope > [class*="head"] h4'
      );
      if (heading && heading !== el && !(typeof heading.contains === 'function' && heading.contains(el))) {
        const txt = extractVisibleText(heading, 28, lang);
        if (txt) return s ? s.landmarkWrap(txt) : `「${txt}」区块`;
      }
      const id = safeId(cur);
      if (isStableId(id)) return `#${id}`;
      cur = safeParent(cur);
    }
    return '';
  }

  /**
   * 生成单行极简 DOM 锚点骨架（减少 LLM 全页面读取）
   */
  function buildDomAnchor(el) {
    if (!el || el.nodeType !== 1) return '';
    const tag = safeLocalName(el);
    const attrs = [];

    const id = safeId(el);
    if (isStableId(id)) attrs.push(`id="${id.trim()}"`);

    const stableClasses = getStableClasses(el).slice(0, 3);
    if (stableClasses.length) attrs.push(`class="${stableClasses.join(' ')}"`);

    const KEEP_ATTRS = ['data-testid', 'data-slot', 'data-action', 'data-component', 'role', 'name', 'type', 'aria-label'];
    for (const k of KEEP_ATTRS) {
      const v = safeGetAttr(el, k);
      if (v && v.trim()) {
        attrs.push(`${k}="${truncateText(v.trim(), 36)}"`);
      }
    }

    if (tag === 'a') {
      const href = sanitizeLinkUrl(safeGetAttr(el, 'href'));
      if (href) attrs.push(`href="${truncateText(href, 42)}"`);
    } else if (tag === 'img') {
      const src = sanitizeLinkUrl(safeGetAttr(el, 'src'));
      if (src) {
        const file = src.split('/').pop() || src;
        attrs.push(`src="…/${truncateText(file, 36)}"`);
      }
    }

    const attrStr = attrs.length ? ` ${attrs.join(' ')}` : '';
    const raw = `<${tag}${attrStr}>`;
    return raw.length > 160 ? `${raw.slice(0, 157)}…>` : raw;
  }

  /**
   * 同步触发 MAIN World 框架探针（使用本次挂载私有随机令牌并严格校验返回值）
   */
  function probeFrameworkComponent(el) {
    if (!el || el.nodeType !== 1) return '';
    const host = rootNs.hostEl;
    const token = rootNs.probeToken;
    if (!host || !host.isConnected || !token) return '';
    const probeEvt = `__pa_p_${token}`;
    const resultEvt = `__pa_r_${token}`;
    let raw = '';
    const receive = (event) => { raw = event.detail; };
    host.addEventListener(resultEvt, receive, { once: true });
    try {
      host.dispatchEvent(new MouseEvent(probeEvt, { relatedTarget: el }));
      if (typeof raw !== 'string' || !raw || raw.length > 2048) return '';
      const info = JSON.parse(raw);
      if (!info || !ALLOWED_FRAMEWORKS.has(info.framework)) return '';
      const chain = Array.isArray(info.chain)
        ? info.chain
            .filter((n) => typeof n === 'string' && /^[A-Za-z0-9_$-]{1,72}$/.test(n.trim()))
            .slice(-5)
        : [];
      const srcRaw = typeof info.source === 'string' ? info.source.replace(/[\r\n\t]+/g, ' ').trim() : '';
      const srcSafe = srcRaw && srcRaw.length <= 180 && !/[<>`]/.test(srcRaw) ? srcRaw : '';
      if (!chain.length && !srcSafe) return '';
      const name = chain.join(' > ');
      const source = srcSafe ? `(${srcSafe})` : '';
      return `[${info.framework}] ${[name, source].filter(Boolean).join(' ')}`.trim().slice(0, 360);
    } catch {
      return '';
    } finally {
      host.removeEventListener(resultEvt, receive);
    }
  }

  /**
   * 提取精简 HTML 片段（过滤隐藏节点、aria-hidden、敏感表单控件及凭据链接）
   */
  function extractCleanHtmlSnippet(el, maxLen = 480) {
    if (!el || el.nodeType !== 1) return '';
    try {
      let html = '';
      let budget = 100;
      const escape = (text) => text.slice(0, maxLen).replace(/&/g, '&amp;')
        .replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
      function append(node) {
        if (budget-- <= 0 || html.length >= maxLen) return;
        if (node.nodeType === 3) {
          html += escape(node.nodeValue || '').replace(/\s+/g, ' ');
          return;
        }
        if (node.nodeType !== 1) return;
        if (isIgnoredElement(node)) return;
        const tag = safeLocalName(node);
        if (/^(script|style|noscript|template|iframe|select|option|datalist)$/.test(tag)) return;
        if (safeIsHiddenAttr(node) || safeGetAttr(node, 'aria-hidden') === 'true') return;
        if (tag === 'input' && /^(hidden|password)$/i.test(safeGetAttr(node, 'type'))) return;
        if (node !== el && isHiddenByComputedStyle(node)) return;

        const isSensitiveInput = SENSITIVE_AUTOCOMPLETE_RE.test(safeGetAttr(node, 'autocomplete'));
        html += '<' + tag;
        for (const attr of safeAttrs(node)) {
          if (html.length >= maxLen) break;
          if (!/^(id|class|role|name|type|title|alt|aria-label|data-testid|data-slot|data-action|data-component|href|src|placeholder)$/i.test(attr.name)) {
            continue;
          }
          if (isSensitiveInput && /^placeholder$/i.test(attr.name)) continue;
          let value = attr.value;
          if (/^(href|src)$/i.test(attr.name)) {
            value = sanitizeLinkUrl(value);
            if (!value) continue;
          }
          html += ' ' + attr.name + '="' + escape(value) + '"';
        }
        html += '>';
        if (/^(input|img|br|hr|source|wbr)$/.test(tag)) return;
        if (tag !== 'textarea' && !safeIsContentEditable(node)) {
          const children = safeChildNodes(node);
          for (let i = 0; i < children.length && budget > 0 && html.length < maxLen; i += 1) {
            append(children[i]);
          }
        }
        html += '</' + tag + '>';
      }
      append(el);
      return html.length > maxLen ? html.slice(0, maxLen - 1) + '…' : html.trim();
    } catch {
      return buildDomAnchor(el);
    }
  }

  /**
   * 提取当前页面结构化可见正文（严格跳过隐藏文本、可编辑草稿与表单控件，支持双语截断提示）
   */
  function extractPageContent(maxChars = 3000, lang = 'zh') {
    const s = t(lang);
    const cap = Math.max(400, Math.min(20000, Number(maxChars) || 3000));
    const root =
      document.querySelector('main') ||
      document.querySelector('article') ||
      document.querySelector('[role="main"]') ||
      document.body;
    if (!root) return '';

    const SKIP_CONTAINERS = new Set(['script', 'style', 'noscript', 'template', 'iframe', 'svg']);
    const lines = [];
    let total = 0;

    const blocks = root.querySelectorAll('h1, h2, h3, h4, p, li, blockquote, pre, td, th, figcaption');
    const seen = new Set();

    for (let i = 0; i < blocks.length; i += 1) {
      const el = blocks[i];
      if (isIgnoredElement(el)) continue;
      const tag = safeLocalName(el);
      if (SKIP_CONTAINERS.has(tag)) continue;
      if (safeClosest(el, 'nav, [role="navigation"], [aria-hidden="true"], [contenteditable], form')) continue;
      if (!isElementVisible(el)) continue;

      const text = extractVisibleText(el, 260, lang);
      if (!text || text.length < 2 || seen.has(text)) continue;
      seen.add(text);

      let line = text;
      if (/^h[1-4]$/.test(tag)) {
        const level = Number(tag[1]);
        line = `${'#'.repeat(Math.min(4, level + 1))} ${text}`;
      } else if (tag === 'li') {
        line = `- ${text}`;
      } else if (tag === 'blockquote') {
        line = `> ${text}`;
      }

      if (total + line.length + 1 > cap) {
        const remain = cap - total;
        if (remain > 24) {
          lines.push(`${line.slice(0, remain - 1)}…`);
        }
        lines.push(s ? s.truncatedNote(cap) : `（已按上限 ${cap} 字截断）`);
        break;
      }

      lines.push(line);
      total += line.length + 1;
    }

    if (!lines.length) {
      return extractVisibleText(root, cap, lang);
    }
    return lines.join('\n');
  }

  /**
   * 采集高频排版与盒模型计算样式（移除易随滚动漂移的视口坐标噪声）
   */
  function captureComputedStyles(el) {
    if (!el || el.nodeType !== 1 || typeof getComputedStyle !== 'function') return null;
    const cs = getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    const out = {
      fontSize: cs.fontSize,
      fontWeight: cs.fontWeight,
      lineHeight: cs.lineHeight,
      color: cs.color,
      size: `${Math.round(rect.width)}×${Math.round(rect.height)}px`
    };
    if (cs.backgroundColor && cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && cs.backgroundColor !== 'transparent') {
      out.backgroundColor = cs.backgroundColor;
    }
    if (cs.display && cs.display !== 'block' && cs.display !== 'inline') {
      out.display = cs.display;
    }
    if (cs.padding && cs.padding !== '0px') out.padding = cs.padding;
    if (cs.margin && cs.margin !== '0px') out.margin = cs.margin;
    if (cs.borderRadius && cs.borderRadius !== '0px') out.borderRadius = cs.borderRadius;
    return out;
  }

  /**
   * 为整页批注（__PAGE__）采集精简页面上下文（视口、主题属性、主区域标题与 body 基础样式）
   */
  function capturePageContext(lang = 'zh') {
    const parts = [];
    if (typeof window !== 'undefined') {
      parts.push(`viewport ${window.innerWidth}×${window.innerHeight}px`);
    }
    const html = typeof document !== 'undefined' ? document.documentElement : null;
    const body = typeof document !== 'undefined' ? document.body : null;
    if (html) {
      const theme = safeGetAttr(html, 'data-theme') || safeGetAttr(body, 'data-theme');
      if (theme) parts.push(`theme=${truncateText(theme, 24)}`);
      const rootClasses = getStableClasses(html).concat(getStableClasses(body)).slice(0, 3);
      if (rootClasses.length) parts.push(`root=.${rootClasses.join('.')}`);
    }
    const h1 = typeof document !== 'undefined' ? document.querySelector('main h1, h1') : null;
    if (h1 && !isIgnoredElement(h1)) {
      const heading = extractVisibleText(h1, 36, lang);
      if (heading) parts.push(`h1="${heading}"`);
    }
    const bodyStyles = body ? captureComputedStyles(body) : null;
    return {
      pageContext: parts.join(lang === 'en' ? ' | ' : '｜'),
      styles: bodyStyles
    };
  }

  function describeElement(el, withProbe = false, lang = 'zh') {
    const loc = computeUniqueSelector(el);
    const baseName = getSemanticName(el, lang);
    const parentBlock = findEnclosingBlock(el);

    let peerIdx = 0;
    let peerTotal = 1;
    try {
      const tag = safeLocalName(el);
      const siblings = safeChildren(safeParent(el));
      const peers = siblings.length <= 100
        ? siblings.filter((n) => safeLocalName(n) === tag && !isIgnoredElement(n) && getSemanticName(n, lang) === baseName)
        : [];
      peerTotal = peers.length;
      peerIdx = peers.indexOf(el);
    } catch {
      peerIdx = 0;
      peerTotal = 1;
    }

    const shortLabel = peerTotal > 1 && peerIdx >= 0 ? `${baseName} #${peerIdx + 1}` : baseName;
    let label = shortLabel;
    if (parentBlock && parentBlock !== el) {
      const parentName = getSemanticName(parentBlock, lang);
      label = `${parentName} › ${shortLabel}`;
    }

    return {
      el,
      sel: loc.sel,
      matchIndex: loc.matchIndex,
      matchCount: loc.matchCount,
      fallbackSel: loc.fallbackSel,
      label,
      shortLabel,
      quote: extractVisibleText(el, 72, lang),
      tag: safeLocalName(el),
      quoteLang: lang,
      scopeSel: stableScope(el),
      domAnchor: buildDomAnchor(el),
      landmark: findNearestLandmark(el, lang),
      component: withProbe ? probeFrameworkComponent(el) : '',
      htmlSnippet: withProbe ? extractCleanHtmlSnippet(el, 480) : '',
      styles: withProbe ? captureComputedStyles(el) : null
    };
  }

  function stableScope(el) {
    let parent = safeParent(el);
    for (let i = 0; parent && parent !== document.body && i < 6; i++, parent = safeParent(parent)) {
      const seg = uniqueIdentity(parent);
      if (seg) return seg;
    }
    return '';
  }

  function preview(el, lang) {
    const label = getSemanticName(el, lang);
    return { el, label, shortLabel: label };
  }

  function resolveTarget(rawEl, point, scope = 'fine', withProbe = false, lang = 'zh') {
    if (!rawEl || isIgnoredElement(rawEl)) return null;

    if (scope === 'block') {
      let cur = rawEl.nodeType === 1 ? rawEl : safeParent(rawEl);
      while (cur && cur !== document.body && cur !== document.documentElement) {
        if (isSemanticBlock(cur)) return withProbe ? describeElement(cur, true, lang) : preview(cur, lang);
        cur = safeParent(cur);
      }
    }

    const fineNode = normalizeFineNode(rawEl, point);
    if (!fineNode) return null;
    return withProbe ? describeElement(fineNode, true, lang) : preview(fineNode, lang);
  }

  /**
   * 生成向上扩选的层级面包屑（如 按钮 ‹ 卡片容器 ‹ 章节区 ‹ 整页调整）
   */
  function buildTargetChain(target, lang = 'zh') {
    const s = t(lang);
    const chain = [];
    if (!target) return chain;
    chain.push(target);

    if (target.el && target.sel !== '__PAGE__') {
      const seen = new Set([target.el]);
      let prevRect = target.el.getBoundingClientRect();
      let cur = safeParent(target.el);

      while (cur && cur !== document.body && cur !== document.documentElement && chain.length < 4) {
        if (!seen.has(cur) && isSemanticBlock(cur)) {
          const r = cur.getBoundingClientRect();
          const sameBox =
            Math.abs(r.width - prevRect.width) < 4 &&
            Math.abs(r.height - prevRect.height) < 4 &&
            Math.abs(r.left - prevRect.left) < 4 &&
            Math.abs(r.top - prevRect.top) < 4;
          if (!sameBox) {
            chain.push(preview(cur, lang));
            seen.add(cur);
            prevRect = r;
          }
        }
        cur = safeParent(cur);
      }
    }

    if (target.sel !== '__PAGE__') {
      const wholeLabel = s ? s.wholePage : '整页调整';
      const pageCtx = capturePageContext(lang);
      chain.push({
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
    }

    return chain;
  }

  function similarity(a, b) {
    if (!a || !b) return 0;
    if (a === b || (a.endsWith('…') && b.startsWith(a.slice(0, -1)))) return 1;
    if (Math.min(a.length, b.length) < 4) return 0;
    const pairs = new Map();
    for (let i = 1; i < a.length; i++) {
      const pair = a.slice(i - 1, i + 1);
      pairs.set(pair, (pairs.get(pair) || 0) + 1);
    }
    let matches = 0;
    for (let i = 1; i < b.length; i++) {
      const pair = b.slice(i - 1, i + 1);
      if (pairs.get(pair)) {
        matches++;
        pairs.set(pair, pairs.get(pair) - 1);
      }
    }
    return 2 * matches / (a.length + b.length - 2);
  }

  // 位置路径可能仍有命中，但已指向另一行。只读比较，不回写猜测结果。
  function findElementByNote(note) {
    if (typeof note?.sel !== 'string' || !note.sel || note.sel === '__PAGE__') return null;
    const tag = note.tag || /^<([\w-]+)/.exec(note.domAnchor || '')?.[1];
    const quote = typeof note.quote === 'string' ? note.quote.trim().slice(0, 73) : '';
    function query(root, selector) {
      if (!selector || selector === '__PAGE__') return [];
      try { return root.querySelectorAll(selector); } catch { return []; }
    }
    const scopes = query(document, note.scopeSel);
    const scope = scopes.length === 1 ? scopes[0] : document;
    const valid = (el) => el && (!tag || safeLocalName(el) === String(tag).toLowerCase()) && !isIgnoredElement(el) &&
      (scope === document || scope.contains(el));
    const primary = query(document, note.sel);
    const first = primary[note.matchIndex || 0];
    // 严格只认定单一 ID 或单一 [data-*="..."] 为稳定主键，防止复合位置选择器误判
    const stable = /^(?:#[^>\s:]+|(?:[\w-]+)?\[data-[\w-]+="[^"]+"\])$/.test(note.sel);
    if (valid(first) && primary.length === 1 && stable) return first;
    if (note.scopeSel && scopes.length !== 1) return null;
    const textScore = (el) => similarity(quote, extractVisibleText(el, 72, note.quoteLang));
    const elLandmark = (el) => {
      if (!note.landmark) return '';
      return findNearestLandmark(el, note.quoteLang) || findNearestLandmark(el, note.quoteLang === 'en' ? 'zh' : 'en') || '';
    };
    const landmarkMatches = (el) => Boolean(note.landmark && elLandmark(el) === note.landmark);
    const positional = /:nth-|:first-|:last-/.test(note.sel) || primary.length > 1;
    if (valid(first) && (!quote || textScore(first) === 1)) {
      if (!positional) return first;
      if (primary.length === 1 && landmarkMatches(first)) return first;
    }
    const backup = query(document, note.fallbackSel);
    if (!quote) {
      if (valid(first)) return first;
      return backup.length === 1 && valid(backup[0]) ? backup[0] : null;
    }

    const pool = new Set();
    const add = (el) => { if (valid(el)) pool.add(el); };
    add(first);
    add(backup[0]);
    const relaxed = note.sel.replace(/:nth-(?:of-type|child)\(\d+\)/g, '');
    for (const list of [primary, query(scope, relaxed)]) {
      for (let i = 0; i < Math.min(list.length, 300); i++) add(list[i]);
    }
    let best = null;
    let top = 0;
    let runnerUp = 0;
    function rank(el) {
      let score = textScore(el);
      if (note.landmark) {
        const lm = elLandmark(el);
        if (lm && lm !== note.landmark) return;
        if (score >= 0.62 && lm === note.landmark) score += 0.25;
      }
      if (score > top) {
        runnerUp = top;
        top = score;
        best = el;
      } else runnerUp = Math.max(runnerUp, score);
    }
    for (const el of pool) rank(el);
    if (top < 1) {
      const candidates = query(scope, tag || 'h1,h2,h3,h4,p,button,a,li,td,th,span,label');
      for (let i = 0; i < Math.min(candidates.length, 400); i++) {
        const el = candidates[i];
        if (!pool.has(el) && valid(el)) rank(el);
      }
    }
    return top >= 0.62 && top - runnerUp >= 0.08 ? best : null;
  }

  const api = {
    cssEscape,
    isStableId,
    isStableClass,
    isIgnoredElement,
    isSensitiveControl,
    extractVisibleText,
    truncateText,
    computeUniqueSelector,
    buildDomAnchor,
    probeFrameworkComponent,
    extractCleanHtmlSnippet,
    extractPageContent,
    captureComputedStyles,
    capturePageContext,
    describeElement,
    resolveTarget,
    buildTargetChain,
    findElementByNote
  };

  rootNs.locator = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})();
