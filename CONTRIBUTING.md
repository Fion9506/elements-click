# Contributing to 元点 (Elements Click)

Thank you for your interest in contributing to **元点 (Elements Click)** — a 100% free and open-source project!

## Project Principles (Non-Negotiable)

1. **Pure Native & Zero Runtime Dependencies**: Plain HTML/CSS/JS only, zero build step, zero third-party runtime packages, zero network requests or remote code.
2. **Minimal MV3 Permissions**: Keep `manifest.json` strictly limited to `activeTab`, `downloads`, `scripting`, and `storage` (no `host_permissions`, no static `content_scripts`).
3. **Stateless-First & Zero-Intrusion Lifecycle**: Keep default note storage ephemeral (`chrome.storage.session`), avoid heavy concurrency locks (`navigator.locks`), and cleanly tear down all DOM nodes, listeners, timers, observers, and `MAIN`-world probes on close.
4. **Strict Bilingual Parity**: Every string in `_locales/zh_CN/messages.json`, `_locales/en/messages.json`, `content/i18n.js`, and `content/prompt-builder.js` must maintain 1:1 `zh` and `en` parity and stay within Chrome Web Store length limits.
5. **Async/Await & MV3 Hygiene**: Use `async/await` (no `.then()` chains) and keep no persistent in-memory state in `background/service-worker.js`.

## Local Development Setup

1. Clone this repository.
2. Open `chrome://extensions/` in Chrome, enable **Developer mode**, click **Load unpacked**, and select the repository root.
3. For local `file://` HTML testing, open **元点 / Elements Click** extension **Details** and enable **Allow access to file URLs**.
4. After editing any file, click reload on the extension card and refresh your test tab.

## Running Tests Before Submitting a PR

All tests and static checks use Node's built-in modules (Node 22+ recommended) with zero npm dependencies. The authoritative command definitions (`EX-1`–`EX-5`), side-effect boundaries, risk-based escalation matrix, and 14-file ZIP packaging steps live in **[`docs/VERIFICATION.md`](./docs/VERIFICATION.md)**.

At minimum for code changes, run syntax checks (`EX-1`), context/whitelist lint (`node tests/context-lint.mjs`), unit tests (`node --test tests/elements-click.test.js`), and — for UI, interaction, storage, download, or injection changes — the isolated Chrome end-to-end suite (`EX-4`).

> Keep all temporary test runs, browser profiles, and screenshots inside `tmp/test-runs/` and personal task notes inside `.context-local/` (both `.gitignore`d); never commit generated ZIPs, browser profiles, or local absolute paths.

## Pull Request Checklist

- [ ] No new permissions, external dependencies, or `navigator.locks` introduced.
- [ ] `_locales/` and `content/i18n.js` `zh`/`en` keys match 1:1 (verified by `tests/elements-click.test.js`).
- [ ] Privacy/security boundaries preserved (URL redaction, sensitive DOM exclusion, path-traversal sanitization, no exposed `chrome.runtime.id`).
- [ ] `node tests/context-lint.mjs` passes (no broken relative links, no leaked local paths, 14-file runtime whitelist intact).
- [ ] All unit tests (`tests/elements-click.test.js`) and required browser regression tests (`tests/browser.mjs`) pass.
- [ ] Documentation (`README.md`, `docs/GUIDE.md`, `docs/DATA-CONTRACTS.md`, `docs/CONSUMER-CONTRACT.md`, `PRIVACY.md`, `CHANGELOG.md`) updated if user-facing or downstream contract behavior changed.
