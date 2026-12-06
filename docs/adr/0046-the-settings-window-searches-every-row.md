# 0046. The Settings window searches every row

## Status

Accepted (2026-11-12), implemented. Inherited from the family catalog (settings-window).

## Context

Settings has 18 pages and about 140 rows. Its search narrowed the page list by page label, nav group or the title
of a former page's group, so a setting was found only by knowing which page held it. The family's Settings window
finds a setting by its own name, as System Settings does.

## Decision

- **Every page registers its rows** (`SettingsPage.rows`: `id` = the anchor, `title` = the label, `keywords`,
  `under`), and every labelled `Row` and `Group` carries the same `anchor`. `searchIndex.test.tsx` renders each
  page and fails on an anchor without an entry, an entry without its row, or a title that isn't the label
  (Burrow's `settingsIndexProblems`).
- **Rows with their own names per item, or straight from Rust** (diagnostics, hosts, tools, daily-note
  sections, call services) sit in `Unindexed`; the search finds their page. Rows that repeat per item under a
  fixed label (a context's Color) are indexed once and reveal the first.
- **Typing replaces the page list with one ranked list of pages and rows**, in the palette's order (label starts
  with the query, a word starts with it, every word, letters in order). The page ranks with Burrow's
  `searchSettings` (since 2026-12-06; `lib/rank.ts` before): the rows live in the page, and Rust's `palette/rank.rs` would cost an IPC round trip per keystroke for the same
  answer. A row hit is two lines (page, row); picking one opens its page scrolled to the row and washes it in
  the accent once, again on every pick; `under` is revealed while the row itself isn't shown.
- **⌘F focuses the search** while Settings is in front: the app menu owns the key (Search Vault), so
  `search:open` sends `settings_find` to Settings instead of opening the vault search.
- Former pages (Rust's `SECTIONS`) are now group rows with that id, so `settings:<id>` still opens them.
- Rejected: page titles only; a hand-kept list of keywords per page (drifts, one hit per page hides the rest);
  reading rows from the rendered pages at runtime (only the shown page exists); searching descriptions
  (keywords hold the synonyms); ranking in Rust per keystroke.

## Consequences

- A new labelled row needs an `anchor` and an entry, or sits in `Unindexed`; the index test says which.
- The current page in the list is filled with the accent, as in System Settings.
