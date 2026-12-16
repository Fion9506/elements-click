# Changelog

All notable changes to **元点 (Elements Click)** are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] - 2026-12-16

### Added
- **100% Free & Open-Source Chrome MV3 Extension (MIT License)**: pure native HTML/CSS/JS, zero runtime dependencies, zero `navigator.locks`, zero network requests, minimal 4 permissions (`activeTab`, `downloads`, `scripting`, `storage`), and complete teardown on close.
- **Native Bilingual Localization (`_locales/zh_CN` & `_locales/en`)**: branded as **元点 (Elements Click)** with 1:1 Chinese/English UI, element semantic labels, built-in prompts, and Markdown export switching.
- **Stateless-First Retention & Automatic Cleanup (`⚙` Settings Panel)**:
  - Annotations default to ephemeral per-tab RAM (`chrome.storage.session`), automatically wiped on tab close (`chrome.tabs.onRemoved`) or browser close with zero disk history traces.
  - Optional `1d` / `7d` / `30d` timed retention with silent expired-note auto-pruning on panel open, automatic local-disk history wipe when switching back to Session Only, and a 2-step "Clear all note history" control (preserving custom prompts).
- **Configurable `.md` Export Folder**: save Markdown prompts to a sanitized relative subfolder under Chrome Downloads (e.g. `ElementsClick/prompts`) or open the native Save As dialog (`saveAs: true`) across `https://`, `http://`, and local `file://` pages.
- **Shadow DOM Annotation Workspace (`mode: 'closed'`)**: fine/block picking with `Ctrl+E` customizable toggle shortcut (instantly refreshes hover bounds in both expanded and collapsed modes), left/right dock switching (`⇄`), prominent side-edge `» 收起` / `» Hide` pull-tab, collapsed nearby floating inline composer with seamless draft preservation across fold/expand, arrow/PageUp/PageDown key pass-through for HTML slide decks, `pointer-events: none` decorative badges, hierarchy breadcrumbs, whole-page notes, landmark-validated numbered pins, responsive `1280×720`–`1920×1080` layout (`100%–150%` zoom), and native `<dialog>.showModal()` compatibility.
- **High-Precision Element & Framework Locator**: unique CSS selectors with `:nth-of-type` disambiguation, BEM preservation, Tailwind utility filtering, explicit `(k/N)` multi-match hints, and read-only `MAIN`-world framework probe (React 18/19, Vue 3, Next.js 15 verified; caller → leaf source file hints; minified short-name filtering).
- **Fixed Prompt Editor State Machine**: 4 bilingual built-in templates, custom preset creation/renaming/2-step deletion, unsaved-draft guard bar, and cursor/scroll preservation on save.
- **Privacy & Security Hardening**: automatic URL secret / Basic Auth / OAuth hash / OS username redaction (consistent across `file://` `pageKey` grouping and exports), hidden & sensitive DOM filtering, prototype-bound DOM Clobbering protection, strict allowlist JSON import, and `<untrusted_webpage_content>` prompt fencing.
- **Automated Verification Suite**: 18 Node unit tests (`tests/elements-click.test.js`) and Chrome end-to-end regression suite (`tests/browser.mjs`).
