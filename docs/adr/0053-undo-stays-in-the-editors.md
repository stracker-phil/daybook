# 0053. Undo stays in the editors; outside writes are changed back

## Status

Accepted (2026-11-12). Inherited from the family catalog (undo, option No undo, "Change back to X";
reference: Taskboard ADR 0044).

## Context

The family asks every app to pick how writes are undone. Daybook writes the owner's vault (notes they also
edit in Obsidian), its own small JSON settings, and remote state: the Slack status and messages, and
TimeTracker through its CLI. It has no app-wide undo stack.

## Decision

- **No app-wide undo stack.** Text fields and the quick-notes editor keep their own ⌘Z; a toast may offer
  "Undo" for a change Daybook can reverse itself (as today).
- **Writes to another app or service are changed back by a new write**, never called "Undo": a Slack status
  or a TimeTracker change is reverted by setting the earlier value again, labelled "Change back to …" where the
  app offers it.
- The vault's history is Obsidian's and the owner's (file versions, their sync); Daybook never rewrites a note
  as a whole ([ADR 0015](0015-one-write-path-into-the-vault.md)).
- Rejected: ops with inverses (TimeTracker 0010) for a data set that lives in files other apps edit; plan,
  review and apply (DataBee 0007), which suits SQL, not notes.

## Consequences

- A new feature that writes outside Daybook either offers "Change back to …" or needs no revert.
