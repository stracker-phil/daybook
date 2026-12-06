# 0030. Global shortcuts only in release builds

## Status

Accepted (2026-10-27), implemented. The family catalog took it as global-shortcuts-release-only.

Updated (2026-12-06): folded in ADR 0018 (2026-10-24, global shortcuts only in debug builds while the prototype
ran); its choice is under Rejected.

## Context

From 2026-10-24 the global shortcuts were registered only by the debug build, while the Glaze prototype ran
next to the installed app. The installed Daybook now replaces the prototype, and the owner found it confusing
when the debug app, started for development, took the keys of the app they use all day.

## Decision

`shortcuts::REGISTERED` is true only in release builds. The installed app registers the global shortcuts from
Settings and the menus show their hints; the debug build registers none and shows none. Development runs the
commands through the CLI, the palette or `scripts/dev/js.sh`.

## Rejected

- **Global shortcuts only in debug builds** (2026-10-24 to 2026-10-27): both builds had imported the
  prototype's shortcuts (⌘F1, ⌃⌥⌘F, …), and while the prototype ran, whichever of the release app, the debug
  app and the prototype registered a key first would win, so the release app registered none and the debug
  app took them for testing. Left once the installed Daybook replaced the prototype: the debug app then took
  the keys of the app used all day.

## Consequences

- Settings → Shortcuts in the debug build says the keys take effect in the installed app; recording and saving
  still work there.
- Until the prototype quits, whichever app registers a key first keeps it; a key Daybook couldn't get is logged.
