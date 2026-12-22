# Windows

`src-tauri/src/window/`. Daybook lives in the menu bar; its windows come and go over whatever the owner works
in.

| Window | Label | Kind | Level | Focus |
|---|---|---|---|---|
| Daybook window | `main` | regular window (`tauri.conf.json`) | normal | takes focus and activates Daybook; brings the Dock icon |
| Settings | `settings` | regular window (`window/settings.rs`, Burrow's `SettingsWindow`), built on first use | normal | takes focus and activates Daybook; brings the Dock icon |
| Overlay | `panel` | non-activating `NSPanel` (`window/panel/`) | pop-up menu (101), sticky views floating (3) | takes the keyboard without activating Daybook |
| Quick notes editor | `quicknotes` | regular window (`window/quick_notes.rs`), built on first use | floating | takes focus and activates Daybook; no Dock icon; stays open on blur |
| Rail | `rail` | inert `NSPanel` (`rail/`), built hidden at start | floating (3), on every Space and over full-screen apps | never takes focus; clicks land without activating Daybook |
| Rail tooltip | `railtip` | inert `NSPanel` beside the rail, ignores the pointer except over a menu card | floating (3) | never takes focus |

| File | Holds |
|---|---|
| `mod.rs` | the Daybook window: show (on the pointer's screen), hide, the Dock icon; closing a regular window |
| `settings.rs` | the Settings window (Burrow's `SettingsWindow`, moved to the pointer's screen), its page ids (`PAGES`) and former pages (`SECTIONS`, `page_of`) |
| `quick_notes.rs` | the quick-notes editor window: open on a topic, focus, hide with its frame kept |
| `presentation.rs` | the quick-notes editor's presentation mode ([Presentation](#quick-notes-editor)) |
| `display.rs` | pure geometry: `frame_on_display`, `presentation_frame`, `exit_frame`, `refit`; `Rect`, `Screen`, `screen_at`, `top_center` are Burrow's (`burrow_tauri::screens`) |
| `front_app.rs` | `FrontApp` and the pure close decision `hand_back` |
| `native.rs` | AppKit: window frames (screens and the pointer from `burrow_tauri::screens`), the frontmost app, activating and hiding apps |
| `panel/mod.rs` | the overlay: build, open, close, height, focus events |
| `panel/material.rs` | the popover material (`effects`) and its appearance per content tone (`match_content`) |
| `panel/placement.rs` | where the overlay sits: `place` (centred on a fresh open), `resize_from_top` (while open) |
| `panel/session.rs` | `PanelState`, the pure open and close rules, and `PanelSession` |
| `panel/handshake.rs` | `Handshake`: waits per session for the page's answer |
| `panel/native.rs` | Daybook's panel classes and placements on Burrow's `panel::Panel` (class swap, Space, level, opacity, key) |
| `panel/commands.rs` | the Tauri commands |

Every webview gets Burrow's navigation guard (`burrow_tauri::navigation::guard`, registered in `app.rs`):
only the app's own pages load; web links open in the browser
([ADR 0037](adr/0037-hardened-runtime-strict-csp-and-no-navigation.md)).

## What needed objc2

Tauri covers creating, showing, hiding and sizing windows, the Dock icon (`set_dock_visibility`), window
events and running code on the main thread. objc2 (`native.rs`, `panel/native.rs`) covers what it doesn't:

- turning the overlay into a non-activating `NSPanel` that can become key without a title bar (a class swap to
  `DaybookPanel`, as in TimeTracker's timer picker), its collection behaviour, level and alpha; the material
  view's `NSAppearance` and `invalidateShadow` after a frame change;
- `orderFrontRegardless` + `makeKeyWindow` (keyboard without activation), `isKeyWindow`, `orderOut:`;
- `NSScreen` frames and `NSEvent.mouseLocation` (the pointer's screen), `NSWindow` frames in Cocoa
  coordinates;
- `NSWorkspace.frontmostApplication`, `NSRunningApplication` activation, `NSApp isActive` / `hide:`, and the
  on-screen window list (`CGWindowListCopyWindowInfo`) to tell whether an app has a window on the current Space;
- the quick notes editor's presentation: its level above the menu bar, hiding the window buttons, turning
  resizing off, and `NSApplicationDidChangeScreenParametersNotification`.

The class swap only works while `DaybookPanel` has the same memory layout as tao's `TaoWindow`: the same size
and the `focusable` ivar at the same offset (`same_layout`, which looks through the key-value-observing
subclass AppKit puts on observed windows). tao 0.37.2 keeps that flag in a Rust struct instead, so `Cargo.toml`
pins tao to 0.37.1, as TimeTracker's lock does. On a mismatch the overlay stays a plain window and the log
says so ("The overlay stays a plain window"); it then loses the non-activating behaviour.

Every AppKit call runs on the main thread: window events already do; async code goes through
`panel::on_main` or `AppHandle::run_on_main_thread`.

## The overlay

One window, created hidden at startup (`panel::build`), whose page (`src/windows/panel/`) renders the current
view. Every opening is a new session; the page answers per session.

**Opening** (`panel::open(view, args)`, called by the bus commands that open overlays):

1. `PanelState::request` decides: a repeat within 250 ms is ignored; the view that is open already closes
   (the same request toggles); anything else becomes a new `PanelSession { session, view, args }`.
2. When the overlay wasn't open yet, the frontmost app (never Daybook itself) and whether Daybook is active are
   remembered for closing.
3. The session goes to the page (`panel_session` event; a page that loads later asks with `panel_session`).
   The page renders it and reports its content height (`panel_ready`), at most 400 ms later.
4. The window takes that height (48 to 640 points), is placed centred on the pointer's screen a fifth of the
   way down (`placement::place`, `top_center`), and is shown at alpha 0 with the keyboard
   (`orderFrontRegardless`, `makeKeyWindow`). An overlay already open keeps its top edge and middle, also where
   it was dragged, and only resizes (`placement::resize_from_top`); every fresh open is centred again, no spot
   is remembered.
5. Once the page reports its first painted frame (`panel_painted`, at most 120 ms), alpha goes to 1, so the
   window never flashes the previous view. 200 ms later the panel is made key again if macOS didn't.

While open, the page reports height changes (`panel_set_height`); the window grows downwards from a fixed top
edge. Heights reported after closing are ignored: resizing the hidden window would put it back on screen.

**Material** (`material.rs`): `build` gives the window the translucent popover material of the prototype's
panel (`effects`: `Effect::Popover`, `EffectState::Active`, radius 12). Tauri adds it as an
`NSVisualEffectView` below the webview, so the class swap and the alpha fade leave it alone. The state is
Active because the panel never becomes main: following the window's state would render it grey. The material
follows the macOS mode, but the page draws the content tone of the scheme picked for that mode, so each open
sets the material view's `NSAppearance` (Aqua or DarkAqua) to that tone (`match_content`, from
`lightScheme` and `darkScheme`); the page itself still sees the macOS mode. The card draws only the hairline
([ux.md](ux.md#overlays)).

**Dragging.** The grabber strip (`PanelApp`), the prompt (`PanelPrompt`) and the footer (`PanelFooter`) carry
`data-tauri-drag-region="deep"` (`DRAG_REGION` in `src/windows/panel/dragRegion.ts`): Tauri's drag script
starts a window drag from anywhere inside them except clickable elements (buttons, inputs, links, focusable
elements, option and button roles), and prevents the mousedown's default, so the caret stays in the field. The
native drag (`performWindowDragWithEvent:`) moves the non-activating panel without activating Daybook and
without taking key status from it, so `PanelState::lost_focus` never fires and the overlay stays open
([ADR 0016](adr/0016-overlays-never-navigate.md) holds). A double-click would toggle maximize, a no-op on the
non-resizable panel. `setMovableByWindowBackground:` isn't used: the webview takes the mousedown, and rows
would drag.

**Sticky views** (`STICKY_VIEWS` in `session.rs`: the activity overlay and `sample-sticky`) are on every Space
at the floating level and ignore focus loss, because macOS can't tell a Space switch from a click elsewhere.
While a sticky view waits unfocused, the app in front is followed every 500 ms, so closing hands focus to
where the owner is now. Other views appear on the active Space (also over a full-screen app) and stay there.

**Keeping open** (`panel_keep_open`, `PanelState::keep_open`): the page can make the open session behave as a
sticky view until it closes, e.g. the end-of-day check while the owner looks at the link it opened. A new
session or closing drops it.

**Focus loss** (`PanelState::lost_focus`): within 400 ms after opening the panel takes the keyboard back
(macOS shuffles focus right after a window appears); later a click elsewhere closes it, and the app that took
focus keeps it.

**A closed overlay is never on screen.** Closing sets alpha 0 before ordering the window out, and a closed
overlay that gets focus anyway (macOS can show it) is hidden again.

## Focus hand-back

Overlays never navigate: closing one hands keyboard focus only to the app the owner looks at now, and never
switches Spaces ([ADR 0016](adr/0016-overlays-never-navigate.md)).

Because the panel doesn't activate Daybook, the app in front usually stays active the whole time; ordering the
panel out returns the keyboard to it. Only when Daybook is active at close (it was activated meanwhile)
`front_app::hand_back` decides:

| Situation | Result |
|---|---|
| Daybook isn't active, or was active when the overlay opened, or another app took focus | nothing |
| the remembered app has a window on the current Space | activate it (`NSRunningApplication`, never `open -b`, which would relaunch or reopen windows) |
| the remembered app is on another Space | nothing: activating it would switch Spaces |
| no remembered app, and no Daybook window visible | focus the app with the topmost visible window (`native::focus_topmost_app`) |

An activation that fails falls back to that topmost app when no Daybook window is visible.

`front_app::topmost_app` reads the on-screen window list of every screen front to back and takes the first
normal window (layer 0, not transparent) that isn't Daybook's. Minimized and hidden windows aren't on screen, so
an app the owner just minimized or hid never comes back; a full-screen app on another screen does. Only
without any such window does Daybook hide itself, because then macOS activates the last used app even when all
its windows are hidden.

## The Daybook window

- **Pointer screen.** Every show (`window::show_main_in_background`, also `show_main`) first moves the window
  to the screen with the pointer: `frame_on_display` keeps its relative place (a window in a corner stays in
  that corner) and shrinks it to fit a smaller screen.
- **Activation policy.** Daybook is a menu-bar app: the Dock icon shows only while the Daybook window or
  Settings is open. Closing a regular window (close button, ⌘W, ⌘Q, Esc, `daybook hide`) hides it
  (`close_requested`, `hide_regular`); with the last one the Dock icon goes and, when Daybook is active, focus
  goes to the app with the topmost visible window ([Focus hand-back](#focus-hand-back)).

## Settings

`window::settings::open(app, page)` (`app:settings` without a page, `settings:<page>` with one; the sidebar
gear and Choose Vault… too):

1. Burrow's `SettingsWindow::prepare` (`settings_window()`: label `settings`, the page, `open_settings`) builds
   the window hidden the first time: `Settings`, 880 × 720 (at least 760 × 560), not maximizable, an overlay
   title bar with hidden title and the traffic lights at 20/22, loading
   `src/windows/settings/index.html?page=<page>` (percent-encoded).
2. Later it sends the page as `open_settings`; without a page the window stays where it was.
3. Daybook shows the Dock icon, moves the window to the pointer's screen, shows it and brings it forward.

Closing hides the window, so it keeps its page and scroll. `PAGES` lists every page id with its title in
the page list's order; `SECTIONS` the former pages that are now a group of one (`vault`, `calendar`, `slack`,
`jira`, `timetracker` on Connections); `RENAMED` the former ids of renamed pages (`workflows` → `workday`,
`status` → `diagnostics`), which `current_id` resolves first; `page_of` maps any of them to its page. `settings:<page>` takes both and refuses anything else (`notFound`); a
section's id reaches the page as is, which scrolls to that group. The palette lists one "Settings: <Title>"
entry per page and per section; renamed ids aren't listed. The page's own search (Burrow's `SettingsWindow`) finds every row and opens it without Rust
([frontend.md](frontend.md#settings)). While Settings is in front, Search (⌘F, `search:open`) emits
`settings_find` to it instead of opening the vault search (`settings::find_in_page`), which focuses the
Settings search field (Burrow's `focusSettingsSearch`).

## Quick notes editor

`window::quick_notes::open(app)` (a topic chosen in the picker, `notes:topic:<level>:<title>`) builds the
window the first time: `Quick Notes`, 420 × 380 (at least 300 × 180), always on top, no Dock icon, an overlay
title bar with the traffic lights at 14/18, loading `src/windows/quicknotes/index.html` at the frame it had
when it last closed (`quick_notes.json`). Each show moves it to the Space the owner looks at
(`native::move_to_active_space`) and gives it the keyboard; `open` also sends `quick_note_target`, so the page
saves the old topic and loads the new one, while `focus` (⌘F3 while it is open) only brings it forward.
While nothing is unsaved, a change of the topic in the note (`note_changed`, or the window gaining focus) goes
into the open editor as one change, keeping the cursor and the undo history. Whitespace that saving drops
doesn't count as a change, so the editor's own saves never replace what is typed.
Closing (Esc in the page, ⌘W, the close button) keeps the frame and hides it; with no other Daybook window left,
Daybook hides, so the app it came from comes back. Unlike the overlay, it stays open when it loses focus, and
hiding the Daybook window doesn't hide Daybook while the editor is on screen.

**Presentation** (`window/presentation.rs`, [ADR 0025](adr/0025-quick-note-presentation-covers-one-screen.md)):
`notes:present` toggles it, `notes:endPresentation` ends it. Entering remembers the window's frame and screen
(`display::Presentation`, in `QuickNotes`, never saved), puts the window over that screen's whole frame
(`screen_holding`, `presentation_frame`: menu bar strip and Dock included) at `NSMainMenuWindowLevel + 1`, hides
the window buttons and turns resizing off; the other screens stay as they are, and overlays still open above it.
Leaving restores the frame (`exit_frame`: moved onto a remaining screen when that one is gone) and the floating
level. A screen change refits it (`refit`). Closing ends presentation first, so `quick_notes.json` never holds
the full-screen frame (`frame_to_remember`); switching topics keeps presenting. The page hears
`quick_note_presentation` and asks `quick_notes_presentation` when it loads.

## The rail

`src-tauri/src/rail/` puts a slim bar of tools at the screen edge ([ux.md](ux.md#the-rail)). The windows are
`DaybookInertPanel`s (`rail/native.rs`, a class swap like the overlay's whose `canBecomeKeyWindow` answers NO):
non-activating, on every Space including full screen (`canJoinAllSpaces`, `stationary`, `fullScreenAuxiliary`,
`ignoresCycle`), floating, `setCanHide:NO` so hiding Daybook leaves them up, and accepting the first mouse.
A context whose "Rail at the screen edge" is off (`Context::rail_at_edge`) turns the edge trigger off while it is
current; `rail:toggle` and calls still show the rail.

| File | Holds |
|---|---|
| `geometry.rs` | pure, y-down as on screen: `rail_frame` (edge, position, size), `bar_inner_edge`, `edge_at` (is the pointer in a trigger zone), `side_for`, `flip` (to Cocoa's y-up) |
| `edge.rs` | pure: where the pointer counts as at the edge (the trigger zone, the shown rail's own edge) |
| `visibility.rs` | pure: `next_rail_step(view, timers, now, delays)`: show after resting at the edge (`showDelay`), hide after leaving (`hideDelay`); held while hovered or a menu is open; `is_inside` |
| `controller.rs` | pure state machine: `poll` (pointer, screen, call), `toggle` (pins a rail the edge showed, hides a pinned one), the call's own edge and position, handing a pinned rail to the pointer's screen; returns `Action`s |
| `follow.rs` | pure: how an open rail follows (a call takes it to the call's place, a kept rail goes to the pointer's screen) and the pointer its page gets |
| `tip.rs` | pure: the tooltip card's state, `column_for` (a column as tall as the work area beside the bar), the menu card holding while the pointer is near it, picks limited to offered commands |
| `model.rs` | pure: `rail_model` turns `ToolState` and the rail settings into `RailModel` (buttons in tool order with captions, the status dot, the call button) |
| `mod.rs`, `window.rs` | the adapter: the pointer poll (50 ms near the rail, in the trigger zone or on a menu; 150 ms elsewhere), applying actions to the windows, events to the pages; `settings_changed` applies the rail settings of the current context (`Rail::in_context`), also on a context switch |
| `tip_window.rs` | the tooltip window's work: the card for a hovered button, its choices, picks |
| `native.rs` | AppKit: the `DaybookInertPanel` class swap, Spaces, level, `setCanHide:NO` |
| `commands.rs` | the Tauri commands and `rail:toggle` |

The rail never becomes key, so WebKit sends it no hover: Rust relays the pointer (`rail_pointer`,
`rail_tip_pointer`) and the pages hit-test it. A button click runs its command through `run_command`; a right
click opens the menu-bar menu (`rail_context_menu`). Hovering a button asks Rust for its tooltip
(`rail_show_tip`); Rust fills the card from its own model (`rail_tip_content`), the page reports the card's rect
(`rail_tip_rendered`), Rust places the window (`rail_tip_placed`) and fades it in. A pick runs only a command the
card offers (`rail_tip_run`) and hides the card, except for context and music choices.

## Page side

`src/windows/panel/` is its own page (`index.html`, a Vite input): `PanelApp` renders the grabber and the
session's view, reports ready and painted, observes its height, and loads the appearance from Settings for each session.
`commands.ts` registers `panel.close` (Escape, also inside text fields) as the window's only page command while
`PanelApp` is mounted, and routes the window's keys to it in the bubble phase, after the views: a view that
answers a key itself (Escape back to a list, ↵ to run) calls `preventDefault()`, and the key goes no further;
Burrow's `handlePageKeydown` decides the rest (no key during text composition, none under an open popover or
menu, a held Escape runs once). `useTabTrap` (`@burrow/ui`) keeps Tab and ⇧Tab inside the page: leaving the
web content would move focus out of the window, and the overlay would close. Views: `context` (`ContextView`, the switcher), `palette` (`PaletteView`,
[commands.md](commands.md#palette)), `status` (`StatusView` with `EndOfDayListStep` and `EndOfDayStep`), `focus` (`FocusView` with `FocusEditor`, [slack.md](slack.md#the-days-message)), `activity` (`ActivityView` with `ActivityParts`, sticky; [timetracker.md](timetracker.md#the-activity-overlay)), `journal` (`JournalView`, `JournalForm`
with `JournalAnswers`, autosaved through Burrow's `useAutosave` (with a maximum wait); [vault.md](vault.md#journal)), `wizard` (`WizardView`, a
routine's checklist; [routines.md](routines.md#the-overlay)), `quicknotes` (`QuickNotesView`, the
quick-notes topic picker; [vault.md](vault.md#quick-notes)), `music` (`MusicView`, [music.md](music.md#the-overlay)), `links` (`LinksView`), `projects` (`ProjectsView`), `jira` (`JiraView`), `search` (`search/SearchView`, 980 pt wide where the others are 580 (`view_width`); [search.md](search.md#the-overlay)) and `offer-off`
(`OfferOffView`) ([status.md](status.md#the-overlay)), and the sample view (`sample`, `sample-sticky`: a text field, a list and a
button; opened in debug builds by `sample:open` and `sample:sticky`).

`scripts/dev/overlay.sh [sticky] [delay]` runs `sample:open` (or `sample:sticky`) in the debug app after a delay, so you can
switch to another app or Space first.

## Commands and events

| Command | Args | Returns |
|---|---|---|
| `panel_close` | – | – |
| `panel_session` | – | `PanelSession \| null` |
| `panel_ready` | `session`, `height` | – |
| `panel_painted` | `session` | – |
| `panel_set_height` | `height` | – |
| `panel_keep_open` | `keep: bool` | – (the open session stays while focus is elsewhere) |

`panel_session` (event, to the `panel` window only): the `PanelSession` to render, `null` once it closed.
`quick_note_target` (event, to the `quicknotes` window only, no payload): another topic was chosen.
