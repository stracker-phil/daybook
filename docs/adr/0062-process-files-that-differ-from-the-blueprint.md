# 0062. Some process files differ from the blueprint's templates on purpose

## Status

Accepted (2026-12-22). Names the deviations from the family catalog's templates (the `burrow` plugin's
`app-blueprint` skill, `templates/`), so an alignment leaves them alone.

## Context

The blueprint's drift check (`scripts/drift.ts`) compares Daybook's process files with the templates. Most
differences are the app's name and ADR numbers in place of placeholders. A few files differ because Daybook's
job differs; without a record, every alignment would list them again.

## Decision

These files keep Daybook's version:

- `.claude/rules/demo-data.md`: the vault is real data; the debug build uses the scratch vault, the demo seed
  in `src-tauri/src/demo/` and the TimeTracker stand-in (ADR 0033).
- `.claude/rules/robustness.md` and `.claude/rules/testing.md`: no database (ADR 0012), so no SQLite rules
  and no stored rows; reads go through Burrow's `useApiResult` or a pushed event instead of `src/queries/`
  (ADR 0042); tests never touch the vault.
- `.claude/rules/stable-controls.md`: stricter than the template; it names the motion hooks and the
  `scripts/dev/e2e.sh` check of the Daybook window.
- `.claude/skills/ship-step/SKILL.md`: `scripts/dev/launch.sh` starts the debug app next to the terminal
  without focus, and a new remote endpoint adds its row to `docs/scopes.md` (ADR 0020).
- `CLAUDE.md`: Daybook's job, the vault rules and the repository's own commands.
- `scripts/app-pids.sh`: the words that start the app (`show`, `focus`) are a closed list and every other
  word is a client, since command ids reach the CLI from the app (ADR 0017).
- `src-tauri/Cargo.toml`: Daybook's own dependencies; no tokio `fs` (file work runs on the blocking pool)
  and no `proptest`.
- `src-tauri/capabilities/default.json`: the extra windows (`panel`, `settings`, `quicknotes`, `rail`,
  `railtip`) and the window calls they make.
- `src-tauri/tauri.conf.json`: the windows, the deep-link scheme and the CSP without `style-src-elem`
  (ADR 0037).

- Rejected: taking the templates as they are (the rules would name a database Daybook doesn't have and
  block CodeMirror's styles); an ADR per file (the reasons are short and live in the ADRs named above).

## Consequences

- An alignment checks this list before it reports drift; a file not named here follows the template.
- When a reason goes away (Burrow ships what Daybook keeps, a template takes Daybook's wording), the file
  moves to the template and its line leaves this record.
