# Backend (Rust core)

This page covers `src-tauri/`, the Rust side of Daybook. The crate is `daybook`, the library `daybook_lib`,
the binary `daybook`. There is no database: the data is small JSON files in the config dir ([ADR 0012](adr/0012-vault-and-json-no-database.md)).

## Startup

`main.rs` calls `daybook_lib::run()` (`lib.rs`):

1. **Config dir.** `config_dir()` resolves `~/Library/Application Support/<IDENTIFIER>`
   (`com.philippstracker.daybook`; no home dir: exit 2) and `burrow_core::fs::create_private_dir` makes
   it mode 0700. This happens before Tauri starts, because the CLI and the socket need the path first. Debug
   builds use `com.philippstracker.daybook.debug` (as `tauri.debug.conf.json`), so the debug app has its own
   folder, socket, lock, settings and logs and never touches the release app's
   ([ADR 0033](adr/0033-the-debug-build-runs-on-demo-data.md)). `APP_NAME` is `Daybook`, or `Daybook (Debug)` in debug
   builds; the app menu and the tray tooltip use it.
   A debug build first answers `dev seed --yes [--vault <dir>]` itself (`demo::run_cli`, refused while the
   debug app runs); once it holds the instance lock and logging runs, `demo::seed_first_run` fills an empty
   data folder with the demo seed ([ADR 0033](adr/0033-the-debug-build-runs-on-demo-data.md),
   [testing.md](testing.md)).
2. **CLI.** `cli::parse(std::env::args_os())` returns:
   - `Exit { message }`: `--version`; printed, exit 0.
   - `Run { hidden, log_level }`: no words; becomes `IpcMessage::Activate { hidden }`.
   - `Remote { message, json }`: a lone `show` or `focus`; `instance::ask` sends it to the running app and
     exits with the code it returns. With no app running it continues with its message as the launch message.
   - `Ask { message, json }`: a lone `hide`, `quit` or `status`; without a running app it exits 2 with
     `Daybook isn't running`.
   - `Words { words, json }`: anything else, for the running app ([Command tree](#command-tree)).
   - an error: printed to stderr. With `in_app` it is turned into `IpcMessage::Error`, the exit code after
     forwarding is 2, and a newly started app shows it; without (a subcommand's error) the process exits 2.
3. **Single-instance handoff.** `instance::forward_or_lock` (`instance.rs`, on Burrow's
   `instance::forward_or_lock`) hands the message to a running app (exit 0, 2 for a CLI error) or takes
   `daybook.lock` in the config dir, held for the app's lifetime (`InstanceLock`); while another process
   holds the lock without listening, both are tried again for up to 5 s (`ipc::TIMEOUT`), then it fails with
   `Another Daybook is starting but does not answer`. When the lock can't be taken at all (an I/O error), the
   launch fails (exit 2): without it a second process could open and repair the data beside the running app.
   The lock goes on to `app::start`, which needs it to bind the socket.
4. **`app::start`** (`app.rs`) builds Tauri with `remote::Bridge`, the overlay's
   `Panel`, the feature services (`calls::Calls`, `wizard::Wizard`, `presence::Presence`, `slack::Slack`,
   `music::Music`, `timetracker::TimeTrackerService`, `activity::Activity`, `rail::RailState`), the command bus
   (`bus::Commands`, filled by `commands_bus`), Burrow's `menu::MenuBar`, `tray::Shown`, `deep_link::PendingLinks`,
   `automation::link::LinkQuestions` and `http_api::HttpApi`:
   - plugins: Burrow's log plugins ([Logging](#logging)), then `burrow_tauri::log::after_logging`, whose
     setup opens the stores (`app::open_state`: the debug demo seed or the release build's prototype import,
     then `AppState::open`; an import is logged and held for the page as a launch notice, see
     [Prototype import](#prototype-import)) and manages `AppState`, so whatever they log reaches the log; then opener, the
     navigation guard (`burrow_tauri::navigation::guard`, [Content security policy](#content-security-policy)),
     dialog, deep-link, global shortcut, notification, autostart (`autostart::plugin`,
     [Launch at login](#launch-at-login));
   - `on_page_load`: when the main window's page starts loading, `launch::hold` holds launch events until it
     listens again ([Launch queue](#launch-queue));
   - `on_menu_event` → `menu::clicked` (every item's id is a command id, [commands.md](commands.md));
   - `on_window_event`: `CloseRequested` asks `window::close_requested`, which hides the window instead of
     closing it.

   Before the builder, `app::start` binds the socket (`burrow_core::ipc::bind` with the instance lock), so a
   client connecting while the app builds waits instead of finding no instance.

   Then `setup` runs: it logs the version, shows the app menu (`menu::refresh`), sends the initial launch
   message's event (`launch::send`), installs the action log, calls
   `commands::apply_settings(app, None, &settings)`, installs the vault service, search, the tray
   (`tray::install`) and the global shortcuts (`shortcuts::apply`), then each feature (calendar, presence, the
   scheduler, the wizard, status, Slack, music, TimeTracker, activity; calls after every follower subscribed;
   status rules, notifications), builds the overlay, installs the quick-notes presentation and the rail,
   applies `DAYBOOK_WINDOW_FRAME` in debug builds (`apply_dev_frame`, Burrow's `dev::window_frame` and `dev::place`), serves the socket
   (`serve_ipc`: Burrow's `ipc::serve` with `remote::Remote`; a bind error is logged and the app runs without
   handoff), registers `deep_link::listen`,
   installs Stage and the HTTP API, and shows the window in front (`window::show_main`) unless started with
   `--hidden`, which hides the Dock icon instead (`window::hide_main`). The window is declared
   `"visible": false`, so a hidden start never flashes it.

   The run loop prevents `RunEvent::ExitRequested { code: None }`, which macOS sends when the last window
   closes; an explicit `app.exit(0)` carries a code and passes. On `RunEvent::Reopen` (a Dock icon click, or
   `open` on the running app) it calls `window::show_main`. On `RunEvent::Exit` it unpublishes Stage, stops
   TimeTracker's `watch`, puts back the Slack status and music volume a call replaced (`restore_after_call`,
   at most 3 s).

### Settings side effects

`update_settings` and startup both call `commands::apply_settings(app, previous, saved)`. The decision is the
pure `settings_effects(previous, saved) -> SettingsEffects { launch_at_login }`: without `previous`
everything applies; otherwise only what changed (`changed`). `launch_at_login` goes to `autostart::apply`
(below), which changes the LaunchAgent only when its state differs; at startup this reconciles a LaunchAgent
that went missing while the setting says on. A failure is logged. Appearance and text size have no effect
outside the store; the page applies them. After a save, `settings_saved` (`commands.rs`) also re-watches the
daily notes, restarts search, re-registers changed global shortcuts, hands the rail its settings, restarts a
changed HTTP API, tells TimeTracker and calls, refreshes the tray and emits `settings_changed`.

### Launch at login

`autostart.rs` wraps Burrow's `autostart` (a LaunchAgent through `tauri-plugin-autostart`, started with
`--hidden`; the agent lives in `~/Library/LaunchAgents`). `plugin()` is `autostart::plugin_with_debug_agent`,
so the debug build has a LaunchAgent of its own named after its product name (`Daybook (Debug)`) and never
touches the installed app's. The LaunchAgent is the truth and `settings.launchAtLogin` mirrors it:
`status(app)` is `autostart::is_on`, `apply(app, enabled)` is `autostart::set` (its `AutostartError` becomes
`io` through `from_burrow_errors!`), and
`set(app, state, enabled)` applies, then saves the setting through `commands::change_settings` and returns
`status`. The agent records the bundle path at enable time: after moving the app, turn it off and on again.

A login launch runs `daybook --hidden`: the window stays invisible and the tray icon is the only sign the app
runs; a later launch or the tray shows it.

## Window lifecycle

The main window is declared in `tauri.conf.json`: label `main`, title Daybook, 1200 × 800 (minimum 900 ×
560), invisible until setup shows it, overlay title bar with hidden title, traffic lights at 20/28,
transparent background with the `sidebar` vibrancy effect (`followsWindowActiveState`). The overlay panel
(`window/panel/`) is built at setup, the Settings window (`window/settings.rs`, Burrow's `SettingsWindow`) on first use; every window (`main`,
`panel`, `settings`, `quicknotes`, `rail`, `railtip`) shares the capability `capabilities/default.json`. Window behaviour,
the overlay and focus hand-back: [windows.md](windows.md).

| Event | Result |
|---|---|
| close button / ⌘W and ⌘Q (`window:close`, `window::close_focused`), Esc in a window (`window.close`) | the window in front hides (`window::close_requested`); with the last regular window the Dock icon goes and an active Daybook hands focus to the app with the topmost visible window (`window::native::focus_topmost_app`); the tray keeps running. With the overlay in front it closes instead |
| `app:settings`, `settings:<page>`, the sidebar gear, Choose Vault… | `window::settings::open`: Burrow's `SettingsWindow::prepare` builds the window or sends it the page, then Daybook moves it to the pointer's screen, shows it in front; the Dock icon shows |
| last window closed (`ExitRequested { code: None }`) | prevented |
| "Open Daybook" (`hub:open`), a second `daybook` launch, `daybook focus`, Dock icon click (`RunEvent::Reopen`) | `window::show_main`: the Dock icon returns, the window moves to the pointer's screen, show, unminimize, focus |
| `daybook show` | `window::show_main_in_background`: shown without taking focus |
| `daybook --hidden` (launch at login) | first instance: the window is never shown and the Dock icon is hidden; running instance: nothing |
| `hub:toggle` (a global shortcut) | hides the window when it is in front, else `window::show_main` |
| "Quit Daybook" (`app:quit`, no key) in the menu-bar menu and the palette | `app.exit(0)` |

`show_main_in_background` emits `window_opened` when the window was hidden before (`main_visible`).
`window/mod.rs` never sets the window theme, so its native appearance follows macOS (the page draws every surface
opaquely). `bring_to_front` does nothing with `DAYBOOK_BACKGROUND=1` in debug builds (Burrow's `dev::background`).

## AppState

`state.rs`. Tauri manages it; every command receives it as `State<'_, AppState>`. Each store locks inside
itself. Panics unwind ([ADR 0005](adr/0005-panic-unwind.md)), so code takes `std::sync` locks with `lock::MutexExt::lock_unpoisoned` and
`lock::RwLockExt::{read_unpoisoned, write_unpoisoned}` (`lock.rs` re-exports Burrow's `lock`).

| Field | Type | Holds |
|---|---|---|
| `settings` | `SettingsStore` | `settings.json` |
| `keybindings` | `KeybindingsStore` | `keybindings.json`, the page's key overrides |
| `ui_state` | `UiStateStore` | `ui_state.json` |
| `launches` | `LaunchQueue` | launch events held until the page listens (Burrow's `launch::LaunchQueue<LaunchEvent>`) |
| `notes` | `Arc<DailyNotes>` | the vault service: `pending-entries.json`, the writer, the watcher ([vault.md](vault.md)) |
| `contexts` | `Contexts` | `context.json`, the current context, the work-hours check |
| `statuses` | `Statuses` | `status-memory.json`, today's status ([status.md](status.md)) |
| `slack` | `SlackFiles` | `slack-shown.json`, `day-message.json` ([slack.md](slack.md)) |
| `music_held` | `JsonStore<Option<Lowered>>` | `music-held.json`, the volume a call lowered ([music.md](music.md#automation)) |
| `fired` | `routines::Fired` | `routines.json` ([routines.md](routines.md#the-wizard)) |
| `todos` | `todos::NotesIndex` | the open todos of the vault, in memory ([vault.md](vault.md#open-todos)) |
| `quick_notes` | `QuickNotes` | the editor's topic and presentation, its frame in `quick_notes.json` |
| `search` | `search::Search` | the in-memory vault index ([search.md](search.md)) |
| `links` | `links::Links` | today's events for the link rules |
| `jira` | `JiraTickets` | `jira-tickets.json` |
| `launcher` | `Launcher` | the Project Launcher tool and its cached list |
| `check_in_pause` | `CheckInPause` | `checkins.json` ([timetracker.md](timetracker.md#check-ins)) |
| `current_activity` | `CurrentActivity` | `activity.json`, the project and note picked last |
| `action_log` | `Arc<ActionLog>` | `Actions.log` in the log folder ([Action log](#action-log)) |

Managed beside it: `remote::Bridge` (requests waiting for the page), `window::panel::Panel` (the overlay),
`bus::Commands` (the command bus), `calls::Calls`, `wizard::Wizard`, `presence::Presence`, `slack::Slack` (the
Slack client, token and live state), `music::Music`, `timetracker::TimeTrackerService`, `activity::Activity`,
`rail::RailState`, `tray::Shown` (what the menu-bar item shows), `deep_link::PendingLinks`
and `http_api::HttpApi`.

## Tauri commands

Registered in `handlers.rs` (`handlers()`, one `generate_handler!` list; the dev commands carry
`#[cfg(debug_assertions)]`). Commands stay thin; logic lives in
its module. A sync command runs on the main thread, so one that touches a file, spawns a program or asks the
system is `async` and does that work through `error::blocking` (the blocking pool). The table lists the app-wide ones; each feature page lists its own: journal, quick notes, todos and
the vault ([vault.md](vault.md#commands)), routines ([routines.md](routines.md)), music
([music.md](music.md#commands)), search ([search.md](search.md)), TimeTracker and activity
([timetracker.md](timetracker.md)), Stage ([stage.md](stage.md)), the rail and the overlay
([windows.md](windows.md#commands-and-events)).

| Command | Args | Returns | Errors |
|---|---|---|---|
| `get_settings` | – | `Settings` | – |
| `update_settings` | `patch`: the top-level parts of `Settings` that changed, merged into the stored ones (`Settings::patched`); `launchAtLogin` is ignored (only `autostart_set` changes it) | `Settings` (repaired by `from_json`); emits `settings_changed` | `io`; `invalidInput` for a bad Jira URL or prefix |
| `get_keybindings` / `keybinding_edit` | – / `edit: KeyEdit` (Burrow's `ShortcutEdit`: set, clear or reset, with the commands that lose the key) | `Keybindings` (as stored); `keybinding_edit` applies the edit in one write and emits `keybindings_changed` | `io`, `invalidInput` |
| `get_ui_state` / `set_ui_state` | – / `ui: UiState` | `UiState` | `io` |
| `autostart_set` (`autostart.rs`) | `enabled: bool` | `bool`: whether the LaunchAgent is installed now; also saves `settings.launchAtLogin` | `io` |
| `autostart_status` (`autostart.rs`) | – | `bool`: whether the LaunchAgent is installed | – |
| `open_log_folder` | – | – | `io` |
| `open_url` | `url: String` | – | `invalidInput` unless `http(s)` written with `://` and a host, without credentials, blanks or control characters (`burrow_core::links::is_web_url`) |
| `log_frontend_error` | `message: String` | – | – |
| `launch_listen` | – | – (the page listens: held launch events arrive as `launch` events, waiting links run) | – |
| `choose_folder` | – | `string \| null` (the folder panel, which can create a folder; `null` when cancelled) | `io` |
| `context_state` (`contexts/mod.rs`) | – | `ContextState` | – |
| `hub_view` (`hub/mod.rs`) | `day: string \| null` (`YYYY-MM-DD`, today when null) | `HubView`: the day, its weekday and date, the board's title (a greeting today), the closest days with a note (`hub/days.rs` `adjacent_days`; today always counts), the sidebar's tool rows, today's status, the reminder (today only), the day's events ([calendar.md](calendar.md#the-day-model)), focus, routines and journal, the note's topics and every open todo ([vault.md](vault.md#open-todos); `hub/index.rs`) | `invalidInput` for a malformed day |
| `calendar_info`, `calendar_request_access`, `calendar_join` (`calendar/mod.rs`) | – / – / `url` | `CalendarInfo` / `CalendarAccess` / – ([calendar.md](calendar.md)); `calendar_join` joins through `calls::join` ([presence-and-calls.md](presence-and-calls.md#joining)) | `calendar_request_access`: `io` when the privacy settings don't open; `calendar_join`: `invalidInput` unless a join link |
| `slack_info`, `slack_connect`, `slack_test`, `slack_disconnect` (`slack/commands.rs`) | – / `token` / – / – | `SlackInfo` / `SlackIdentity` / `SlackIdentity` / – ([slack.md](slack.md#commands)) | `slack_connect`: `invalidInput`, `network`, `io`; `slack_test`: `notFound`, `network` |
| `calls_info`, `calls_request_access`, `calls_pick_app` (`calls/mod.rs`) | – / `permission` / – | `CallsInfo` / whether Accessibility is allowed / `AppRef \| null` ([presence-and-calls.md](presence-and-calls.md#commands)) | `calls_request_access`: `io`; `calls_pick_app`: `invalidInput` for anything but an app |
| `shortcut_overview` (`shortcuts/overview.rs`) | – | `ShortcutOverview`: whether this build registers global shortcuts, the global shortcuts of the commands that exist (action, command, title, help), the app menu's keys (`burrow_tauri::menu::MenuShortcut`, typed from `@burrow/ui`) | – |
| `run_command` (`bus/app.rs`) | `id: String` | – (runs a bus command, [commands.md](commands.md)) | `notFound` (unknown), `invalidInput` (disabled), the command's error |
| `palette_query`, `palette_run` (`palette/mod.rs`) | `query` / `command` | `PaletteResults` / – ([commands.md](commands.md#palette)) | `palette_run`: `notFound` |
| `shortcuts_pause` (`shortcuts/mod.rs`) | `paused: bool` | – (global shortcuts and the app menu's keys step aside) | – |
| `remote_reply` (`remote.rs`) | `id, result, error` | – | – |
| `diagnostics_get` (`diagnostics/mod.rs`) | – | the groups of Settings → Diagnostics | – |
| `automation_info` (`automation/mod.rs`), `automation_new_token` (`http_api/mod.rs`) | – | `AutomationInfo` (the `daybook` command, the HTTP API's state, token, base URL and examples, Stage's file and register command) / the new API token, which the running server takes at once ([automation.md](automation.md)) | `io` |
| `daily_note_open`, `vault_info` (`vault/commands.rs`) | see [vault.md](vault.md#commands) | | |
| `status_set` (`status/mod.rs`) | `status, message, endOfDay: "done" \| "incomplete" \| null, endOfDayList: string \| null` | – (posts the end-of-day list going Off, sets today's status, closes the status overlay) | `io`, `network` |
| `focus_info`, `focus_save`, `focus_send` (`focus/mod.rs`) | – / `body` / `body` | `FocusInfo` / – / – ([slack.md](slack.md#the-days-message)) | `invalidInput` (over 8000 characters; `focus_send` when not shared or already sent), `notFound` (Slack not connected), `network`, `io` |
| `panel_close`, `panel_session`, `panel_ready`, `panel_painted`, `panel_set_height`, `panel_keep_open` (`window/panel/commands.rs`) | see [windows.md](windows.md#commands-and-events) | | |
| `dev_edit_today_note` (`dev.rs`, debug builds only) | `op: NoteOp` | `WriteOutcome` | as `edit_today` |
| `dev_wizard_fire` (`dev.rs`, debug builds only) | `reason, at` | – (gives the wizard a chance as if `reason` happened at `at`, [routines.md](routines.md#the-wizard)) | `invalidInput` |

**Adding a command:** write it in its module (or `commands.rs` for app-wide ones), register it in
`handlers.rs`, export its types with ts-rs (`#[ts(export, export_to = "src/api/types.gen.ts")]`, then
`bun run types`; [ADR 0004](adr/0004-generated-ipc-types.md)), add the wrapper to `src/api/index.ts` ([ADR 0002](adr/0002-ipc-in-api-files.md)) and a default to
`src/test/apiMock.ts`.

## Events to the page

`events.rs` names every event, so all emitting goes through one place.

| Constant | Name | Payload |
|---|---|---|
| `LAUNCH_EVENT` | `launch` | one `LaunchEvent`, to the main window once its page listens (`launch_listen`) |
| `REMOTE_EVENT` | `remote` | `RemoteEvent { id, request }`, answered with `remote_reply` |
| `WINDOW_OPENED_EVENT` | `window_opened` | none; `window::show_main_in_background` showed the hidden window |
| `PANEL_SESSION_EVENT` | `panel_session` | to the overlay window: the `PanelSession` to render, `null` once it closed ([windows.md](windows.md#the-overlay)) |
| `NOTE_CHANGED_EVENT` | `note_changed` | `NoteChanged { day }`: today's note, the waiting changes or another daily note changed ([vault.md](vault.md#watcher)) |
| `ROUTINES_CHANGED_EVENT` | `routines_changed` | –: today's pending or skipped routines and journal groups changed ([routines.md](routines.md#the-wizard)) |
| `CONTEXT_CHANGED_EVENT` | `context_changed` | `ContextChanged { id }`: another context became current |
| `CALENDAR_CHANGED_EVENT` | `calendar_changed` | none; an event, a calendar or the calendar access changed ([calendar.md](calendar.md#reading-events)) |
| `SLACK_CHANGED_EVENT` | `slack_changed` | none; what Slack shows or the connection changed ([slack.md](slack.md)) |
| `CALL_CHANGED_EVENT` | `call_changed` | none; a call started, changed or ended ([presence-and-calls.md](presence-and-calls.md#calls)) |
| `STATUS_CHANGED_EVENT` | `status_changed` | `StatusChanged`: today's status changed; Rust features listen too ([status.md](status.md#status_changed)) |
| `MUSIC_CHANGED_EVENT` | `music_changed` | `MusicState`: what Music plays or which entry plays changed ([music.md](music.md)) |
| `TIMER_CHANGED_EVENT` | `timer_changed` | `TimerChanged`: TimeTracker's state or its timer changed ([timetracker.md](timetracker.md)) |
| `ACTIVITY_CHANGED_EVENT` | `activity_changed` | none; TimeTracker's day changed, so the Activity tab reads `timetracker_day` again |
| `OPEN_SETTINGS_EVENT` | `open_settings` | to the Settings window: the id of the page to show (a window built for a page reads it from `?page=` instead) |
| `TOGGLE_INSPECTOR_EVENT` | `toggle_inspector` | to the Daybook window: none; shows or hides the inspector (`view:toggleInspector`) |
| `SHOW_ACTIVITY_TAB_EVENT` | `show_activity_tab` | to the Daybook window: none; shows the inspector on its Activity tab |
| `QUICK_NOTE_TARGET_EVENT`, `QUICK_NOTE_PRESENTATION_EVENT` | `quick_note_target`, `quick_note_presentation` | to the quick-notes editor: none (another topic was chosen; save and reload) / `QuickNotePresentation` ([windows.md](windows.md#quick-notes-editor)) |
| `RAIL_MODEL_EVENT`, `RAIL_SHOWN_EVENT`, `RAIL_POINTER_EVENT` | `rail_model`, `rail_shown`, `rail_pointer` | to the rail window: the `RailModel`, a `RailShown`, a `RailPoint` or `null` ([windows.md](windows.md#the-rail)) |
| `RAIL_TIP_CONTENT_EVENT`, `RAIL_TIP_PLACED_EVENT`, `RAIL_TIP_HIDDEN_EVENT`, `RAIL_TIP_POINTER_EVENT` | `rail_tip_content`, `rail_tip_placed`, `rail_tip_hidden`, `rail_tip_pointer` | to the tooltip window: the `RailTipContent`, a sequence, a sequence, a `RailPoint` or `null` |
| `KEYBINDINGS_CHANGED_EVENT` | `keybindings_changed` | the saved `Keybindings`, so the other window takes them |
| `SETTINGS_CHANGED_EVENT` | `settings_changed` | the saved `Settings`, after every `update_settings` and `autostart_set` |

## Launch queue

`launch.rs`, on Burrow's `launch::LaunchQueue`. A launch message may arrive before the page listens (the
launch that starts the app, a deep link that starts it), so its `LaunchEvent` waits in `AppState.launches`
until the page calls `launch_listen` (`useLaunchEvents`, [frontend.md](frontend.md)); then held events reach
the main window as `launch` events in the order sent, and later ones go straight through. When the main
window's page starts loading again, `on_page_load` calls `launch::hold`, so a reload misses nothing.

- `LaunchEvent` (tagged by `type`): `error { message }`, `notice { message }` (something that went fine and
  the user should know: the prototype import's report, a settings file moved aside) and `activate`.
- `LaunchEvent::from_message(message)`: `Error` becomes `error`; `Activate { hidden: false }` and
  `Show { .. }` become `activate`; anything else, a hidden activation included, is `None`.
- `launch::queue(app, message)` sends the message's event (`launch::send`) and shows the window
  (`window::show_main`) unless the message is `Activate { hidden: true }`. `launch::hold_for_page(queue,
  event)` holds a notice while the state opens, before any page exists.

## CLI and single-instance handoff

The `daybook` command is the app binary. Without a subcommand it starts the app, or activates the running
one; every subcommand is a second process that sends one request over the socket, prints the reply and exits
([ADR 0008](adr/0008-cli-asks-the-running-app.md)).

### Command tree

`cli/mod.rs` (clap derive) keeps only the flags: `--hidden` (start without the window), `--log-level
<error|warn|info|debug|trace>`, `--json`, `-h/--help`, `--version`. Everything else is a list of words
(`CliOutcome::Words { words, json }`) that the running app parses, because only it knows every command and its
choices (`cli/grammar.rs` parses them, `cli/help.rs` writes the help; both pure): the binary sends
`IpcMessage::Cli { words, json }` (`instance::ask_words`, 30 s) and prints the
`CliReply { code, stdout, stderr }` it gets back. A lone `show` or `focus` stays `Remote` and
starts Daybook when none runs; any other word without a running app prints "Daybook isn't running" and exits 2,
and `help` then prints the own words offline (`help_without_app`). The grammar, the help and the action words are
in [automation.md](automation.md#the-cli).

`cli/reply.rs`: `CliReply::print`, `json`, `usage` (exit 2), `failed` (exit 1) and `action_reply`; `report_text`
is the human text of `daybook status` (one fact per line, so scripts can grep):

```
Daybook 0.1.0
window: hidden          (window: visible)
```

**Exit codes:** 0 ok; 1 the app answered with an error; 2 bad words, Daybook is not running, or the running app
could not be reached.

### Socket and protocol

The socket is Burrow's `ipc` (`docs/crates.md` in Burrow); `ipc.rs` holds Daybook's side of the wire: the
messages, `IpcError` and the timeouts. `remote::Remote` is the `ipc::Handler`.

- **Socket:** a Unix domain socket at `<config dir>/daybook.sock`, mode 0600 in a 0700 dir, bound only by the
  holder of the instance lock. Peers with another uid are refused; at most 32 connections are served at once,
  more are closed unanswered.
- **Protocol:** one line of JSON per connection, at most 64 KiB, within 5 s (`ipc::TIMEOUT`). Any process
  of the same user may speak it:
  - one-way (a bare `IpcMessage`): answered with `ok\n` before it is handled (`ipc::try_forward`);
  - request (`{ id, message }`, sent by `ipc::request` with a fresh uuid; `instance::ask` and `ask_words`):
    answered once handled with one `{ id, ok, result, error }` line, `error` being `IpcError { kind, message }`
    (`kind` as in [Errors](#errors)). An answer that is no reply to the request (`ipc::is_unusable_reply`)
    prints that the running app may be older than the command.

  ```
  → {"id":"7f0c…","message":{"type":"status"}}
  ← {"id":"7f0c…","ok":true,"result":{"version":"0.1.0","windowVisible":false},"error":null}
  ```

  A line that is no message this build knows is answered with `ipc::unknown_request` (Burrow's `IpcError::unknown_request`, `invalidInput`,
  under the request's id when it has one); oversized, incomplete or late lines get no answer.
- **Launch outcomes** of `forward_or_lock`: forwarded (exit 0, 2 for a CLI error), owner (start the app), the
  running app refused the message or could not be asked, such as a timeout (print and exit 2, so a hung
  instance never leads to a second one).
- **Messages** (`IpcMessage`, tagged by `type`, camelCase): `activate { hidden }`, `error { message }`,
  `show { focus }`, `hide`, `quit`, `status`, `cli { words, json }` (30 s, `IpcMessage::reply_timeout`), and
  `eval { js }` (debug builds only, sent by `scripts/dev/js.sh`). `IpcMessage::kind` names each for the log.
- **Stale sockets:** `bind` removes a leftover socket file only when connecting to it is refused; it refuses
  to bind while a listener is alive.

### Dispatch

`remote::handle(app, message)` maps each message to the module that does it; it is the one table to extend.
Every message is logged by type (`IpcMessage::kind`, never the contents).

| Message | Does | Result |
|---|---|---|
| `activate`, `error` | `launch::queue` ([Launch queue](#launch-queue)) | `null` |
| `show { focus }` | `window::show_main`, or `show_main_in_background` without `focus` | `null` |
| `hide` | `window::hide_main` | `null` |
| `quit` | `app.exit(0)` 200 ms after replying (`burrow_tauri::remote::quit_after_reply`, `burrow_core::remote::QUIT_DELAY`), so the reply reaches the sender | `null` |
| `status` | `remote::status_report` | `StatusReport` |
| `cli { words, json }` | `automation::cli::answer`: parses the words and runs the action or command | `CliReply` |
| `eval { js }` | Burrow's `dev::eval` ([Dev hooks](#dev-hooks)) | `null` |

A message that starts the app is sent to the launch queue in `setup` instead, so `show` and `focus` reach
the page as `activate` once it listens.

### Requests the page answers

`remote.rs`: `Bridge::ask(app, request)` emits `remote` with a fresh id (`pending::PendingReplies`) and waits
up to 4 s (`REPLY_TIMEOUT`, below the IPC client's 5 s) for `remote_reply`; no window, a dropped request and
a timeout each become an `io` error naming it. `remote_reply` with `error` set is a failure; a late or
unknown id is logged at debug. `RemoteRequest` (tagged by `type`) has no variants: the bridge is ready, nothing asks the page yet.
`src/commands/remote.ts` (`answerRemote`) always replies, with an error for a request it does not know.

`pending` is Burrow's (`burrow_core::pending`, re-exported in `lib.rs`): `PendingReplies<T>::ask(timeout, send)`
hands `send` the id and waits; `answer(id, reply)` is `false` when nothing waits for that id. `NoReply` is
`NotSent(e)`, `Dropped` or `TimedOut`.

### Deep links

`deep_link.rs`: `listen` registers `on_open_url` for `daybook://` (debug builds claim
`daybook-debug://` in `tauri.debug.conf.json`, so the two builds never take each other's links). `parse_link(url)`
(pure) reads `daybook://<action>?<params>` (no host means `show`; a path is an error; a repeated parameter's last
value wins) and runs `automation::run`. Links wait in `PendingLinks` until the page has loaded
(`page_ready`, called from `launch_listen`). A failure shows a notification ("Daybook couldn’t do that",
`<action>: <message>`); a link never opens a window to report an error ([automation.md](automation.md#links)).

## Contexts and projects

**Contexts** (`contexts/`). The contexts themselves are in the settings; `context.json` (`Active { id, setAt }`,
imported from the prototype's `mode.json`) says which is current. `contexts::current` is the stored one, else the
first; `Contexts` (in `AppState`) reads and sets it and gives the current context's features and
`current_projects(settings)`.

- **Switching.** `mode:<id>` (a family, needs a vault) switches by hand and closes the switcher if it made the
  switch; `context:switch` opens the switcher overlay (`context` view). A switch saves `context.json`, logs,
  emits `context_changed` (`ContextChanged { id }`), refreshes the menu-bar item, whose title starts with
  the current context's emoji, and hands the rail `Rail::in_context` (the edge only where the context's
  `railAtEdge` is on). Leaving the status behind while Working offers Off instead of closing the
  switcher ([status.md](status.md#offer-off)).
- **Work hours.** `contexts::apply_schedule` runs on the scheduler's tick ([routines.md](routines.md#the-scheduler)). `AutoSwitch::check` (`contexts/schedule.rs`, pure)
  switches to the first context with auto-switch whose work hours contain now, when they start; a switch by
  hand holds until the next start, and nothing happens when they end. On the first check after launch, hours
  that started after the last switch still win. Hours whose end is before their start run past midnight. An
  automatic switch shows a notification ("Switched to Nexo", "Was Personal.").
- `context_state` returns the switcher's `ContextState { contexts: [{ id, title, color }], current }`;
  `context_title` (and `Context::title`) is "🐈 Personal".

**Projects** (`projects/`, pure). `current_projects(projects, context)`: the active projects with no contexts or
with the current one. It is the only source for offering, picking or matching a project. `meeting_project(title,
projects)`: the first whose name or meeting word is in the title, ignoring case. `project_groups` lists their
Launcher projects (the Projects tool), the current project first. `follow_projects` runs in `update_settings`:
links bound to a project follow its rename in place, and a removed project is dropped from them.

## Links, Jira and Project Launcher

The three quick-access tools; each has a module, an overlay and a Settings page.

**Links** (`links/`). `rules::placement(now, links, context, events, project)` (pure) splits
`settings.links` into Now and More. A link is in Now when every rule it sets holds: its contexts include the
current one, one of its projects is the current project (ignoring case; there is none until the TimeTracker
timer is known, so project rules match nothing yet), its weekdays (0 = Sunday) include today, `from <= now < to`
for its time. A link with a meeting (`event`) also needs its window open over today's events whose title contains
the text: `until_end` until the last of them ends, `during` while one runs, `before` from `leadMinutes` before a
start until its end. Event links come first in Now. A link without any rule is in Now only when it is `pinned`.
Everything else is in More, in Settings order. `link_title` names a link without a title: the URL's host,
"Obsidian link", or the note's name. `Links` keeps today's events (refreshed on the scheduler's tick, a calendar
change and `links_view`) so the split is computed on demand: `ToolState.links_now`/`links_more` (menus, palette)
and `links_view` (the overlay). `link:<target>` (the target percent-encoded, `tools::link_command`) opens only a
target that some link has, after closing the overlay with focus handed on (`vault::commands::open_target`).

The overlay edits the list (`links/commands.rs`, [ADR 0055](adr/0055-links-are-edited-in-their-overlay.md)): the
pure edits are in `links/edit.rs`, `links/target.rs` `normalized` reads a typed target (`example.com/x` becomes
`https://…` unless it exists in the vault), and everything saves through `change_settings`.

**Jira** (`jira/`). `key::parse_issue_key(input, prefix)` (pure) reads `6805` (with the default prefix),
`qrs-6805` or a link (`…/browse/QRS-6805?focus=1`) as `QRS-6805`; `issue_key` refuses an input that names no
issue, `browser_url` adds the key to `jira.baseUrl`. `checked_settings` validates `jira` when settings are saved
(an `https://` URL, a prefix like `QRS`). `jira_open(input)` opens the issue (the overlay closes first, only once
the key is valid) through `route::open_route`: in Taskboard (`taskboard::Taskboard` runs `taskboard open <KEY>`,
found in the same folders as `launcher`; a debug build's `DebugTaskboard` opens `taskboard-debug://issue/<KEY>` instead, [ADR 0033](adr/0033-the-debug-build-runs-on-demo-data.md)), or in the browser when Taskboard is missing or fails and a Jira URL is
set ([ADR 0031](adr/0031-jira-issues-open-in-taskboard.md)); the action log says which. In a
context with the Jira feature the key is remembered in `JiraTickets` (`jira-tickets.json`: day → keys, the last
15 days kept). Today's keys, newest first, are `ToolState.tickets`; `jira_suggestions` gives the last 7 days for
the overlay.

**Project Launcher** (`launcher/`). Each Daybook project lists Launcher projects (`launcherProjects`).
`Launcher` (`launcher/tool.rs`) runs the `launcher` command line tool, found in `process::user_tool_folders`
(`~/.local/bin`, `/usr/local/bin`, `/opt/homebrew/bin`; an app doesn't get the login PATH): `list --json` (parsed by `parse::parse_projects`,
cached for 60 s, only for Settings because it may start Project Launcher) and `open <id>`. Without the tool,
`launcher_projects` answers `found: false` and Settings shows how to install it.

| Command | Args | Returns |
|---|---|---|
| `links_view` | – | `QuickAccess { now, more, context, project }`: `LinkItem { title, target, command, index, link }` |
| `links_check` | `text` | `LinkCheck { target, problem, title, url, existing }`: what a typed target would be saved as |
| `links_add`, `links_replace`, `links_remove`, `links_restore`, `links_move` | `link`; `index`, `original` and `link`; `index`, `original`; `index`, `link`; `index`, `original`, `step` | `LinkEdit { view, index }`; `invalidInput` when another link is at `index` now |
| `projects_view` | – | `ProjectGroup[]`: a Daybook project and its `LauncherRow { id, name, command }` |
| `jira_open` | `input` | the key; `invalidInput` for an unreadable input or without Taskboard and a Jira URL, `io` when Taskboard failed and there is no URL |
| `jira_suggestions` | – | the keys of the last 7 days, today's first, newest first |
| `launcher_projects` | `fresh` | `LauncherProjects { found, projects: LauncherProject { id, name, archived }[], error }` |

## Tray

`tray.rs`: `tray::install(app)` builds the menu bar item `main` from `icons/tray/tray.png` (36 px, the menu bar's
18 pt icon height) as a template image (macOS tints it for the menu bar), tooltip `APP_NAME`, menu on click.
Its title and menu come from `menu::model`. `tray::refresh` computes them; the menu goes through
`menu::tray_spec` (a flat `MenuSpec`, submenus by position) to its own Burrow `MenuBar::tray`, which changes
labels, enabled and checked states item by item, refills a submenu in place and rebuilds the menu only when
its items or keys change, since every new menu makes macOS redraw it
([ADR 0045](adr/0045-menus-are-updated-in-place.md)). The title is set on the main thread only when it
differs. `tray::Shown` holds that `MenuBar`, the shown title and entries, and the turns that drop a state
older than the shown one. Item ids are command ids, so clicks run through `menu::clicked`, which also has
the `MenuBar` put back a check item macOS ticked by itself (`tray::clicked`). The rail's right-click builds
the same entries as a one-off native menu (`tray::context_menu`). The menu's contents: [commands.md](commands.md#menu-bar-menu).

## Persistence

Everything lives in the config dir, `~/Library/Application Support/com.philippstracker.daybook/` (debug
builds: `….daybook.debug/`). JSON
stores wrap Burrow's `JsonStore<T>` (`burrow_core::json_store`, re-exported as `store::json_store`): the
parsed value behind an `RwLock`, with `read(|t| ..)`, `update` and `update_async(|t| ..) -> Result<R, SaveError>`
(`SaveError` becomes `AppError` through `error.rs`). `update_async` runs on a blocking thread: under a write gate
it applies the closure to a clone, saves the clone and only then swaps it in, so a failed save leaves memory
unchanged; a clone that serializes as before is not written. `JsonStore::open_with` normalizes the loaded value
(settings use `Settings::sanitized`, keybindings `keybindings::sanitize`); the file gets it with the next change.
The file itself is Burrow's `JsonFile` (`store::json_file`), which:

- writes pretty-printed JSON to `<name>.<random>.tmp` (mode 0600, created new, so a planted link is never
  written through; `burrow_core::fs::write_atomic`, also used by `stage/discovery.rs`), syncs it, renames it
  over the target and syncs the folder;
- loads defaults when a file is missing;
- moves a file it cannot read or parse aside to `<name>.<UTC yyyymmddTHHMMSS>.corrupt` (with a counter when
  taken) and logs a warning naming the file by its name and the error by its kind. If that rename fails, the
  file is poisoned: `save` refuses with `SaveError::Unreadable` (`AppError::Io`) instead of overwriting it.

| File | Contents |
|---|---|
| `settings.json` | `Settings` ([Settings](#settings)) |
| `keybindings.json` | `{ "commandId": "Mod+Shift+X" \| null }` overrides; `null` unbinds ([Key bindings](#key-bindings)) |
| `ui_state.json` | `UiState` (`store/ui_state.rs`): `sidebarHidden`, `inspectorHidden`, `hidePastEvents`, `collapsedTodoGroups` (the folded todo groups), `inspectorTab` (`todos`, `activity`); missing keys take the defaults, unknown keys stay in the file; written at most every 500 ms (`coalescing`), and what waits on quit (`RunEvent::Exit`) |
| `daybook.sock`, `daybook.lock` | single instance |
| `context.json` | `Active { id, setAt }`, the current context (`contexts::Contexts`) |
| `status-memory.json` | `StatusMemory { date, status, since, workedToday }`, today's status (`status::Statuses`, [status.md](status.md)) |
| `routines.json` | `{ date, fired }`, the once-a-day wizard triggers that fired today (`routines::Fired`, [routines.md](routines.md#the-wizard)) |
| `jira-tickets.json` | `jira::tickets::JiraTickets`: the Jira keys opened per day, the last 15 days ([Links, Jira and Project Launcher](#links-jira-and-project-launcher)) |
| `pending-entries.json` | note changes waiting for their daily note (`vault::pending::Pending`, [vault.md](vault.md#todays-note-and-waiting-changes)) |
| `slack-shown.json`, `day-message.json` | what Slack shows as Daybook set it; the day's first Working message (`slack::SlackFiles`, [slack.md](slack.md)) |
| `music-held.json` | the music volume a call lowered, until it is back (`AppState::music_held`, [music.md](music.md#automation)) |
| `checkins.json` | `{ pausedOn }`, "Pause Check-ins Today" (`activity::pause::CheckInPause`) |
| `activity.json` | `{ day, activity: { project, note } }`, the project and note picked last (`activity::current::CurrentActivity`) |
| `quick_notes.json` | `{ frame }`, the quick-notes editor's frame (`quick_notes::QuickNotes`) |

### Settings

`store/settings/` holds Daybook's whole configuration as one model
([ADR 0013](adr/0013-one-settings-model-imported-once.md)): `mod.rs` (`Settings`, `from_json`, `sanitized`),
`store.rs` (`SettingsStore`, `SETTINGS_FILE`), `read.rs` (readers for untrusted JSON, the port of the
prototype's `config/primitives.ts`), `defaults.rs` (the starting contexts, projects, journal groups,
routines and reminders), one module per group, and `rules/` (the repair rules' tests, one file per group,
with the prototype's normalizer tests in `config_normalize_port.rs` and `rail_port.rs`):

| Key | Module, type | What |
|---|---|---|
| `lightScheme`, `darkScheme`, `accent`, `textSize`, `launchAtLogin` | `types.rs` | appearance and launch at login (below) |
| `vault` | `vault.rs`, `Vault` | `path`, `name` (for the Obsidian CLI), `obsidianCliPath` |
| `dailyNote` | `vault.rs`, `DailyNote` | fallback folder and format, the notes heading, the journal, focus and plan sections (`SectionPlacement`), their `order` |
| `search` | `vault.rs`, `Search` | named `scopes` and `exclude`d folders |
| `statusMessages`, `slack`, `endOfDay`, `focus`, `statusRules` | `slack.rs` | channel messages per status, the Slack status per status (`StatusMap<SlackStatus>`) and `manualWorkflows`, the end-of-day check, the focus list, absence heads-ups |
| `meetings`, `joining` | `calls.rs` | call `detection` and its app `rules` (built in: Zoom, Teams, Meet), what joining starts and opens |
| `projects`, `contexts` | `contexts.rs` | `Project` (Slack emoji, active, contexts, meeting keywords, `launcherProjects`), `Context` (features, colour, work hours, auto-switch, calendars, check-in minutes, `ContextMusic`, `railAtEdge`) |
| `music` | `music.rs`, `MusicEntry` | what the Music tool plays |
| `journal`, `routines`, `reminders` | `workflows.rs` | journal groups, routines (both with `Timing`), reminder rules |
| `links`, `jira` | `links.rs` | quick links with their rules, the Jira base URL and prefix |
| `rail` | `rail.rs`, `Rail` | the rail's edges, look, delays and tooltips |
| `tools`, `hotkeys`, `api`, `timeline` | `shell.rs` | tool placement and order, global shortcuts (`ctrl+alt+cmd+a`; `""` is none), the HTTP API (off by default), the day timeline's hours |
| `timetracker` | `timetracker.rs`, `TimeTrackerSettings` | the `timetracker` tool's `path`, whether projects were `linked` by name once, whether the status drives the timer (`statusTimer`) ([timetracker.md](timetracker.md)) |

Everything is camelCase. `Settings` derives `Serialize` and `TS` only; its `Deserialize` hands any JSON to
`Settings::from_json`, which ports the prototype's `config-normalize.ts`, `app-settings.ts` and
`rail-settings.ts` rule by rule: a part of the wrong type gets its default, a list keeps its valid items
(an empty list stays empty), text is trimmed, numbers are clamped or replaced, ids are made unique (`work`,
`work-2`), a context without a colour takes the next one of the palette, a context's start music must exist,
ids of removed contexts leave the lists of projects, routines and links (`forget_removed_contexts`; an emptied
list means every context),
every routine and journal group has exactly one reminder rule, and a section or tool added later is placed
after the one it follows by default. Loading a file and every `update_settings` from the page take this one
path, so nothing the page or a hand edit sends can break the app, and only a file that is no JSON object is quarantined.
`sanitized()` repairs a value built in Rust the same way (a round trip through `from_json`). Unknown top-level keys
stay in the file on a save (`Settings` skips them as `IgnoredAny`, so Burrow's `JsonStore` writes them back), so a newer version's settings survive an older build. `SettingsStore::update` returns `(previous, saved)` from one lock; every save emits
`settings_changed` with the saved settings. Code that changes a part of the settings goes through
`SettingsStore::change` (`commands::change_settings` applies the result): the edit runs on the current settings
under the store's lock, so a save in between is never overwritten by an older copy (`update_settings` merges the
page's patch and follows renames against the current settings there; `autostart::set`, the TimeTracker and
Project Launcher name follow-ups and the API token move change only their fields).

Appearance is one scheme per macOS mode ([ADR 0026](adr/0026-the-daybook-window-follows-the-prototypes-look.md),
[ADR 0010](adr/0010-a-scheme-per-system-mode.md)): `lightScheme`/`darkScheme` are `Scheme` (`default`, a dark
sidebar beside light content; `light`; `dark`; defaults `default` and `dark`), `accent` is `system` or one of
`ACCENTS` (else `system`), `textSize` is `small`, `medium` (default) or `large` (pixel sizes in the frontend's
`TEXT_SIZES`), `launchAtLogin` mirrors the LaunchAgent. `src/api/types.ts` mirrors the constants the page needs
(`ACCENTS`, `SYSTEM_ACCENT`, `TEXT_SIZES`); a Rust test (`accents_match_the_frontend_list`) compares `ACCENTS`
with it.

**Adding a setting:**
1. Add the field to its group's struct (or a new group module) with its default, and read it in the group's
   `read` with the helpers in `read.rs`; keep the prototype's rule when it has one.
2. If it changes something outside the store, add it to `SettingsEffects` and apply it in `apply_settings`.
3. Regenerate `src/api/types.gen.ts` (`bun run types`) and refresh `src/test/default-settings.json`
   (`UPDATE_FIXTURES=1` on the drift test); mirror any constant the page needs in `src/api/types.ts`.
4. Render it on its settings page.

### Prototype import

`store/import/` runs once in release builds (never in debug builds, [ADR 0033](adr/0033-the-debug-build-runs-on-demo-data.md)), from `lib.rs` after the single-instance handoff and before the stores open:
`import::run(prototype_dir(), config_dir)` acts only while Daybook has no `settings.json` and the Glaze
prototype's data folder (`~/Library/Application Support/app.glaze.macos.2mykv1oc-local/`) has one, and it only
reads that folder. `settings.rs` maps the prototype's file into Daybook's shape (clients → `projects`, modes
→ `contexts`, the feature `tracking` → `status`, `modes`/`clients` in links, routines and projects →
`contexts`/`projects`, the activity format's status notes → `statusMessages`) and leaves every time-tracking
key behind (`DROPPED`: the activity section, the activity line formats, `statusLogLines`, project colours);
`Settings::from_json` then repairs the result. `state.rs` (`STATE_FILES`) copies the state files Daybook
doesn't have yet in Daybook's shapes: `mode.json` → `context.json` (`{ id, setAt }`), `status-memory.json`
(`{ date: "YYYY-MM-DD", status, since, workedToday }`), `jira-tickets.json` (day → keys), `routines.json`
(`{ date, fired }`), `day-message.json` (`{ date: "YYYY-MM-DD", channel, ts, greeting, eodSent }`),
`slack-shown.json` (`{ emoji, text, presence, expiresAt }`) and `pending-entries.json` without the note ops
that only wrote the activity log (`activity`, `status`, `meeting`). Settings are written last, so an import
that fails part-way runs again on the next launch. `Import::Imported(ImportReport)` is logged in full
(`log_text`) and shown once as a launch notice (`notice`: the counts, and that the Slack token must be entered
again, since the prototype's `slack-token.bin` is encrypted for it alone); `Import::Failed` is logged.

### Key bindings

`store/keybindings.rs`: the user's overrides of the page's keys (`src/commands`), a wrapper over Burrow's
`keybindings::KeybindingsStore`.

- `Keybindings` is Burrow's `KeyOverrides` (`BTreeMap<String, Option<String>>`, `None` for a command left
  without a key). `KeybindingsStore::update` replaces all overrides (`KeyEdit::replace` with an empty
  `KeyDefaults`: the defaults live in the page, so every override is kept, `null` included) and returns them
  as saved.
- Bindings are kept in Burrow's stored form (`Mod+Ctrl+Alt+Shift+Key`), read from any spelling; an entry
  without a command or a single key is dropped and counted in the log. Ids are not checked against the page's
  registry, which Rust does not know.

## Native menu

`menu/mod.rs` writes the app menu as Burrow's table (`menu::menus`: `MenuSpec`, `Item`, `Native`) with the
fixed keys of `menu/command_shortcuts.rs`. `menu::refresh` resolves it with `MenuBar::plan` against the bus (items
whose command is unknown are left out, each item gets its enabled state) and shows the plan through Burrow's
`MenuBar`, managed state: states change in place, the bar is built again only when items or keys change
([ADR 0045](adr/0045-menus-are-updated-in-place.md)). It runs at setup, on every `tray::refresh` and from
`shortcuts_pause`: while Settings records a shortcut (`MenuBar::pause_keys`; a window losing the focus wakes them,
`MenuBar::wake_keys_on`) the plan has `keys_paused`, global shortcuts are unregistered, and no
item carries its key and macOS's own items (About, Hide, Edit's, Window's) are left out; the menus keep their
titles. The menu-bar menu (the tray) is Daybook's model (`menu/model.rs`) on its own `MenuBar::tray` (`tray.rs`). The menus, keys and clicks: [commands.md](commands.md#app-menu); the keys also
in [ux.md](ux.md#menu-bar).

- **README.** Help → README runs `app:readme` (`help::open_readme`): the `README.md` bundled as a resource
  (`bundle.resources` in `tauri.conf.json`), else in debug builds the repository's (`readme_path`), opened in
  the default app.

## Usage log

`usage.rs` records what the owner does on Burrow's usage log ([ADR 0061](adr/0061-a-usage-log-records-what-the-owner-does.md)):
`manage` at startup (after the settings load, with `recordUsage`), `launch` and `quit` in `app.rs`, window
opens (`record_window`), overlays as `panel/<kind>` views (`window::panel::open`), and every command `bus::spawn`
runs with its `Via`, plus the palette, CLI, HTTP API and link commands (`record_command`). `manage` names every command by
the bus's `registered_id` (`name_commands_by`), so no family argument is written. `usage_record` takes the page's events. `app:usageLog`
shows the folder.

## Action log

`action_log/` writes what Daybook sent where and why to `Actions.log` in the log folder
([ADR 0049](adr/0049-the-action-log-is-a-log-file.md)); Settings → Privacy & Data only names the file and opens the
folder (`app:logs`). An event is a trigger (its title:
"Status changed: Working → Break", "Call ended: Zoom", "Context changed: Work → Hobby by schedule",
"Automation: status", …) with lines, one per thing sent: a target (`obsidian`, `slackStatus`, `slackMessage`,
`timetracker`, `daybook`), a state (`sending`, `done`, `waiting`, `skipped`, `failed`), a text and a detail.

- `model.rs` (pure, `Log`): the recent events in memory, for grouping and for finding a line again on an update.
  Lines within 2 minutes of a trigger join its event; a trigger started inside another becomes a "Daybook" line
  of its parent; a merging trigger (journal and quick-note saves) with the same title within 15 minutes reuses
  the event; `prune` keeps 14 days and at most 2000 events, and drops empty events after 2 minutes.
- `record.rs` (pure): one record per added, updated or renamed line, `<trigger> · <target> <state>: <text>
  (<detail>)`, e.g. `Status changed: Working → Break · slackStatus done: Break`; a renamed event with lines
  writes `<new> · renamed from <old>`, a kept event (a context switch) its title alone.
- `scope.rs`: the current trigger is a tokio task-local plus a thread-local guard, never a global; spawned work
  takes it along (`carry`, `carry_sync`, `action_log::spawn`), and the call broadcast carries its trigger
  (`calls::Announced`), so what Slack, TimeTracker and music do for a call joins one event.
- `mod.rs`: one process-wide `ActionLog` set by `install` (logging does nothing before it and in tests). It
  writes each record as an info message with the log target `action_log::TARGET`, which
  `burrow_tauri::log::log_builder_routing` sends to `Actions.log` only (same rotation as the main log, kept out of it and of stdout); nothing is
  persisted. `ActionLog::open` removes the `action-log.json` earlier versions kept. Hooks are one line at each
  writer: note ops (`NoteOp::describe`; a waiting entry turns done when `Pending::drain` writes it), Slack status
  and messages (failures also kept as `slack::last_error`), TimeTracker writes (`timetracker/logged.rs`; a debug
  dry run is `skipped`), status, contexts, routines, journal, quick notes, Jira, calls, status rules, automation
  and music automation.

`diagnostics/` (`diagnostics_get`): groups of rows for Settings → Diagnostics, built in `groups.rs` (pure) from the
existing info functions: Vault, Slack (connected user, last error), TimeTracker (running, version, the `watch`
link: `timetracker::WatchLink`, linked projects), Permissions (Calendar, Accessibility, Notifications: `notifications_row`, read through `notify::read_permission`), Automation (the
`daybook` command, the HTTP API, the URL scheme). The groups and rows are `burrow_core::status`'s `StatusGroup` and
`StatusRow` (`StatusRow::new(…).offering(command, label)`); each row has a `StatusTone` and may offer a bus command
as a button. Their TS types come from `@burrow/ui` (`types.ts` re-exports them).

## Timers

Every repeating background timer (`scheduler.rs`, `calls/watch.rs`, `music/mod.rs`, `status/mod.rs`,
`status_rules/mod.rs`, `timetracker/call_drive.rs`) uses `MissedTickBehavior::Delay`: after a sleep or a slow round the missed ticks never
fire back to back. Busy flags of background tasks (presence polling, the recent-timers fetch, the status rules'
check) are cleared by `lock::ClearOnDrop`, the search index's `building` by its `Building` guard, so a task
that panics or stops halfway never leaves them set. Every timer with its period and what stops it is listed in
[architecture: timers](architecture.md#timers).

## Logging

Burrow's logging (`burrow_tauri::log`): `lib.rs` `run` calls `log::start(level)` once the CLI is parsed, which keeps
what is logged before the app is built and logs every panic (message, place, thread); the first plugin,
`log::plugin_with(log_builder_routing(action_log::TARGET, "Actions"), level)`, makes
`~/Library/Logs/com.philippstracker.daybook/` 0700 and its log file 0600 before anything opens it, writes stdout
and `Daybook.log`, rotating 3 files of 5 MiB with local timestamps, sends records with the target `actions` to
`Actions.log` only ([Action log](#action-log)) and writes the records kept since `start`. The level is Info, or
`--log-level` for that run; there is no setting. Nothing opens before them: the stores open in `after_logging`. A `settings.json` (it held the vault path)
or `keybindings.json` (the owner's shortcuts, `KeybindingsStore::loaded`) that had to be moved aside
(`AppState::open`) adds a launch notice each. `open_log_folder` (Help → Open Log Folder) opens the
folder. Text from `log_frontend_error` (target `frontend`, `burrow_tauri::log::page_error`) is cut to 4 KiB on a character boundary and its
`\n`/`\r` escaped (`burrow_core::log_text::sanitize_log_text`), so the page cannot flood or forge log lines. Messages from other
processes are logged by kind only (a malformed line by serde's error category and its length, a handler's error
message through `sanitize_log_text`); a deep link is logged without its URL, an unknown link action unnamed.
The app log names things by kind, id, count and length, never by their text: no meeting titles, note text,
project, context or Slack names, status texts, note paths or paths under the home folder (a store's file by
its name, a command family by its prefix, an error by its kind) (`NoteOp::kind`, `WriteError::kind`,
`slack::decide::logged_status`, `ErrorKind` for errors whose message quotes such text). `Actions.log` is the
record of what was sent and keeps its descriptions.

## Errors

`error.rs`: `AppError` serializes through Burrow's `burrow_core::error_json::ErrorJson` as `{ kind, message, field? }`, kinds in camelCase ([ADR 0003](adr/0003-errors-as-kinds.md)):

- `message`: the `Display` text.
- `field`: `{ path, message }` (Burrow's `FieldJson`) for `AppError::InvalidField` (kind `invalidInput`); `message`
  there is without the `` `path`: `` prefix.

| kind | Variant | Raised for |
|---|---|---|
| `io` | `Io` | file and system errors (`From<std::io::Error>`, message `File error: …`) |
| `invalidInput` | `InvalidInput`, `InvalidField { field, message }` | bad arguments (`From<serde_json::Error>` too); a form field |
| `notFound` | `NotFound` | something that names nothing (no README in this build) |
| `network` | `Network` | a remote service failed or couldn't be reached (Slack) |
| `cancelled` | `Cancelled` | the user cancelled |
| `timetrackerNotRunning`, `timetrackerRefused`, `timetrackerMissing` | `TimeTrackerNotRunning`, `TimeTrackerRefused`, `TimeTrackerMissing` | TimeTracker isn't running, refused the command, or its tool isn't there ([timetracker.md](timetracker.md#the-client)) |

Burrow's errors (`SaveError`, `SecretError`, `RunError`) convert through one mapping, `from_burrow(ErrorClass,
message)`, and `burrow_core::from_burrow_errors!`: `Io`, `Unavailable` and `Internal` become `Io`,
`InvalidInput` `InvalidInput`, `NotFound` `NotFound`; the message is the error's `Display` text.

ts-rs generates `AppError`, `AppErrorField` and `ErrorKind` into `src/api/types.gen.ts`. Across the socket an
error travels as `IpcError { kind, message }` (`From<AppError>`).

## Dev hooks

Burrow's `dev` and Daybook's `dev.rs` are compiled into debug builds only (`#[cfg(debug_assertions)]` on the
modules and their call sites), so scripts in `scripts/dev/` can drive the app without disturbing the user.
Burrow's functions take Daybook's prefix, `dev::PREFIX` (`DAYBOOK`):

- `dev::window_frame(PREFIX)`: `DAYBOOK_WINDOW_FRAME="x,y,width,height"` (logical points) places the main
  window at startup (`app::apply_dev_frame` with `dev::place`); anything but four finite numbers with a
  positive size is ignored.
- `dev::background(PREFIX)`: `DAYBOOK_BACKGROUND=1` keeps `window::bring_to_front` from taking focus.
- `dev::eval(app, window::MAIN, js)`: runs `IpcMessage::Eval` (sent by `scripts/dev/js.sh`) in the main
  window, or in the window named by a first line `@<label>`.

Daybook's own, in `dev.rs`:

- `demo_events(from, to)`: the made-up events `calendar/mod.rs` shows instead of EventKit
  ([ADR 0033](adr/0033-the-debug-build-runs-on-demo-data.md)): `scripts/dev/demo/events.json`, compiled in,
  or the file in `DAYBOOK_DEMO_EVENTS` (`dev::var`); `DAYBOOK_REAL_CALENDAR=1` reads the calendar
  (`dev::flag`; `events_from` with an `EventSource`).
- `notifications()`: what the debug build's notifications count as (ADR 0057): persistent, or the state in
  `DAYBOOK_NOTIFICATIONS=temporary|off|not_asked`; `system` reads macOS's settings for the debug app.
- `taskboard_current()`: the issue `jira::taskboard_issue` takes as open in Taskboard: the key in
  `DAYBOOK_TASKBOARD_CURRENT`, else none; the debug build never asks the owner's Taskboard.
- the commands `dev_edit_today_note` and `dev_wizard_fire` ([Tauri commands](#tauri-commands)).

`DAYBOOK_DEV_TERMINAL` (`scripts/dev/launch.sh`) and `DAYBOOK_SIGN_IDENTITY` (`scripts/sign-app.sh`) are read
by the scripts, not by the app.

## Dates and times

`locale.rs` `DateLocale` formats every date and time Daybook shows through macOS's `NSDateFormatter`
(Burrow's `burrow_core::dates::DateLocale`, which it wraps), from a
template the formatter adapts to the locale ([ADR 0050](adr/0050-dates-and-times-are-formatted-by-macos.md)):
`weekday` (`EEEE`), `month` (`LLLL`, "Jänner" in Austria), `long_date` (`yMMMMd`), `day_title` (`EEEEMMMMd`),
`short_date` and `short_day` (`MMMd`, `EEEMMMd`, with `y` when the year isn't today's) and `time` (`jm`: "18:39",
"6:39 PM"). `locale::system()` is the Mac's current locale, so the region, its order and the 24-hour switch in
System Settings apply; tests see `en_GB`. `DateLocale::parse("de_AT")` names one for tests. Stored times stay
`HH:MM` (`status-memory.json`, `ToolState::status_since`, `meeting_since`, the CLI's JSON) and are shown through
`DateLocale::clock`. The timeline's hour ticks stay bare hour numbers.

## Tests

Unit tests sit in each module (`#[cfg(test)]`). `test_support` (Burrow's `test_util`, re-exported in `lib.rs`;
`temp_config_dir`: a fresh 0700 temp dir standing in for the config dir) is compiled for tests and behind the `test-util` feature, which the crate's
dev-dependency on itself turns on for integration tests ([ADR 0006](adr/0006-test-doubles-behind-test-util.md)). See [testing.md](testing.md).

## Dependencies

| Crate | Use |
|---|---|
| `tauri` (features `macos-private-api`, `tray-icon`, `image-png`), `tauri-build` | app framework, transparent window, tray |
| `tauri-plugin-log`, `log` | logging |
| `tauri-plugin-opener` | web links, the log folder, the README, Finder reveal |
| `tauri-plugin-dialog` | the folder panel |
| `tauri-plugin-deep-link` | `daybook://` links |
| `tauri-plugin-global-shortcut` (through `burrow-tauri`'s `global-shortcut` feature) | global shortcuts ([commands.md](commands.md#global-shortcuts)) |
| `tauri-plugin-notification` | notifications (`notify/mod.rs`): failed commands nobody waits for |
| `reqwest` (rustls, form) | the only HTTP client, in `net.rs` ([ADR 0020](adr/0020-network-only-to-listed-hosts.md)) |
| `security-framework` | random bytes for the HTTP API token (`http_api/token.rs`); the Keychain itself is Burrow's `secrets` |
| `percent-encoding` | a link's target in its command id (`tools::link_command`) |
| `tokio` | runtime, IPC socket, timeouts |
| `serde`, `serde_json` (`preserve_order`) | IPC, stores |
| `clap` | CLI |
| `thiserror` | `AppError` |
| `chrono`, `uuid`, `url` | date math, quarantine time stamps, request ids, links and `is_web_url` |
| `ts-rs` | TypeScript types for IPC |
| `libc` | `getuid` for the IPC peer check |
| `objc2`, `block2`, `objc2-foundation`, `objc2-app-kit`, `objc2-core-foundation`, `objc2-core-graphics` | the overlay panel, screens, the pointer, the front app ([windows.md](windows.md#what-needed-objc2)); `NSDateFormatter` for dates and times (`locale.rs`) |
| `objc2-event-kit` | the calendar ([calendar.md](calendar.md)) |
| `objc2-application-services` | Accessibility: the permission and window titles for call detection (`calls/access.rs`, `calls/probe.rs`) |
| `tao` (pinned `=0.37.1`) | the overlay's panel class repeats `TaoWindow`'s ivar ([windows.md](windows.md#what-needed-objc2)) |
| `base64` | images in the search preview as `data:` URLs (`search/preview/`) |
| `notify` | the daily-notes watcher ([vault.md](vault.md#watcher)) |
| `regex` | note edits ([vault.md](vault.md#sections)) |
| `tempfile` (dev, and optional behind `test-util`) | store, socket and README tests |

No database. The only network access is `net.rs`; `tests/no_network.rs` (Burrow's `no_network`) fails when a
network crate other than `reqwest` and its hyper stack is declared or resolved, a server crate included. The library builds as `rlib`. The release profile uses LTO,
`codegen-units = 1`, `opt-level = 3` and strip, and keeps `panic = "unwind"` ([ADR 0005](adr/0005-panic-unwind.md)). The toolchain is
pinned to stable in `rust-toolchain.toml`; edition 2024.

## Content security policy

`app.security.csp` in `tauri.conf.json` ([ADR 0037](adr/0037-hardened-runtime-strict-csp-and-no-navigation.md)):

- `default-src 'self'`, `script-src 'self'`: scripts and fonts come from the bundle only;
- `img-src 'self' data:`: no view loads a remote image;
- `style-src 'self' 'unsafe-inline'`: `style` attributes (React) and the `<style>` elements CodeMirror injects
  for the quick-notes editor;
- `connect-src ipc: http://ipc.localhost`: Tauri IPC only; Slack is called from Rust ([ADR 0020](adr/0020-network-only-to-listed-hosts.md));
- `frame-src`, `object-src`, `base-uri`, `form-action` are `'none'`.

`app.security.devCsp` applies under `tauri dev`: the same, plus inline scripts and Vite's HMR websocket on
`localhost:1420`/`1421`.

Every webview also gets Burrow's navigation guard (`burrow_tauri::navigation::guard`, registered in `app.rs`): a navigation to
anything but the bundled pages (and the dev server in debug builds) is blocked and logged; web links open in
the browser through `open_url`.
