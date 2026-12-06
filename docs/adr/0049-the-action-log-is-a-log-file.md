# 0049. The action log is a log file

## Status

Accepted (2026-11-12), implemented. The earlier design (a JSON store shown in Settings → Status) was described
in `docs/backend.md` without an ADR; this record replaces it.

Updated (2026-11-12): the Action log row moved from Settings → Status to Privacy & Data
([ADR 0054](0054-settings-pages-by-topic.md)).

## Context

The action log records what Daybook sends to Obsidian, Slack and TimeTracker and what triggered it. It was kept
in `action-log.json` (14 days, up to 2000 events) and drawn in Settings → Status by day and trigger. In daily
use it grew large: the file, the page and its reloads on every change all grew with it, and a Settings page is
the wrong place to read a long history. It is read when something went wrong, next to the app's other logs.

## Decision

- **Every record goes to `Actions.log` in the log folder**, one line per added, updated or renamed action:
  `<trigger> · <target> <state>: <text> (<detail>)`. `tauri-plugin-log` writes it as its own target with the
  main log's rotation; the main log and stdout leave it out.
- **Nothing is persisted.** The recent events stay in memory (14 days, 2000 events) only to group lines under
  their trigger and to find a line again when its state moves on. The retired `action-log.json` is removed on
  startup.
- **Settings → Privacy & Data has one row** naming `Actions.log` with Open Log Folder (`app:logs`). The writer API
  (`traced`, `log`, `sending`, `Logged::update`, …) stays as it was.
- Rejected: a CSV export from Settings (still keeps the large store and a viewer); keeping the JSON store with a
  better viewer (Settings stays the wrong place, the file keeps growing to its cap).

## Consequences

- The history is greppable text and survives as long as the log rotation keeps it; there is no Clear Log.
- `--log-level warn` (or higher) also leaves the action log out, since its records are info messages.
