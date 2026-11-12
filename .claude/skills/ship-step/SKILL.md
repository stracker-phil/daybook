---
name: ship-step
description: Finish a development step in Daybook - clean up and review the code, run tests and lint through the ci agent, build and launch the app, then commit. Use at the end of every feature or change.
---

1. Run the `clean-up-code` skill on the uncommitted changes.
2. Spawn one `review-code-cleanliness` agent per changed source file (`review CHANGES in <file>`), in
   parallel. Apply the findings that hold; weigh the `Consider` questions and mention open ones in the report.
3. Run `cargo fmt --manifest-path src-tauri/Cargo.toml`, then spawn one `ci` agent for "All unit tests", then
   "Lint" (one after the other: both regenerate `src/api/types.gen.ts`). If the change touches a module with `#[ignore]` integration tests, also run
   "Integration". Fix failures (test fixes go back to the `write-*-unit-test` agent) and run `ci` again until
   green.
4. `bun run build:app`, then `scripts/dev/launch.sh [CLI args]`. This restarts the app on the user's terminal
   screen without taking focus; never use `bun run app` or `open` (they steal focus on the user's other screen).
   The debug app is never installed: call its CLI by path
   (`src-tauri/target/debug/bundle/macos/Daybook (Debug).app/Contents/MacOS/daybook`), not `daybook`.
   Drive the UI with `scripts/dev/js.sh '<js>'` (fire-and-forget; wrap code in an IIFE, the store is
   `window.daybook`) and check it with `scripts/dev/screenshot.sh <png>`. Never use AppleScript clicks or
   keystrokes; they need focus. For UI changes, click every new or changed control twice and run
   `scripts/dev/e2e.sh` (no drift; `.claude/rules/stable-controls.md`). When the checks are done, quit the debug app
   fully (`scripts/stop-app.sh` with the CLI path above).
5. Update the affected `docs/` page if behavior, commands, files or extension points changed, and add an ADR
   for each new decision (`docs/adr/README.md`); a new remote endpoint adds its row to `docs/scopes.md`. Check
   that no
   real data slipped into code, docs, tests or the commit message (`.claude/rules/demo-data.md`).
6. Stage the step's files by path (check `git status` for stray files), then commit following
   `.claude/rules/commits.md`. Never push.
7. Choose the bump from `git log v<last>..HEAD` (`git describe --tags --abbrev=0` names the last) per ADR 0035
   and ADR 0044: minor for new features, visible behavior and changes that break existing use, patch
   otherwise. Major only with the owner's explicit approval, asked first. What a sibling app or script reads
   (`daybook … --json`, `daybook://` links, the HTTP API, their arguments; ADR 0022, ADR 0031) stays
   compatible: a new field is fine; renaming, removing or retyping a field or changing an argument needs the
   owner's approval, asked first, and goes into the report with what the reader has to change. Run
   `bun run release major|minor|patch` (in the background; it takes minutes): `scripts/install.sh` installs the
   release build as `~/Applications/Daybook.app` and `daybook` and restarts the running release app on it, so
   the user's app always matches the last commit; then the script commits "Release X.Y.Z" and tags `vX.Y.Z`
   (never pushed) and cleans the build folder.
8. If this step added an ADR that other apps of the family could share, ask the owner whether to propose it
   for the family catalog (the user-level `app-blueprint` skill, mode `record`). Only ask: never edit the
   catalog yourself, and drop it when the owner says no.
9. Report to the user: what changed, the `ci` summary, open review questions, and that the release app was
   installed with its new version.
