# Daybook

The owner's menu-bar companion for their Obsidian vault: it guides the day (status,
focus, routines, journal, meetings, reminders) and gives fast access to the vault (quick notes, search, open
todos, links), while Obsidian stays a plain editor. Daybook does not track time; TimeTracker does.

Daybook is part of the owner's family of macOS apps and inherits its architecture, process and look from the
family catalog (the user-level `app-blueprint` skill; siblings in `docs/README.md` → Sibling apps):
**Taskboard** (`../taskboard`) is the reference for process, scripts and the newest UI decisions,
**TimeTracker** (`../timetracker`) for SQLite, undo and the demo seed, **DataBee** (`../databee`) for plugins,
**Launcher** (`../project-launcher`) for Settings search and Settings → Shortcuts. Read them; never write to
them. Daybook differs only where its job differs; each deviation has an ADR.

## Rules

- Every session or step ends in a commit, so it can be reverted. Commit each finished part of a step as soon as
  it is green, not only at the end.
- Never push. Only commit locally.
- Write unit tests for every change and run them (through the `ci` agent) before every commit; tests and
  lint must be green.
- Tests pin behavior, not internals: public interfaces only, no log assertions, no call counts.
- Refactor continuously: when a file grows large (over ~400 lines of production code) or complex, simplify it
  and split it into focused modules in the same step, without asking.
- Keep modules small, isolated and replaceable (ADR 0034): by feature, pure cores, a trait only where a second
  implementation exists today. No speculative abstractions.
- Never write to the vault, the Glaze prototype or its data folder outside a step that says so; tests use temp
  folders.
- Demo data only: nothing in the repo carries the owner's data, and the debug build never sees it
  (`.claude/rules/demo-data.md`).
- Stable controls: a click never moves what is under the cursor (`.claude/rules/stable-controls.md`).
- A new remote endpoint adds its row to `docs/scopes.md` in the same commit.
- Whoever launches the debug app for a check quits it when done (`scripts/stop-app.sh <debug CLI path>`).
- The implementation plan lives in `docs/plan/` (gitignored). Work one step per session; set its status from
  PENDING to DONE when it is committed.
- Changes to the family catalog go through the owner (`app-blueprint`, mode `record`); never edit it from here.

## Docs
Technical docs live in `docs/` (index: `docs/README.md`). Read `docs/architecture.md` and the page of the
layer you change before changing it; `docs/adapting.md` lists everything macOS- or name-specific. Decisions
are in `docs/adr/` (never edited once accepted; a new record supersedes). Update the affected docs page in the
same commit when behavior, commands, files or extension points change. Document by file and symbol, never by
line number. `docs/ux.md` is the design language: read it before changing the UI.

## Stack
- Rust backend in `src-tauri/` (rustup stable; Homebrew rustup is keg-only: `/opt/homebrew/opt/rustup/bin`)
- Tauri 2 + React 19 + TypeScript in `src/`, bun as package manager, zustand, lucide-react
- macOS 27, Apple Silicon only

## Architecture
- Rust owns all logic; React only renders. Only `api.ts` files call `invoke`/`listen` (`src/api/index.ts`
  for the core). Tests mock them.
- Where each module lives and what it does: `docs/architecture.md` → Repository map.
- Errors cross the boundary as `{ kind, message }` (`error.rs`). IPC types are generated with ts-rs.
- The data is the vault plus small JSON files; no database (ADR 0012).
- Frontend state: zustand store in `src/state/store.ts`; components in `src/components/`.

## Commands
Test, lint and format-check commands run through the `ci` agent, never in the main context.
- `bun run test`: Vitest and Rust unit tests
- `bun run lint`: IPC types drift check (`src/api/types.gen.ts`), tsc, ESLint and clippy on production code (warnings are errors)
- `bun run release major|minor|patch|X.Y.Z` (`scripts/release.sh`, ADR 0035): needs a clean tree, moves the
  version, builds the release `.app`, installs it, commits "Release X.Y.Z" and tags `vX.Y.Z` (never
  pushed), then `scripts/clean-build.sh` (removes the app's own artifacts and the incremental caches; the dev
  profile keeps only line tables, so `target/` stays small)
- `scripts/install.sh` (run by `bun run release`): signs the release build (`scripts/sign-app.sh`), links it
  as the app and the `daybook` command (a `daybook` it didn't link stays unless `--replace-cli`) and restarts a
  running release app on it, never the debug one; debug builds are never linked.
  It signs with an Apple Development certificate when there is one, with the hardened runtime and
  `src-tauri/entitlements.plist` (ADR 0036, 0037); `scripts/create-signing-cert.sh` makes a local fallback
- `bun run build:app` + `scripts/dev/launch.sh`: debug build, restarted next to the terminal without stealing focus
- `scripts/dev/js.sh` / `scripts/dev/screenshot.sh` (`--overlay` for the panel): drive (store: `window.daybook`) and capture the running window in the background
- `scripts/dev/smoke.sh [dir]`: opens and captures every overlay of the running debug app
- `scripts/dev/e2e.sh`: fails when a click moves the Daybook window's layout (stable controls)
- `scripts/dev/demo/screens.sh`: the README screenshots (`docs/screens/`) from the debug app with a made-up day;
  never capture the owner's data for anything that is committed

## Workflow
Finish every step with the `ship-step` skill. Rules in `.claude/rules/`; `testing.md` says which agents in
`.claude/agents/` write and run tests.
