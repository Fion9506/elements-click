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
  return { js, runCommand, targetId };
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
  async function page(address = url) {
    const tabTargets = async () => (await call('Target.getTargets', {filter:[{type:'tab'}]})).targetInfos;
    const previous = new Set((await tabTargets()).map(t => t.targetId));
    const pageTargetId = (await call('Target.createTarget', {url:address})).targetId;
    const tab = await attach(pageTargetId);
    tab.targetId = pageTargetId;
    await tab.runCommand('Emulation.setDeviceMetricsOverride', {width: 1280, height: 720, deviceScaleFactor: 1, mobile: false});
    await until(() => tab.js('!!document.querySelector("#hero")'));
    const targetId = (await tabTargets()).find(t => !previous.has(t.targetId)).targetId;
    tab.action = async () => call('Extensions.triggerAction', {id, targetId});
    await tab.action();
    await until(() => tab.js('!!document.querySelector("[data-pageai-host]")'));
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
    await tab.bind();
    tab.click = async (selector) => tab.ui('$("' + selector + '").click()');
    tab.key = async (key, modifiers = 0, text = '') => {
      for (const type of ['keyDown','keyUp']) {
        await tab.runCommand('Input.dispatchKeyEvent', {type, key, modifiers, text:type==='keyDown'?text:''});
      }
    };
    tab.mouse = async (selector, mode = 'click', modifiers = 0) => {
      const { x, y } = await tab.js('document.querySelector("' + selector + '").getBoundingClientRect().toJSON()');
      for (const type of mode === 'move' ? ['mouseMoved'] : ['mouseMoved','mousePressed','mouseReleased']) {
        await tab.runCommand('Input.dispatchMouseEvent', {type, x:x+8, y:y+8, button:'left', clickCount:1, modifiers});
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
  assert.deepEqual(exceptions, []);
} finally {
  server.close();
  if (exceptions.length) console.error(exceptions);
  try { await call('Browser.close'); } catch { proc.kill(); }
}
