# 0048. Menus are drawn in the page

## Status

Accepted (2026-11-12), implemented. Inherited from the family catalog (menus-in-the-page).

Updated (2026-12-06): folded in ADR 0040 (2026-11-10, one in-page menu component when the first menu comes);
its deferral is under Rejected. Its trigger, the first pop-up button, had come with Settings' thirteen native
`<select>`s.

## Context

Settings chose between options with native `<select>` elements. They draw WebKit's own menu: no palette colors,
captions or tiles, a look that differs from the app's, and nothing a test can drive like the rest of the page.

## Decision

- **One in-page menu component** draws every context menu and pop-up button: Burrow's (`@burrow/ui`, since
  2026-12-06; Daybook's own copy is gone). Its module state holds the open menu, `MenuHost` (once per window)
  draws it, `openMenu` / `openContextMenu` open it. It behaves like a macOS menu:
  placement at the mouse or under its button, flipping at the edges; Escape, a press outside, a scroll or leaving
  the window close it; arrow and letter keys; submenus; focus return; ARIA menu roles; a search field for long
  lists.
- **`PopUpButton` replaces `<select>`** everywhere in the page.
- **The menu bar and the menu-bar item stay native**, and so does the rail's right-click for now (a native menu
  of the rail's separate panel window).

## Rejected

- **Native `<select>` and native context menus in the page:** no palette colors, captions or tiles; an IPC call
  per menu.
- **A `<Menu>` wrapper per control.**
- **Defer the component until the first menu** (2026-11-10 to 2026-11-12): porting it before Daybook had an
  in-page menu was unused code to maintain ([ADR 0034](0034-small-feature-modules.md)); left when Settings'
  native `<select>`s turned out to be that first menu.

## Consequences

- A new choice of several is a `PopUpButton`; a new context menu calls `openContextMenu`.
- Tests open a pop-up by its name and pick its `menuitemradio` (`popUpOptions` and `choosePopUp` from `@burrow/ui/testing`).
