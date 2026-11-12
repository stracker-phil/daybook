# 0047. One binding per command; Reassign instead of a warning

## Status

Accepted (2026-11-12), implemented. Inherited from the family catalog (keyboard-first; reference: Launcher
ADRs 0032/0045).

## Context

Settings → Shortcuts warned when two commands shared a key (a yellow banner, "Also used by …") and saved both,
so the key ran whichever command won. Reset showed while any override existed, even one equal to the default,
and the rows were one list with the scope as a description.

## Decision

- **One binding per command.** Recording a key another command holds where both can run (overlapping scopes;
  for global shortcuts any other global shortcut) asks first: "⌘K is used by “…”. Give it to “…” instead?"
  with Cancel and Reassign. Reassign moves the key and leaves the other command without one, in one save
  (`keybindings.json` or `Settings.hotkeys`). Keys macOS or the app menu hold can't be taken; they still show
  "Also used by …".
- **Reset only off the default.** A row shows Reset while its key differs from its default (global defaults
  come from Rust, `GlobalShortcut.default_shortcut`); recording the default removes the override. A hidden
  Reset keeps its slot.
- **Rows grouped by where the key works**: in every app, in every Daybook window (the menu's fixed keys), then
  each page scope.
- Rejected: warning and saving both (the key then runs an arbitrary one); refusing the key without offering to
  move it.

## Consequences

- `components/ConfirmSheet.tsx` and the `confirm` store slice exist for questions like this one; Settings
  mounts `ConfirmHost`.
