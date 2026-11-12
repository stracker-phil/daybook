# 0050. Dates and times are formatted by macOS

## Status

Accepted (2026-11-12), implemented. Inherited from the family catalog (rust-formats-time-and-dates; reference:
TimeTracker ADRs 0011/0025).

## Context

`locale.rs` read `AppleLocale` and put dates together itself: chrono's month and weekday names, and an order
and punctuation picked from a short list of languages. Times were a fixed `%H:%M` everywhere, so a Mac set to
a 12-hour clock still saw 24-hour times, and a region override (`en_US@rg=atzzzz`) was only half honored.

## Decision

- **Every date and time Daybook shows is formatted by macOS**: `NSDateFormatter` with the Mac's current
  locale, from a template it adapts to that locale (`yMMMMd`, `MMMd`, `EEEEMMMMd`, `jm`, …), in one module
  (`locale.rs` `DateLocale`). The region, its order, its punctuation and the 24-hour switch in System Settings
  apply.
- **Stored and machine times stay `HH:MM` or ISO** (state files, the CLI's JSON, arguments to TimeTracker);
  only the text on screen goes through the formatter.
- Tests format in named locales (`de_AT`, `en_US`), and `locale::system()` is `en_GB` under test, so results
  don't depend on the machine.
- Rejected: the hand-rolled order from `AppleLocale` (a list of languages that is never complete); a date
  library in the page; fixed 24-hour times.

## Consequences

- Punctuation follows macOS, e.g. "Tuesday 27 October" in British English and "Di. 27. Okt." in German; a
  12-hour clock shows "6:39 PM" with the narrow space macOS puts before AM/PM.
- chrono no longer needs its `unstable-locales` feature.
- A port to another platform replaces the formatter behind `DateLocale` (`docs/adapting.md`).
