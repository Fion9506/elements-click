/**
 * 元点 (Elements Click) Manifest V3 Service Worker
 * 职责：
 * - 响应插件图标点击与快捷键，按需零侵入注入脚本并安全绑定随机会话探针令牌
 * - 维护仅驻留内存的每标签页会话批注（chrome.storage.session），关标签/关浏览器自动清空，无持久痕迹
 * - 通过 chrome.downloads.download 支持全站点（含 file://）导出到自定义子目录或系统「另存为」任意目录
 * - 轻量无锁设计，无任何内存持久状态（遵循 MV3 Service Worker 休眠规范）
 */

importScripts('../content/i18n.js', '../content/storage.js');
const { storage, i18n } = globalThis.__PAGEAI__;

const togglingTabs = new Set();

function sessionKey(tabId) {
  return `ec_session_${tabId}`;
}

async function strings() {
  try {
    const key = storage.SETTINGS_KEY;
    return i18n.getStrings((await chrome.storage.local.get(key))[key]?.lang);
  } catch {
    return i18n.getStrings('zh');
  }
}

const ISOLATED_FILES = [
  'content/i18n.js',
  'content/storage.js',
  'content/locator.js',
  'content/prompt-builder.js',
  'content/ui-styles.js',
  'content/app.js'
];

const MAIN_WORLD_FILES = [
  'content/framework-probe.js'
];

function isRestrictedUrl(url) {
  if (!url) return false;
  return (
    url.startsWith('chrome://') ||
    url.startsWith('chrome-extension://') ||
    url.startsWith('edge://') ||
    url.startsWith('about:') ||
    url.startsWith('devtools://') ||
    url.startsWith('view-source:') ||
    url.startsWith('https://chrome.google.com/webstore') ||
    url.startsWith('https://chromewebstore.google.com')
  );
}

function utf8ToBase64(text) {
  const bytes = new TextEncoder().encode(String(text || ''));
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

async function updateTabBadge(tabId, active, pendingCount = 0) {
  if (typeof tabId !== 'number') return;
  try {
    const s = await strings();
    if (!active) {
      await chrome.action.setBadgeText({ tabId, text: '' });
      await chrome.action.setTitle({ tabId, title: s.badgeTitle });
      return;
    }
    const text = pendingCount > 0 ? (pendingCount > 99 ? '99+' : String(pendingCount)) : 'ON';
    await chrome.action.setBadgeBackgroundColor({ tabId, color: '#2563EB' });
    if (chrome.action.setBadgeTextColor) {
      await chrome.action.setBadgeTextColor({ tabId, color: '#FFFFFF' });
    }
    await chrome.action.setBadgeText({ tabId, text });
    await chrome.action.setTitle({
      tabId,
      title: s.badgeActive(pendingCount)
    });
  } catch {
    // 标签页可能已关闭，静默忽略
  }
}

async function flashErrorBadge(tabId, label, tooltip) {
  if (typeof tabId !== 'number') return;
  try {
    await chrome.action.setBadgeBackgroundColor({ tabId, color: '#DC2626' });
    if (chrome.action.setBadgeTextColor) {
      await chrome.action.setBadgeTextColor({ tabId, color: '#FFFFFF' });
    }
    await chrome.action.setBadgeText({ tabId, text: label });
    await chrome.action.setTitle({ tabId, title: tooltip });
    await new Promise((resolve) => setTimeout(resolve, 3500));
    if (await chrome.action.getTitle({ tabId }) === tooltip) await updateTabBadge(tabId, false);
  } catch {
    // 忽略标签已销毁场景
  }
}

async function toggleOnTab(tab) {
  if (typeof tab?.id !== 'number') return;
  const tabId = tab.id;
  if (togglingTabs.has(tabId)) return;
  togglingTabs.add(tabId);
  const s = await strings();
  try {
    if (isRestrictedUrl(tab.url)) {
      await flashErrorBadge(tabId, '!', s.badgeRestricted);
      return;
    }
    if (tab.url?.startsWith('file:') && !await chrome.extension.isAllowedFileSchemeAccess()) {
      await flashErrorBadge(tabId, 'FILE', s.badgeFile);
      return;
    }
    // app.js 的末尾表达式返回开关结果与本次挂载的随机探测令牌，关闭后零消息监听残留。
    const [frame] = await chrome.scripting.executeScript({
      target: { tabId }, world: 'ISOLATED', files: ISOLATED_FILES
    });
    if (!frame?.result?.ok) throw new Error(frame?.result?.error || 'INJECTION');
    if (frame.result.active && frame.result.probeToken) {
      try {
        const target = frame.documentId ? { tabId, documentIds: [frame.documentId] } : { tabId };
        await chrome.scripting.executeScript({
          target, world: 'MAIN', files: MAIN_WORLD_FILES
        });
        await chrome.scripting.executeScript({
          target,
          world: 'MAIN',
          func: (token) => {
            const regKey = Symbol.for('pageai.bindProbe.v2');
            const bind = globalThis[regKey];
            if (typeof bind === 'function') {
              delete globalThis[regKey];
              bind(token);
            }
          },
          args: [frame.result.probeToken]
        });
      } catch {
        // 无框架元数据时仍可用 DOM 定位。
      }
    }
    await updateTabBadge(tabId, frame.result.active, frame.result.pendingCount);
  } catch (err) {
    const msg = String(err?.message || err);
    const fileDenied = /file:\/\/|file urls|file scheme/i.test(msg);
    const restricted = /chrome:\/\/|chrome-extension:\/\/|extensions gallery|webstore|cannot access a chrome/i.test(msg);
    await flashErrorBadge(
      tabId,
      fileDenied ? 'FILE' : '!',
      fileDenied
        ? s.badgeFile
        : restricted
          ? s.badgeRestricted
          : err?.message === 'STORAGE'
            ? s.errorSTORAGE
            : s.badgeFailed
    );
  } finally {
    togglingTabs.delete(tabId);
  }
}

// 标签页关闭时立即清除该标签在内存中的会话批注（不留历史痕迹）
if (chrome.tabs?.onRemoved) {
  chrome.tabs.onRemoved.addListener(async (tabId) => {
    try {
      await chrome.storage.session.remove(sessionKey(tabId));
    } catch {
      // ignore
    }
  });
}

chrome.action.onClicked.addListener(async (tab) => {
  await toggleOnTab(tab);
});

chrome.commands.onCommand.addListener(async (command, tab) => {
  if (command !== 'toggle-elements-click') return;
  let targetTab = tab;
  if (!targetTab || typeof targetTab.id !== 'number') {
    const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
    targetTab = activeTab;
  }
  await toggleOnTab(targetTab);
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message !== 'object') return false;
  if (!sender?.tab || sender.id !== chrome.runtime.id) return false;

  const tabId = sender.tab.id;

  if (message.type === 'PAGEAI_SESSION') {
    (async () => {
      try {
        const key = sessionKey(tabId);
        if (message.action === 'get') {
          const res = await chrome.storage.session.get(key);
          sendResponse({ ok: true, notes: storage.normalizeNotes(res[key]) });
          return;
        }
        if (message.action === 'set') {
          const clean = storage.normalizeNotes(message.notes);
          await chrome.storage.session.set({ [key]: clean });
          sendResponse({ ok: true, notes: clean });
          return;
        }
        if (message.action === 'clear') {
          await chrome.storage.session.remove(key);
          sendResponse({ ok: true, notes: [] });
          return;
        }
        sendResponse({ ok: false, error: 'STORAGE' });
      } catch (err) {
        sendResponse({ ok: false, error: storage.errorCode(err) });
      }
    })();
    return true;
  }

  if (message.type === 'PAGEAI_DOWNLOAD') {
    (async () => {
      try {
        if (!chrome.downloads?.download) {
          sendResponse({ ok: false, error: 'NO_DOWNLOADS_API' });
          return;
        }
        const safePath = storage.buildExportFilename(message.filename, message.subdir);
        const mime = typeof message.mimeType === 'string' && /^[a-z]+\/[a-z0-9.+-]+$/i.test(message.mimeType.split(';')[0].trim())
          ? message.mimeType.split(';')[0].trim()
          : 'text/plain';
        const url = `data:${mime};charset=utf-8;base64,${utf8ToBase64(message.content || '')}`;
        const downloadId = await chrome.downloads.download({
          url,
          filename: safePath,
          saveAs: Boolean(message.saveAs),
          conflictAction: 'uniquify'
        });
        sendResponse({ ok: true, downloadId, filename: safePath });
      } catch (err) {
        const msg = String(err?.message || err);
        if (/cancel/i.test(msg)) {
          sendResponse({ ok: false, canceled: true });
        } else {
          sendResponse({ ok: false, error: msg || 'DOWNLOAD' });
        }
      }
    })();
    return true;
  }

  if (message.type === 'PAGEAI_STATE') {
    (async () => {
      await updateTabBadge(tabId, Boolean(message.active), Number(message.pendingCount || 0));
      sendResponse({ ok: true });
    })();
    return true;
  }

  return false;
});
