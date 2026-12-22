# 0058. Daybook builds on Burrow; a few pieces stay its own

## Status

Accepted (2026-12-06), implemented on Burrow `v0.8.0`; updated for `v0.13.0` (2026-12-17) and `v0.14.1` (2026-12-22). Follows the family's rule that shared code comes from
Burrow by tag, never as a copy (`CLAUDE.md`, the `burrow` plugin's `app-blueprint` skill).

## Context

Daybook grew before Burrow existed and kept its own copies of what the family later moved into Burrow: the
instance lock and socket, the command bus, the JSON stores, the log setup, the menus, the Settings window,
the hosts, keys and controls of the page. Copies drift: a fix in one app never reached the others. The align
audit of 2026-12-05 listed every copy; the Burrow upgrade plan replaced them module by module.

## Decision

Daybook takes Burrow by one release tag: `burrow-core` and `burrow-tauri` in `src-tauri/Cargo.toml` (feature
`ts`; `burrow-core/test-util` behind Daybook's `test-util`), `@burrow/ui` in `package.json`. Where Daybook
needs its own texts, store, log target or error type, it adds one thin wrapper around Burrow's piece (`bus/`,
`store/`, `lock.rs`, `error.rs` `from_burrow_errors!`, `components/settings/`). Which module comes from
where: [architecture.md → Burrow](../architecture.md#burrow).

What stays Daybook's, and why:

- **Bus host and flags** (`bus/mod.rs` `Host`, `Flags`). Burrow's `CommandBus` is generic and knows no vault
  and no links. Daybook's guard opens Settings when a command needs a vault (`Flags::NEEDS_VAULT`), and
  `Flags::NAVIGATES` decides what a `daybook://` link may run (ADR 0056); both ride on Burrow's command
  `meta`.
- **IPC messages** (`ipc.rs` `IpcMessage`, `remote.rs`). Burrow's `ipc` carries the line protocol, the
  peer-uid check and the timeouts; the messages and their answers are Daybook's CLI.
- **Log target** (`action_log::TARGET`, `FILE_NAME`). Burrow's log plugins write the app log;
  `log_builder_routing` sends the action log's records to `Actions.log` only (ADR 0049). The routing is
  Burrow's; what goes there is Daybook's.
- **The debug build's LaunchAgent** (`autostart.rs`). Burrow's `autostart::plugin_with_debug_agent` gives
  the debug build an agent of its own under `Daybook (Debug)`, so trying launch at login there never touches
  the installed app's. Keeping launch at login in the debug build is Daybook's choice.
- **Settings window placement** (`window/settings.rs`). The window is Burrow's `SettingsWindow`; Daybook moves
  it to the pointer's screen before it shows, like every window of a menu-bar app (ADR 0051), and keeps
  its page ids in `PAGES`.
- **The overlay views** (`windows/panel/*View.tsx`, `windows/panel/listKeys.ts`). The panel window is Burrow's
  `Panel` and the views build from Burrow's panel parts (`PanelList`, `PanelOption`, `PanelInput`,
  `PanelFooter`, …, re-exported by `windows/panel/parts/`), sized to the prototype by `panel.css` (ADR 0028).
  Daybook keeps `PanelKey` (an outline cap; Burrow's `.keycap` is filled), `CurrentMarker`, `ProjectKeys`,
  `PanelChoices` and `PanelSegmented`.
- **The tray's model and title** (`menu/model.rs`, `tray.rs`). The menu is shown through Burrow's
  `MenuBar::tray` (`MenuSpec::flat`, `menu/tray_spec.rs`); the menu-bar title, which Burrow does not set, and
  the rail's right-click menu (`tray::context_menu`, a one-off native menu Burrow cannot build from a plan)
  stay Daybook's.
- **The launch queue and the run-loop arms** (`launch.rs`, `app.rs`). Daybook holds launch notices while
  `AppState` opens, before an `AppHandle` exists, so it keeps Burrow's `LaunchQueue` itself instead of
  `PageLaunches`, which delivers through a handle. A Dock click shows the window through `window::show_main`
  (pointer screen, Dock icon, usage record), which `run_event`'s `MainWindow::show` doesn't do; the exit arm
  adds Daybook's work and `process::stop_all`.
- **The rail windows' root** (`components/RailWindowRoot.tsx`). The rail and its tooltip are never key, and
  `WindowRoot` dims a window that isn't, with no prop to leave it out; they mount only the crash screen and log
  what nothing caught, as `WindowRoot` would.
- **Smaller helpers without a Burrow module:** the local HTTP API (`http_api/`, ADR 0021), the global-hotkey notation at the recorder (`lib/shortcuts.ts`
  `storedBinding`, `settingsShortcut`) and the standard menus' keys it checks against, and the rail.

- Rejected: keeping Daybook's copies (every fix had to be made twice, and the family drifted apart);
  copying Burrow's source into the repo (the same drift, one step later); waiting until Burrow covers
  every piece (the copies would have stayed for months); bending Daybook's panel views to Burrow's palette
  (they would look unlike the rest of the panel).

## Consequences

- A fix in Burrow reaches Daybook with the next tag; moving to a newer tag is the blueprint's `upgrade`
  mode, and Daybook stays on one tag until its plan is done.
- Every piece that stays Daybook's is a change request for Burrow; when Burrow ships it, the next upgrade
  replaces Daybook's piece and updates this record.
- Burrow's types that cross IPC come from `@burrow/ui`: with the crates' `ts` feature the generated file names
  them (`import("@burrow/ui").StatusGroup`) instead of a copy.
