# Architecture

Daybook is the owner's menu-bar companion for their Obsidian vault: it guides the day
(status, focus, routines, journal, meetings, reminders) and gives fast access to the vault (quick notes,
search, open todos, links), while Obsidian stays a plain editor. It does not track time; TimeTracker does, and
Daybook drives it through the `timetracker` CLI ([timetracker.md](timetracker.md)). It is a Tauri 2 app: a Rust process owns every piece of
logic, a React 19 webview renders state and forwards intent, and the app keeps running in the menu bar while
its window is closed. The layer pages go into detail: [backend](backend.md), [frontend](frontend.md),
[design language](ux.md).

What it has: a tray icon, the Daybook window (the dark sidebar with the day and the tools, the board under a
greeting, the inspector column with the open todos and the Activity tab, TimeTracker's day as timesheet cards),
the Settings window (Connections, Contexts, Projects, Daily Note, Routines, Journal, Search, Workflows,
Reminders, Links, Music, General, Appearance, Shortcuts, Automation, Status), the status (Working, Break, Off),
the day's calendar events with a timeline and the reminder line, presence and call detection with joining,
Slack (status, presence, channel messages, absence heads-ups), the overlays (palette, context switcher, status,
offer-off, focus, journal, routines wizard, quick notes, search, links, Jira, projects, music, activity and
check-ins, shortcut list), the quick-notes editor, the screen-edge rail, Apple Music, the action log, the
shortcuts dialog, toasts and tooltips, the native menu, the CLI, `daybook://` links, the local HTTP API and the
Stage presenter hook.

## Data

The data is the vault plus small JSON files ([ADR 0012](adr/0012-vault-and-json-no-database.md)); there is
no database. The JSON files live in the config dir, `~/Library/Application Support/com.philippstracker.daybook/`:

| File | Holds | Store |
|---|---|---|
| `settings.json` | `Settings`: appearance, the vault and daily note, and every feature's configuration ([backend: settings](backend.md#settings)) | `store::settings::SettingsStore` |
| `keybindings.json` | the owner's shortcut overrides by command id | `store::keybindings::KeybindingsStore` |
| `ui_state.json` | window layout: `sidebarHidden`, `inspectorHidden`, `hidePastEvents`, `collapsedTodoGroups`, `inspectorTab` | `store::ui_state::UiStateStore` |
| `pending-entries.json` | note changes waiting for their daily note | `vault::pending::Pending` |
| `context.json` | the current context | `contexts::Contexts` |
| `status-memory.json` | today's status: date, status, since, whether you worked today ([status.md](status.md)) | `status::Statuses` |
| `slack-shown.json`, `day-message.json` | what Slack shows as Daybook set it; the day's first Working message ([slack.md](slack.md)) | `slack::SlackFiles` |
| `music-held.json` | the music volume a call lowered, until it is back ([music.md](music.md#automation)) | `AppState::music_held` |
| `routines.json` | the once-a-day wizard triggers that fired today ([routines.md](routines.md#the-wizard)) | `routines::Fired` |
| `jira-tickets.json` | the Jira keys opened per day; also imported from the prototype | `jira::tickets::JiraTickets` |
| `checkins.json` | "Pause Check-ins Today" ([timetracker.md](timetracker.md#check-ins)) | `activity::pause::CheckInPause` |
| `activity.json` | the Daybook project and note picked last, for today ([timetracker.md](timetracker.md#the-activity-overlay)) | `activity::current::CurrentActivity` |
| `quick_notes.json` | the quick-notes editor's frame ([vault.md](vault.md#quick-notes)) | `quick_notes::QuickNotes` |

Each store wraps Burrow's `JsonStore` (`store::json_store`) over its `JsonFile` (`store::json_file`): files are
0600 in a 0700 folder and written atomically (a linked file stays a link); a missing file loads as defaults,
unknown top-level keys are read past and written back, a field that does not fit costs only that field (the
file is copied aside as `.dropped`), a file that cannot be parsed is moved aside as `<name>.<timestamp>.corrupt`
(three copies of each kept), and a change made outside the app is read in before the next update. The config dir also holds the
socket `daybook.sock` and the instance lock `daybook.lock`.

The vault is `settings.vault.path`. Daybook reads its daily notes and adds lines to known sections through one
write path ([vault.md](vault.md)).

## Design rules

These rules hold everywhere in the code. Keep them when you change things.

1. **Rust owns the logic; React only renders** ([ADR 0001](adr/0001-rust-owns-the-logic.md)). Settings
   sanitizing, menu state, the CLI and later every rule about the vault are Rust. The page asks, renders and
   forwards intent.
2. **IPC only in `api.ts` files** ([ADR 0002](adr/0002-ipc-in-api-files.md)). Only `src/api/index.ts` (and
   `src/<module>/api.ts` for an optional module) imports `@tauri-apps/api` or a `@tauri-apps/plugin-*`
   package. Everything else imports the `api` object, which is also what UI tests mock. A boundary test
   (`src/test/boundary.test.ts`) enforces it.
3. **Errors are data** ([ADR 0003](adr/0003-errors-as-kinds.md)). Every command returns
   `Result<T, AppError>`, serialized as `{ kind, message, field? }` (`ErrorJson` in `error.rs`) with the kinds
   `io`, `invalidInput`, `notFound`, `network`, `cancelled` and `timetrackerNotRunning`,
   `timetrackerRefused`, `timetrackerMissing`. The UI branches on `kind` only.
4. **Types are generated** ([ADR 0004](adr/0004-generated-ipc-types.md)). Every type crossing IPC derives
   `ts_rs::TS` and exports to `src/api/types.gen.ts` (camelCase). `bun run types` regenerates it;
   `bun run lint` fails on drift. Never edit the generated file.
5. **Panics unwind** ([ADR 0005](adr/0005-panic-unwind.md)). A bug fails one command, not the app. Locks
   are taken with the poison-tolerant helpers in `lock.rs` (Burrow's `lock`).
6. **No color literal outside `src/styles/palettes/`** ([ADR 0026](adr/0026-the-daybook-window-follows-the-prototypes-look.md),
   [ADR 0010](adr/0010-a-scheme-per-system-mode.md)).
   Palettes are complete token sets; a Vitest scan enforces it.
7. **One write path into the vault** ([ADR 0015](adr/0015-one-write-path-into-the-vault.md)). Only
   `vault::writer::NoteWriter::edit_note` writes into the vault; a change is a `NoteOp` applied by a pure
   function that touches only its section's lines. Daily notes are created by Obsidian, and nothing goes into
   frontmatter.
8. **Overlays never navigate** ([ADR 0016](adr/0016-overlays-never-navigate.md)). Overlays are a
   non-activating panel; closing one never switches Spaces or brings back an app the owner left
   ([windows.md](windows.md)).
9. **The look is native** ([ADR 0026](adr/0026-the-daybook-window-follows-the-prototypes-look.md)): system font, inset groups, a unified
   toolbar, AppKit control metrics ([ux.md](ux.md)).
10. **Commands live in Rust** ([ADR 0017](adr/0017-commands-live-in-rust.md)). Menus, shortcuts, the palette,
    the CLI and links run commands of one bus by id ([commands.md](commands.md)); a link runs only commands
    that navigate and asks before any change ([ADR 0056](adr/0056-links-navigate-and-prefill.md)).
11. **Small feature modules** ([ADR 0034](adr/0034-small-feature-modules.md)): by feature, pure cores, a trait
    only where a second implementation exists, files under ~400 lines.
12. **Debug runs on demo data** ([ADR 0033](adr/0033-the-debug-build-runs-on-demo-data.md)); nothing in the
    repo carries real data ([`demo-data.md`](../.claude/rules/demo-data.md)).
13. **Local first** ([ADR 0020](adr/0020-network-only-to-listed-hosts.md)): the data is the vault and local
    files, network only to listed hosts, tokens in the Keychain.
14. **The main thread only dispatches.** A command that touches a file, a subprocess, the network, the tray
    or a menu is `async` and blocks on the blocking pool (`error::blocking`); a sync command only reads
    memory. Menu, tray, window and shortcut calls run on the main thread with their content built
    beforehand, and no lock is held across one ([`robustness.md`](../.claude/rules/robustness.md)).
15. **Logs carry no content:** kinds, ids, counts and lengths, never titles, note text, names, paths or URLs
    ([backend: logging](backend.md#logging)). `Actions.log` is the one record that keeps descriptions
    ([ADR 0049](adr/0049-the-action-log-is-a-log-file.md)).
16. **Outside input is narrow.** A command takes the narrowest argument that does its job (a path the native
    panel returned, never one the page names); text from the page, the socket or another app is capped and
    escaped before it is logged; files from folders the owner did not write are read with a cap and run
    nothing ([`robustness.md`](../.claude/rules/robustness.md)).
17. **Links only navigate** ([ADR 0056](adr/0056-links-navigate-and-prefill.md)). A `daybook://` link shows
    a window, a page or an overlay, or prefills a form the owner confirms; only bus commands with
    `Flags::NAVIGATES` run from a link (`automation/link.rs`), and anything else asks first.

## Burrow

Daybook builds on Burrow, the family's shared code (`../burrow`), pinned by one release tag, `v0.14.1`:
`burrow-core` and `burrow-tauri` in `src-tauri/Cargo.toml` (features `ts`, `watch` and `panel`; `burrow-core/test-util` behind
Daybook's `test-util`), `@burrow/ui` in `package.json`. Daybook keeps its domain, its `AppError`, its palettes
and its texts, and adds to a shared piece through one wrapper; what stays its own and why is
[ADR 0058](adr/0058-daybook-builds-on-burrow.md). Burrow's `docs/crates.md` and `docs/ui.md` describe each
export; moving to a newer tag is the blueprint's `upgrade` mode.

| Burrow | What it gives | Daybook's side |
|---|---|---|
| `burrow_core::lock` | poison-tolerant locks, `ClearOnDrop` for busy flags | `lock.rs` (re-export) |
| `burrow_core::fs`, `json_file`, `json_store` | private folders, atomic writes (`write_new`), JSON stores that repair on load; `JsonStore::coalescing` joins quick successive saves into one write | `lib.rs` (`create_private_dir`), `store/` (re-exported), every feature's store, `vault/writer.rs`; `store/ui_state.rs` coalesces the layout's saves |
| `burrow_core::watch` | `FolderWatch`, changed files in batches | `vault/mod.rs` (daily notes), `search/mod.rs` (the vault) |
| `burrow_core::cli` | the launch front half: `fail`, `config_dir`, `print_result` and `print_error` (JSON or text, a closed pipe is quiet), `LogLevel` | `lib.rs`, `instance.rs`, `cli/mod.rs` |
| `burrow_core::error_json`, `remote` | the family's error shape (`ErrorJson`, `FieldJson`) and `IpcError<K>` | `error.rs`, `ipc.rs` |
| `burrow_core::links`, `dates` | `is_web_url`, the check before a link goes to the browser; `DateLocale` (dates in the Mac's locale) | `commands.rs`; `locale.rs` |
| `burrow_core::paths` | home paths shown from `~` (`tilde_in`) | `diagnostics/mod.rs` |
| `burrow_core::error` | `from_burrow_errors!` over Burrow's error types (`SaveError`, `SecretError`, `RunError`, `KeyError`, `AutostartError`; `BusError` by hand) | `error.rs` (`AppError`) |
| `burrow_core::instance`, `ipc` | instance lock, socket bind, serve, request, peer-uid check | `instance.rs`, `ipc.rs` (the messages), `remote.rs` (the `ipc::Handler`), `app.rs` (`serve_ipc`) |
| `burrow_core::launch`, `pending` | the launch queue; requests waiting for the page's answer | `launch.rs`, `remote.rs` (`Bridge`) |
| `burrow_core::bus` | the command bus, families, guard, infos, `standard` (the family's command ids) | `bus/` (`Host`, `Flags`, Daybook's commands), `bus/commands.rs`, `menu/command_shortcuts.rs` |
| `burrow_core::keys`, `keybindings` | chords and their names; the key-bindings store | `shortcuts/`, `store/keybindings.rs` |
| `burrow_core::process` | the one subprocess helper (`Run`, timeout, output cap), a program that streams until stopped (`Running`), the tool `PATH` | `process.rs`, `timetracker/cli.rs` (`watch`) |
| `burrow_core::secrets` | the Keychain | `slack/token.rs`, `http_api/token.rs` |
| `burrow_core::status` | the diagnostics rows, the CLI link row (`CliLink`) | `diagnostics/groups.rs` |
| `burrow_core::no_network`, `test_util` | the no-network test; test helpers | `tests/no_network.rs`; `lib.rs` (`test_support`) |
| `burrow_tauri::log` | log plugins, the private log folder, routing, `after_logging` | `app.rs` (plugins), `action_log::TARGET` |
| `burrow_tauri::navigation` | the navigation guard | `app.rs` |
| `burrow_core::usage`, `burrow_tauri::usage` | the usage log (ADR 0061) | `usage.rs`, `bus/app.rs`, `app.rs` |
| `burrow_tauri::panel` | a window as a non-activating `NSPanel` (feature `panel`) | `window/panel/native.rs`, `rail/native.rs` |
| `burrow_tauri::menu` | the app menu and the menu-bar menu as specs, shown and updated in place (`MenuBar`, `MenuBar::tray`) | `menu/mod.rs`, `menu/tray_spec.rs`, `tray.rs`, `shortcuts/overview.rs` |
| `burrow_tauri::hotkeys` | the global-shortcut plugin; `replace` registers the whole list, `REGISTERED` names what is held | `app.rs`, `shortcuts/mod.rs`, `shortcuts/overview.rs` |
| `burrow_tauri::task`, `notifications`, `folders`, `remote` | `supervise` for a loop that lives as long as the app; the notification permission; reveal a folder; `quit_after_reply` | `scheduler.rs`, `calls/`, `music/`, `status/`, `wizard/`; `notify/`; `commands.rs`, `usage.rs`; `remote.rs` |
| `burrow_tauri::settings_window` | the Settings window | `window/settings.rs` |
| `burrow_tauri::autostart` | launch at login, with the debug build's own agent | `autostart.rs` |
| `burrow_tauri::dev` | debug window frame, background launch, eval | `dev.rs`, `app.rs` (`apply_dev_frame`) |
| `@burrow/ui` window shell | `WindowRoot` (crash screen, hosts, uncaught errors, native-menu guard, focus dimming) | each page's `main.tsx`; the rail windows use `components/RailWindowRoot.tsx` (crash screen and log only) |
| `@burrow/ui` keys and commands | page commands, `installPageKeys`, `chordLabel`, `ShortcutsDialog`, `ShortcutsPage` | `commands/index.ts`, `components/ShortcutsHost.tsx`, `lib/shortcuts.ts` |
| `@burrow/ui` settings | `SettingsWindow`, pages, blocks and fields, `useDraft`, About, Diagnostics, Appearance rows | `components/settings/` |
| `@burrow/ui` settings glue | `useSettingsRoute` (the `?page=` route and `open_settings` requests), `settingsWindowCommands` (⌘F and Escape of the Settings window), `commandShortcutGroups` (Shortcuts rows from page commands), `statusDiagnostics` (a Status row's command as its button), `settingsIndexRows` (the search rows of About and Launch at login) | `components/settings/SettingsWindow.tsx`, `commands/index.ts`, `components/settings/ShortcutsPage.tsx`, `DiagnosticsGroups.tsx`, `AboutPage.tsx`, `searchRows.ts` |
| Stage page meta | `useStageMeta` is Daybook's own (`stage/meta.ts`), not Burrow's: a component tells Stage its view, Settings section and open parts | `components/hub/Board.tsx`, `components/settings/SettingsWindow.tsx` |
| `@burrow/ui` controls and helpers | `Sidebar`, `PopUpButton`, `SegmentedControl`, `useApiResult`, `useAutosave`, `useLaunchEvents`, `isDocumentVisible`, `timeAgo` | `components/`, `windows/`, `lib/` |
| `@burrow/ui` autosave | `createAutosave` (a slice's debounced save outside React; `maxWaitMs` caps the wait); Daybook doesn't call `flushAutosaves` (the window-close save of every waiting draft) | `state/slices/viewState.ts` (the layout, 500 ms, 2 s max) |
| `@burrow/ui` panel lists | `useFieldListKeys` (the highlight of a list driven from a text field: ↑↓, PageUp/PageDown, Home/End, ↵ once per press, the IME guard) and `rankIndex` (a ranked index folded once per list) | `windows/panel/` (`PaletteView`, `SearchView`, `QuickNotesView`, `ActivityView`, `StatusView`, `ContextView`, `MusicView`, `ShortcutListView`, `JiraView`, `links/NoteSuggestions`), `components/settings/LinkAdder.tsx`; `rankIndex` in `JiraView` and `ActivityView` |
| `@burrow/ui` theme | `applyAppearance`, `applyRememberedAppearance`, `rememberedAppearance`, `applyTextSize`; `useLook` (a window's scheme, accent and text size in one call); `followAppearance` (the rail's window follows the app's look) | `lib/theme.ts`; `useLook` in `App.tsx`, `windows/settings/SettingsApp.tsx`, `windows/quicknotes/QuickNotesApp.tsx`; `followAppearance` in `windows/rail/railLook.ts` |
| `@burrow/ui/styles.css` | metrics, motion, base, the shared components' styles (`burrow` layer) | `styles/index.ts` |
| `@burrow/ui/testing` | `mockApi` and `createEventHub` for the API mock; `installDomStubs` and `resetWindowState` for jsdom | `src/test/apiMock.ts`, `src/test-setup.ts` |
| `@burrow/ui/testing` checks | `tauriImportOffenders` (only `api.ts` files import Tauri) with `readSources`; `colorLiterals`, `colorLiteralProblems`, `customProperties` and `paletteProblems` (no color literal outside the palettes, the palettes complete); `oklchToRgb`, `rgbToOklch` and `paletteColors` (contrast); `scrollRuleProblemsIn` (the scroller rules) | `src/test/boundary.test.ts`, `src/styles/colors.test.ts`, `contrast.test.ts`, `scrollRules.test.ts` |
| `@burrow/ui/testing` pop-up helpers | `withMenus`, `popUpButton`, `popUpValue`, `popUpOptions`, `choosePopUp`: drive Burrow's in-page pop-up buttons | the Settings page tests in `components/settings/*.test.tsx` |

## A setting, end to end

Changing the accent, the main write path today:

1. Settings → Appearance (`AppearancePage.tsx`, registered in `src/components/settings/pages.tsx`) calls
   `set({ accent })`; `SettingsWindow` hands the patch to the `settings` slice's `saveSettings` (a field Rust
   checks commits through `commit` and `commitSettings`, which hand Rust's field error back to the field).
2. The slice calls `api.updateSettings(patch)`, which invokes the Tauri command `update_settings`
   (`src/api/index.ts` is the only place that calls `invoke`).
3. `commands::update_settings` drops `launchAtLogin`, checks `jira` (a refused value is an `InvalidField`), and under `SettingsStore::change` puts the
   patch's parts onto the current settings (`Settings::patched`, so a part saved meanwhile stays), lets links
   and reminders follow renamed projects and journal groups, which sanitizes it
   (`Settings::sanitized`: an unknown accent becomes `system`), writes `settings.json` and returns the previous
   and the saved value.
4. `commands::settings_saved` applies what changed outside the store: `apply_settings` (`settings_effects`:
   `launchAtLogin`, through `autostart::apply`), the daily-notes watcher, search, global shortcuts, the rail,
   the HTTP API, TimeTracker, calls and the tray; then it emits `settings_changed`.
5. The saved `Settings` comes back as the command's result; the slice stores it, and each window's root
   (`App`, `SettingsApp`, the overlay and the quick-notes editor) calls `useLook(lookOf(…))` or `applySettingsLook` (`lib/theme.ts`),
   which set `data-scheme`, `data-accent` and the font sizes on `<html>` through Burrow's appearance.

## A CLI request, end to end

`daybook status`:

1. `lib.rs` `run` parses argv (`cli::parse`) into `CliOutcome::Remote { message: IpcMessage::Status, … }`.
2. `instance::ask` sends it as a request line to `daybook.sock` (Burrow's `ipc::request`) and waits for the
   reply with the same id.
3. In the running app, Burrow's `ipc::serve` checks the peer's uid and hands the message to `remote::Remote`
   (the `ipc::Handler`), whose `remote::handle` answers `Status` with a `StatusReport { version, windowVisible }`.
4. The CLI prints it through `cli::reply::render`, or as JSON with `--json`, and exits 0. With no app running
   it exits 2 with "Daybook is not running"; `show`, `focus` and a bare `daybook` start the app instead.

## Process model

```
┌──────────── Daybook.app ──────────────────────────────────────────────────┐
│  Webview (React, hidden when closed)      Rust core (tokio runtime)       │
│  ┌──────────────────────┐   invoke   ┌─────────────────────────────────┐  │
│  │ components/          │ ─────────▶ │ #[tauri::command]s              │  │
│  │ state/store.ts       │            │ commands.rs, autostart, help    │  │
│  │ commands/ (keys)     │ ◀───────── │                                 │  │
│  │ api/index.ts         │   events   ├─────────────────────────────────┤  │
│  └──────────────────────┘            │ AppState: settings, keybindings,│  │
│  Tray icon, native menu ◀───────────▶│ ui_state, launches              │  │
│                                      │ store/ (JSON files)             │  │
└──────────────────────────────────────┴───────┬─────────────────────────┴──┘
                     Unix socket (ipc.rs)      │
  `daybook …` (2nd process, CLI) ──────────────┘
  daybook://show (deep link): macOS → tauri-plugin-deep-link → launch queue
```

- **One instance.** The first process binds `daybook.sock` in the config dir and holds `daybook.lock`. A
  second `daybook …` sends its request over the socket and exits
  ([backend: single instance](backend.md#cli-and-single-instance-handoff),
  [ADR 0008](adr/0008-cli-asks-the-running-app.md)).
- **Window.** Closing the window (also ⌘Q, Hide to Menu Bar) hides it and the Dock icon; the app keeps running
  in the menu bar. Every show moves it to the pointer's screen. Quit only from the tray menu, the app menu's Quit Daybook, or `daybook quit`
  ([backend: window lifecycle](backend.md#window-lifecycle)). A Dock click shows the window again; showing a
  hidden window emits `window_opened`.
- **Settings** is a regular window of its own (`window/settings.rs` on Burrow's `SettingsWindow`, page
  `src/windows/settings/`), built on first use and hidden on close; `settings:<page>` opens a page ([windows.md](windows.md#settings)).
- **Overlay.** A non-activating panel (`window/panel/`) with its own page (`src/windows/panel/`) renders one view
  at a time over any app, on the pointer's screen ([windows.md](windows.md)).
- **Quick notes editor.** A small floating window (`window/quick_notes.rs`, page `src/windows/quicknotes/`) that
  writes one topic of today's note with CodeMirror and stays open on blur
  ([windows.md](windows.md#quick-notes-editor), [vault.md](vault.md#quick-notes)).
- **Search.** An in-memory index of the vault (`search/`), kept current by a watcher, ranks notes for the `search`
  overlay and turns a note into Markdown for its preview ([search.md](search.md)).
- **Tray.** A template-image menu bar item (`tray.rs`): the context's label and the status as its title, the
  menu from `menu/model.rs`.
- **Calendar.** EventKit through objc2 (`calendar/`): the current context's calendars, cached for five minutes and
  dropped on `EKEventStoreChangedNotification`; the reminder engine is `reminders/` ([calendar.md](calendar.md)).
- **Presence and calls.** Sleep, lock and wake notifications plus `ioreg` (`presence/`); a 15 s call check over
  `lsappinfo`, `pgrep`, `pmset`, `ps`, the window server, Chrome and Arc through JXA and Accessibility (`calls/`);
  joining in the chosen app ([presence-and-calls.md](presence-and-calls.md)).
- **Status.** Working, Break and Off live in `status-memory.json`; a change is announced as `status_changed`,
  which other features listen to ([status.md](status.md)).
- **Launch at login** through Burrow's `autostart` (a LaunchAgent) with `--hidden`, so the app starts
  without showing the window; the debug build has a LaunchAgent of its own.
- **Launch requests wait until the page listens.** Rust holds `LaunchEvent`s (`Error`, `Notice`, `Activate`)
  in Burrow's `LaunchQueue` until the page calls `launch_listen` (Burrow's `useLaunchEvents`), then emits each
  as a `launch` event, so the page can't miss the request that started the app; a page that loads again holds
  them once more (`on_page_load`). Deep links (`deep_link.rs`) go through the same queue; what a link may do is `automation/link.rs`
  ([ADR 0056](adr/0056-links-navigate-and-prefill.md)).
- **Commands live in Rust.** Menus, global shortcuts and the palette run commands of one Rust bus by id;
  the page runs window-level commands through `run_command` and keeps its registry for keys inside a window
  ([commands.md](commands.md), [ADR 0017](adr/0017-commands-live-in-rust.md)).
- **Requests only the page can answer** go out as a `remote` event with an id and come back through
  `remote_reply` (`remote::Bridge`). `RemoteRequest` has no variants yet.

### Timers

Every interval, poll and debounce, in Rust and in the page. Tokio intervals set `MissedTickBehavior::Delay`
([backend: timers](backend.md#timers)); a hidden page reads nothing on a timer and catches up once when it
shows (Burrow's `onShown` and `isDocumentVisible`). A Rust loop that runs for as long as the app
does, a call follower included (`calls::follow`, `calls::subscriptions`), runs under Burrow's `task::supervise`,
which starts it again a second after a panic. One-shot delays (a quit that lets its reply
out, a settle after a change, a fade) are left out.

| Timer | Period | Runs while | Does |
|---|---|---|---|
| `scheduler.rs` `start` | `TICK` 15 s | always; coming back to the Mac ticks at once | the context switch by work hours, waiting note changes, the wizard (not while away or an overlay is open), check-ins, the links' events |
| `calls/watch.rs` `start` | `TICK` 15 s | the Mac is awake; with detection off or no vault it returns before any subprocess | the call check (`lsappinfo`, `pgrep`, `pmset`, `ps`, the window list, JXA for browser tabs) |
| `status/mod.rs` `start` | `TICK` 60 s | always | the menu-bar title's minutes (`tray::refresh`) |
| `status_rules/mod.rs` `start` | `TICK` 60 s | always; one check at a time | absence heads-ups from the calendar to Slack |
| `music/mod.rs` `install` | `POLL` 30 s | not away and music entries set; JXA only while Music runs (`script::is_running`) | the player state for calls and the context |
| `timetracker/call_drive.rs` `follow_calls` | `GROW_EVERY` 60 s | always (nothing to do without a call) | lets a running call's recording grow |
| `timetracker/follow.rs` `poll_until_woken` | `watch::POLL` 30 s | only with a TimeTracker without `watch` | reads its timer; otherwise `watch --json` streams and reconnects with backoff (`watch.rs` `Reconnect`) |
| `presence/mod.rs` `poll_while_locked` | `LOCK_POLL` 2 s | only while the screen is locked | checks whether it is unlocked again (`ioreg`) |
| `rail/mod.rs` `install` | `POLL` 150 ms, `FAST_POLL` 50 ms while it moves | always; with the rail off or no vault each poll returns before reading the pointer | the pointer for the screen-edge rail; its model is rebuilt after `MODEL_REFRESH` 30 s while it shows |
| `window/panel/mod.rs` `follow_front_app` | `FOLLOW_FRONT_APP` 500 ms | only while a sticky overlay waits unfocused | the app to hand focus back to |
| `burrow_core::watch::FolderWatch` | `QUIET` 300 ms, `MAX_WAIT` 2 s | on file events in the vault (daily notes, search) | batches changes |
| `slack/sender.rs` `Sender` | `RETRY_AFTER` 30 s | once, after a failed send | retries the newest Slack status |
| `App.tsx` | 60 s | the Daybook window shows | reloads the hub (greeting, day) |
| `components/hub/useActivityDay.ts` | 60 s | the Daybook window shows | reloads the Activity tab's day |
| `components/settings/AutomationPage.tsx` | `POLL_MS` 3 s | the page is open and Settings shows | the CLI and HTTP API status |
| `windows/panel/search/SearchView.tsx` | `INDEXING_POLL_MS` 700 ms | the search overlay is open and the index still builds | reloads the results |
| `state/slices/viewState.ts` | `WRITE_DELAY_MS` 500 ms, `MAX_WAIT_MS` 2 s | after a layout change | writes `ui_state.json` |
| `useAutosave` in `windows/quicknotes/useQuickNote.ts`, `windows/panel/JournalForm.tsx` | 800 ms, `AUTOSAVE_MAX_WAIT_MS` 5 s (`lib/autosave.ts`) | while typing | saves the quick note or the journal answers |
| `windows/panel/useCheckInTimeout.ts` | `CHECK_IN_TIMEOUT_MS` 60 s | a check-in overlay is open | closes it unanswered |

## Repository map

```
src-tauri/
  Cargo.toml                 crate `daybook`, lib `daybook_lib`, edition 2024
  tauri.conf.json            window, CSP, deep-link scheme, bundle; tauri.debug.conf.json renames the debug bundle
  Info.plist entitlements.plist capabilities/   usage strings; hardened-runtime entitlements (ADR 0037); window permissions
  src/main.rs lib.rs         startup: config dir, CLI parse, socket handoff, AppState, then app::start
  src/app.rs handlers.rs     Tauri builder (plugins, setup, run loop); every registered command
  src/instance.rs            socket handoff to the running app, instance lock, subcommand replies (Burrow's instance and ipc)
  src/cli/                   CLI: flags and outcomes (mod.rs), the words the app parses (grammar.rs), help (help.rs), human replies (reply.rs)
  src/ipc.rs remote.rs launch.rs   the socket's messages; dispatch (Burrow's ipc Handler) and requests the page answers (Burrow's `pending`); launch events on Burrow's LaunchQueue
  src/events.rs              every event name the backend emits
  src/state.rs               AppState
  src/error.rs lock.rs       AppError (+ ErrorKind, Burrow's errors mapped), Burrow's lock helpers
  src/store/                 Burrow's JsonFile and JsonStore re-exported, settings/ (repair rules tested in settings/rules/), keybindings.rs (on Burrow's keybindings), ui_state.rs, import/ (the one-time prototype import)
  src/commands.rs            settings and their effects, keybindings, ui state, launch events, links, folders, logs
  src/bus/                   Burrow's command bus with Daybook's flags and vault guard, and the app's commands (commands.md)
  src/contexts/ projects/    the current context and switching it; the projects gate
  src/status/                Working, Break, Off: memory, the change rule, status_changed (status.md)
  src/calendar/ reminders/   EventKit, the day's events and meeting links; the reminder rules (calendar.md)
  src/presence/ calls/       away (asleep, locked); call detection, the grace rule, joining (presence-and-calls.md)
  src/slack/                 Slack status, channel messages, the day's message (slack.md)
  src/focus/ journal/ routines/ todos/ quick_notes/ search/   the day's vault features (vault.md, routines.md, search.md)
  src/links/ jira/ launcher/ quick-access links, Jira issues, Project Launcher
  src/music/                 Apple Music control and automation (music.md)
  src/timetracker/ activity/ the TimeTracker CLI client (client.rs, cli.rs), its watch, calls and status timer, the Activity tab's day as timesheet cards (day/); the activity overlay and check-ins (timetracker.md)
  src/automation/ http_api/  actions shared by the CLI, links and the HTTP API (automation.md)
  src/stage/                 the Stage presenter hook (stage.md)
  src/rail/                  the screen-edge rail and its tooltip (windows.md)
  src/wizard/ status_rules/  routines and journal groups that open by themselves; absence heads-ups
  src/action_log/ diagnostics/   what Daybook sent where and why (Actions.log); Settings → Diagnostics
  src/usage.rs               what the owner does, on Burrow's usage log (no content)
  src/scheduler.rs           the clock tick
  src/net.rs                 the only HTTP client (the Keychain is Burrow's `secrets`)
  src/tools/                 the tools and their choices, which tools a surface shows
  src/hub/                   the Daybook window's view model (hub_view) and its sidebar rows
  src/locale.rs              `DateLocale`: Daybook's date forms on Burrow's `dates` (`system`)
  src/palette/               palette entries, ranking, running a pick
  src/shortcuts/             global shortcuts, accelerator names (Burrow's keys::Chord), the Shortcuts page's overview
  src/tray.rs notify/        menu-bar item, notifications and what macOS allows them (ADR 0057)
  src/deep_link.rs           daybook:// links
  src/window/                the Daybook window, Settings (settings.rs), the overlay panel (panel/), the quick-notes editor and its presentation, screens, focus hand-back (windows.md); the navigation guard is Burrow's
  src/menu/                  app menu as Burrow's MenuSpec, shown through its MenuBar (mod.rs), its keys (command_shortcuts.rs), the menu-bar menu model (model.rs) as Burrow's flat spec (tray_spec.rs)
  src/help.rs about.rs       Help menu targets outside the app (the README); what Settings → About and Privacy & Data show
  src/autostart.rs           launch at login (Burrow's autostart, the debug build's own LaunchAgent)
  src/vault/                 daily notes: location, note edits, ops, writer, bounded reads, pending changes, Obsidian CLI, watcher (vault.md)
  src/clock.rs process.rs    HH:MM, time windows, `iso_day`/`parse_day`; child processes through `burrow_core::process`
  src/dev.rs                 debug builds only: the `DAYBOOK` prefix for Burrow's dev (window frame, background launch, eval), demo events, dev commands
  src/demo/                  debug builds only: the demo seed and `dev seed` (ADR 0033)
  tests/no_network.rs        no network crate but reqwest's stack (ADR 0020), on Burrow's no_network
src/
  main.tsx modules.ts App.tsx
  api/index.ts types.gen.ts types.ts
  state/store.ts requests.ts slices/ (settings, viewState, hub)
  commands/                  index (APP_COMMANDS: the windows' own keys as Burrow page commands; scopes `hub`, `quickNotes`), shortcutsSheet (the `?` sheet's open state), remote
  components/                Sidebar (on Burrow's Sidebar), hub/ (Board, TodayCard, Events, DayTimeline, Inspector, TodoList, ActivityTab, ActivityCard), Toolbar, ShortcutsHost (Burrow's `?` sheet), ErrorBoundary (Burrow's crash screen with the log), settings/ (the pages on Burrow's SettingsWindow and blocks), …
  windows/panel/             the overlay page: PanelApp and a view per overlay (Palette, Context, Status, OfferOff, Focus, Journal, Wizard, QuickNotes, Links, Jira, Projects, Music, Activity, ShortcutList, Sample), parts/, search/
  windows/settings/          the Settings window's page: SettingsApp
  windows/quicknotes/        the quick-notes editor's page: QuickNotesApp, useQuickNote, look (the editor's colors)
  windows/rail/ railtip/     the rail and its tooltip: RailApp, RailTipApp
  stage/                     the Stage hooks: anchors, actions (stage.md)
  registry/settingsPages.ts  the Settings pages by id, in nav order
  lib/                       helpers: theme (Burrow's appearance), windowErrors (the log of the crash screen and toast-less windows), shortcuts, …
  styles/ test/
docs/                        this folder; adr/ holds the decision records
scripts/dev/ scripts/*.sh    dev loop, demo screens, e2e and smoke checks; release, install, stop, signing, clean build
.claude/                     rules, agents, skills, settings
```

## Webview hardening

- **CSP** in `src-tauri/tauri.conf.json` (`app.security.csp` and `devCsp`,
  [ADR 0037](adr/0037-hardened-runtime-strict-csp-and-no-navigation.md)): `default-src 'self'`,
  `script-src 'self'`, `img-src 'self' data:`, `connect-src` only to Tauri IPC, `frame-src`, `object-src`,
  `base-uri` and `form-action` `'none'`. Styles allow `'unsafe-inline'` and there is no
  `style-src-elem 'self'`: CodeMirror in the quick-notes editor injects `<style>` elements. `devCsp` adds
  inline scripts and Vite's HMR websocket ([backend: content security policy](backend.md#content-security-policy)).
- **Navigation guard:** `burrow_tauri::navigation::guard()` (registered in `app.rs`) keeps every webview on
  the bundled pages (and the dev server in debug builds); a blocked navigation is logged, and web links open
  in the browser through `commands::open_url`.
- **Native menu guard:** Burrow's `installNativeMenuGuard` in every page's `main.tsx` suppresses WebKit's
  context menu (Reload, Inspect) outside text fields; Daybook's own menus are drawn in the page
  ([ADR 0048](adr/0048-menus-are-drawn-in-the-page.md)).
- **Hardened runtime:** the bundle is signed with it and `src-tauri/entitlements.plist`
  (`scripts/sign-app.sh`, [ADR 0036](adr/0036-builds-are-signed-with-an-apple-development-certificate.md)).

## Platform

The code base targets **macOS on Apple Silicon** only. The platform-specific parts are listed in
[adapting.md](adapting.md#platform-specific-code): the config path, Unix sockets, window vibrancy, the tray,
the LaunchAgent and the dev scripts.
