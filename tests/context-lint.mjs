// Read-only static lint for context hygiene, Markdown relative links, and MV3 14-file runtime whitelist.
// Uses only Node built-in modules (Node 22+), writes zero files, makes zero network calls.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, relative, resolve, sep } from 'node:path';

const TEXT_EXTENSIONS = new Set(['.md', '.js', '.mjs', '.json', '.html', '.css', '.txt']);
const IGNORED_DIRS = new Set(['.git', 'tmp', '.context-local', 'context-engineer-interview', 'node_modules']);
const ALLOWED_SYNTHETIC_USERS = new Set(['<user>', '<name>', '[user]', 'user', 'username', 'yourname', 'alice', 'bob', 'app', 'example']);
const EXPECTED_PERMISSIONS = ['activeTab', 'downloads', 'scripting', 'storage'];
const FORBIDDEN_MANIFEST_KEYS = ['host_permissions', 'optional_host_permissions', 'optional_permissions', 'content_scripts', 'externally_connectable'];
const EXPECTED_CONTENT_MODULES = [
  'content/app.js',
  'content/framework-probe.js',
  'content/i18n.js',
  'content/locator.js',
  'content/prompt-builder.js',
  'content/storage.js',
  'content/ui-styles.js'
];

function parseArgs(argv) {
  let root = resolve(import.meta.dirname, '..');
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--root') {
      if (!argv[i + 1]) throw new Error('Missing value for --root');
      root = resolve(argv[i + 1]);
      i++;
    } else if (argv[i] === '--help' || argv[i] === '-h') {
      console.log('Usage: node tests/context-lint.mjs [--root <dir>]');
      process.exit(0);
    } else {
      throw new Error(`Unknown argument: ${argv[i]}`);
    }
  }
  return { root };
}

function toPosix(p) {
  return p.split(sep).join('/');
}

function walkFiles(dir, root, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (IGNORED_DIRS.has(entry.name)) continue;
    const full = resolve(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, root, out);
    } else if (entry.isFile()) {
      out.push(toPosix(relative(root, full)));
    }
  }
  return out;
}

function collectCandidateFiles(root) {
  if (existsSync(resolve(root, '.git'))) {
    try {
      const raw = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], {
        cwd: root,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe']
      });
      return raw
        .split('\0')
        .filter(Boolean)
        .filter((rel) => existsSync(resolve(root, rel)))
        .sort();
    } catch {
      // Fallback to directory walk if git is unavailable
    }
  }
  return walkFiles(root, root).sort();
}

function maskCodeBlocksAndSpans(markdown) {
  // Replace fenced code blocks and inline code spans with spaces while preserving line counts
  const lines = markdown.split(/\r?\n/);
  let inFence = false;
  let fenceChar = '';
  let fenceLen = 0;
  const masked = lines.map((line) => {
    const fenceMatch = line.match(/^\s*(`{3,}|~{3,})/);
    if (fenceMatch) {
      const marker = fenceMatch[1];
      if (!inFence) {
        inFence = true;
        fenceChar = marker[0];
        fenceLen = marker.length;
      } else if (marker[0] === fenceChar && marker.length >= fenceLen) {
        inFence = false;
      }
      return '';
    }
    if (inFence) return '';
    return line.replace(/`[^`]*`/g, (m) => ' '.repeat(m.length));
  });
  return masked;
}

function checkMarkdownLinks(root, relPath, content, errors) {
  const maskedLines = maskCodeBlocksAndSpans(content);
  const fileDir = dirname(resolve(root, relPath));
  const linkRe = /!?\[[^\]]*\]\(([^)]+)\)/g;

  for (let i = 0; i < maskedLines.length; i++) {
    const line = maskedLines[i];
    linkRe.lastIndex = 0;
    let match;
    while ((match = linkRe.exec(line)) !== null) {
      let target = match[1].trim();
      if (target.startsWith('<') && target.endsWith('>')) {
        target = target.slice(1, -1).trim();
      } else {
        target = target.split(/\s+/)[0];
      }
      if (!target || target.startsWith('#')) continue;
      if (/^(?:https?|mailto|file|chrome|data):/i.test(target)) continue;

      const cleanTarget = target.split('#')[0].split('?')[0];
      if (!cleanTarget) continue;

      let decoded = cleanTarget;
      try {
        decoded = decodeURIComponent(cleanTarget);
      } catch {
        errors.push(`[LINK] ${relPath}:${i + 1} invalid URI encoding in link "${target}"`);
        continue;
      }

      const resolved = resolve(fileDir, decoded);
      const relFromRoot = relative(root, resolved);
      if (relFromRoot.startsWith('..') || resolve(root, relFromRoot) !== resolved) {
        errors.push(`[LINK_ESCAPE] ${relPath}:${i + 1} link escapes repository root: "${target}"`);
        continue;
      }
      if (!existsSync(resolved)) {
        errors.push(`[BROKEN_LINK] ${relPath}:${i + 1} target not found: "${target}"`);
      }
    }
  }
}

function checkPrivateLeaks(relPath, content, errors) {
  const lines = content.split(/\r?\n/);
  const winUserRe = /(?:^|[\s"'`(/])[A-Za-z]:[\\/]+Users[\\/]+([^\\/\s"'`<>()[\]]+)/gi;
  const unixUserRe = /(?:^|[\s"'`(])\/(?:Users|home)\/([^\\/\s"'`<>()[\]]+)/g;
  const nonAsciiWinDriveRe = /(?:^|[\s"'`(])[A-Za-z]:\\[^\s"'`<>()[\]]*[^\x00-\x7F]/;
  const nonAsciiFileUriDirRe = /file:\/\/\/[A-Za-z]:\/[^\s"'`<>()[\]/#?]*[^\x00-\x7F][^\s"'`<>()[\]/#?]*\//i;
  const appDataRe = /AppData[\\/]+(?:Local|Roaming|LocalLow)/i;
  const secretPatterns = [
    { name: 'private-key', re: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/ },
    { name: 'github-token', re: /\bgh[pousr]_[A-Za-z0-9]{20,}\b/ },
    { name: 'api-key-sk', re: /\bsk-[A-Za-z0-9_-]{20,}\b/ },
    { name: 'google-api-key', re: /\bAIza[0-9A-Za-z_-]{35}\b/ }
  ];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    winUserRe.lastIndex = 0;
    let m;
    while ((m = winUserRe.exec(line)) !== null) {
      const user = m[1].toLowerCase();
      if (!ALLOWED_SYNTHETIC_USERS.has(user)) {
        errors.push(`[LOCAL_PATH] ${relPath}:${i + 1} leaked Windows user path segment "${m[1]}"`);
      }
    }

    unixUserRe.lastIndex = 0;
    while ((m = unixUserRe.exec(line)) !== null) {
      const user = m[1].toLowerCase();
      if (!ALLOWED_SYNTHETIC_USERS.has(user)) {
        errors.push(`[LOCAL_PATH] ${relPath}:${i + 1} leaked Unix home path segment "${m[1]}"`);
      }
    }

    if (nonAsciiWinDriveRe.test(line) || nonAsciiFileUriDirRe.test(line)) {
      errors.push(`[LOCAL_PATH] ${relPath}:${i + 1} leaked localized local drive path`);
    }
    if (appDataRe.test(line)) {
      errors.push(`[LOCAL_PATH] ${relPath}:${i + 1} leaked Windows AppData path`);
    }

    for (const pat of secretPatterns) {
      if (pat.re.test(line)) {
        errors.push(`[SECRET] ${relPath}:${i + 1} matched suspected secret pattern (${pat.name})`);
      }
    }
  }
}

function checkRuntimeWhitelist(root, errors) {
  const manifestPath = resolve(root, 'manifest.json');
  if (!existsSync(manifestPath)) {
    errors.push('[WHITELIST] manifest.json missing at repository root');
    return 0;
  }

  let manifest;
  try {
    manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  } catch (err) {
    errors.push(`[WHITELIST] manifest.json is invalid JSON: ${err.message}`);
    return 0;
  }

  if (manifest.manifest_version !== 3) {
    errors.push(`[MANIFEST] expected manifest_version 3, got ${manifest.manifest_version}`);
  }
  const perms = Array.isArray(manifest.permissions) ? [...manifest.permissions].sort() : [];
  if (JSON.stringify(perms) !== JSON.stringify(EXPECTED_PERMISSIONS)) {
    errors.push(`[MANIFEST] permissions drift: expected ${EXPECTED_PERMISSIONS.join(',')}, got ${perms.join(',')}`);
  }
  for (const forbidden of FORBIDDEN_MANIFEST_KEYS) {
    if (manifest[forbidden] !== undefined) {
      errors.push(`[MANIFEST] forbidden key present: ${forbidden}`);
    }
  }

  const iconPaths = Object.values(manifest.icons || {}).sort();
  const expectedRuntime = [
    'manifest.json',
    '_locales/zh_CN/messages.json',
    '_locales/en/messages.json',
    manifest.background?.service_worker,
    ...EXPECTED_CONTENT_MODULES,
    ...iconPaths
  ].filter(Boolean);

  const uniqueRuntime = [...new Set(expectedRuntime)].sort();
  if (uniqueRuntime.length !== 14) {
    errors.push(`[WHITELIST] expected exactly 14 unique runtime files, computed ${uniqueRuntime.length}`);
  }
  for (const rel of uniqueRuntime) {
    const abs = resolve(root, rel);
    if (!existsSync(abs) || !statSync(abs).isFile()) {
      errors.push(`[WHITELIST] required runtime file missing: ${rel}`);
    }
  }

  // Ensure runtime directories contain no stray files that would pollute ZIP packaging
  const runtimeDirChecks = [
    { dir: 'background', expected: ['background/service-worker.js'] },
    { dir: 'content', expected: EXPECTED_CONTENT_MODULES },
    { dir: 'icons', expected: ['icons/icon-16.png', 'icons/icon-48.png', 'icons/icon-128.png'] },
    { dir: '_locales', expected: ['_locales/en/messages.json', '_locales/zh_CN/messages.json'] }
  ];
  for (const { dir, expected } of runtimeDirChecks) {
    const fullDir = resolve(root, dir);
    if (!existsSync(fullDir)) {
      errors.push(`[WHITELIST] runtime directory missing: ${dir}`);
      continue;
    }
    const actual = walkFiles(fullDir, root).sort();
    const expectedSorted = [...expected].sort();
    if (JSON.stringify(actual) !== JSON.stringify(expectedSorted)) {
      errors.push(`[WHITELIST] directory "${dir}" files mismatch: actual=[${actual.join(', ')}], expected=[${expectedSorted.join(', ')}]`);
    }
  }

  return uniqueRuntime.length;
}

function main() {
  const { root } = parseArgs(process.argv.slice(2));
  const files = collectCandidateFiles(root);
  const errors = [];

  // Root personal handoff guard
  if (existsSync(resolve(root, 'HANDOFF.md'))) {
    errors.push('[HYGIENE] root HANDOFF.md must be archived under .context-local/ (never kept at repo root)');
  }

  let markdownCount = 0;
  let scannedTextCount = 0;
  for (const rel of files) {
    const ext = extname(rel).toLowerCase();
    if (!TEXT_EXTENSIONS.has(ext)) continue;
    const content = readFileSync(resolve(root, rel), 'utf8');
    scannedTextCount++;
    // Do not flag the linter's own regex definitions
    if (rel !== 'tests/context-lint.mjs') {
      checkPrivateLeaks(rel, content, errors);
    }
    if (ext === '.md') {
      markdownCount++;
      checkMarkdownLinks(root, rel, content, errors);
    }
  }

  const runtimeCount = checkRuntimeWhitelist(root, errors);

  if (errors.length > 0) {
    console.error(`CONTEXT_LINT_FAIL (${errors.length} issue${errors.length === 1 ? '' : 's'}):`);
    for (const err of errors) console.error(' - ' + err);
    process.exit(1);
  }

  console.log(
    `CONTEXT_LINT_PASS root="${root}" scannedText=${scannedTextCount} markdown=${markdownCount} runtimeWhitelist=${runtimeCount}`
  );
}

main();
