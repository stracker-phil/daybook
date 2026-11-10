# 0043. The Activity tab shows TimeTracker's timesheet

## Status

Accepted (2026-11-11). Supersedes how [ADR 0024](0024-daybook-shows-timetrackers-day-read-only.md) presents the
day (a timeline and grouped by project, copying notes and durations); the rest of 0024 stands.

## Context

The tab drew the day as a time ray and a per-project list, a layout taken from the prototype's note-based
recap. Next to TimeTracker it read like a note, not like the app that owns the day, and the owner looks at
the same recordings in TimeTracker's Hours view every day.

## Decision

- The tab shows the day as TimeTracker's timesheet column does: the recorded total, then one card per
  recording filled in its project's colour (the note, project and client, the tag, the duration, taller for
  longer ones), suggestions as striped cards, a running timer as a pulsing dot. The fill and text come from
  TimeTracker's tokens, so a project looks the same in both apps.
- A click on a card shows the day in TimeTracker, where recordings are edited. The Timeline / By Project
  switch and click-to-copy are gone.

## Consequences

- Rust builds one card per recording or suggestion (`timetracker/day/cards.rs`); the gap and per-project rows
  are no longer computed, and `ui_state.json` has no `activityView` (an old key is ignored).
- When TimeTracker's card changes, this tab follows it.
