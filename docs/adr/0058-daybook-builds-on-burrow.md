# 0058. Daybook builds on Burrow; a few pieces stay its own

## Status

Accepted (2026-12-06), implemented on Burrow `v0.8.0`. Follows the family's rule that shared code comes from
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
- **The overlay palette** (`windows/panel/PaletteView.tsx` on the panel parts in `windows/panel/parts/`).
  Burrow's `Palette variant="panel"` refocuses on window focus (untested in a non-activating panel) and is
  drawn unlike the panel's other views (ADR 0028). Daybook keeps its view until Burrow ships the panel
  window and its parts.
- **List keys in the panel** (`windows/panel/listKeys.ts` `cycle`, `useKeyScroll`). A list scrolls only after
  a key move, never on a hover highlight (`docs/ux.md` → Stable controls); Burrow's palette list scrolls on
  hover.
- **`DraftInput`** (`components/settings/controls.tsx`). Inline item lines need a bare input with a class and
  a number range; Burrow's `DraftField` has neither. It runs on Burrow's `useDraft`.
- **The tray** (`tray.rs`, `menu/model.rs`, `menu/update.rs`). Burrow has no tray module yet; the menu-bar
  item is built from Daybook's model and changed item by item (ADR 0045).
- **Smaller helpers without a Burrow module:** the notification settings (`notify/`, ADR 0057), the local
  HTTP API (`http_api/`, ADR 0021), the vault watcher with a maximum wait (`vault/watch.rs`), the
  TimeTracker `watch` stream in its own process group (`timetracker/cli.rs`), `ClearOnDrop` (`lock.rs`),
  the global-hotkey notation at the recorder (`lib/shortcuts.ts` `storedBinding`, `settingsShortcut`), the
  zoom commands (`commands/index.ts`), the overlay panel window and its parts, and the rail.

- Rejected: keeping Daybook's copies (every fix had to be made twice, and the family drifted apart);
  copying Burrow's source into the repo (the same drift, one step later); waiting until Burrow covers
  every piece (the copies would have stayed for months); bending Daybook's panel views to Burrow's palette
  (they would look unlike the rest of the panel).

## Consequences

- A fix in Burrow reaches Daybook with the next tag; moving to a newer tag is the blueprint's `upgrade`
  mode, and Daybook stays on one tag until its plan is done.
- Every piece that stays Daybook's is a change request for Burrow; when Burrow ships it, the next upgrade
  replaces Daybook's piece and updates this record.
- Burrow's TS types for its own structs are written by hand in `src/api/types.ts`, since Burrow's `ts`
  feature writes them outside Daybook's generated file.
