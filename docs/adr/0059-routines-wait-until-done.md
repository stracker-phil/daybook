# 0059. A routine that falls due waits until done; it opens only after the owner's own step

## Status

Accepted (2026-12-15).

## Context

The wizard used to open a routine's checklist or a journal group by itself when its due time started and on the
day's first Working. Both came while the owner was busy with something else: right after setting Working is when
they plan the day themselves. Closing the overlay left nothing behind, so an ignored routine was gone for the day.

## Decision

A due time, starting work and a context switch only make a routine or journal group **pending**
(`wizard/prompts.rs` `only_reminds`, `to_remind`). Pending is kept for the day in `routines.json`
(`routines/fired.rs` `Fired::mark_pending`, `Nudges`) and shows until every item is done or the owner skips it
for today (`routine:skip:<id>`, `journal:skip:<group>`; ⌘⌫ "Skip Today" in the routine overlay). The board's
reminder line follows it after the due window has ended (`reminders` `Nudge`).

Starting work reminds only after some minutes of work (`Timing::start_minutes`, default 30), counted again
after a call ends (`wizard/work_clock.rs`): the owner plans the day first, also after a meeting the day opens
with. A routine for planning the day can skip itself once today's focus list is written
(`Timing::skip_when_focus_posted`).

The overlay still opens by itself on events that follow the owner's own step (a call starting or ending, Done for
today); what it opened is pending too, so closing it early leaves the reminder. The "open when due" setting is
gone.

- Rejected: keep opening, then remind when closed early: still interrupts at the moment it falls due.
- Rejected: a macOS notification that stays: one more thing to dismiss, and Daybook's notifications are for
  failures (ADR 0057).

## Consequences

Nothing pops up unasked at a fixed time; the owner picks the moment. Pending items need a place where they are
seen without opening the Daybook window (the menu-bar title, the tray and the rail). Good moments to open a pending
routine by itself are triggers of their own: some minutes into work, and coming back to the Mac during a Break
(`break`, pending ones first).
