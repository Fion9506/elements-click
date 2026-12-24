# Changelog

All notable changes to **元点 (Elements Click)** are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.1] - 2026-12-24

### Fixed
- **Radix UI / JS Focus-Trap Modal Compatibility**: Fixed inability to type inside the Elements Click note composer (`#paInput`) when annotating elements inside Radix UI / shadcn/ui (`FocusScope` + `DismissableLayer` + `react-remove-scroll`), MUI `Modal`/`FocusTrap`, Ant Design (`@rc-component/dialog`), `focus-trap`, and WAI-ARIA `document` capture focus-trap modals.
  - Isolated extension-owned `focusin`/`focusout`/`focus` events at `window` capture and stopped host→extension `focusout` at `document.documentElement` bubble so host native `blur` and React 17–19 root-delegated `onBlur` form auto-save/validation remain 100% intact.
  - Hardened `pointerdown`/`mousedown`/`pointerup`/`mouseup` and passive `touchstart`/`touchend` isolation for the extension host across both Pick and Interact modes without calling `preventDefault()`, keeping dialogs open while preserving native `<textarea>`, `<select>`, `<label>` checkbox, and `#paScopeShortcut`/`#paExportSubdir` interactions.
  - Added passive `wheel`/`touchmove` isolation on the Shadow DOM root so `react-remove-scroll` does not freeze scrolling inside the annotation drawer while incurring zero overhead during host page scrolling.
  - Changed `Ctrl+Enter` / `Cmd+Enter` save shortcuts in the note composer and Prompt editor to invoke `commitComposer()` and `savePrompt('save')` directly (preserving repeat, IME, saving, and disabled guards), keeping keyboard save working even under strict `focus-trap` `document` capture `click` locks.
- **Expanded Chrome E2E Regression Suite (`tests/browser.mjs`)**: Added 12 real-CDP test groups (T1–T12) covering host `blur`/React `focusout` data integrity, isolated & combined Radix `FocusScope`/`DismissableLayer`, strict `focus-trap` `Ctrl+Enter`, registration order, expanded/collapsed composer reparenting, native `<textarea>` drag-selection, `<select>`/`<label>` checkbox, `#paScopeShortcut` dual focus paths, `#paExportSubdir` native blur save, all 6 `PAGE_NAV_KEYS`, real wheel/touch scroll isolation, and 3 consecutive mount/unmount cycles with 3-stage ISOLATED World listener baseline verification.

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
