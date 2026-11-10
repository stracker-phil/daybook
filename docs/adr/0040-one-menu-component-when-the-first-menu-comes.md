# 0040. One in-page menu component, when the first menu comes

## Status

Accepted (2026-11-10). Defers Taskboard ADR 0034 (one in-page menu component).

## Context

Taskboard draws every context menu and pop-up button with one component (`components/menu`). Daybook has no
in-page menu yet: its menus are native (the app menu, the menu-bar menu) and its choices are overlay views.

## Decision

Don't port the component now. When Daybook gets its first context menu or pop-up button, it adopts
Taskboard's `components/menu` (keys, type-to-select, submenus, its look) rather than writing its own.

## Alternatives

- **Port it now:** unused code to maintain, against [0034](0034-small-feature-modules.md).
- **Native context menus through Tauri:** consistent with macOS, but they can't show the app's own rows
  (colors, icons, checkmarks as the overlays draw them).

## Consequences

- The first menu costs a port, not a design.
