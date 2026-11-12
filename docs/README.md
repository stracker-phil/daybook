# Daybook technical documentation

These docs are for developers and coding agents working on the code. For what the app does and how to
use it, see the [project README](../README.md).

| Page | Covers |
|---|---|
| [architecture.md](architecture.md) | Design rules, process model, repository map |
| [backend.md](backend.md) | Rust core: startup, `AppState`, Tauri commands, events, CLI and single-instance IPC, window lifecycle, tray, persistence, errors, native menu, logging, content security policy |
| [frontend.md](frontend.md) | React app: boot, store, API boundary, command registry, components, overlay parts, styling, tests |
| [vault.md](vault.md) | The vault: daily-note location, sections, note ops, the journal, the writer, waiting changes, creating notes, the watcher, open todos, quick notes |
| [commands.md](commands.md) | The command bus, tools and their choices, the menu-bar menu, the app menu, global shortcuts, the palette, adding commands |
| [calendar.md](calendar.md) | Calendar access through EventKit, reading and caching events, meeting links, the day model (timeline, rows), reminders |
| [presence-and-calls.md](presence-and-calls.md) | Away (asleep, locked) and its checks, call detectors, the grace rule, permissions, joining a call |
| [slack.md](slack.md) | Slack: the token, what Slack shows (call, heads-up, status), the sender, channel messages, absence heads-ups, the sidebar line |
| [search.md](search.md) | Vault search: the index and its watcher, queries and ranking, scopes, the note preview, the search overlay, numbers |
| [scopes.md](scopes.md) | Every remote endpoint and the token scope it needs |
| [music.md](music.md) | Apple Music: entries, the scripts, the player state, the automation per context, the artist search, the overlay |
| [automation.md](automation.md) | The `daybook` CLI words, `daybook://` links and the local HTTP API: the shared actions, the grammar, the guards |
| [stage.md](stage.md) | The Stage presenter hook: transport on the HTTP API, discovery, windows and anchors, the bridge to the pages |
| [timetracker.md](timetracker.md) | TimeTracker: the CLI client, watching the timer, linking projects, what Daybook shows, the activity overlay and the current activity, check-ins, the status and calls driving the timer, the Activity tab |
| [routines.md](routines.md) | Routines and their checklist overlay, the wizard that opens routines and journal groups by itself, the scheduler's tick |
| [status.md](status.md) | Working, Break and Off: status memory, the change rule, `status_changed` and its listeners, the status and offer-off overlays |
| [windows.md](windows.md) | Every window, its level and focus rules, the overlay's open protocol, placement, material and dragging, focus hand-back, the pointer screen, what needed objc2 |
| [ux.md](ux.md) | Design language: principles, surfaces, appearance and tokens, type, components, inputs, overlays, keys |
| [testing.md](testing.md) | Unit and integration tests, the test agents, scripts that drive the app in the background |
| [adapting.md](adapting.md) | Identity, platform-specific code, common changes, conventions to keep |
| [adr/](adr/README.md) | Architecture decision records: why the design is the way it is |

Suggested reading order: architecture, then the layer you are changing, then adapting.

## Sibling apps

Daybook is one app of the owner's family and shares their stack, process and look (family catalog: the
user-level `app-blueprint` skill). When this repo has no answer yet, look there (read-only; never write to
them):

| App | Path | Take from it |
|---|---|---|
| Taskboard | `../taskboard` | the newest decisions: scripts, ship-step, demo seed, menus, palette, motion, tooltips, Settings window, CSP and navigation guard, network gateway |
| TimeTracker | `../timetracker` | SQLite through sqlx, undo as ops, the seeds and showcase, `PopUpButton`, platform date formatting, socket `watch`, the MCP server |
| DataBee | `../databee` | optional features as inline plugins, ports with fakes (`Database`, `SecretStore`), the `Secret` type |
| Launcher | `../project-launcher` | Settings search over every row, Settings → Shortcuts (Reassign, Reset), menus updated in place; Daybook reads its `launcher list --json` |


The rules in [`.claude/rules/`](../.claude/rules/) are binding for changes:
- [`testing.md`](../.claude/rules/testing.md)
- [`commits.md`](../.claude/rules/commits.md)
- [`demo-data.md`](../.claude/rules/demo-data.md)
- [`stable-controls.md`](../.claude/rules/stable-controls.md)
- [`rust-test-conventions.md`](../.claude/rules/rust-test-conventions.md)
- [`ts-test-conventions.md`](../.claude/rules/ts-test-conventions.md)
