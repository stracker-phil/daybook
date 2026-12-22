# 0037. Hardened runtime, strict CSP and no navigation

## Status

Accepted (2026-11-10). Inherited from the family catalog (hardened-runtime), with the entitlements Daybook needs and without
`style-src-elem`.

## Context

Daybook renders notes it doesn't control (the search preview, quick notes) inside webviews that can call the
app's commands, and it holds the Slack and HTTP API tokens in the Keychain. The build was signed without the
hardened runtime, the CSP allowed inline `<style>` elements, and nothing stopped a link or script from loading
another page in a webview.

## Decision

- **Hardened runtime.** `scripts/sign-app.sh` signs every build with `--options runtime`: no injected
  libraries, no debugger attach. `src-tauri/entitlements.plist` grants only what Daybook uses:
  `com.apple.security.automation.apple-events` (the `osascript` scripts for Music and the browser tabs of call
  detection; without it macOS refuses them silently, error -1743) and
  `com.apple.security.personal-information.calendars` (EventKit). Accessibility, the Keychain and
  notifications need none.
- **Stricter CSP** in `tauri.conf.json`: only bundled scripts load (`script-src 'self'`); no frames, objects,
  `<base>` or form targets. Inline styles stay allowed (`style-src 'self' 'unsafe-inline'`): CodeMirror, the
  quick-notes editor, injects its theme and highlighting as `<style>` elements, which Taskboard's
  `style-src-elem 'self'` blocks. `devCsp` gets the same, and keeps `'unsafe-inline'` scripts for Vite's dev
  client, a variation of the catalog's dev CSP: the dev server is never shipped.
- **No navigation.** A plugin on every webview (Burrow's `burrow_tauri::navigation::guard`, formerly
  `window/navigation.rs`) allows only the app's own pages;
  anything else is blocked and logged. Web links already open in the browser.

## Alternatives

- **The App Sandbox:** would need entitlements for the vault folder, the tools Daybook runs (`timetracker`,
  `taskboard`, `plaunch`, `obsidian`) and the socket; most of that is outside what the sandbox allows.
- **No entitlements, like Taskboard:** Daybook's Music, call detection and calendar would stop working.
- **`style-src-elem 'self'` with a nonce for CodeMirror** (`EditorView.cspNonce`): Tauri makes its own page
  nonces and gives the editor none, so the editor's `cspNonce` only works outside Tauri; a style can't run
  code, so the gain is small. Rechecked for Burrow `v0.14.1` (2026-12-22): CodeMirror still injects
  `<style>` elements.

## Consequences

- Injected styles still apply; a script can't, since only bundled scripts run.
- A new Apple Events or privacy-protected API needs its entitlement, or it fails without a prompt.
