# 0061. A usage log records what the owner does, without content

## Status

Accepted (2026-12-15). Inherits the family decision `usage-log`.

## Context

The owner wants to read, after some weeks, how each app of the family is used: what is done when, what goes
unused, where two apps could hand over. The action log ([ADR 0049](0049-the-action-log-is-a-log-file.md))
says what Daybook sent elsewhere, not what the owner did.

## Decision

Daybook records on Burrow's writer (`burrow_core::usage`, `burrow_tauri::usage`; `src-tauri/src/usage.rs`):
one JSON line per event in `usage/usage-YYYY-MM.jsonl` in its log folder (0600, a year kept; the debug
build's own folder).

- Rust: `launch` (`app.rs` `launch_how`: login when started hidden, dock, or cli), `quit`; `window` opens of
  the Daybook window, Settings and Quick Notes; each overlay as a `view` (`panel/<kind>`, never its content);
  every command the bus spawns with where it came from (`bus::spawn`: menu or tray, global key,
  notification), the palette's picks (`palette_run`), and the commands of the CLI, the HTTP API (`cli`) and
  links (`link`; `automation::run` and the CLI's command word).
- The page (`@burrow/ui`, recorder set in `lib/usage.ts`): every app command it runs (`commands/index.ts`
  wraps them with `recordCommand`; a key unless `runVia` says otherwise), Settings pages as `settings/<id>`,
  sheets and popovers (`useRecordedOverlays`), and the kind of every error it reports (`state/requests.ts`).
- A command is recorded by the id the bus registered it under (`CommandBus::registered_id`, handed to the log
  through `burrow_tauri::usage::name_commands_by`): a family's argument, a context, link, routine or note
  title, never reaches the file, from Rust or the page. Burrow cleans every text field to id
  characters on top. An unknown id isn't recorded.
- Settings → Privacy & Data: "Record usage" (`recordUsage`, on by default; takes effect at once) and "Show
  Usage Log" (`app:usageLog`).

- Rejected: a module of Daybook's own (Burrow ships the writer); recording buttons that call the bus directly
  one by one (the bus and the command runner already see them).

## Consequences

Page buttons that call `run_command` directly are not recorded; the commands they run from a key, menu,
palette or link are.
