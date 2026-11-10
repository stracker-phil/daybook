# 0041. The palette lists the menus

## Status

Accepted (2026-11-10). Matches Taskboard ADR 0043 (the palette runs the menus); Daybook already did it.

## Context

Taskboard made every menu item a palette entry from one table, so the two can't drift. Daybook's palette
(`palette/entries.rs` `palette_entries`) already flattens the menu-bar menu model (`menu::model::build_menu`)
with its dynamic submenus (contexts, projects, music, links, routines, journal groups), and adds a short list
of its own (`direct`: Settings pages, the rail, the log folder). Of the app menu's items, only the README was
missing.

## Decision

Keep the palette built from the menu model; what only the app menu offers goes into `direct` (the README now).
`palette:open` and `status:toggle` stay out on purpose (the palette lists the statuses), and closing a window
is no palette action.

## Alternatives

- **Taskboard's single table for both menus:** the app menu is a short native list with keys; merging it into
  the menu model would mix the menu bar's sections with the app menu's.

## Consequences

- A new menu-bar item reaches the palette by itself; a new app-menu item needs a line in `direct`.
