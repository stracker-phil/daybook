# Daybook

The owner's menu-bar companion for their Obsidian vault: it guides the day (status,
focus, routines, journal, meetings, reminders) and gives fast access to the vault (quick notes, search, open
todos, links), while Obsidian stays a plain editor. Daybook does not track time; TimeTracker does.

Daybook is part of the owner's family of macOS apps and inherits its architecture, process and look from the
family catalog (the `burrow` plugin's `app-blueprint` skill, `../burrow`). The sibling apps and what each is
the reference for are in the skill's `references/apps.md`; they are sibling folders (`../<app>`). Shared code
comes from Burrow by tag, never as a copy. Read the siblings and Burrow; never write to them. Daybook differs
only where its job differs; each deviation has an ADR.

## Rules

- Every step ends in a commit, so it can be reverted. Commit each finished part of a step as soon as it is
  green, not only at the end.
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
- Demo data only: code, docs, tests, commits and screenshots never contain the owner's real data
  (`.claude/rules/demo-data.md`). The debug build runs on its own data folder with the demo seed and never
  sees the owner's data.
- UI changes follow `docs/ux.md` and `.claude/rules/stable-controls.md` (a click never moves what is under
  the cursor).
- New code follows `.claude/rules/robustness.md` (threads, files, outside content, the page).
- A new remote endpoint adds its row to `docs/scopes.md` in the same commit.
- The implementation plan lives in `docs/plan/` (gitignored) and holds only what is still to do; its layout
  and cleanup are in `.claude/rules/plan.md`. Each step stands on its own, so any session can pick it up,
  and a session may work through several steps in a row.
- A decision other apps of the family could share is named as a catalog candidate for a Burrow session (the
  `burrow` plugin's `app-blueprint` skill, mode `record`); never edit the catalog from here.

## Docs
Technical docs live in `docs/` (index: `docs/README.md`). Read `docs/architecture.md` and the page of the
layer you change before changing it; `docs/ux.md` is the design language: read it before changing the UI;
`docs/adapting.md` lists everything macOS- or name-specific. Decisions are in `docs/adr/`, one record per
decision, updated when it changes. Update the affected docs page in the same commit when behavior, commands,
files or extension points change. Document by file and symbol, never by line number.

## Stack
- Rust backend in `src-tauri/` (rustup stable, edition 2024; Homebrew rustup is keg-only:
  `/opt/homebrew/opt/rustup/bin`)
- Tauri 2 + React 19 + TypeScript in `src/`, bun as package manager, zustand, lucide-react, Vitest
- macOS 27, Apple Silicon only

## Architecture
- Rust owns all logic; React only renders (ADR 0001). Only `api.ts` files call `invoke`/`listen` (ADR 0002;
  `src/api/index.ts` for the core). Tests mock them.
- Errors cross the boundary as `{ kind, message }` (ADR 0003, `error.rs`). IPC types are generated with
  ts-rs (ADR 0004).
- Commands live in a Rust bus; menus, shortcuts, palette and CLI run them by id, links only the ones that
  navigate (ADR 0017, ADR 0056).
- The CLI is the same binary and asks the running app over a Unix socket (ADR 0008).
- No color literal outside `src/styles/palettes/`; the look is native outside the prototype's
  Daybook window (ADR 0026, `docs/ux.md`).
- Debug builds: `Daybook (Debug)`, `com.philippstracker.daybook.debug`, own data and socket, demo seed, dev
  hooks; never installed (ADR 0033).
- The data is the vault plus small JSON files; no database (ADR 0012). Reads stay on `useApiResult` and
  pushed events (ADR 0042); schemes and the accent for the appearance (ADR 0038); network only to listed
  hosts (ADR 0020); a menu-bar app (ADR 0051).
- Frontend state: zustand store in `src/state/store.ts`; components in `src/components/`.
- Repository map: `docs/architecture.md`.

## Commands
Test, lint and format-check commands run through the `ci` agent, never in the main context.
- `bun run test`: Vitest and Rust unit tests
- `bun run lint`: IPC types drift check (`src/api/types.gen.ts`), tsc, ESLint and clippy on production code (warnings are errors)
- `bun run release major|minor|patch|X.Y.Z` (`scripts/release.sh`, ADR 0044): needs a clean tree, moves the
  version, builds the release `.app`, installs it, commits "Release X.Y.Z" and tags `vX.Y.Z` (never
  pushed), then `scripts/clean-build.sh` (removes the app's own artifacts and the incremental caches; the dev
  profile keeps only line tables, so `target/` stays small); major only with the owner's approval (ADR 0044)
- `scripts/install.sh` (run by `bun run release`): signs the release build (`scripts/sign-app.sh`), links it
  as the app and the `daybook` command (a `daybook` it didn't link stays unless `--replace-cli`) and restarts a
  running release app on it, never the debug one; debug builds are never linked.
  It signs with an Apple Development certificate when there is one, with the hardened runtime and
  `src-tauri/entitlements.plist` (ADR 0036, 0037); `scripts/create-signing-cert.sh` makes a local fallback
- `bun run build:app` + `scripts/dev/launch.sh`: debug build, restarted next to the terminal without stealing focus
- `scripts/stop-app.sh <debug CLI path>`: whoever launches the debug app for a check quits it when done
- `scripts/dev/js.sh` / `scripts/dev/screenshot.sh` (`--overlay` for the panel): drive (store: `window.daybook`)
  and capture the running debug window in the background
- `scripts/dev/smoke.sh [dir]`: opens and captures every overlay of the running debug app
- `scripts/dev/e2e.sh`: fails when a click moves the Daybook window's layout (stable controls)
- `scripts/dev/demo/screens.sh`: the README screenshots (`docs/screens/`) from the debug app with a made-up day;
  never capture the owner's data for anything that is committed

## Workflow
Finish every step with the `ship-step` skill. Rules in `.claude/rules/`; `testing.md` says which agents in
`.claude/agents/` write and run tests.
