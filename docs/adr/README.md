# Architecture decision records

Each record (`NNNN-<slug>.md`, Nygard format: Status, Context, Decision, Consequences) explains why, in at
most a page; the docs pages explain how. A Decision names the alternatives it rejected. An accepted decision is never edited: a new record supersedes it,
and a dated amendment under Status only corrects facts that changed.

Records taken from the family catalog (the `app-blueprint` skill) say so under Status, with the slug and the
sibling record that implements it; they state the decision as it stands in Daybook. The numbers in this table are Daybook's.

| No. | Title | Status |
|---|---|---|
| [0001](0001-rust-owns-the-logic.md) | Rust owns the logic, React only renders | Accepted (2026-10-24), implemented |
| [0002](0002-ipc-in-api-files.md) | IPC only through `api.ts` files | Accepted (2026-10-24), implemented |
| [0003](0003-errors-as-kinds.md) | Errors cross IPC as `{kind, message}` | Accepted (2026-10-24), implemented; amended 2026-10-27 |
| [0004](0004-generated-ipc-types.md) | TypeScript IPC types are generated from Rust with ts-rs | Accepted (2026-10-24), implemented |
| [0005](0005-panic-unwind.md) | Keep `panic = "unwind"` | Accepted (2026-10-24), implemented |
| [0006](0006-test-doubles-behind-test-util.md) | Test doubles ship behind a `test-util` feature | Accepted (2026-10-24), implemented |
| [0007](0007-color-palettes.md) | Color schemes are complete token sets; no color literal outside a palette | Accepted (2026-10-24), implemented; partly superseded by [0026](0026-the-daybook-window-follows-the-prototypes-look.md) |
| [0008](0008-cli-asks-the-running-app.md) | The CLI is a second process that asks the running app over the socket | Accepted (2026-10-24), implemented |
| [0009](0009-three-schemes-four-palettes.md) | Appearance is one of three schemes built from four palettes | Accepted (2026-10-24), implemented; partly superseded by [0026](0026-the-daybook-window-follows-the-prototypes-look.md) |
| [0010](0010-a-scheme-per-system-mode.md) | Appearance follows macOS, with one scheme per mode | Accepted (2026-10-24), implemented |
| [0011](0011-native-macos-look.md) | The app looks native | Accepted (2026-10-24), implemented; partly superseded by [0026](0026-the-daybook-window-follows-the-prototypes-look.md), [0028](0028-overlays-follow-the-prototype.md) |
| [0012](0012-vault-and-json-no-database.md) | Data is the vault plus small JSON files; no database to start | Accepted (2026-10-24), implemented |
| [0013](0013-one-settings-model-imported-once.md) | Settings are one JSON model; the prototype is imported once | Accepted (2026-10-24), implemented; debug half superseded by [0033](0033-the-debug-build-runs-on-demo-data.md) |
| [0014](0014-debug-build-has-its-own-data.md) | The debug build has its own data folder and socket | Accepted (2026-10-24), implemented; shared vault superseded by [0033](0033-the-debug-build-runs-on-demo-data.md) |
| [0015](0015-one-write-path-into-the-vault.md) | Every vault write goes through the note writer; the app never touches frontmatter | Accepted (2026-10-24), implemented |
| [0016](0016-overlays-never-navigate.md) | Overlays are a non-activating panel that never navigates | Accepted (2026-10-24), implemented |
| [0017](0017-commands-live-in-rust.md) | Commands live in Rust | Accepted (2026-10-24), implemented |
| [0018](0018-global-shortcuts-only-in-debug-builds.md) | Release builds register no global shortcuts while the prototype runs | Accepted (2026-10-24), superseded by [0030](0030-global-shortcuts-only-in-release-builds.md) |
| [0019](0019-daybook-owns-the-status.md) | Daybook owns the status; it is never read from the note | Accepted (2026-10-24), implemented |
| [0020](0020-network-only-to-listed-hosts.md) | Daybook talks to Slack (and later Apple's catalog), nothing else | Accepted (2026-10-25), implemented |
| [0021](0021-a-local-http-api-with-guards.md) | A local HTTP API, off by default and guarded | Accepted (2026-10-27), implemented |
| [0022](0022-daybook-drives-timetracker-through-its-cli.md) | Daybook drives TimeTracker through its CLI and never tracks time itself | Accepted (2026-10-27), implemented |
| [0023](0023-status-drives-the-timer-calls-are-suggestions.md) | The status drives the timer; calls are suggestions | Accepted (2026-10-27), implemented; calls part superseded by [0029](0029-every-call-goes-to-timetracker.md) |
| [0024](0024-daybook-shows-timetrackers-day-read-only.md) | Daybook shows TimeTracker's day read-only | Accepted (2026-10-27), implemented; its presentation superseded by 0043 |
| [0025](0025-quick-note-presentation-covers-one-screen.md) | Quick note presentation covers one screen, not macOS full screen | Accepted (2026-10-27), implemented |
| [0026](0026-the-daybook-window-follows-the-prototypes-look.md) | The Daybook window follows the prototype's look | Accepted (2026-10-27), implemented; partly supersedes 0007, 0009, 0011 |
| [0027](0027-several-windows-on-a-native-window-layer.md) | Several windows on a native window layer | Accepted (2026-10-27), implemented |
| [0028](0028-overlays-follow-the-prototype.md) | Overlays follow the prototype's look; the activity is not the timer | Accepted (2026-10-27), implemented; partly supersedes 0011 |
| [0029](0029-every-call-goes-to-timetracker.md) | Every call goes to TimeTracker, with or without a project | Accepted (2026-10-27), implemented; supersedes the calls part of 0023; when a call is sent superseded by [0032](0032-a-call-pauses-the-timer-and-shows-while-it-runs.md) |
| [0030](0030-global-shortcuts-only-in-release-builds.md) | Global shortcuts only in release builds | Accepted (2026-10-27), implemented; supersedes 0018 |
| [0031](0031-jira-issues-open-in-taskboard.md) | Jira issues open in Taskboard, the browser is the fallback | Accepted (2026-10-29), implemented |
| [0032](0032-a-call-pauses-the-timer-and-shows-while-it-runs.md) | A call pauses the timer and shows in TimeTracker while it runs | Accepted (2026-10-29), implemented; supersedes when 0029 sends a call |
| [0033](0033-the-debug-build-runs-on-demo-data.md) | The debug build runs on demo data | Accepted (2026-11-10) |
| [0034](0034-small-feature-modules.md) | Small feature modules with narrow seams | Accepted (2026-11-10) |
| [0035](0035-every-release-build-gets-a-new-version.md) | Every release build gets a new version | Accepted (2026-11-10), implemented; its bump rule superseded by [0044](0044-a-major-version-needs-the-owners-approval.md) |
| [0036](0036-builds-are-signed-with-an-apple-development-certificate.md) | Builds are signed with an Apple Development certificate | Accepted (2026-11-10), implemented |
| [0037](0037-hardened-runtime-strict-csp-and-no-navigation.md) | Hardened runtime, strict CSP and no navigation | Accepted (2026-11-10), implemented |
| [0038](0038-appearance-keeps-schemes-and-the-accent.md) | Appearance keeps its schemes and the accent | Accepted (2026-11-10) |
| [0039](0039-one-tooltip-host-per-window.md) | One tooltip host per window | Accepted (2026-11-10), implemented |
| [0040](0040-one-menu-component-when-the-first-menu-comes.md) | One in-page menu component, when the first menu comes | Accepted (2026-11-10); superseded by [0048](0048-menus-are-drawn-in-the-page.md) |
| [0041](0041-the-palette-lists-the-menus.md) | The palette lists the menus | Accepted (2026-11-10), implemented |
| [0042](0042-reads-stay-on-useapiresult-and-pushes.md) | Reads stay on `useApiResult` and pushed events | Accepted (2026-11-10) |
| [0043](0043-the-activity-tab-shows-timetrackers-timesheet.md) | The Activity tab shows TimeTracker's timesheet | Accepted (2026-11-11) |
| [0044](0044-a-major-version-needs-the-owners-approval.md) | A major version needs the owner's approval | Accepted (2026-11-11), implemented |
| [0045](0045-menus-are-updated-in-place.md) | Menus are updated in place | Accepted (2026-11-12), implemented |
| [0046](0046-the-settings-window-searches-every-row.md) | The Settings window searches every row | Accepted (2026-11-12), implemented |
| [0047](0047-one-binding-per-command.md) | One binding per command; Reassign instead of a warning | Accepted (2026-11-12), implemented |
| [0048](0048-menus-are-drawn-in-the-page.md) | Menus are drawn in the page | Accepted (2026-11-12), implemented |
| [0049](0049-the-action-log-is-a-log-file.md) | The action log is a log file | Accepted (2026-11-12), implemented; its Settings row moved by [0054](0054-settings-pages-by-topic.md) |
| [0050](0050-dates-and-times-are-formatted-by-macos.md) | Dates and times are formatted by macOS | Accepted (2026-11-12), implemented |
| [0051](0051-daybook-is-a-menu-bar-app.md) | Daybook is a menu-bar app | Accepted (2026-11-12), implemented |
| [0052](0052-no-status-bar.md) | No status bar | Accepted (2026-11-12) |
| [0053](0053-undo-stays-in-the-editors.md) | Undo stays in the editors; outside writes are changed back | Accepted (2026-11-12) |
| [0054](0054-settings-pages-by-topic.md) | Settings pages by topic | Accepted (2026-11-12), implemented |
| [0055](0055-links-are-edited-in-their-overlay.md) | Links are edited in their overlay | Accepted (2026-12-01), implemented |
| [0056](0056-links-navigate-and-prefill.md) | Links only navigate; a change from a link asks first | Accepted (2026-12-06), implemented |
