# 0051. Daybook is a menu-bar app

## Status

Accepted (2026-11-12), implemented. Inherited from the family catalog (closing-keeps-running, option Menu-bar
app). Records what `docs/ux.md` and `docs/windows.md` already described.

## Context

Daybook guides the whole day: status, reminders, overlays and global shortcuts work with every window closed.
The family lets an app be a Dock app or a menu-bar app; Daybook's pick had no record.

## Decision

- **A menu-bar app.** The tray item (`tray.rs`) is always there; the Dock icon shows only while the Daybook
  window or Settings is open (`burrow_tauri::window::set_dock_icon`). Setup turns Daybook into an accessory app before it
  builds any window: macOS keeps a panel built while the app was a regular one off full-screen Spaces, so the
  rail would show only on desktop Spaces.
- **Closing hides.** The red button and ⌘W hide the window; only Quit Daybook (menu-bar menu, palette)
  ends the app. `RunEvent::ExitRequested` without a code is ignored; windows are declared `visible: false` and
  shown by Rust, so `--hidden` never flashes them; launch requests wait in Rust until the page listens (`launch_listen`).
- **Launch at login** as a LaunchAgent with `--hidden` (`autostart.rs`).
- Rejected: a Dock app (Daybook's job is mostly outside its window); quitting on the last closed window.

## Consequences

- Every action must work with no window open, through the bus, the menu-bar menu, shortcuts and the CLI.
