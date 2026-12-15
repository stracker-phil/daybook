---
name: ship-step
description: Finish a development step in Daybook - clean up and review the code, run tests and lint through the ci agent, build and launch the app, then commit. Use at the end of every feature or change.
---

1. Run the `burrow:clean-up-code` skill on the uncommitted changes.
2. Spawn one `review-code-cleanliness` agent per changed source file (`review CHANGES in <file>`), in
   parallel. Apply the findings that hold; weigh the `Consider` questions and mention open ones in the report.
   Read the diff once against `.claude/rules/robustness.md`: a new command (async when it does I/O?), a new
   lock, timer, subprocess, file write, log line, link action, key handler, read or draft field.
3. Run `cargo fmt --manifest-path src-tauri/Cargo.toml`, then spawn one `ci` agent for "All unit tests", then
   "Lint" (one after the other: both regenerate `src/api/types.gen.ts`; start neither while an edit is
   still in flight). If the change touches a module with `#[ignore]` integration tests, also run
   "Integration". Fix failures (test fixes go back to the `write-*-unit-test` agent) and run `ci` again until
   green.
4. `bun run build:app`, then `scripts/dev/launch.sh [args]` (flags or what the app starts with, such as
   `--hidden` or `show`; a CLI client word such as `status` never becomes the app, `scripts/app-pids.sh`).
   This restarts the debug app on the user's terminal screen without taking focus; never use `bun run app` or
   `open` (they steal focus on the user's other screen). The debug app is never installed: call its CLI by
   path (`src-tauri/target/debug/bundle/macos/Daybook (Debug).app/Contents/MacOS/daybook`), not `daybook`.
   Drive the UI with `scripts/dev/js.sh '<js>'` (fire-and-forget; wrap code in an IIFE, the store is
   `window.daybook`) and check it with `scripts/dev/screenshot.sh <png>`. Never use AppleScript clicks or
   keystrokes; they need focus. For UI changes, click every new or changed control twice and run
   `scripts/dev/e2e.sh` (no drift; `.claude/rules/stable-controls.md`). When the checks are done, quit the
   debug app fully (`scripts/stop-app.sh` with the CLI path above). Where the debug build replaces a real
   path with a stand-in (the scratch vault, made-up calendar events, the TimeTracker stand-in), say in the
   report that the release path was covered by tests only.
5. Update the affected `docs/` page if behavior, commands, files or extension points changed (a new module
   goes into the repository map in `docs/architecture.md` and `CLAUDE.md`; a new timer into the timer list in
   `docs/backend.md` → Timers); add an ADR for a new decision, or update the ADR of one that changed
   (`docs/adr/README.md`); a new remote endpoint adds its row to `docs/scopes.md`. Check that no real data
   slipped into code, docs, tests, screenshots or the commit message (`.claude/rules/demo-data.md`).
6. Stage the step's files by path (check `git status` for stray files), then commit following
   `.claude/rules/commits.md`. Never push. Then update `docs/plan/` (`.claude/rules/plan.md`): set the
   step to DONE, delete its file, and add what the owner should see to `review.md`.
7. Choose the bump from `git log v<last>..HEAD` (`git describe --tags --abbrev=0` names the last; with no
   tag yet, from the commit "Set the version to 1.0.0") per ADR 0044: minor for new features,
   visible behavior and changes that break existing use, patch otherwise. Major only with the owner's
   explicit approval, asked first. What a sibling app or script reads (`daybook … --json`, `daybook://` links,
   the HTTP API, their arguments; ADR 0022, ADR 0031) stays compatible: a new field is fine; renaming,
   removing or retyping a field or changing an argument needs the owner's approval, asked first, and goes
   into the report with what the reader has to change. Run `bun run release major|minor|patch` (in the
   background; it takes minutes): `scripts/install.sh` installs the release build as
   `~/Applications/Daybook.app` and `daybook` and restarts the running release app on it, so the user's app
   always matches the last commit; then the script commits "Release X.Y.Z" and tags `vX.Y.Z` (never pushed)
   and cleans the build folder.
8. If this step added an ADR that other apps of the family could share, name it in the report as a catalog
   candidate for a Burrow session (the `burrow` plugin's `app-blueprint` skill, mode `record`); never edit the
   catalog from here.
9. Report to the user: what changed, the `ci` summary, what was checked in the running app and what by
   tests only, open review questions, any step that was skipped and why, the open items of
   `docs/plan/review.md`, and that the release app was installed with its new version.
