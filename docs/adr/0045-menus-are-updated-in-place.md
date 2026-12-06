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
- **They are rebuilt only when their items or keys change**: a pure diff (`menu::update::changes`) compares
  the shown entries with the next ones and returns either the item changes or "rebuild". The app menu is
  Burrow's `MenuSpec` table shown through its `MenuBar`, whose `Plan::update_from` makes the same choice; it
  is rebuilt when a shortcut recording starts or ends (its keys rest and macOS's own items go meanwhile).
- Menu changes run on the main thread, where `tray::Shown` keeps the tray's shown entries and the menu, and
  `MenuBar` the app menu's plan.
- Rejected: rebuilding on every change (flicker, stale state between rebuilds); comparing and rebuilding
  only when something differs (still rebuilds for every tick and checkmark).

## Consequences

- A click on a check item first puts back the state macOS ticked by itself (`tray::undo_native_tick`); the
  command's own change then arrives as an item change.
- A new kind of menu entry needs its case in `menu::update`.
