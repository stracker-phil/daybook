# 0054. Settings pages by topic

## Status

Accepted (2026-11-12), implemented. Supersedes in part [ADR 0049](0049-the-action-log-is-a-log-file.md):
the action log's row moves from Settings → Status to Privacy & Data.

## Context

Settings had grown by accretion: Workflows held the status workflows, the end-of-day check, the daily focus,
call detection with its permissions and the absence rules on one long page; Appearance held four groups about
the rail; General held the tool order; Links and Music sat under "Workflows" although they are things you open.
A page called Status (connection checks) sat next to Daybook's own status (Working, Break), and the log of
what Daybook sent was on it although that is a privacy question.

## Decision

- **Five groups by topic, in this order**: Setup (Connections, Contexts, Projects), Your Day (Workday, Calls,
  Absences, Reminders), Obsidian (Daily Note, Routines, Journal, Search), Tools (Tool Order, Rail, Links,
  Music), System (General, Appearance, Shortcuts, Automation, Privacy & Data, Diagnostics, About).
- **A page holds one topic.** Workflows splits into Workday, Calls and Absences; the rail and the tool order
  get their own pages; a heading never repeats its page's title.
- **Status becomes Diagnostics**; the Action log row (`Actions.log`, Open Log Folder) is on Privacy & Data,
  next to the hosts and apps Daybook sends to.
- **Old ids keep working**: `settings:workflows` and `settings:status` open the renamed pages
  (`window::settings::RENAMED`, not listed in the palette); `calls`, `tools` and `rail` are pages again.
- Rejected: keeping the pages and only renaming groups (the long pages stay mixed); one page per setting
  type (switches, lists), which splits a topic across pages.

## Consequences

- A new setting goes to the page of its topic; a page that grows past a few groups splits by topic.
