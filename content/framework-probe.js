/**
 * 元点 (Elements Click) Framework Component Probe (MAIN World)
 * - ISOLATED World 通过随机一次性令牌绑定事件，通过 MouseEvent.relatedTarget 传入目标，CustomEvent 返回 JSON。
 * - 读取 React / Vue / Svelte / Angular 组件栈与开发态源码文件路径线索，不修改任何页面状态。
 * - 自动过滤生产构建 1~2 字符混淆组件名、掩码系统用户名、剥离 Vite 未映射偏移行号并补充调用方文件线索。
 */
(() => {
  const INTERNAL_REACT_NAMES = new Set([
    'Fragment',
    'Suspense',
    'StrictMode',
    'Profiler',
    'Provider',
    'Consumer',
    'ContextProvider',
    'ContextConsumer',
    'ForwardRef',
    'Memo',
    'Anonymous',
    'default',
    'Component',
    'PureComponent'
  ]);

  const GENERIC_LEAF_RE =
    /(?:^|\/)(?:ActionButton|Button|IconButton|Btn|Card|CardBody|CardHeader|CardFooter|Badge|BadgeTag|Tag|Chip|Pill|Link|Text|Heading|Title|Icon|Box|Flex|Stack|Row|Col|Container|Wrapper)\.[cm]?[jt]sx?$/i;

  function shortenSourcePath(rawPath, line) {
    if (typeof rawPath !== 'string') return '';
    let path = rawPath.replace(/\\/g, '/').split(/[?#]/)[0];
    try { path = decodeURIComponent(path); } catch { /* keep literal path */ }
    if (/node_modules|\/\.next\/|\/@vite\/|react-dom|<anonymous>/i.test(path)) return '';
    path = path
      .replace(/^https?:\/\/[^/]+\//i, '')
      .replace(/^[\w-]+:\/\/+/, '')
      .replace(/^.*!/, '')
      .replace(/^\/?[A-Za-z]:\/Users\/[^/]+\//i, '')
      .replace(/^\/(?:Users|home)\/[^/]+\//i, '');
    // 优先取最右侧的 src/，其次 app/pages/，最后 components/，避免外层目录名干扰或吞掉 src/
    const marker =
      /^(?:.*\/)?(src\/.+)$/.exec(path) ||
      /^(?:.*\/)?((?:app|pages)\/.+)$/.exec(path) ||
      /^(?:.*\/)?(components\/.+)$/.exec(path);
    const short = marker?.[1] || path.split('/').filter(Boolean).slice(-2).join('/');
    if (!short) return '';
    return short.slice(-140) + (Number.isInteger(line) && line > 0 ? ':' + line : '');
  }

  function stackSource(stack) {
    if (Array.isArray(stack)) {
      for (const frame of stack.slice(0, 12)) {
        if (!Array.isArray(frame)) continue;
        const src = shortenSourcePath(frame[1], frame[2]);
        if (src) return src;
      }
    }
    const text = typeof stack === 'string' ? stack : stack?.stack;
    if (typeof text !== 'string') return '';
    for (const frame of text.slice(0, 6000).split('\n').slice(0, 16)) {
      const match = frame.match(/(?:^|\s|\()((?:[\w-]+:\/+|[A-Za-z]:[\\/]|\.?\/)[^\n]*?\.(?:[cm]?[jt]sx?|vue)(?:[?#][^)]*)?):(\d+):\d+\)?$/i);
      if (!match) continue;
      const rawUrl = match[1];
      // Vite/HTTP 开发态转换后的 JS 栈行号未经过 source map，常偏移越界；保留精确文件路径，省略不可靠行号。
      const isHttpDevStack = /^https?:\/\//i.test(rawUrl);
      const lineNum = isHttpDevStack ? null : Number(match[2]);
      const src = shortenSourcePath(rawUrl, lineNum);
      if (src) return src;
    }
    return '';
  }

  function addName(chain, name, explicit = false) {
    if (chain.length >= 5 || typeof name !== 'string') return;
    name = name.trim();
    if (!name || name.length > 72 || INTERNAL_REACT_NAMES.has(name) || name.startsWith('_')) return;
    // 过滤生产压缩常见的 1~2 字符混淆标识符（含大写如 M、P、Tr、Bc），除非组件显式声明了 displayName
    if (!explicit && /^[a-zA-Z$][\w$]?$/.test(name)) return;
    if (chain.at(-1) !== name) chain.push(name);
  }

  function isGenericLeafFile(sourcePath) {
    const clean = String(sourcePath || '').replace(/:\d+$/, '');
    return GENERIC_LEAF_RE.test(clean);
  }

  function sameFilePath(a, b) {
    return String(a || '').replace(/:\d+$/, '') === String(b || '').replace(/:\d+$/, '');
  }

  function probeReact(el) {
    let fiber;
    for (let hop = 0; hop < 8 && el && !fiber; hop++, el = el.parentElement) {
      let keys;
      try { keys = Object.getOwnPropertyNames(el); } catch { break; }
      const key = keys.find((k) => /^__react(Fiber|InternalInstance)\$/.test(k));
      if (key) {
        try { fiber = el[key]; } catch { break; }
      }
    }
    const chain = [];
    let leafSource = '';
    let callerSource = '';
    const seen = new Set();

    function recordSource(candidate) {
      if (!candidate) return;
      if (!leafSource) {
        leafSource = candidate;
      } else if (!callerSource && !sameFilePath(candidate, leafSource)) {
        callerSource = candidate;
      }
    }

    for (let i = 0; fiber && i < 45 && !seen.has(fiber); i++) {
      seen.add(fiber);
      try {
        const debug = fiber._debugSource;
        const foundSrc = shortenSourcePath(debug?.fileName, debug?.lineNumber) || stackSource(fiber._debugStack);
        recordSource(foundSrc);

        const type = fiber.type || fiber.elementType;
        if (type && typeof type !== 'string') {
          for (const t of [type, type.render, type.type, type.type?.render]) {
            const count = chain.length;
            addName(chain, t?.displayName || t?.name, Boolean(t?.displayName));
            if (chain.length > count) break;
          }
        }
        // RSC 开发态调试记录有时仅含名称或栈，不据此推断未暴露的边界。
        if (Array.isArray(fiber._debugInfo)) {
          for (const info of fiber._debugInfo.slice(-6).reverse()) {
            addName(chain, info?.name);
            recordSource(stackSource(info?.stack || info?.debugStack));
          }
        }
        if (!fiber.return && fiber._debugOwner) {
          addName(chain, fiber._debugOwner.name);
          recordSource(stackSource(fiber._debugOwner.stack));
        }
      } catch { /* one unreadable field must not erase the rest of the chain */ }
      const hasEnoughSources = leafSource && (!isGenericLeafFile(leafSource) || callerSource);
      if (chain.length === 5 && hasEnoughSources) break;
      try { fiber = fiber.return || fiber._debugOwner; } catch { break; }
    }

    let source = leafSource;
    if (leafSource && callerSource && isGenericLeafFile(leafSource)) {
      source = `${callerSource} → ${leafSource}`;
    }

    return chain.length || source ? { framework: 'React', chain: chain.reverse(), source } : null;
  }

  function probeVue(el) {
    let curEl = el;
    let comp = null;
    let isVue2 = false;
    for (let hop = 0; hop < 6 && curEl && !comp; hop += 1) {
      if (curEl.__vueParentComponent) {
        comp = curEl.__vueParentComponent;
        break;
      }
      if (curEl.__vue__) {
        comp = curEl.__vue__;
        isVue2 = true;
        break;
      }
      curEl = curEl.parentElement;
    }
    if (!comp) return null;

    const chain = [];
    let source = '';
    let cur = comp;
    const seen = new Set();
    for (let steps = 0; steps < 25 && cur && !seen.has(cur); steps += 1) {
      seen.add(cur);
      if (isVue2) {
        const opts = cur.$options || {};
        const name = opts.name || opts._componentTag || '';
        if (!source && opts.__file) source = shortenSourcePath(opts.__file);
        addName(chain, name, true);
        cur = cur.$parent;
      } else {
        const type = cur.type?.__vccOpts || cur.type || {};
        const file = shortenSourcePath(type.__file || cur.vnode?.type?.__file);
        const name = type.__name || type.name || file.split('/').pop().replace(/\.vue$/i, '');
        source ||= file;
        addName(chain, name, true);
        cur = cur.parent;
      }
      if (chain.length >= 5 && source) break;
    }

    if (!chain.length && !source) return null;
    return {
      framework: isVue2 ? 'Vue2' : 'Vue',
      chain: chain.reverse(),
      source
    };
  }

  function probeSvelte(el) {
    let curEl = el;
    const chain = [];
    let source = '';
    for (let hop = 0; hop < 10 && curEl; hop += 1) {
      const meta = curEl.__svelte_meta;
      if (meta && meta.loc && meta.loc.file) {
        const file = shortenSourcePath(meta.loc.file, meta.loc.line ? meta.loc.line + 1 : '');
        const base = (meta.loc.file.split(/[\\/]/).pop() || '').replace(/\.svelte$/i, '');
        if (!source && file) source = file;
        if (base) addName(chain, base, true);
        if (chain.length >= 4) break;
      }
      curEl = curEl.parentElement;
    }
    return chain.length || source ? { framework: 'Svelte', chain: chain.reverse(), source } : null;
  }

  function probeAngular(el) {
    try {
      const ng = globalThis.ng;
      if (ng && typeof ng.getOwningComponent === 'function') {
        const comp = ng.getComponent?.(el) || ng.getOwningComponent(el);
        const name = comp?.constructor?.name;
        if (name && name !== 'Object') {
          return { framework: 'Angular', chain: [name], source: '' };
        }
      }
    } catch {
      // 忽略生产构建未暴露 window.ng 的情况
    }

    let curEl = el;
    const chain = [];
    for (let hop = 0; hop < 12 && curEl; hop += 1) {
      const attrs = curEl.attributes ? Array.from(curEl.attributes) : [];
      const hasNgHost = attrs.some((a) => a.name.startsWith('_nghost-'));
      if (hasNgHost) {
        const tag = (curEl.localName || curEl.tagName || '').toLowerCase();
        if (tag.includes('-')) addName(chain, tag, true);
        if (chain.length >= 4) break;
      }
      curEl = curEl.parentElement;
    }
    return chain.length ? { framework: 'Angular', chain: chain.reverse(), source: '' } : null;
  }

  function probeElement(el) {
    for (const probe of [probeReact, probeVue, probeSvelte, probeAngular]) {
      try {
        const info = probe(el);
        if (info) return info;
      } catch { /* 第三方组件的属性访问可能抛错，继续尝试其他框架 */ }
    }
    return null;
  }

  if (typeof document === 'undefined') {
    if (typeof module !== 'undefined') module.exports = { probeElement, shortenSourcePath, stackSource };
    return;
  }

  // 通过一次性的随机事件令牌完成绑定，不在 DOM 中暴露扩展 ID，避免宿主页面伪造结果或监听点击目标。
  const regKey = Symbol.for('pageai.bindProbe.v2');
  globalThis[regKey] = (token) => {
    if (typeof token !== 'string' || !token) return;
    const hosts = document.querySelectorAll('div[data-pageai-host="1"][data-pageai-ignore="true"]');
    const host = hosts.length ? hosts[hosts.length - 1] : null;
    if (!host) return;
    const probeEvt = `__pa_p_${token}`;
    const resultEvt = `__pa_r_${token}`;
    const disposeEvt = `__pa_d_${token}`;
    const controller = new AbortController();
    host.addEventListener(disposeEvt, () => controller.abort(), { signal: controller.signal });
    host.addEventListener(probeEvt, (event) => {
      try {
        const target = event.relatedTarget;
        if (!(target instanceof Element)) return;
        const info = probeElement(target);
        if (info) {
          host.dispatchEvent(new CustomEvent(resultEvt, { detail: JSON.stringify(info) }));
        }
      } catch {
        // 宿主覆写全局对象或序列化失败时静默降级
      }
    }, { signal: controller.signal });
  };
})();
