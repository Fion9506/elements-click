// Run directly with Node 22+ and a local Chrome for Testing binary.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdirSync, writeFileSync, copyFileSync, mkdtempSync, readFileSync, readdirSync, existsSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import assert from 'node:assert/strict';

const root = resolve(import.meta.dirname, '..');
const executable = process.env.PAGEAI_CHROME;
assert.ok(executable, 'Set PAGEAI_CHROME to the Chrome for Testing executable');
const base = join(root, 'tmp/test-runs');
mkdirSync(base, { recursive: true });
const run = mkdtempSync(join(base, 'browser-'));
const dir = (name) => {
  const path = join(run, name);
  mkdirSync(path);
  return path;
};
const profile = dir('profile');
const temp = dir('temp');
const downloads = dir('downloads');
const ext = dir('extension');
// 配置隔离 profile 的默认下载目录，使 chrome.downloads.download 走真实 Chrome 子目录路径引擎且不触碰宿主机 Downloads
mkdirSync(join(profile, 'Default'), { recursive: true });
writeFileSync(join(profile, 'Default', 'Preferences'), JSON.stringify({
  download: { default_directory: downloads, prompt_for_download: false }
}), 'utf8');
const manifest = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8'));
for (const name of ['background', 'content', 'icons', '_locales/zh_CN', '_locales/en']) mkdirSync(join(ext, name), { recursive: true });
const files = ['manifest.json', '_locales/zh_CN/messages.json', '_locales/en/messages.json', manifest.background.service_worker, ...Object.values(manifest.icons),
  ...['app', 'i18n', 'storage', 'ui-styles', 'prompt-builder', 'framework-probe', 'locator'].map((name) => 'content/' + name + '.js')];
for (const name of files) copyFileSync(join(root, name), join(ext, name));
console.log(run);
const proc = spawn(executable, [
  '--enable-automation', '--headless=new', '--no-first-run', '--disable-background-networking', '--no-default-browser-check',
  '--remote-debugging-pipe', '--enable-unsafe-extension-debugging',
  '--user-data-dir=' + profile, '--disk-cache-dir=' + dir('cache'),
  '--disable-crash-reporter', '--window-size=1280,720', 'about:blank'
], {
  cwd: run, env: { ...process.env, TMP: temp, TEMP: temp, TMPDIR: temp },
  windowsHide: true, stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe']
});
const pending = new Map();
const sessionContexts = new Map();
let serial = 0;
let buffer = '';
const exceptions = [];
proc.stderr.on('data', (chunk) => { if (/extension error|service worker registration failed/i.test(chunk)) console.error(String(chunk)); });
proc.stdio[4].setEncoding('utf8').on('data', (chunk) => {
  const messages = (buffer + chunk).split('\0');
  buffer = messages.pop();
  for (const message of messages) {
    const res = JSON.parse(message);
    if (res.method === 'Runtime.exceptionThrown') exceptions.push(res.params.exceptionDetails.exception?.description);
    if (res.method === 'Runtime.executionContextCreated' && res.sessionId) {
      let map = sessionContexts.get(res.sessionId);
      if (!map) sessionContexts.set(res.sessionId, (map = new Map()));
      map.set(res.params.context.id, res.params.context);
    } else if (res.method === 'Runtime.executionContextDestroyed' && res.sessionId) {
      sessionContexts.get(res.sessionId)?.delete(res.params.executionContextId);
    } else if (res.method === 'Runtime.executionContextsCleared' && res.sessionId) {
      sessionContexts.get(res.sessionId)?.clear();
    }
    if (pending.has(res.id)) {
      pending.get(res.id)(res);
      pending.delete(res.id);
    }
  }
});
async function call(method, params = {}, sessionId) {
  const id = ++serial;
  const res = await new Promise((finish, reject) => {
    const timer = setTimeout(() => reject(new Error('Timeout ' + method)), 8000);
    pending.set(id, (value) => { clearTimeout(timer); finish(value); });
    proc.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + '\0');
  });
  if (res.error) throw new Error(method + ' ' + res.error.message);
  return res.result;
}
async function until(fn) {
  for (let i = 0; i < 60; i++) {
    const result = await fn();
    if (result) return result;
    await delay(60);
  }
  throw new Error('Timed out ' + fn + ' ' + JSON.stringify(exceptions));
}
async function attach(targetId) {
  const { sessionId } = await call('Target.attachToTarget', { targetId, flatten: true });
  const runCommand = (method, params) => call(method, params, sessionId);
  await runCommand('Runtime.enable');
  async function js(expression) {
    const { result, exceptionDetails } = await runCommand('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (exceptionDetails) throw new Error(expression + ' ' + result.description);
    return result.value;
  }
  return { js, runCommand, targetId, sessionId };
}
const server = createServer((req, res) => {
  res.writeHead(200, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'"
  });
  res.end(readFileSync(join(root, 'tests/fixture.html')));
});
try {
  await new Promise((done, reject) => server.once('error', reject).listen(0, '127.0.0.1', done));
  console.log((await call('Browser.getVersion')).product);
  const { id } = await call('Extensions.loadUnpacked', { path: ext });
  console.log('Extension loaded', id);
  const worker = await until(async () => (await call('Target.getTargets')).targetInfos.find((t) => t.url.startsWith('chrome-extension://' + id + '/background/')));
  const sw = await attach(worker.targetId);
  console.log('file access', await sw.js('chrome.extension.isAllowedFileSchemeAccess()'));
  const url = pathToFileURL(join(root, 'tests/fixture.html')).href;
  async function page(address = url, { autoMount = true } = {}) {
    const tabTargets = async () => (await call('Target.getTargets', {filter:[{type:'tab'}]})).targetInfos;
    const previous = new Set((await tabTargets()).map(t => t.targetId));
    const pageTargetId = (await call('Target.createTarget', {url:address})).targetId;
    const tab = await attach(pageTargetId);
    tab.targetId = pageTargetId;
    await tab.runCommand('Page.bringToFront');
    await tab.runCommand('Emulation.setDeviceMetricsOverride', {width: 1280, height: 720, deviceScaleFactor: 1, mobile: false});
    await until(() => tab.js('!!document.querySelector("#hero")'));
    const targetId = (await tabTargets()).find(t => !previous.has(t.targetId)).targetId;
    tab.action = async () => call('Extensions.triggerAction', {id, targetId});
    await tab.runCommand('DOM.enable');
    tab.bind = async () => {
      const {root: tree} = await tab.runCommand('DOM.getDocument', {pierce: true, depth: 3});
      const host = tree.children.find(n => n.nodeName === 'HTML').children.find(n => n.attributes.includes('data-pageai-host'));
      const resolved = await tab.runCommand('DOM.resolveNode', {nodeId:host.shadowRoots[0].nodeId});
      tab.ui = async (body) => {
        const res = await tab.runCommand('Runtime.callFunctionOn', {objectId: resolved.object.objectId,
          functionDeclaration: 'function(){const $=s=>this.querySelector(s);return (' + body + ')}', returnByValue:true});
        if (res.exceptionDetails) throw new Error(body + ' ' + res.result.description);
        return res.result.value;
      };
    };
    tab.mount = async () => {
      await tab.action();
      await until(() => tab.js('!!document.querySelector("[data-pageai-host]")'));
      await tab.bind();
    };
    if (autoMount) await tab.mount();
    tab.click = async (selector) => tab.ui('$("' + selector + '").click()');
    tab.key = async (key, modifiers = 0, text = '') => {
      for (const type of ['keyDown','keyUp']) {
        await tab.runCommand('Input.dispatchKeyEvent', {type, key, modifiers, text:type==='keyDown'?text:''});
      }
    };
    tab.specialKey = async (key, code, vk, modifiers = 0, { repeat = false } = {}) => {
      await tab.runCommand('Input.dispatchKeyEvent', {type:'rawKeyDown', key, code, windowsVirtualKeyCode:vk, modifiers, isAutoRepeat:false});
      if (repeat) {
        await tab.runCommand('Input.dispatchKeyEvent', {type:'rawKeyDown', key, code, windowsVirtualKeyCode:vk, modifiers, isAutoRepeat:true});
      }
      await tab.runCommand('Input.dispatchKeyEvent', {type:'keyUp', key, code, windowsVirtualKeyCode:vk, modifiers});
    };
    tab.typeText = async (text) => {
      for (const ch of text) {
        await tab.key(ch, 0, ch);
      }
    };
    tab.mouse = async (selector, mode = 'click', modifiers = 0) => {
      const { x, y } = await tab.js('document.querySelector("' + selector + '").getBoundingClientRect().toJSON()');
      for (const type of mode === 'move' ? ['mouseMoved'] : ['mouseMoved','mousePressed','mouseReleased']) {
        await tab.runCommand('Input.dispatchMouseEvent', {type, x:x+8, y:y+8, button:'left', clickCount:1, modifiers});
      }
    };
    tab.uiBox = async (selector) => tab.ui('$("' + selector + '").getBoundingClientRect().toJSON()');
    tab.uiMouse = async (selector, { fracX = 0.5, fracY = 0.5, button = 'left', modifiers = 0 } = {}) => {
      const r = await tab.uiBox(selector);
      const x = r.left + r.width * fracX;
      const y = r.top + r.height * fracY;
      for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) {
        await tab.runCommand('Input.dispatchMouseEvent', {type, x, y, button, clickCount:1, modifiers});
      }
      return { x, y };
    };
    tab.uiDrag = async (x1, y1, x2, y2, steps = 6) => {
      await tab.runCommand('Input.dispatchMouseEvent', {type:'mouseMoved', x:x1, y:y1, button:'none'});
      await tab.runCommand('Input.dispatchMouseEvent', {type:'mousePressed', x:x1, y:y1, button:'left', buttons:1, clickCount:1});
      for (let i = 1; i <= steps; i++) {
        const x = x1 + (x2 - x1) * (i / steps);
        const y = y1 + (y2 - y1) * (i / steps);
        await tab.runCommand('Input.dispatchMouseEvent', {type:'mouseMoved', x, y, button:'left', buttons:1});
      }
      await tab.runCommand('Input.dispatchMouseEvent', {type:'mouseReleased', x:x2, y:y2, button:'left', buttons:0, clickCount:1});
    };
    tab.uiWheel = async (selector, deltaY = 260) => {
      const r = await tab.uiBox(selector);
      await tab.runCommand('Input.dispatchMouseEvent', {
        type:'mouseWheel', x:r.left + r.width / 2, y:r.top + r.height / 2, deltaX:0, deltaY
      });
    };
    tab.uiTouch = async (selector, dy = -60) => {
      const r = await tab.uiBox(selector);
      const x = Math.round(r.left + r.width / 2);
      const y = Math.round(r.top + r.height / 2);
      await tab.runCommand('Input.dispatchTouchEvent', {type:'touchStart', touchPoints:[{x, y, id:1}]});
      await tab.runCommand('Input.dispatchTouchEvent', {type:'touchMove', touchPoints:[{x, y:y + dy, id:1}]});
      await tab.runCommand('Input.dispatchTouchEvent', {type:'touchEnd', touchPoints:[]});
    };
    tab.checkFocus3 = async (expectedId) => {
      assert.equal(await tab.ui('this.activeElement?.id'), expectedId, 'immediate focus');
      await tab.js('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))');
      assert.equal(await tab.ui('this.activeElement?.id'), expectedId, 'cross-frame focus (2x rAF)');
      await delay(120);
      assert.equal(await tab.ui('this.activeElement?.id'), expectedId, 'delayed focus (120ms)');
    };
    tab.extContextId = () => {
      const contexts = sessionContexts.get(tab.sessionId);
      if (!contexts) return undefined;
      for (const ctx of contexts.values()) {
        if (ctx.origin === 'chrome-extension://' + id) return ctx.id;
      }
      return undefined;
    };
    tab.listenerCounts = async (expr, contextId) => {
      const params = contextId ? { expression: expr, contextId } : { expression: expr };
      const { result } = await tab.runCommand('Runtime.evaluate', params);
      try {
        const { listeners } = await tab.runCommand('DOMDebugger.getEventListeners', { objectId: result.objectId });
        const counts = {};
        for (const item of listeners) counts[item.type] = (counts[item.type] || 0) + 1;
        return counts;
      } finally {
        if (result.objectId) await tab.runCommand('Runtime.releaseObject', { objectId: result.objectId });
      }
    };
    return tab;
  }
  const a = await page();
  const commandLine = await call('Browser.getBrowserCommandLine');
  for (const flag of ['--user-data-dir=' + profile, '--disk-cache-dir=' + join(run,'cache')]) {
    assert.ok(commandLine.arguments.includes(flag));
  }
  writeFileSync(join(run,'paths.json'), JSON.stringify({files, temp, profile, ext, downloads, flags:commandLine.arguments}, null, 2));
  const state = async () => sw.js(`(async () => {
    const local = await chrome.storage.local.get([storage.SETTINGS_KEY, storage.NOTES_KEY]);
    const sess = await chrome.storage.session.get(null);
    const settings = storage.normalizeSettings(local[storage.SETTINGS_KEY]);
    const sessionNotes = Object.values(sess).flatMap((v) => Array.isArray(v) ? v : []);
    return {
      settings,
      localNotes: local[storage.NOTES_KEY],
      sessionKeys: Object.keys(sess),
      notes: settings.retention === 'session' ? sessionNotes : storage.normalizeNotes(local[storage.NOTES_KEY])
    };
  })()`);
  const rect = async (selector) => a.js('document.querySelector("' + selector + '").getBoundingClientRect().toJSON()');
  const uiRect = async (selector) => a.ui('$("' + selector + '").getBoundingClientRect().toJSON()');
  function close(x,y) {assert.ok(Math.abs(x-y)<1.5, x + ' vs ' + y);}
  async function aligned(sel, box) {
    const target = await rect(sel);
    const frame = await uiRect(box);
    for (const field of ['left','top','width','height']) close(target[field],frame[field]);
  }
  await a.js(`window.hotkeys=0;window.presses=0;
    document.addEventListener('keydown',()=>hotkeys++,true);
    document.addEventListener('pointerdown',e=>{if(e.target===hero) presses++},true);
    hero.__reactFiber$test={type:'button',_debugSource:{fileName:'/src/Hero.tsx',lineNumber:12},return:{type:{name:'Hero'}}};
    void 0`);
  await a.mouse('.badge','move');
  await until(()=>a.ui('$("#paHoverBox").style.display==="block"'));
  await aligned('.badge','#paHoverBox');
  await a.mouse('#hero');
  assert.equal(await a.ui('this.activeElement?.id'),'paInput');
  await aligned('#hero','#paSelectedBox');
  console.log('component',await a.ui('$("#paMetaComp").textContent'));
  assert.match(await a.ui('$("#paMetaComp").textContent'),/Hero.tsx:12/);
  await a.key('x',0,'x');
  assert.equal(await a.ui('$("#paInput").value'),'x');
  await a.runCommand('Input.dispatchKeyEvent',{type:'rawKeyDown', key:'Tab', code:'Tab',windowsVirtualKeyCode:9});
  await a.runCommand('Input.dispatchKeyEvent',{type:'keyUp',key:'Tab',code:'Tab',windowsVirtualKeyCode:9});
  assert.equal(await a.ui('this.activeElement.id'),'paIncludeStyles');
  await a.ui('$("#paInput").focus()');
  await a.key('Enter',2);
  await until(async () => (await state()).notes.length===1);
  await until(() => a.ui('$("#paComposer").hidden'));
  assert.equal(await a.js('hotkeys+presses'),0);
  assert.equal(await a.ui('this.activeElement.id'),'paModePick');
  // Default session mode keeps zero annotation traces on chrome.storage.local!
  assert.equal((await state()).settings.retention, 'session');
  assert.equal((await state()).localNotes, undefined);
  assert.equal((await state()).notes.length, 1);
  console.log('pick, probe, native text entry, session-only zero-disk-trace and focus passed');

  // Verify dock left/right switch, collapsed nearby floating composer + draft preservation, and arrow-key pass-through
  await a.js(`window.navKeys=[];
    document.addEventListener('keydown', e => {
      if (['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)) window.navKeys.push(e.key);
    }); void 0`);
  // Expanded drawer with button focused -> ArrowRight passes through to host (PPT slide navigation)
  await a.key('ArrowRight');
  await until(() => a.js('window.navKeys.length === 1 && window.navKeys[0] === "ArrowRight"'));
  // Dock left -> right & verify side edge collapse pull-tab position and arrow
  assert.equal(await a.ui('$("#paCollapseArrow").textContent'), '»');
  assert.equal(await a.ui('$("#paCollapseText").textContent'), '收起');
  assert.ok(await a.ui('Math.abs($("#paBtnCollapse").getBoundingClientRect().right - $("#paDrawer").getBoundingClientRect().left) <= 2'));
  assert.equal(await a.ui('$("#paScopeKeyHint").textContent'), 'Ctrl+E');
  await a.click('#paBtnDock');
  await until(() => a.ui('$("#paDrawer").classList.contains("is-left") && $("#paDrawer").getBoundingClientRect().left === 0'));
  assert.equal(await a.ui('$("#paCollapseArrow").textContent'), '«');
  assert.ok(await a.ui('Math.abs($("#paBtnCollapse").getBoundingClientRect().left - $("#paDrawer").getBoundingClientRect().right) <= 2'));
  await a.click('#paBtnDock');
  await until(() => a.ui('!$("#paDrawer").classList.contains("is-left") && $("#paDrawer").getBoundingClientRect().left > 800'));

  // Ctrl+E toggles Fine <-> Block in expanded mode, and customizes via settings recorder
  assert.equal(await a.ui('$("#paScopeFine").getAttribute("aria-pressed")'), 'true');
  await a.key('e', 2);
  await until(() => a.ui('$("#paScopeBlock").getAttribute("aria-pressed") === "true"'));
  await a.key('e', 2);
  await until(() => a.ui('$("#paScopeFine").getAttribute("aria-pressed") === "true"'));

  // Customize shortcut in Settings to Alt+Q, verify Alt+Q works even when collapsed, then reset to Ctrl+E
  await a.click('#paBtnSettings');
  await until(() => a.ui('!$("#paSettingsPanel").hidden'));
  await a.ui('$("#paScopeShortcut").focus()');
  await a.key('q', 1);
  await until(async () => (await state()).settings.scopeShortcut === 'Alt+Q');
  assert.equal(await a.ui('$("#paScopeKeyHint").textContent'), 'Alt+Q');
  await a.click('#paBtnSettings');
  await until(() => a.ui('$("#paSettingsPanel").hidden'));

  // Collapse -> Alt+Q toggles Fine <-> Block while collapsed -> click element -> floating nearby input WITHOUT expanding drawer
  await a.click('#paBtnCollapse');
  await until(() => a.ui('$("#paDrawer").classList.contains("is-collapsed")'));
  await a.key('q', 1);
  await until(async () => (await state()).settings.pickScope === 'block');
  await a.key('q', 1);
  await until(async () => (await state()).settings.pickScope === 'fine');
  await a.mouse('#hero');
  await until(() => a.ui('!$("#paComposer").hidden && $("#paComposer").classList.contains("is-floating")'));
  assert.equal(await a.ui('$("#paDrawer").classList.contains("is-collapsed")'), true);
  assert.equal(await a.ui('getComputedStyle($("#paMetaBox")).display'), 'none');
  // Scope shortcut & Arrow keys inside textarea must NOT toggle scope or leak to host
  await a.key('q', 1);
  assert.equal((await state()).settings.pickScope, 'fine');
  await a.key('ArrowLeft');
  assert.equal(await a.js('window.navKeys.length'), 1);
  // Draft preserved across floating <-> docked transitions
  await a.ui('$("#paInput").value="floating-draft"');
  await a.click('#paFloatExpand');
  await until(() => a.ui('!$("#paDrawer").classList.contains("is-collapsed") && !$("#paComposer").classList.contains("is-floating")'));
  assert.equal(await a.ui('$("#paInput").value'), 'floating-draft');
  await a.click('#paBtnCollapse');
  await until(() => a.ui('$("#paDrawer").classList.contains("is-collapsed") && $("#paComposer").classList.contains("is-floating")'));
  assert.equal(await a.ui('$("#paInput").value'), 'floating-draft');
  await a.key('Escape');
  await until(() => a.ui('$("#paComposer").hidden'));
  // After closing floating composer in collapsed mode, ArrowLeft passes through to host
  await a.key('ArrowLeft');
  await until(() => a.js('window.navKeys.length === 2 && window.navKeys[1] === "ArrowLeft"'));
  await a.click('#paCollapsedTab');
  await until(() => a.ui('!$("#paDrawer").classList.contains("is-collapsed")'));
  // Reset shortcut back to default Ctrl+E
  await a.click('#paBtnSettings');
  await until(() => a.ui('!$("#paSettingsPanel").hidden'));
  await a.click('#paScopeShortcutReset');
  await until(async () => (await state()).settings.scopeShortcut === 'Ctrl+E');
  await a.click('#paBtnSettings');
  await until(() => a.ui('$("#paSettingsPanel").hidden'));
  console.log('dock left/right, Ctrl+E / custom scope shortcut, prominent collapse pill, floating composer and arrow-key pass-through passed');

  // Configure custom export subdirectory -> exports .md via chrome.downloads into ElementsClick/sub/
  await a.click('#paBtnSettings');
  await until(() => a.ui('!$("#paSettingsPanel").hidden'));
  await a.ui('($("#paExportSubdir").value="ElementsClick/sub", $("#paExportSubdir").dispatchEvent(new Event("change")))');
  await until(async () => (await state()).settings.exportSubdir === 'ElementsClick/sub');
  await a.click('#paBtnSettings');
  await until(() => a.ui('$("#paSettingsPanel").hidden'));

  await a.click('#paExportMdBtn');
  await a.click('#paExportJsonBtn');
  async function download(suffix, sub = '') {
    const dir = sub ? join(downloads, sub) : downloads;
    const name = await until(() => existsSync(dir) && readdirSync(dir).find(name => name.endsWith(suffix)));
    return readFileSync(join(dir, name), 'utf8');
  }
  const md = await download('.md', join('ElementsClick', 'sub'));
  assert.match(md, /#hero/);
  assert.match(md, /Hero.tsx:12/);
  assert.doesNotMatch(md, /<button|\n\n\n/);
  assert.equal(JSON.parse(await download('.json')).notes[0].text, 'x');
  console.log('Markdown exported to configured subdir ElementsClick/sub/ and JSON backup verified');
  async function checkPin(sel) {
    const target = await rect(sel);
    const pin = await uiRect('.pa-pin');
    close(target.right-4,pin.left+pin.width/2);
    close(target.top+4,pin.top+pin.height/2);
  }
  await checkPin('#hero');
  async function scrollBox(top) {
    await a.js(`new Promise(resolve => {
      box.addEventListener('scroll',()=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))),{once:true});
      box.scrollTop=${top};
    })`);
  }
  await scrollBox(35);
  await checkPin('#hero');
  await scrollBox(220);
  assert.equal(await a.ui('!!$(".pa-pin")'), false);
  await a.js('box.scrollTop=0;document.documentElement.style.zoom=1.25');
  await delay(250);
  await checkPin('#hero');
  await a.js('document.documentElement.style.zoom=1;document.body.style.transform="translate(14px,4px)"');
  await delay(250);
  await checkPin('#hero');
  await a.js('document.body.style.transform=""');
  await a.mouse('#fixed');
  await a.js('scrollTo(0,100)');
  await delay(320);
  await aligned('#fixed','#paSelectedBox');
  await a.js('scrollTo(0,0)');
  await a.click('#paTogglePromptEditor');
  const layout = await a.ui('[ $("#paList").clientHeight, $("#paCopyBtn").getBoundingClientRect().bottom, $("#paDrawer").scrollHeight ]');
  console.log('1280x720 list, export bottom, drawer height',layout);
  writeFileSync(join(run,'layout.png'),Buffer.from((await a.runCommand('Page.captureScreenshot')).data,'base64'));
  assert.ok(layout[0] >= 100 && layout[1] <= 720 && layout[2] <= 720);
  await a.key('Escape');
  await a.key('Escape');
  await a.mouse('#hero','click',1);
  assert.equal(await a.js('presses'),1);
  console.log('nested clipping, zoom, transform, fixed and Alt passed');
  // Verify tab-close immediately wipes session notes for closed tab
  const b = await page();
  await b.click('#paAddPageNote');
  await b.ui('$("#paInput").value="ephemeral-tab-note"');
  await b.click('#paSaveBtn');
  await until(async () => (await state()).sessionKeys.length === 2);
  await call('Target.closeTarget', { targetId: b.targetId });
  await until(async () => (await state()).sessionKeys.length === 1);
  console.log('tab-close automatic RAM session wipe passed');

  // Switch retention to 7d (moves note to local + auto-prunes expired records on open)
  await a.runCommand('Page.bringToFront');
  await a.click('#paBtnSettings');
  await a.ui('($("#paRetentionSelect").value="7d", $("#paRetentionSelect").dispatchEvent(new Event("change")))');
  await until(async () => (await state()).settings.retention === '7d' && (await state()).localNotes?.length === 1);
  await a.click('#paBtnSettings');

  // Inject an expired 10-day-old note and verify panel reopen auto-prunes it
  await sw.js(`(async () => {
    const { [storage.NOTES_KEY]: cur = [] } = await chrome.storage.local.get(storage.NOTES_KEY);
    cur.push({ ...cur[0], id: 'expired_old', text: 'too old', createdAt: Date.now() - 10 * 86400000, updatedAt: Date.now() - 10 * 86400000 });
    await chrome.storage.local.set({ [storage.NOTES_KEY]: cur });
  })()`);
  await a.click('#paBtnClose');
  await until(() => a.js('!document.querySelector("[data-pageai-host]")'));
  await a.action();
  await until(() => a.js('!!document.querySelector("[data-pageai-host]")'));
  await a.bind();
  await until(async () => (await state()).localNotes?.length === 1);
  console.log('7d retention persistence and expired-note auto-pruning passed');

  await a.mouse('li:nth-child(2)');
  await a.ui('$("#paInput").value="row"');
  await a.click('#paSaveBtn');
  await until(async ()=>(await state()).notes.length===2);
  await a.js('const list=document.querySelector("ul"); list.children[1].textContent="Premium plan annually"; list.prepend(document.createElement("li"));list.firstChild.textContent="Free"');
  const row = await rect('li:nth-child(3)');
  await until(async () => {
    const pin = await uiRect('.pa-pin:last-child');
    return Math.abs(row.top+4-pin.top-pin.height/2)<1.5;
  });
  const pin = await uiRect('.pa-pin:last-child');
  close(row.top+4,pin.top+pin.height/2);
  // Keep a handle to the detached host for checking MAIN listener removal.
  const hostHandle = (await a.runCommand('Runtime.evaluate', {expression:'document.querySelector("[data-pageai-host]")'})).result.objectId;
  const hostListeners = async () => (await a.runCommand('DOMDebugger.getEventListeners',{objectId:hostHandle})).listeners;
  assert.ok((await hostListeners()).some(item => item.type.startsWith('__pa_p_')));
  await a.click('#paBtnClose');
  assert.equal((await hostListeners()).length,0);
  const listeners = await sw.js(`(async()=>{
    const [tab] = await chrome.tabs.query({active:true,currentWindow:true});
    const [frame] = await chrome.scripting.executeScript({target:{tabId:tab.id},func:()=>[
      chrome.runtime.onMessage.hasListeners(), chrome.storage.onChanged.hasListeners(),
      !!globalThis.__PAGEAI__?.close
    ]});
    return frame.result;
  })()`);
  assert.deepEqual(listeners,[false,false,false]);
  console.log('probe, storage and runtime listeners removed');
  assert.equal(await a.js('!!document.querySelector("[data-pageai-host]")'), false);
  await a.mouse('#hero');
  assert.equal(await a.js('presses'),2);
  await a.action();
  await until(()=>a.js('!!document.querySelector("[data-pageai-host]")'));
  await a.bind();
  assert.equal(await a.ui('this.querySelectorAll(".pa-card").length'),2);
  console.log('dynamic row relocation, close, reopen and persistence passed');
  await a.click('#paTogglePromptEditor');
  await a.ui('($("#paPromptTextarea").value="Unsaved template", $("#paPromptTextarea").dispatchEvent(new Event("input")))');
  await a.click('[data-act=toggle]');
  await until(async () => (await state()).notes[0].done);
  assert.equal(await a.ui('$("#paPromptTextarea").value'),'Unsaved template');
  await a.click('#paPromptSave');
  await until(async () => (await state()).settings.promptOverrides['default_frontend:zh']==='Unsaved template');
  await a.key('Escape');
  await a.click('#paBtnLang');
  await until(() => a.ui('$("#paModePick").textContent==="Pick"'));
  await a.click('#paAddPageNote');
  await a.ui('$("#paInput").value="quota draft"');
  await sw.js(`(async () => {
    const local = chrome.storage.local;
    const available = local.QUOTA_BYTES - await local.getBytesInUse(null);
    await local.set({padding:'A'.repeat(available - 120)});
  })()`);
  await a.click('#paSaveBtn');
  await until(()=>a.ui('$("#paToast").textContent.includes("Storage full")'));
  assert.equal(await a.ui('$("#paInput").value'),'quota draft');
  assert.equal((await state()).notes.length,2);
  await sw.js('chrome.storage.local.remove("padding")');
  await a.click('#paSaveBtn');
  await until(async () => (await state()).notes.length===3);
  await until(()=>a.ui('$("#paComposer").hidden'));
  console.log('prompt draft, language, quota rejection and retry passed');
  await a.js(`const grid = document.createElement('div');
    grid.className='card'; grid.style.cssText="height:100px;overflow:hidden";
    for(let i=0;i<10000;i++)grid.append(document.createElement('div'));
    grid.prepend(document.createTextNode('Grid'));
    document.body.append(grid); void 0`);
  const burst = await sw.js(`(async()=>{
    const [tab] = await chrome.tabs.query({active:true,currentWindow:true});
    const [frame] = await chrome.scripting.executeScript({target:{tabId:tab.id},func:async()=>{
      const el=document.querySelector('.card');
      const api=globalThis.__PAGEAI__.locator;
      const resolve=api.resolveTarget;
      let calls=0,heavy=0;
      api.resolveTarget=(...args)=>{
        calls++;
        const hit=resolve(...args);
        if(hit?.sel || hit?.htmlSnippet || hit?.component)heavy++;
        return hit;
      };
      try {
        for(let i=0;i<500;i++)el.dispatchEvent(new MouseEvent('mousemove',{bubbles:true,clientX:60,clientY:100}));
        await new Promise(requestAnimationFrame);
        return {calls,heavy};
      } finally {api.resolveTarget=resolve;}
    }});
    return frame.result;
  })()`);
  console.log('10k elements, 500 events in a task',burst);
  assert.deepEqual(burst,{calls:1,heavy:0});
  await a.click('#paAddPageNote');
  await a.ui('$("#paInput").value="keep on reload"');
  await sw.js('void setTimeout(()=>chrome.runtime.reload(), 50)');
  await until(async () => !(await call('Target.getTargets')).targetInfos.some(t=>t.targetId===worker.targetId));
  await a.click('#paSaveBtn');
  await until(()=>a.ui('$("#paToast").textContent.includes("Disconnected")'));
  assert.equal(await a.ui('$("#paInput").value'),'keep on reload');
  await until(async () => (await call('Extensions.getExtensions')).extensions.some(ext=>ext.id===id && ext.enabled));
  const fresh = await until(async () => (await call('Target.getTargets')).targetInfos.find(t =>
    t.type === 'service_worker' && t.url.startsWith('chrome-extension://' + id + '/background/') && t.targetId !== worker.targetId));
  const next = await attach(fresh.targetId);
  await until(() => next.js('chrome.action?.onClicked.hasListeners() && chrome.extension.isAllowedFileSchemeAccess()'));
  await a.action();
  await delay(600);
  console.log('reloaded action',await next.js('(async()=>{const [t]=await chrome.tabs.query({active:true,currentWindow:true});return chrome.action.getTitle({tabId:t.id})})()'));
  await until(()=>a.ui('!this.host.isConnected'));
  await until(()=>a.js('document.querySelectorAll("[data-pageai-host]").length===1'));
  await a.bind();
  assert.equal(await a.ui('this.querySelectorAll(".pa-card").length'),3);

  // Switch back to session mode -> verifies chrome.storage.local note history wiped, then clearAllTraces preserves prompt overrides
  await a.click('#paBtnSettings');
  await a.ui('($("#paRetentionSelect").value="session", $("#paRetentionSelect").dispatchEvent(new Event("change")))');
  await until(async () => (await next.js('chrome.storage.local.get(storage.NOTES_KEY)'))['ec_notes_v1'] === undefined);
  await a.click('#paClearAllTraces');
  await a.click('#paClearAllTraces');
  await until(() => a.ui('this.querySelectorAll(".pa-card").length===0'));
  assert.equal((await next.js('chrome.storage.local.get(storage.SETTINGS_KEY)')).ec_settings_v1.promptOverrides['default_frontend:zh'], 'Unsaved template');
  await a.click('#paBtnSettings');
  console.log('session-switch disk wipe and clearAllTraces (keeping Prompts) passed');

  await a.key('Escape');
  await until(()=>a.js('!document.querySelector("[data-pageai-host]")'));
  console.log('context invalidation, single remount and Esc passed');
  const http = await page('http://127.0.0.1:' + server.address().port + '/');
  await http.js(`document.addEventListener('click', e => e.stopImmediatePropagation(), true);
    hero.__vueParentComponent={type:{__name:"Action",__file:"/src/Action.vue?type=script"}};
    void 0`);
  await http.mouse('#hero');
  assert.match(await http.ui('$("#paMetaComp").textContent'), /Action.vue/);
  await http.ui('$("#paInput").value="keep"');
  await http.mouse('#fixed');
  assert.equal(await http.ui('$("#paInput").value'), 'keep');
  await http.key('Escape');
  await http.action();
  await until(()=>http.js('!document.querySelector("[data-pageai-host]")'));
  console.log('HTTP, script CSP, Vue metadata, draft protection and click capture passed');
  const demo = await page(pathToFileURL(join(root, 'tests/pricing.html')).href);
  await demo.runCommand('Emulation.setDeviceMetricsOverride', {width:1280,height:800,deviceScaleFactor:1,mobile:false});
  await demo.click('#paBtnLang');
  await until(()=>demo.ui('$("#paModePick").textContent==="点选批注"'));
  for (const [selector, text] of [['#hero','标题缩短为「选择订阅方案」。'], ['#price','标明年付总价，保留每月折算价。']]) {
    await demo.mouse(selector);
    await demo.ui('$("#paInput").value=' + JSON.stringify(text));
    await demo.click('#paSaveBtn');
    await until(()=>demo.ui('$("#paComposer").hidden'));
  }
  await demo.mouse('#subscribe');
  await demo.ui('$("#paInput").value="按钮改为「免费试用 14 天」，点击后进入试用流程。"');
  assert.match(await demo.ui('$("#paMetaSel").textContent'), /#subscribe/);
  assert.equal(await demo.ui('this.querySelectorAll(".pa-pin").length'), 2);
  await until(()=>demo.ui('getComputedStyle($("#paToast")).opacity==="0" && !$("#paToast").textContent'));
  writeFileSync(join(run,'store.png'),Buffer.from((await demo.runCommand('Page.captureScreenshot')).data,'base64'));
  console.log('1280x800 pricing fixture, two pins and active selection passed');

  // === Focus-trap, Modal & Host Data Integrity Regression Suite (T1–T12) ===
  const activeState = async () => next.js(`(async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const local = await chrome.storage.local.get([storage.SETTINGS_KEY, storage.NOTES_KEY]);
    const sessKey = 'ec_session_' + tab.id;
    const sess = await chrome.storage.session.get(sessKey);
    const settings = storage.normalizeSettings(local[storage.SETTINGS_KEY]);
    return {
      tabId: tab.id,
      settings,
      tabNotes: Array.isArray(sess[sessKey]) ? sess[sessKey] : []
    };
  })()`);

  // T1: Ordinary webpage host data integrity (native blur + React 17-19 root delegated focusout)
  {
    const t1 = await page(url, { autoMount: false });
    await t1.js(`(() => {
      window.nativeBlurs = 0; window.nativeSaved = '';
      window.reactBlurs = 0; window.reactSaved = '';
      const wrap = document.createElement('div');
      wrap.id = 'reactRoot';
      wrap.style.cssText = 'position:fixed;left:20px;top:20px;z-index:10;background:#fff;padding:8px;border:1px solid #ccc;';
      wrap.innerHTML = '<input id="nativeBlurInput" type="text" /><input id="reactBlurInput" type="text" />';
      document.body.appendChild(wrap);
      const ni = document.getElementById('nativeBlurInput');
      const ri = document.getElementById('reactBlurInput');
      ni.addEventListener('blur', () => { window.nativeBlurs++; window.nativeSaved = ni.value; });
      wrap.addEventListener('focusout', (e) => {
        if (e.target === ri) { window.reactBlurs++; window.reactSaved = ri.value; }
      });
    })()`);
    // 1a: Opening extension (mount() focuses #paModePick) must NOT swallow host native blur
    await t1.mouse('#nativeBlurInput');
    await t1.typeText('draft-1');
    await t1.mount();
    assert.equal(await t1.js('window.nativeBlurs'), 1);
    assert.equal(await t1.js('window.nativeSaved'), 'draft-1');
    // 1b: React-style root delegated focusout must fire when switching focus to extension or picking an element
    await t1.uiMouse('#paModeInteract');
    await t1.mouse('#reactBlurInput');
    await t1.typeText('react-1');
    await t1.uiMouse('#paModePick');
    assert.equal(await t1.js('window.reactBlurs'), 1);
    assert.equal(await t1.js('window.reactSaved'), 'react-1');
    await t1.js('(() => { const ri = document.getElementById("reactBlurInput"); ri.focus(); ri.value = "react-2"; })()');
    await t1.mouse('#hero');
    await t1.checkFocus3('paInput');
    assert.equal(await t1.js('window.reactBlurs'), 2);
    assert.equal(await t1.js('window.reactSaved'), 'react-2');
    await call('Target.closeTarget', { targetId: t1.targetId });
    console.log('T1 host native blur and React root focusout data integrity passed');
  }

  // T2, T3, T5, T6, T7, T8, T9, T10, T11 on a dedicated modal test tab
  {
    const m = await page();
    await m.js(`(() => {
      const dlg = document.createElement('div');
      dlg.id = 'radixDialog';
      dlg.setAttribute('role', 'dialog');
      dlg.setAttribute('aria-modal', 'true');
      dlg.style.cssText = 'position:fixed;left:40px;top:40px;width:420px;padding:16px;background:#fff;border:2px solid #2563eb;z-index:9999;pointer-events:auto;';
      dlg.innerHTML = '<button id="radixKeep" type="button">Keep Focus</button> <button id="radixTarget" type="button">IntakeFacetChooser</button><span id="radixRemovable">temp</span>';
      document.body.appendChild(dlg);
      document.body.style.pointerEvents = 'none';
      window.steals = 0;
      window.dismissCount = 0;
      window.blockedClicks = 0;
      window.modalCtrl = null;
      window.resetModal = () => {
        if (window.modalCtrl) window.modalCtrl.abort();
        window.modalCtrl = new AbortController();
        window.steals = 0;
        window.dismissCount = 0;
        window.blockedClicks = 0;
        dlg.hidden = false;
        document.body.style.pointerEvents = 'none';
        return window.modalCtrl.signal;
      };
    })()`);

    // T2a: Isolated Radix focusout-only trap + fixture self-proof
    await m.js(`(() => {
      const signal = window.resetModal();
      const dlg = document.getElementById('radixDialog');
      const keep = document.getElementById('radixKeep');
      document.addEventListener('focusout', (e) => {
        if (e.relatedTarget !== null && !dlg.contains(e.relatedTarget)) {
          window.steals++;
          keep.focus();
        }
      }, { signal });
      keep.focus();
      document.getElementById('fixed').focus();
    })()`);
    assert.equal(await m.js('document.activeElement.id'), 'radixKeep', 'T2a fixture self-proof: focusout must steal focus');
    assert.ok(await m.js('window.steals >= 1'), 'T2a fixture self-proof steal count');
    await m.js('window.steals = 0; document.getElementById("radixKeep").focus(); void 0');
    const beforeT2a = (await activeState()).tabNotes.length;
    await m.mouse('#radixTarget');
    await m.checkFocus3('paInput');
    assert.equal(await m.js('window.steals'), 0);
    await m.typeText('radix-focusout-ok');
    await m.uiMouse('#paSaveBtn');
    await until(async () => (await activeState()).tabNotes.length === beforeT2a + 1);
    await until(() => m.ui('$("#paComposer").hidden'));
    const savedT2a = (await activeState()).tabNotes.at(-1);
    assert.equal(savedT2a.text, 'radix-focusout-ok');
    assert.equal(savedT2a.sel, '#radixTarget');

    // T2b: Isolated Radix focusin-only trap + fixture self-proof
    await m.js(`(() => {
      const signal = window.resetModal();
      const dlg = document.getElementById('radixDialog');
      const keep = document.getElementById('radixKeep');
      document.addEventListener('focusin', (e) => {
        if (!dlg.contains(e.target)) {
          window.steals++;
          keep.focus();
        }
      }, { signal });
      keep.focus();
      document.getElementById('fixed').focus();
    })()`);
    assert.equal(await m.js('document.activeElement.id'), 'radixKeep', 'T2b fixture self-proof: focusin must steal focus');
    assert.ok(await m.js('window.steals >= 1'));
    await m.js('window.steals = 0; document.getElementById("radixKeep").focus(); void 0');
    const beforeT2b = (await activeState()).tabNotes.length;
    await m.mouse('#radixTarget');
    await m.checkFocus3('paInput');
    assert.equal(await m.js('window.steals'), 0);
    await m.typeText('radix-focusin-ok');
    await m.uiMouse('#paSaveBtn');
    await until(async () => (await activeState()).tabNotes.length === beforeT2b + 1);
    await until(() => m.ui('$("#paComposer").hidden'));
    assert.equal((await activeState()).tabNotes.at(-1).text, 'radix-focusin-ok');

    // T2c: Combined Radix FocusScope + DismissableLayer + body { pointer-events: none }
    const installCombinedRadix = async () => m.js(`(() => {
      const signal = window.resetModal();
      const dlg = document.getElementById('radixDialog');
      const keep = document.getElementById('radixKeep');
      document.addEventListener('focusin', (e) => {
        if (!dlg.contains(e.target)) {
          window.steals++;
          window.dismissCount++;
          dlg.hidden = true;
          keep.focus();
        }
      }, { signal });
      document.addEventListener('focusout', (e) => {
        if (e.relatedTarget !== null && !dlg.contains(e.relatedTarget)) {
          window.steals++;
          keep.focus();
        }
      }, { signal });
      document.addEventListener('pointerdown', (e) => {
        if (!dlg.contains(e.target)) {
          window.dismissCount++;
          dlg.hidden = true;
        }
      }, { signal });
      keep.focus();
    })()`);
    await installCombinedRadix();
    const beforeT2c = (await activeState()).tabNotes.length;
    await m.mouse('#radixTarget');
    await m.checkFocus3('paInput');
    await m.typeText('radix-combined-ok');
    await m.uiMouse('#paSaveBtn');
    await until(async () => (await activeState()).tabNotes.length === beforeT2c + 1);
    await until(() => m.ui('$("#paComposer").hidden'));
    assert.equal(await m.js('window.steals'), 0);
    assert.equal(await m.js('window.dismissCount'), 0);
    assert.equal(await m.js('document.getElementById("radixDialog").hidden'), false);
    console.log('T2 isolated and combined Radix FocusScope + DismissableLayer passed');

    // T3: Strict focus-trap (document capture focusin/mousedown/touchstart/click) + P0-2 Ctrl+Enter save
    await m.js(`(() => {
      const signal = window.resetModal();
      const dlg = document.getElementById('radixDialog');
      const keep = document.getElementById('radixKeep');
      document.addEventListener('focusin', (e) => {
        if (!dlg.contains(e.target)) {
          window.steals++;
          e.stopImmediatePropagation();
          keep.focus();
        }
      }, { signal, capture: true });
      document.addEventListener('mousedown', (e) => {
        if (!dlg.contains(e.target)) e.preventDefault();
      }, { signal, capture: true, passive: false });
      document.addEventListener('touchstart', (e) => {
        if (!dlg.contains(e.target)) e.preventDefault();
      }, { signal, capture: true, passive: false });
      document.addEventListener('click', (e) => {
        if (!dlg.contains(e.target)) {
          window.blockedClicks++;
          e.preventDefault();
          e.stopImmediatePropagation();
        }
      }, { signal, capture: true, passive: false });
      keep.focus();
    })()`);
    // T3a: Annotation Ctrl+Enter save (with repeat guard) + honest Boundary B click check
    const beforeT3a = (await activeState()).tabNotes.length;
    await m.mouse('#radixTarget');
    await m.checkFocus3('paInput');
    await m.typeText('strict-trap-ctrl-enter');
    // Confirm Boundary B: strict document capture click blocks mouse click on #paSaveBtn
    await m.uiMouse('#paSaveBtn');
    assert.ok(await m.js('window.blockedClicks >= 1'), 'T3 fixture self-proof: strict click capture blocks button');
    assert.equal(await m.ui('$("#paComposer").hidden'), false);
    assert.equal((await activeState()).tabNotes.length, beforeT3a);
    // Re-focus #paInput via real mouse click (verifies mousedown preventDefault is blocked!) and save via Ctrl+Enter + repeat
    await m.uiMouse('#paInput');
    await m.checkFocus3('paInput');
    await m.specialKey('Enter', 'Enter', 13, 2, { repeat: true });
    await until(async () => (await activeState()).tabNotes.length === beforeT3a + 1);
    await until(() => m.ui('$("#paComposer").hidden'));
    await delay(100);
    assert.equal((await activeState()).tabNotes.length, beforeT3a + 1, 'no duplicate save on Ctrl+Enter repeat');
    assert.equal((await activeState()).tabNotes.at(-1).text, 'strict-trap-ctrl-enter');
    assert.equal((await activeState()).tabNotes.at(-1).sel, '#radixTarget');
    assert.equal(await m.js('window.steals'), 0);

    // T3b: Prompt editor Ctrl+Enter save under strict focus-trap
    // Temporarily release strict click trap only to open the editor button, then re-enable it
    await m.js('window.modalCtrl.abort(); void 0');
    await m.uiMouse('#paTogglePromptEditor');
    await until(() => m.ui('!$("#paPromptEditor").hidden'));
    await m.js(`(() => {
      const signal = window.resetModal();
      const dlg = document.getElementById('radixDialog');
      const keep = document.getElementById('radixKeep');
      document.addEventListener('focusin', (e) => {
        if (!dlg.contains(e.target)) { window.steals++; e.stopImmediatePropagation(); keep.focus(); }
      }, { signal, capture: true });
      document.addEventListener('mousedown', (e) => {
        if (!dlg.contains(e.target)) e.preventDefault();
      }, { signal, capture: true, passive: false });
      document.addEventListener('click', (e) => {
        if (!dlg.contains(e.target)) { window.blockedClicks++; e.preventDefault(); e.stopImmediatePropagation(); }
      }, { signal, capture: true, passive: false });
      keep.focus();
    })()`);
    await m.uiMouse('#paPromptTextarea');
    await m.checkFocus3('paPromptTextarea');
    await m.typeText(' STRICT');
    await m.specialKey('Enter', 'Enter', 13, 2, { repeat: true });
    await until(async () => (await activeState()).settings.promptOverrides['default_frontend:zh']?.includes('STRICT'));
    await until(() => m.ui('$("#paPromptDirtyBadge").hidden'));
    await m.specialKey('Escape', 'Escape', 27);
    await until(() => m.ui('$("#paPromptEditor").hidden'));
    assert.equal(await m.js('window.steals'), 0);
    console.log('T3 strict focus-trap and P0-2 Ctrl+Enter direct save passed');

    // T5: Expanded <-> Collapsed syncComposerHost() reparenting, draft & selection preservation under Radix
    await installCombinedRadix();
    await m.mouse('#radixTarget');
    await m.checkFocus3('paInput');
    await m.typeText('hello world');
    await m.ui('(() => { const el = $("#paInput"); el.setSelectionRange(0, 5); })()');
    await m.uiMouse('#paBtnCollapse');
    await until(() => m.ui('$("#paDrawer").classList.contains("is-collapsed") && $("#paComposer").classList.contains("is-floating")'));
    await m.checkFocus3('paInput');
    assert.equal(await m.ui('$("#paInput").value'), 'hello world');
    assert.deepEqual(await m.ui('[$("#paInput").selectionStart, $("#paInput").selectionEnd]'), [0, 5]);
    await m.uiMouse('#paFloatExpand');
    await until(() => m.ui('!$("#paDrawer").classList.contains("is-collapsed") && !$("#paComposer").classList.contains("is-floating")'));
    await m.checkFocus3('paInput');
    assert.equal(await m.ui('$("#paInput").value'), 'hello world');
    assert.deepEqual(await m.ui('[$("#paInput").selectionStart, $("#paInput").selectionEnd]'), [0, 5]);
    await m.specialKey('Escape', 'Escape', 27);
    await until(() => m.ui('$("#paComposer").hidden'));
    await m.uiMouse('#paBtnCollapse');
    await until(() => m.ui('$("#paDrawer").classList.contains("is-collapsed")'));
    const beforeCollapsed = (await activeState()).tabNotes.length;
    await m.js('document.getElementById("radixKeep").focus(); void 0');
    await m.mouse('#radixTarget');
    await until(() => m.ui('!$("#paComposer").hidden && $("#paComposer").classList.contains("is-floating")'));
    await m.checkFocus3('paInput');
    await m.typeText('collapsed-radix-note');
    await m.specialKey('Enter', 'Enter', 13, 2);
    await until(async () => (await activeState()).tabNotes.length === beforeCollapsed + 1);
    assert.equal(await m.js('window.steals'), 0);
    assert.equal(await m.js('window.dismissCount'), 0);
    await m.uiMouse('#paCollapsedTab');
    await until(() => m.ui('!$("#paDrawer").classList.contains("is-collapsed")'));
    console.log('T5 expanded/collapsed reparenting, draft and selection preservation passed');

    // T6: Two <textarea> native interactions (real click, caret, drag selection, replacement typing)
    await installCombinedRadix();
    await m.mouse('#radixTarget');
    await m.checkFocus3('paInput');
    await m.typeText('alpha beta');
    const inBox = await m.uiBox('#paInput');
    await m.uiDrag(inBox.left + 10, inBox.top + 14, inBox.left + 120, inBox.top + 14);
    const inSel = await m.ui('[$("#paInput").selectionStart, $("#paInput").selectionEnd]');
    assert.ok(inSel[1] > inSel[0], 'T6 #paInput real drag selection must select text: ' + JSON.stringify(inSel));
    await m.typeText('Z');
    assert.notEqual(await m.ui('$("#paInput").value'), 'alpha betaZ', 'T6 replacement typing replaced drag selection');
    await m.checkFocus3('paInput');
    await m.specialKey('Escape', 'Escape', 27);
    await until(() => m.ui('$("#paComposer").hidden'));

    await m.uiMouse('#paTogglePromptEditor');
    await until(() => m.ui('!$("#paPromptEditor").hidden'));
    await m.uiMouse('#paPromptTextarea', { fracX: 0.2, fracY: 0.2 });
    await m.checkFocus3('paPromptTextarea');
    const ptBox = await m.uiBox('#paPromptTextarea');
    await m.uiDrag(ptBox.left + 10, ptBox.top + 14, ptBox.left + 140, ptBox.top + 14);
    const ptSel = await m.ui('[$("#paPromptTextarea").selectionStart, $("#paPromptTextarea").selectionEnd]');
    assert.ok(ptSel[1] > ptSel[0], 'T6 #paPromptTextarea real drag selection must select text: ' + JSON.stringify(ptSel));
    await m.specialKey('Escape', 'Escape', 27);
    await until(() => m.ui('$("#paPromptEditor").hidden'));
    assert.equal(await m.js('window.dismissCount'), 0);
    console.log('T6 both textareas real click, caret and drag selection passed');

    // T7: Interact mode + <select> change + <label>-wrapped <input type="checkbox">
    await installCombinedRadix();
    await m.uiMouse('#paModeInteract');
    assert.equal(await m.ui('$("#paModeInteract").getAttribute("aria-pressed")'), 'true');
    assert.equal(await m.js('window.dismissCount'), 0);
    const prevDetail = (await activeState()).settings.detailLevel;
    await m.uiMouse('#paDetailSelect');
    await m.specialKey('ArrowDown', 'ArrowDown', 40);
    await m.specialKey('Enter', 'Enter', 13);
    await until(async () => (await activeState()).settings.detailLevel !== prevDetail);
    assert.equal(await m.js('window.dismissCount'), 0);
    await m.uiMouse('#paModePick');
    await m.mouse('#radixTarget');
    await m.checkFocus3('paInput');
    const prevChecked = await m.ui('$("#paIncludeStyles").checked');
    await m.uiMouse('#paIncludeStylesText');
    assert.equal(await m.ui('$("#paIncludeStyles").checked'), !prevChecked);
    const beforeT7 = (await activeState()).tabNotes.length;
    await m.uiMouse('#paInput');
    await m.typeText('label-checkbox-note');
    await m.uiMouse('#paSaveBtn');
    await until(async () => (await activeState()).tabNotes.length === beforeT7 + 1);
    assert.equal((await activeState()).tabNotes.at(-1).includeStyles, !prevChecked);
    assert.equal(await m.js('window.dismissCount'), 0);
    console.log('T7 interact mode, select change and label checkbox passed');

    // T8: #paScopeShortcut dual paths (cross-boundary + intra-Shadow) & #paExportSubdir real blur save
    await installCombinedRadix();
    await m.uiMouse('#paBtnSettings');
    await until(() => m.ui('!$("#paSettingsPanel").hidden'));
    // Path 1: Cross-boundary focus (host modal button -> #paScopeShortcut)
    await m.js('document.getElementById("radixKeep").focus(); void 0');
    assert.equal(await m.js('document.activeElement.id'), 'radixKeep');
    await m.uiMouse('#paScopeShortcut');
    assert.equal(await m.ui('this.activeElement?.id'), 'paScopeShortcut');
    assert.equal(await m.ui('$("#paScopeShortcut").classList.contains("is-recording")'), true);
    await m.key('q', 1);
    await until(async () => (await activeState()).settings.scopeShortcut === 'Alt+Q');
    assert.equal(await m.ui('$("#paScopeShortcut").classList.contains("is-recording")'), false);
    // Path 2: Intra-Shadow focus (#paScopeShortcutReset -> #paScopeShortcut)
    await m.uiMouse('#paScopeShortcutReset');
    await until(async () => (await activeState()).settings.scopeShortcut === 'Ctrl+E');
    await m.uiMouse('#paScopeShortcut');
    assert.equal(await m.ui('$("#paScopeShortcut").classList.contains("is-recording")'), true);
    await m.specialKey('Escape', 'Escape', 27);
    assert.equal(await m.ui('$("#paScopeShortcut").classList.contains("is-recording")'), false);
    // #paExportSubdir real native blur save (no synthetic dispatchEvent)
    await m.uiMouse('#paExportSubdir');
    await m.specialKey('a', 'KeyA', 65, 2);
    await m.specialKey('Backspace', 'Backspace', 8);
    await m.typeText('ElementsClick/blur-ok');
    await m.uiMouse('#paSettingsTitle');
    await until(async () => (await activeState()).settings.exportSubdir === 'ElementsClick/blur-ok');
    await m.uiMouse('#paBtnSettings');
    await until(() => m.ui('$("#paSettingsPanel").hidden'));
    assert.equal(await m.js('window.dismissCount'), 0);
    console.log('T8 #paScopeShortcut dual paths and #paExportSubdir real native blur save passed');

    // T9: Tab, Shift+Tab and all 6 PAGE_NAV_KEYS
    await installCombinedRadix();
    await m.js(`window.nav6 = [];
      document.addEventListener('keydown', (e) => {
        if (['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','PageUp','PageDown'].includes(e.key)) window.nav6.push(e.key);
      }, { signal: window.modalCtrl.signal }); void 0`);
    await m.mouse('#radixTarget');
    await m.checkFocus3('paInput');
    await m.specialKey('Tab', 'Tab', 9);
    assert.equal(await m.ui('this.activeElement?.id'), 'paIncludeStyles');
    await m.specialKey('Tab', 'Tab', 9, 8);
    assert.equal(await m.ui('this.activeElement?.id'), 'paInput');
    const navSpecs = [
      ['ArrowLeft', 'ArrowLeft', 37],
      ['ArrowRight', 'ArrowRight', 39],
      ['ArrowUp', 'ArrowUp', 38],
      ['ArrowDown', 'ArrowDown', 40],
      ['PageUp', 'PageUp', 33],
      ['PageDown', 'PageDown', 34]
    ];
    for (const [k, c, vk] of navSpecs) await m.specialKey(k, c, vk);
    assert.equal(await m.js('window.nav6.length'), 0, 'T9 editing state blocks all 6 nav keys from host');
    await m.specialKey('Escape', 'Escape', 27);
    await until(() => m.ui('$("#paComposer").hidden'));
    await m.uiMouse('#paModePick');
    for (const [k, c, vk] of navSpecs) await m.specialKey(k, c, vk);
    assert.deepEqual(await m.js('window.nav6'), navSpecs.map(([k]) => k), 'T9 non-editing state passes all 6 nav keys');
    console.log('T9 Tab, Shift+Tab and all 6 PAGE_NAV_KEYS passed');

    // T10: Async focus-steal (setTimeout on document focusout, Radix MutationObserver, React Aria Boundary C contrast)
    await m.js(`(() => {
      const signal = window.resetModal();
      const dlg = document.getElementById('radixDialog');
      const keep = document.getElementById('radixKeep');
      window.asyncSteals = 0;
      window.moSteals = 0;
      document.addEventListener('focusout', (e) => {
        if (e.relatedTarget !== null && !dlg.contains(e.relatedTarget)) {
          setTimeout(() => { window.asyncSteals++; keep.focus(); }, 10);
        }
      }, { signal });
      const mo = new MutationObserver((records) => {
        if (document.activeElement !== document.body) return;
        if (records.some(r => r.removedNodes.length > 0)) { window.moSteals++; keep.focus(); }
      });
      mo.observe(dlg, { childList: true, subtree: true });
      signal.addEventListener('abort', () => mo.disconnect());
      keep.focus();
    })()`);
    await m.mouse('#radixTarget');
    await m.checkFocus3('paInput');
    await m.js('document.getElementById("radixRemovable")?.remove(); void 0');
    await m.checkFocus3('paInput');
    assert.equal(await m.js('window.asyncSteals'), 0);
    assert.equal(await m.js('window.moSteals'), 0);
    await m.specialKey('Escape', 'Escape', 27);
    await until(() => m.ui('$("#paComposer").hidden'));
    // Boundary C honest contrast: container-level focusout + rAF still receives focusout (proving Option B preserves container focusout)
    await m.js(`(() => {
      const signal = window.resetModal();
      const dlg = document.getElementById('radixDialog');
      const keep = document.getElementById('radixKeep');
      window.containerFocusOutSeen = 0;
      dlg.addEventListener('focusout', () => { window.containerFocusOutSeen++; }, { signal });
      keep.focus();
    })()`);
    await m.mouse('#radixTarget');
    await until(() => m.js('window.containerFocusOutSeen >= 1'));
    await m.specialKey('Escape', 'Escape', 27);
    await until(() => m.ui('$("#paComposer").hidden'));
    console.log('T10 async setTimeout, MutationObserver and Boundary C contrast passed');

    // T11: Real wheel scrolling (react-remove-scroll) & touch interaction
    // Populate 18 notes in current tab session so #paList overflows vertically
    await next.js(`(async () => {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      const sessKey = 'ec_session_' + tab.id;
      const cur = (await chrome.storage.session.get(sessKey))[sessKey] || [];
      const base = cur[0];
      const extra = [];
      for (let i = 0; i < 18; i++) {
        extra.push({ ...base, id: 'scroll_note_' + i, text: 'Scrollable note #' + i + ' with enough text to overflow the list' });
      }
      await chrome.storage.session.set({ [sessKey]: [...cur, ...extra] });
    })()`);
    await m.uiMouse('#paBtnClose');
    await until(() => m.js('!document.querySelector("[data-pageai-host]")'));
    await m.mount();
    await until(() => m.ui('$("#paList").scrollHeight > $("#paList").clientHeight + 80'));
    await m.js(`(() => {
      const signal = window.resetModal();
      const dlg = document.getElementById('radixDialog');
      window.wheelBlocked = 0;
      window.touchMoveBlocked = 0;
      window.touchStartHit = 0;
      window.capTouchStart = 0;
      window.capTouchEnd = 0;
      document.addEventListener('wheel', (e) => {
        if (!dlg.contains(e.target)) { window.wheelBlocked++; e.preventDefault(); }
      }, { signal, passive: false });
      document.addEventListener('touchmove', (e) => {
        if (!dlg.contains(e.target)) { window.touchMoveBlocked++; e.preventDefault(); }
      }, { signal, passive: false });
      document.addEventListener('touchstart', (e) => {
        if (!dlg.contains(e.target)) window.touchStartHit++;
      }, { signal, passive: false });
      document.addEventListener('touchstart', (e) => {
        if (!dlg.contains(e.target)) window.capTouchStart++;
      }, { signal, capture: true });
      document.addEventListener('touchend', (e) => {
        if (!dlg.contains(e.target)) window.capTouchEnd++;
      }, { signal, capture: true });
      window.scrollTo(0, 0);
    })()`);
    // Self-proof: wheel over host page triggers react-remove-scroll lock
    await m.runCommand('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 10, y: 600, deltaX: 0, deltaY: 120 });
    await until(() => m.js('window.wheelBlocked >= 1'));
    await m.js('window.wheelBlocked = 0; window.scrollTo(0, 0); void 0');
    assert.equal(await m.ui('$("#paList").scrollTop'), 0);
    await m.uiWheel('#paList', 320);
    await until(() => m.ui('$("#paList").scrollTop > 0'));
    assert.equal(await m.js('window.wheelBlocked'), 0);
    assert.equal(await m.js('window.scrollY'), 0);
    await m.uiTouch('#paList', -80);
    assert.equal(await m.js('window.touchStartHit'), 0);
    assert.equal(await m.js('window.touchMoveBlocked'), 0);
    assert.equal(await m.js('window.capTouchStart'), 0);
    assert.equal(await m.js('window.capTouchEnd'), 0);
    console.log('T11 real wheel scrolling and touch isolation passed');
    await call('Target.closeTarget', { targetId: m.targetId });
  }

  // T4: Registration order (Order A: modal first -> extension second; Order B: extension first -> window capture focus trap second)
  {
    const o = await page(url, { autoMount: false });
    await o.js(`(() => {
      const dlg = document.createElement('div');
      dlg.id = 'orderDialog';
      dlg.style.cssText = 'position:fixed;left:40px;top:40px;width:360px;padding:16px;background:#fff;border:1px solid #333;z-index:9999;';
      dlg.innerHTML = '<button id="orderKeep" type="button">OrderKeep</button><button id="orderTarget" type="button">OrderTarget</button>';
      document.body.appendChild(dlg);
      window.orderSteals = 0;
      const keep = document.getElementById('orderKeep');
      document.addEventListener('focusin', (e) => { if (!dlg.contains(e.target)) { window.orderSteals++; keep.focus(); } }, true);
      document.addEventListener('focusout', (e) => { if (e.relatedTarget && !dlg.contains(e.relatedTarget)) { window.orderSteals++; keep.focus(); } });
      document.addEventListener('focus', (e) => { if (!dlg.contains(e.target)) { window.orderSteals++; keep.focus(); } }, true);
      keep.focus();
    })()`);
    // Order A: modal opened FIRST -> mount extension SECOND
    await o.mount();
    await o.js('window.orderSteals = 0; document.getElementById("orderKeep").focus(); void 0');
    const beforeOA = (await activeState()).tabNotes.length;
    await o.mouse('#orderTarget');
    await o.checkFocus3('paInput');
    await o.typeText('order-a-ok');
    await o.uiMouse('#paSaveBtn');
    await until(async () => (await activeState()).tabNotes.length === beforeOA + 1);
    assert.equal(await o.js('window.orderSteals'), 0);
    // Order B: extension ALREADY mounted -> register later window capture focus trap
    await o.js(`(() => {
      const dlg = document.getElementById('orderDialog');
      const keep = document.getElementById('orderKeep');
      window.winFocusSteals = 0;
      window.addEventListener('focus', (e) => {
        if (e.target instanceof Element && !dlg.contains(e.target)) { window.winFocusSteals++; keep.focus(); }
      }, true);
      keep.focus();
    })()`);
    const beforeOB = (await activeState()).tabNotes.length;
    await o.mouse('#orderTarget');
    await o.checkFocus3('paInput');
    await o.typeText('order-b-ok');
    await o.uiMouse('#paSaveBtn');
    await until(async () => (await activeState()).tabNotes.length === beforeOB + 1);
    assert.equal(await o.js('window.winFocusSteals'), 0);
    await call('Target.closeTarget', { targetId: o.targetId });
    console.log('T4 both registration orders (modal-first and extension-first) passed');
  }

  // T12: 3 consecutive mount/unmount cycles with 3-stage ISOLATED World listener baseline (window + documentElement + hostEl)
  {
    const c = await page(url, { autoMount: false });
    const baseMainWin = await c.listenerCounts('window');
    const baseMainHtml = await c.listenerCounts('document.documentElement');
    // Before first action click (activeTab not yet granted), extension ISOLATED World does not exist -> baseline is {}
    assert.equal(c.extContextId(), undefined, 'pre-mount ISOLATED World must not exist');
    const expectedWinTypes = [
      'mousemove', 'click', 'pointerdown', 'mousedown', 'pointerup', 'mouseup',
      'touchstart', 'touchend', 'focusin', 'focusout', 'focus',
      'keydown', 'keypress', 'keyup', 'scroll', 'resize', 'hashchange', 'popstate', 'blur'
    ];
    let extCtxId;
    for (let round = 1; round <= 3; round++) {
      const preWin = extCtxId ? await c.listenerCounts('window', extCtxId) : {};
      const preHtml = extCtxId ? await c.listenerCounts('document.documentElement', extCtxId) : {};
      assert.deepEqual(preWin, {}, `round ${round} pre-mount ISOLATED window baseline`);
      assert.deepEqual(preHtml, {}, `round ${round} pre-mount ISOLATED html baseline`);
      await c.mount();
      extCtxId = await until(() => c.extContextId());
      const mountedWin = await c.listenerCounts('window', extCtxId);
      const mountedHtml = await c.listenerCounts('document.documentElement', extCtxId);
      for (const type of expectedWinTypes) {
        assert.equal(mountedWin[type], (preWin[type] || 0) + 1, `round ${round} mounted ISOLATED window.${type}`);
      }
      assert.equal(mountedHtml.focusout, (preHtml.focusout || 0) + 1, `round ${round} mounted ISOLATED html.focusout`);
      const hostHandle = (await c.runCommand('Runtime.evaluate', { expression: 'document.querySelector("[data-pageai-host]")' })).result.objectId;
      const hostListeners = async () => (await c.runCommand('DOMDebugger.getEventListeners', { objectId: hostHandle })).listeners;
      assert.ok((await hostListeners()).some((item) => item.type.startsWith('__pa_p_')), `round ${round} probe listener`);
      await c.mouse('#hero');
      await c.checkFocus3('paInput');
      await c.typeText('r' + round);
      await c.specialKey('Escape', 'Escape', 27);
      await until(() => c.ui('$("#paComposer").hidden'));
      await c.uiMouse('#paBtnClose');
      await until(() => c.js('!document.querySelector("[data-pageai-host]")'));
      assert.equal((await hostListeners()).length, 0, `round ${round} detached hostEl listeners`);
      await c.runCommand('Runtime.releaseObject', { objectId: hostHandle });
      const afterWin = await c.listenerCounts('window', extCtxId);
      const afterHtml = await c.listenerCounts('document.documentElement', extCtxId);
      assert.deepEqual(afterWin, preWin, `round ${round} ISOLATED window listeners restored to baseline`);
      assert.deepEqual(afterHtml, preHtml, `round ${round} ISOLATED html listeners restored to baseline`);
      assert.deepEqual(await c.listenerCounts('window'), baseMainWin, `round ${round} MAIN window listeners unchanged`);
      assert.deepEqual(await c.listenerCounts('document.documentElement'), baseMainHtml, `round ${round} MAIN html listeners unchanged`);
      const isoClean = await next.js(`(async () => {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        const [frame] = await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          func: () => [
            chrome.runtime.onMessage.hasListeners(),
            chrome.storage.onChanged.hasListeners(),
            !!globalThis.__PAGEAI__?.close
          ]
        });
        return frame.result;
      })()`);
      assert.deepEqual(isoClean, [false, false, false], `round ${round} ISOLATED world clean`);
    }
    await call('Target.closeTarget', { targetId: c.targetId });
    console.log('T12 3 consecutive mount/unmount cycles with 3-stage ISOLATED World baseline passed');
  }

  assert.deepEqual(exceptions, []);
} finally {
  server.close();
  if (exceptions.length) console.error(exceptions);
  try { await call('Browser.close'); } catch { proc.kill(); }
}
