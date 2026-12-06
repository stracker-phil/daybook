# 0034. Small feature modules with narrow seams

## Status

Accepted (2026-11-10). Inherited from the family catalog (small-feature-modules). Writes down what `CLAUDE.md` already asked
("refactor continuously") and how Daybook's modules are laid out.

## Context

Daybook stayed easy to change where a feature is a folder that owns its logic, its commands and its tests
(`focus/`, `routines/`, `music/`), and got harder where one file grew past a thousand lines
(`store/settings/rules.rs`, `timetracker/client.rs`).

## Decision

- **By feature, not by layer.** A feature is a folder in `src-tauri/src/<feature>/`: its domain types and pure
  logic, a `commands.rs` that only plumbs arguments, its tests; with UI, a folder in `src/`. A feature
  registers its handlers and commands in the install lists (`handlers.rs`, the command bus).
- **Pure cores.** Rules are pure functions over values; I/O sits at the edge, so most tests need no files.
- **A trait only where a second implementation exists today**, usually the real one and a test double (the
  `TimeTracker` client, Taskboard, the Keychain). No speculative interfaces, builders or registries with one
  case.
- **Small files.** Over ~400 lines of production code, or hard to follow, a file is split into focused
  modules in the same step, without asking. Test files are split by subject the same way.

## Alternatives

- **Layers** (`commands/`, `services/`, `models/`): a change to one feature touches every layer.
- **A trait per module from the start:** indirection with a single implementation, and no test gets easier.

## Consequences

- Each feature can be read, tested and replaced on its own.
- A few more files and install lists to keep in step.
