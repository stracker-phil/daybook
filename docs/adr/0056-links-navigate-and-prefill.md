# 0056. Links only navigate; a change from a link asks first

## Status

Accepted (2026-12-06), implemented. Inherited from the family catalog (app-blueprint:
links-navigate-and-prefill).

## Context

A `daybook://` link runs the automation actions of the CLI and the HTTP API. Any web page or mail can open a
link, so a link could set the day's status, change the Slack status over the network, or run any bus command
(quit included) without a click.

## Decision

- **A link shows Daybook, opens a page or a form, and changes nothing on its own** (`automation/link.rs`
  `plan`). `show` and `state` run as before.
- **`command` runs only a command marked `navigates`** (`bus::Flags::NAVIGATES`, attached with `.with`): one that only
  opens a window, a panel view, a Settings page or a folder. Every other command is refused with 403 and a
  notification.
- **`status` and `slack` ask first:** the link opens the Daybook window with a confirm sheet that names the
  change; it runs only when the owner confirms (`link_answer`), once.
- The CLI and the HTTP API keep every action: one is the owner's own shell, the other needs the token.
- Rejected: links run every action (any page could change the status or quit Daybook); a list of allowed
  command ids in the link code (drifts from the commands; the flag sits where the command is defined); a
  form prefilled in the status menu (the main window has no such form; a sheet names the change as well).

## Consequences

- A new command that only shows something adds `.with(Flags::NAVIGATES)` to be reachable by a link.
- Burrow's bus has no such flag, so it is Daybook's `bus::Flags` on the command's meta (a candidate for
  Burrow's bus).
- Scripts that set the status through a link need the CLI or the HTTP API instead.
- The log names a link's action only when Daybook knows it (`deep_link.rs` `logged_action`); anything else is
  "unknown action", so a link's text never reaches the log.
