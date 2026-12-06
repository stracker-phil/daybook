# 0033. The debug build is a separate app and runs on demo data

## Status

Accepted (2026-11-10). Inherited from the family catalog (debug-build-on-demo-data).

Updated (2026-12-06): folded in ADR 0014 (2026-10-24, the debug build has its own data folder and socket). Its
own identifier holds and is in the Decision; its shared vault and its import of the prototype are under
Rejected. The import itself is [ADR 0013](0013-one-settings-model-imported-once.md), now for release builds only.

## Context

The release app runs all day; the debug build is started and stopped many times while a step is built. With
one config folder both builds would share the socket, the lock and every data file: a debug launch would hand
off to a running release app (or stop it), and a debug build with half-finished code would read and write the
owner's settings and state.

A separate data folder alone still let the debug build see the owner's data: on its first launch it imported
the Glaze prototype's settings, it read the calendar and the shared vault, it asked the owner's TimeTracker for
the day and opened issues in the owner's Taskboard. Screenshots, smoke runs and agents driving the debug app
could show any of it, and the repo is public.

## Decision

**The debug build is a separate app.** It uses its own identifier, `com.philippstracker.daybook.debug`
(`IDENTIFIER` in `lib.rs`, the same as `tauri.debug.conf.json`). Everything that hangs off it is separate: the
config folder with its socket, lock and JSON files, the logs, macOS privacy grants and the launch-at-login
agent. The release app keeps running while the debug app runs; `scripts/stop-app.sh` stops only the build it is
given, `scripts/dev/js.sh` talks to the debug socket, and the debug app is driven through its own binary.

**It never reads the owner's data**; each outside source has a stand-in, and a real one only on an explicit
switch:

- **Settings:** no prototype import in debug builds (`lib.rs`). An empty debug data folder gets the demo seed
  (`demo/`): generic settings with made-up contexts, projects and links.
- **Vault:** the scratch vault `~/Obsidian/Sandbox`, never the owner's. It is registered in Obsidian, so the
  Obsidian CLI and "open in Obsidian" work in debug runs. Screenshots use a demo vault in a temp folder.
- **Calendar:** made-up events (`scripts/dev/demo/events.json`, compiled in; `dev::demo_events`);
  `DAYBOOK_REAL_CALENDAR=1` reads EventKit.
- **TimeTracker:** the stand-in `scripts/dev/demo/timetracker` as the default path; a path in the settings is
  the switch. Commands that change data are still only logged (`timetracker::client::Cli`).
- **Taskboard:** the debug Taskboard through `taskboard-debug://issue/<key>` (`jira::taskboard::DebugTaskboard`).
- **Slack and the HTTP API:** their Keychain items are named after the identifier, so the debug build has its
  own and starts without a token.
- Apple Music, call detection and the front app are read as they are; nothing of them is stored.

## Rejected

- **One identifier and data folder for both builds** (TimeTracker's way when Daybook started): debug launches
  would hand off to or stop the release app and work on the owner's files.
- **Own data folder, but the prototype imported into it and the owner's vault and tools** (2026-10-24 to
  2026-11-10): what kept real notes out of screenshots then depended on every run remembering it.
- **A demo vault inside the debug data folder** (Taskboard's way for its data): Obsidian doesn't know such a
  vault, so the vault paths through Obsidian couldn't be tried in debug runs.
- **Secrets in memory in debug builds** (Burrow's `MemorySecrets`, the family's default): the debug build's
  own Keychain items already keep the owner's tokens out, and Slack and the HTTP API stay testable across
  restarts.

## Consequences

- Trying a change never touches the owner's settings or state, and both apps can run side by side.
- Screenshots, smoke runs and agents only ever show made-up data or the scratch vault.
- Trying a change against the real calendar or TimeTracker takes a deliberate switch.
- The demo seed and the screenshot data come from one source.
