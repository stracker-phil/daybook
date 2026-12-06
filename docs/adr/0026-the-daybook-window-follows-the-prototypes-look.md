# 0026. The look: complete palettes, three schemes, native controls, the prototype's Daybook window

## Status

Accepted (2026-10-27), implemented. Inherited from the family catalog (color-palettes; appearance, option a
scheme per macOS mode plus an accent; native-look, option a main window that follows an owner-approved mockup).

Updated (2026-12-06): folded in ADR 0007 (2026-10-24, color schemes are complete token sets), ADR 0009
(2026-10-24, three schemes built from four palettes) and ADR 0011 (2026-10-24, the app looks native). What holds
of them is in the Decision; what this record replaced is under Rejected. The overlay panel's look is
[ADR 0028](0028-overlays-follow-the-prototype.md); which scheme applies in which macOS mode is
[ADR 0010](0010-a-scheme-per-system-mode.md).

## Context

The app runs in light and dark mode, with a sidebar that can be dark beside light content. A missing dark value
shows only when someone looks, and a color written into a component breaks the moment the look changes. Daybook
is "a daily companion, not a dev tool": the apps it sits beside all day (Calendar, Reminders, System Settings,
Fantastical, Obsidian, TimeTracker) offer a few designed looks, not a gallery of editor themes. TimeTracker went
through cards with borders, filled web buttons, chips and repeated toolbars before arriving at a native look;
Daybook took that result from the start.

The owner then compared the native Daybook window with the Glaze prototype side by side and preferred the
prototype: its sizes, spacing, colours and layout (the Glaze components on a 13px rem).

## Decision

**Colors come from four complete palettes.** `src/styles/palettes/` holds `content-light.css`,
`content-dark.css`, `sidebar-light.css` and `sidebar-dark.css`, each a complete token set for its surface:
surfaces, text, lines, fills and shadows. Palettes of a kind define the same custom properties. The accent and
context hues are Apple's system colours per tone, as in the prototype's `context-color.ts`; they live in the
content palettes and also apply to a sidebar of the same tone (the sidebar palettes hold no hues). `theme.css`
holds only derived tokens; text on a hue's fill is white on the deep hues and near-black on the light ones
(yellow, orange, green, teal), derived from the hue's lightness. No color literal appears outside a palette
file; a Vitest scan (`src/styles/colors.test.ts`) enforces it and checks that both palettes of a kind match, and
`contrast.test.ts` checks text contrast per palette.

**A scheme is one of three looks built from them:** Default (dark sidebar, light content), Light (all light) or
Dark (all dark). `lib/theme.ts` maps a scheme to a content tone and a sidebar tone (`schemeLook`) and sets
`data-content` and `data-sidebar` on `<html>`; the sidebar has its own token set (`--sidebar-*`).

**Outside the Daybook window the app looks native** (the Settings window, dialogs, toasts, controls and the
unified toolbar elsewhere):

- **Type:** the system font (SF Pro through `-apple-system`) at the macOS text styles (13px body, 11px
  secondary, 15px titles), tabular figures. Mono (SF Mono through `ui-monospace`) only for machine text such
  as paths, URLs and commands. No bundled fonts.
- **Surfaces:** neutral greys, no tint. Content is the window background. Grouped content is a System
  Settings inset group: a translucent quaternary fill (`--fill-quiet`), a 10px radius, no border, hairline
  separators, no hover fill on plain rows. Where a scheme's sidebar tone matches the macOS mode, the window's
  sidebar material shows through (vibrancy).
- **Window chrome:** a unified toolbar. A view with a title renders `Toolbar`: title, detail and actions in
  one row beside the window buttons. The title bar is `Overlay` with drag regions.
- **Controls:** AppKit metrics: 22px push buttons with a bezel shadow; the accent fill only for a sheet's
  default button; borderless toolbar and inline buttons; native popup buttons; 22px fields with the accent
  focus ring; a fill-track segmented control; a white-thumb switch. Default buttons sit last, Cancel before
  them, destructive actions at the leading end. Labels after a name are plain secondary text, never chips.
- **Accent:** System follows the macOS accent color (WebKit's `AccentColor`) and is the default; the nine
  hues are the alternatives.

**The Daybook window (sidebar, board, inspector) follows the prototype** in px: a 220px sidebar on `#212121`
with white labels and icons, 32px tool rows, an 18px semibold weekday, a 680px board column with 32px between
blocks, 11px medium section titles, 36px chips, 16px checkboxes, the inspector on the content surface with an
accent-filled tab, no rule under the toolbars, the inspector toggle in the lower right corner, light hairlines
that fade out at the window's vertical edges, and Glaze's inactive-window dimming. The type stays SF Pro (the
prototype's Inter is not bundled). Dates follow the macOS locale (`AppleLocale`), as the prototype's
`toLocale*String` did. Todos tick from the inspector, as in the prototype, through the note writer
([ADR 0015](0015-one-write-path-into-the-vault.md)).

## Rejected

- **Free-form colors** (a hex picker): they break on a change of look.
- **A gallery of editor themes:** it makes an app look like a code editor.
- **The prototype's web-style controls** and TimeTracker's earlier cards with borders, filled web buttons, chips
  and repeated toolbars.
- **The native look for the Daybook window** (2026-10-24 to 2026-10-27): rem-based type and spacing, a quiet
  inspector pane, a rule under every toolbar, deep accent hues with one text colour on them (one `--on-accent`
  per palette) and a read-only todo list. The owner preferred the prototype side by side.
- **Accent hues tuned per palette, with the sidebar's own hues** (2026-10-24 to 2026-10-27): replaced by Apple's
  system colours per tone, as in the prototype.

## Consequences

- Nine accent hues; anything that needs a color picks one of them. Every new style needs a token first, and
  every missing token fails the scan.
- No scheme gallery: adding a look means a new scheme value and, at most, another palette file. Contrast is
  checked per palette, not per look.
- No single text colour reaches 4.5:1 on every Apple hue; text on fills reaches at least about 3:1. On the
  light sidebar the light hues are only readable as capped text (`--context-text`, `--accent-text`).
- The sidebar and the board don't scale with the text size.
- The window can be dragged by any empty part of a toolbar.
- The vibrant sidebar depends on the macOS mode, so a scheme looks slightly different in each mode; the
  Default scheme's dark sidebar in light mode stays opaque.
- An unknown accent in `settings.json` falls back to System.
- `docs/ux.md` holds the token and control spec and the window's values.
