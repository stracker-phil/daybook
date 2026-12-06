# 0043. The Activity tab shows TimeTracker's day read-only, as its timesheet

## Status

Accepted (2026-11-11).

Updated (2026-12-06): folded in ADR 0024 (2026-10-27, Daybook shows TimeTracker's day read-only). Its read-only
rule holds and is in the Decision; its presentation (a timeline and grouped by project) is under Rejected.

## Context

The prototype's Day Recap and activity log kept their own record of the day. Since TimeTracker owns time
([ADR 0022](0022-daybook-drives-timetracker-through-its-cli.md)), a second record would drift from it. The owner
still wants to see the day next to the todos, and looks at the same recordings in TimeTracker's Hours view every
day.

## Decision

- **Read-only.** The inspector's Activity tab shows TimeTracker's recordings and suggestions for the shown day,
  read through `recordings` and `suggestions --json`. Daybook never edits, approves or deletes recordings there.
  Day Recap is not ported; "Day Activity" opens the tab instead.
- **As TimeTracker's timesheet column.** The recorded total, then one card per recording filled in its project's
  colour (the note, project and client, the tag, the duration, taller for longer ones), suggestions as striped
  cards, a running timer as a pulsing dot. The fill and text come from TimeTracker's tokens, so a project looks
  the same in both apps.
- A click on a card shows the day in TimeTracker, where recordings are edited.

## Rejected

- **A timeline and a per-project list with click-to-copy** (2026-10-27 to 2026-11-11): a layout taken from the
  prototype's note-based recap, for copying notes and durations into timesheets. Next to TimeTracker it read
  like a note, not like the app that owns the day.

## Consequences

- The tab is empty while TimeTracker isn't running and says so.
- Rust follows TimeTracker's `watch` stream to tell the page when to reload.
- Rust builds one card per recording or suggestion (`timetracker/day/cards.rs`); `ui_state.json` has no
  `activityView` (an old key is ignored).
- When TimeTracker's card changes, this tab follows it.
