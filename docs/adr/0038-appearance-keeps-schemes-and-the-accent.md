# 0038. Appearance keeps its schemes and the accent

## Status

Accepted (2026-11-10). Considered the family catalog's appearance option Automatic / Light / Dark, one palette each
(Taskboard's), and kept [0026](0026-the-daybook-window-follows-the-prototypes-look.md) and
[0010](0010-a-scheme-per-system-mode.md) (appearance, option a scheme per macOS mode plus an accent).

## Context

Taskboard replaced Daybook's three schemes per macOS mode, the four palette files and the accent picker with
Automatic / Light / Dark and one palette each, because it had one look and no second one to choose. Daybook
has the second look (the dark sidebar of the Default scheme), and its contexts tint the UI through the
accent machinery (`--context` beside `--accent`).

## Decision

Keep the schemes, the palette files and the accent. Taskboard's model is not adopted.

## Alternatives

- **Taskboard's three-way appearance:** simpler, and the siblings would match; it would drop the Default
  scheme's dark sidebar and need a settings migration, for no gain to the owner.

## Consequences

- The appearance code stays larger than Taskboard's; `docs/ux.md` → Appearance and tokens stays the reference.
- A later wish for an app-level Light/Dark switch is a new record.
