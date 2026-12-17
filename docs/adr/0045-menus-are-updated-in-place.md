# 0045. Menus are updated in place

## Status

Accepted (2026-11-12), implemented. Inherited from the family catalog (menu-bar-updated-in-place; reference:
Launcher commit "Rebuild the menu bar and tray only when they change", Taskboard `menu/place.rs`).

## Context

`tray::refresh` replaced the whole menu-bar menu (`set_menu`) whenever anything in it changed, a checkmark or
an enabled flag included, and it runs every minute and on every status change. The app menu was built once
and read its commands' enabled checks only then, so its greyed items went stale. Each new menu makes macOS
redraw it, which flickers.

## Decision

- **The tray menu and the app menu are built once and then changed item by item**: labels (`set_text`),
  enabled (`set_enabled`) and checked (`set_checked`) states, and the tray title.
- **They are rebuilt only when their items or keys change**: both are Burrow `MenuSpec` tables shown
  through a `MenuBar` (the tray's is `MenuBar::tray` with `MenuSpec::flat`, `menu/tray_spec.rs`), which
  compares the shown plan with the next one and changes items in place, refills a submenu, or rebuilds. The
  app menu is rebuilt when a shortcut recording starts or ends (its keys rest and macOS's own items go
  meanwhile).
- Menu changes run on the main thread, where each `MenuBar` keeps its shown plan and `tray::Shown` the tray's
  title.
- Rejected: rebuilding on every change (flicker, stale state between rebuilds); comparing and rebuilding
  only when something differs (still rebuilds for every tick and checkmark).

## Consequences

- A click on a check item first puts back the state macOS ticked by itself (`MenuBar::clicked`, through
  `tray::clicked`); the command's own change then arrives as an item change.
- A new kind of menu entry needs its case in `menu::tray_spec`.
