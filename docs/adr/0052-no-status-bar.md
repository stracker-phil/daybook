# 0052. No status bar

## Status

Accepted (2026-11-12). Inherited from the family catalog (status-bar, option No status bar).

## Context

The family offers a ~32px status bar under the content for app-wide facts (background work, a running
timer). Daybook's app-wide facts (status, the timer's project, the next meeting, Slack) already live in the
menu-bar item, the rail and the sidebar.

## Decision

- **The Daybook window has no status bar.** App facts stay in the menu-bar title, the rail and the sidebar;
  view facts stay with their view; details go into tooltips.
- Rejected: a status bar repeating what the menu-bar item and rail show.

## Consequences

- A new app-wide fact gets a place in the menu-bar menu, the rail or the sidebar, or a new record.
