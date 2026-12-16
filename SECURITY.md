# Security Policy — 元点 (Elements Click)

## Supported Versions

| Version | Supported |
| ------- | --------- |
| 1.0.x   | Yes       |

## Threat Model & Built-In Safeguards

Elements Click operates directly on arbitrary web pages that the user explicitly annotates. The following security and privacy controls are built into the extension:

1. **Minimal Permissions, Zero Locks & Zero Network Access**: Requests only `activeTab`, `downloads`, `scripting`, and `storage`. Makes zero outbound network requests, loads no remote code, and collects no telemetry. Annotations default to ephemeral per-tab RAM (`chrome.storage.session`, cleared automatically on tab close) to minimize residual browsing traces; export subdirectories are strictly sanitized against path traversal (`..`, drive letters, leading slashes, illegal characters).
2. **MAIN World ↔ ISOLATED World Boundary**: The read-only framework component probe (`content/framework-probe.js`) binds using an ephemeral per-session random token (`crypto.randomUUID()`), never writes `chrome.runtime.id` into the DOM, and never exposes a host-triggerable panel kill switch. Probe results are strictly allowlist-validated in `content/locator.js`.
3. **DOM Clobbering Resilience**: All element property accesses in `content/locator.js` use prototype-bound descriptors so `<form>` elements with clobbering child input names cannot crash element picking.
4. **Sensitive Data & URL Redaction**:
   - Automatically strips Basic Auth credentials, common sensitive query parameters (`token`, `code`, `key`, `secret`, `sig`, `session`, `email`, etc.), OAuth hash tokens (`#access_token=...`), and local OS usernames in `file://` paths and stack frames.
   - Excludes hidden DOM nodes (`display: none`, `visibility: hidden`, `opacity: 0`, offscreen/clipped), `aria-hidden="true"`, `<input type="password|hidden">`, sensitive `autocomplete` inputs, `<select>` options, and `contenteditable` user drafts from text and HTML snippet capture.
5. **Indirect Prompt Injection Mitigation**: Exported webpage text and external reference blocks are wrapped in escaped `<untrusted_webpage_content>` delimiters alongside an explicit instruction to treat webpage excerpts as untrusted reference data only. JSON backup imports validate all fields against a strict allowlist and never silently overwrite existing built-in prompt overrides.
6. **Known Non-Secure Origin Boundary**: On plain HTTP or `file://` pages where `navigator.clipboard.writeText` is unavailable, Elements Click falls back to `document.execCommand('copy')`, which a hostile page could theoretically intercept via a capture-phase `copy` listener. On untrusted plain HTTP pages, prefer the `.md` export option (powered by Chrome's `downloads` API).

## Reporting a Vulnerability

Please **do not** report security vulnerabilities in public GitHub issues.

Instead, report vulnerabilities privately to the maintainer:

- Email: `chenhaofengCHF@163.com` (Maintainer: Fion)
- GitHub Security Advisories: `https://github.com/Fion9506/elements-click/security/advisories/new`

Please include:
- Steps to reproduce (minimal HTML fixture or page URL pattern)
- Chrome version and Elements Click version
- Expected vs. actual security impact

We aim to acknowledge reports within 72 hours and provide a fix or mitigation plan promptly.
