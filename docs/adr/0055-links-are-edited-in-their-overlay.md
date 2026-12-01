# 0055. Links are edited in their overlay

## Status

Accepted (2026-12-01), implemented. An exception to "all configuration lives in Settings" (`docs/ux.md`).

## Context

Links come and go with the work, and keeping them up meant leaving the overlay for Settings → Links, where a
new link starts as "New link" with `https://` and every keystroke's result is live in the menus and the rail.

## Decision

- **The `links` overlay adds, edits, removes and reorders links.** Settings → Links stays and edits the same
  list; the stored data doesn't change.
- **The form saves explicitly** (⌘↵), unlike Settings, so a half-typed link never reaches the menus. Removing
  asks nothing and offers Undo until the next edit or until the overlay closes ([ADR 0053](0053-undo-stays-in-the-editors.md): a change
  Daybook can reverse itself).
- **Links get no id.** An edit names the link's position and the link as it was loaded; when another link is
  there now, the edit is refused and the input stays.
- **The Links tool always shows**, since the overlay is where the first link is added.
- Rejected: opening Settings at the link (the detour this replaces); ids in the stored links (a migration for a
  short list that one owner edits); reading the clipboard when the overlay opens (macOS may ask each time; ⌘V
  does the same).

## Consequences

- The two places that edit links share their rules (`src/lib/linkRules.ts`).
- Other configuration stays in Settings; another exception needs its own record.
