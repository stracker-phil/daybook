# 0033. The debug build runs on demo data

## Status

Accepted (2026-11-10). Inherited from Taskboard ADR 0011. Supersedes the "vault is shared" consequence of
[0014](0014-debug-build-has-its-own-data.md) and the debug half of [0013](0013-one-settings-model-imported-once.md).

## Context

ADR 0014 gave the debug build its own identifier, data folder, socket and grants, but it still saw the owner's
data: on its first launch it imported the Glaze prototype's settings, it read the calendar, it asked the
owner's TimeTracker for the day and opened issues in the owner's Taskboard. Screenshots, smoke runs and agents
driving the debug app could show any of it, and the repo is public.

## Decision

The debug build never reads the owner's data; each outside source has a stand-in, and a real one only on an
explicit switch:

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

## Alternatives

- **Keep the shared vault and the real tools, and take care:** what kept real notes out of screenshots so far,
  but it depends on every run remembering it.
- **A demo vault inside the debug data folder** (Taskboard's way for its data): Obsidian doesn't know such a
  vault, so the vault paths through Obsidian couldn't be tried in debug runs.

## Consequences

- Screenshots, smoke runs and agents only ever show made-up data or the scratch vault.
- Trying a change against the real calendar or TimeTracker takes a deliberate switch.
- The demo seed and the screenshot data come from one source.
