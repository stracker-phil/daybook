# Testing and dev tooling

## Commands

Coding agents don't run these themselves. They hand test writing to the `write-ts-unit-test` and
`write-rust-unit-test` agents and runs to the `ci` agent (`.claude/agents/`), so test code and test output
stay out of the main context ([`.claude/rules/testing.md`](../.claude/rules/testing.md)).

| Command | Runs |
|---|---|
| `bun run test` | Vitest UI tests (`test:ui`), then the Rust tests (`test:rust`) |
| `cargo test --manifest-path src-tauri/Cargo.toml -- --ignored` | the slow `#[ignore]` tests on temp folders (none yet); the `ci` agent's integration suite |
| `bun run lint` | regenerates the IPC types (`types`: the ts-rs `export_bindings` tests) and fails when `src/api/types.gen.ts` changed, then `tsc --noEmit` (app and tests), `eslint .` (`eslint.config.js`: `@eslint/js` and type-checked `typescript-eslint` recommended plus `react-hooks/rules-of-hooks` and `exhaustive-deps`; test files and `apiMock.ts` turn off the rules that fight mocks) and `cargo clippy --lib --bins -- -D warnings` (production code only) |
| `cargo fmt --manifest-path src-tauri/Cargo.toml` | Rust formatting (run before lint) |

The project rules for tests:
- Every change ships with tests of its observable behavior, and they run green before every commit.
- Tests pin behavior, not internals: command results, CLI parse results, stored files, rendered UI.
- No log assertions, no call counts, no private helpers.
- Tests never touch the vault, the real config dir or the network; they use temp folders.

## Agents

| Agent | Does |
|---|---|
| `write-rust-unit-test` | writes Rust unit tests (`mod tests`) and integration tests; never runs them |
| `write-ts-unit-test` | writes Vitest tests next to components, mocking only `src/api`; never runs them |
| `ci` | runs one suite (UI, Rust unit, integration, lint, format check, all unit tests) and replies with a pass/fail summary |
| `review-code-cleanliness` | reviews a changed file for structure, comment noise, boundaries and over-engineering |

The `ship-step` skill (`.claude/skills/ship-step/`) chains cleanup, review, `cargo fmt`, `ci`, build,
launch and commit at the end of every step.

## Rust

- **Unit tests** sit next to the code in `#[cfg(test)] mod tests`. Stores and sockets use `tempfile`
  directories; nothing touches the real config dir, the vault or the network.
- **Helpers** are in `test_support` (Burrow's `burrow_core::test_util`, re-exported in `lib.rs`): `temp_config_dir`,
  a fresh 0700 temp dir standing in for the config dir. They compile with `cfg(test)` or the `test-util` feature
  ([ADR 0006](adr/0006-test-doubles-behind-test-util.md)); the crate lists itself as a dev-dependency with
  `test-util`, so integration tests in `src-tauri/tests/` see them.
- **Network decision:** `src-tauri/tests/no_network.rs` runs Burrow's `no_network` checks
  (`declared_network_dependencies_with`, `resolved_network_crates_with`, `cargo tree --offline`) with a few
  extra crate names, and pins the result to `reqwest` and its hyper stack ([ADR 0020](adr/0020-network-only-to-listed-hosts.md)):
  a new network or server crate fails it. It runs with the Rust tests.
- **Prototype oracles:** when a step ports a prototype module, its Vitest tests (`P/tests/`) become Rust tests
  of the ported module and are its acceptance test.
- **Socket tests** (`ipc.rs`) bind Burrow's socket in a temp dir with an instance lock, serve it with a
  handler over Daybook's messages that answers or records them, and check the wire shape, replies and the
  answer to a malformed line; the socket's own rules (size cap, connection cap, stale files, permissions) are
  Burrow's tests.
- **Generated types:** each `#[ts(export)]` type gets an `export_bindings_*` test that writes
  `src/api/types.gen.ts` (`bun run types`).
- **Settings and import:** the repair rules of `Settings::from_json` are tested in `store/settings/rules/`, one
  file per group (`config_normalize_port.rs` and `rail_port.rs` port the prototype's normalizer tests); the
  prototype import's tests are in `store/import/tests/` against a fixture of the prototype's settings
  (`store/import/fixtures/`).
- **Test doubles** that only tests need sit behind `#[cfg(test)]` in their module (`slack/fake_slack.rs`,
  `stage/test_host.rs`); TimeTracker's only seam is the `TimeTracker` trait (`timetracker/client.rs`).
- **Contracts:** `identifier_matches_the_tauri_config` (`lib.rs`) compares `IDENTIFIER` with
  `tauri.conf.json`; `accents_match_the_frontend_list` (`store/settings/mod.rs`) compares `ACCENTS` with
  `src/api/types.ts`.
- **Ported oracles:** the prototype's menu, palette, tool-choice and tool-visibility tests live as Rust tests
  next to `menu/model.rs`, `palette/` and `tools/`; the accelerator's are Burrow's (`keys`), and
  `shortcuts/mod.rs` checks that every menu key converts;
  `lib/shortcuts.test.ts` ports its shortcut recorder tests.

## Frontend

The setup, mocking and fixtures are described in [frontend.md](frontend.md#tests). In short:
- Tests are `*.test.ts(x)` files next to their code; `src/test-setup.ts` registers the core scopes and
  settings pages before each test and pretends to be a Mac.
- They mock the `src/api` module with `createApiMock()` (`src/test/apiMock.ts`, on Burrow's `mockApi`) and
  fire Rust's events through its `events` hub (`createEventHub`); `src/test/settings.ts` builds `Settings`
  values.
- They use Testing Library queries by role or text and `userEvent`.
- Guards: `src/test/boundary.test.ts` (Tauri imports only in `api.ts` files), `src/styles/colors.test.ts`
  (no color literal outside the palettes, matching palettes) and `src/styles/contrast.test.ts` (text contrast
  per palette). `scripts/dev/e2e.sh` checks stable controls in the running debug app (below).

## Driving the app

The dev scripts work without stealing focus, so the app can run on a second screen while you or an agent
keep typing in the terminal. They are macOS-only (zsh, Swift, `screencapture`, and `python3` in `js.sh`).

| Script | Does |
|---|---|
| `bun run build:app` | builds the debug `.app` bundle (`src-tauri/target/debug/bundle/macos/Daybook (Debug).app`, named apart by `tauri.debug.conf.json`) |
| `scripts/dev/launch.sh [cli args]` | refuses a bundle older than the sources (a failed build leaves the old one behind), signs the debug bundle, restarts only the debug app (the release app keeps running: each build has its own data and socket, ADR 0033) next to the terminal window, without focus. The log goes to `$TMPDIR/daybook-dev.log`. The terminal app is set by `DAYBOOK_DEV_TERMINAL` (default `Terminal`) |
| `scripts/dev/js.sh '<js>'` | runs JavaScript in the running debug app over the IPC socket (`IpcMessage::Eval`, debug builds only). Fire-and-forget: no return value, and top-level `const` declarations collide across calls, so wrap them in an IIFE. A first line `@<label>` targets another window |
| `scripts/dev/overlay.sh [sticky] [delay]` | opens the sample overlay in the debug app after a delay (default 3 s), so you can switch to another app or Space first ([windows.md](windows.md)). It takes the keyboard by design |
| `scripts/dev/screenshot.sh out.png [--overlay]` | captures the debug app's largest window, also while it is in the background or on another Space (then any of its windows counts), and fails naming it when there is none; with `--overlay` its open overlay (the visible window on the highest level). The release app and the prototype are never captured |
| `scripts/dev/e2e.sh` | checks that nothing jumps in the running debug app's Daybook window ([ux.md](ux.md#stable-controls)): clicks the events' "hide past" toggle and the inspector tabs twice each and compares the sidebar, the toolbar, the first board section and the clicked control after every step; exits 1 naming any drift of 1px or more. The result comes back through `log_frontend_error` in `$TMPDIR/daybook-dev.log` |
| `scripts/dev/smoke.sh [dir]` | opens each overlay of the running debug app through the debug binary's `command <id>` (palette, context, status, focus, journal, quick notes, search, links, Jira, projects, music, activity), captures it as `<dir>/<view>.png` (default a new temp dir), closes it (`panel_close` through `js.sh`) and lists the files; exits 1 naming what wasn't captured. It refuses to run without the debug app. It leaves out `wizard` and `offer-off`, whose commands write to the note or switch the context |
| `scripts/dev/demo/screens.sh [dir]` | captures the README screenshots (default `docs/screens/`) from the debug app with a made-up day: `daybook dev seed --yes --vault <temp>` (the demo seed with a demo vault and a day under way), launch, capture the window on its Todos and Activity tabs and the activity, status, journal, focus and palette overlays; the TimeTracker stand-in and the demo events are what every debug build uses. Afterwards it quits the debug app and seeds it back onto the scratch vault |
| `<debug binary> dev seed --yes [--vault <dir>]` | replaces the debug app's data files with the demo seed (`demo/`, [ADR 0033](adr/0033-the-debug-build-runs-on-demo-data.md)): demo contexts, projects and links on `~/Obsidian/Sandbox`, or with `--vault` a demo vault written into `<dir>` and the state of a day under way. Refuses while the debug app runs. An empty debug data folder gets the same seed on launch |
| `scripts/dev/screenshot-looks.sh <dir>` | captures the window in each scheme of the current macOS mode as `<scheme>-<mode>.png`, then restores the settings; switch the system appearance and run it again for the other mode ([ux.md](ux.md#scheme-audit)) |
| `bun run release major\|minor\|patch\|X.Y.Z` | `scripts/release.sh`: needs a clean tree, moves the version forward in `package.json`, `tauri.conf.json`, `Cargo.toml` and `Cargo.lock`, builds the release `.app` (`src-tauri/target/release/bundle/`), runs `scripts/install.sh` (signs it ([Signing](#signing)), links `~/Applications/Daybook.app` and `~/.local/bin/daybook`, restarts a running release app on it and leaves a debug app alone; a `~/.local/bin/daybook` that isn't its link stays unless `scripts/install.sh --replace-cli`), commits "Release X.Y.Z", tags `vX.Y.Z` (never pushed) and runs `scripts/clean-build.sh`. A version only moves forward and a released tag is refused; a failed build restores the version. Breaking changes are minor; `major` only with the owner's approval ([ADR 0044](adr/0044-a-major-version-needs-the-owners-approval.md)) |
| `scripts/stop-app.sh <binary>` | quits the release or debug app the binary belongs to and waits until it is gone; `scripts/app-pids.sh` (`app_pids`) finds that build's process for it, `install.sh` and `smoke.sh` |
| `scripts/clean-build.sh` | removes the app's own build artifacts (each test rebuild leaves a copy in `target/debug/deps`) and the incremental caches (`target/*/incremental`) and prints the size before and after; compiled dependencies stay, so the next build takes about a minute. The dev profile keeps only line tables and dependencies no debug info (`src-tauri/Cargo.toml`), so `target/` stays small |

The store is available as `window.daybook` in the debug bundle: `bun run build:app` sets
`VITE_DEV_HOOKS=1` at build time, and `main.tsx` exposes the store only then. A release build has no
`window.daybook`.

```sh
scripts/dev/js.sh 'daybook.getState().setInspectorTab("activity")'
scripts/dev/js.sh 'daybook.getState().toggleSidebar()'
```

`launch.sh` sets `DAYBOOK_WINDOW_FRAME` and `DAYBOOK_BACKGROUND=1`. Rust reads both through Burrow's `dev`
with the prefix in `dev.rs` (`PREFIX`), modules compiled into debug builds only. JavaScript eval over the socket is compiled out of release builds as well.
Never use AppleScript clicks or keystrokes to drive the app; they need focus.

### Signing

macOS keys privacy grants (Accessibility, Automation, Calendars) to the app's designated requirement: with an
Apple Development certificate that is the identifier and the Team ID, so a grant survives rebuilds and the
certificate's yearly renewal; ad hoc it is the build's hash, so every rebuild asks again
([ADR 0036](adr/0036-builds-are-signed-with-an-apple-development-certificate.md)). `scripts/sign-app.sh` signs
with `DAYBOOK_SIGN_IDENTITY`, else the first valid "Apple Development" certificate (by hash), else the
self-signed "Daybook Local Signing" of `scripts/create-signing-cert.sh` (once per Mac without an Apple ID in
Xcode; run again, it only lets codesign use the key without a prompt), else ad hoc. It signs with the hardened
runtime and `src-tauri/entitlements.plist` (Apple Events, Calendars;
[ADR 0037](adr/0037-hardened-runtime-strict-csp-and-no-navigation.md)). `launch.sh` signs the debug bundle
(`com.philippstracker.daybook.debug`), `scripts/install.sh` the release bundle (`com.philippstracker.daybook`).
The two are separate entries in Privacy & Security, each granted once.
