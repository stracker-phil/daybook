//! Builds the Settings → Diagnostics diagnostic groups from feature facts. Pure: no I/O.

use burrow_core::status::{CliLink, StatusGroup, StatusRow, StatusTone};
use serde::Serialize;
use ts_rs::TS;

use crate::calendar::CalendarAccess;
use crate::notify::permission::Permission;
use crate::slack::api::SlackIdentity;
use crate::timetracker::watch::POLL;
use crate::timetracker::{TtState, WatchLink};

/// Burrow's Status groups; the page turns a row's command into a button.
#[derive(Serialize, Clone, Debug, PartialEq, TS)]
#[ts(export, export_to = "src/api/types.gen.ts")]
#[serde(rename_all = "camelCase")]
pub struct Diagnostics {
    pub groups: Vec<StatusGroup>,
}

pub struct VaultFacts {
    pub path: Option<String>,
    pub today_note: Option<String>,
    pub today_exists: bool,
    pub waiting: u32,
}

pub fn vault_group(facts: &VaultFacts) -> StatusGroup {
    let Some(path) = &facts.path else {
        return StatusGroup::new(
            "Vault",
            vec![
                StatusRow::new("Vault", "Not chosen", StatusTone::Error)
                    .offering("settings:vault", "Choose Vault…"),
            ],
        );
    };
    let today = match (&facts.today_note, facts.today_exists) {
        (Some(note), true) => {
            StatusRow::new("Today’s note", format!("Found: {note}"), StatusTone::Ok)
        }
        (Some(note), false) => StatusRow::new(
            "Today’s note",
            format!("Missing: {note}"),
            StatusTone::Warning,
        )
        .offering("daily:create", "Create Today’s Note"),
        (None, _) => StatusRow::new("Today’s note", "Unknown", StatusTone::Warning),
    };
    let waiting = match facts.waiting {
        0 => StatusRow::new("Waiting note changes", "None", StatusTone::Ok),
        1 => StatusRow::new("Waiting note changes", "1 change", StatusTone::Warning),
        count => StatusRow::new(
            "Waiting note changes",
            format!("{count} changes"),
            StatusTone::Warning,
        ),
    };
    StatusGroup::new(
        "Vault",
        vec![
            StatusRow::new("Vault", path, StatusTone::Info),
            today,
            waiting,
        ],
    )
}

/// What Slack reports; `last_error` is `HH:MM` and the error.
pub struct SlackFacts {
    pub connected: bool,
    pub identity: Option<SlackIdentity>,
    pub last_error: Option<(String, String)>,
}

pub fn slack_group(facts: &SlackFacts) -> StatusGroup {
    let connection = match (facts.connected, &facts.identity) {
        (false, _) => StatusRow::new("Connection", "Not connected", StatusTone::Warning)
            .offering("settings:slack", "Connect…"),
        (true, Some(identity)) => StatusRow::new(
            "Connection",
            format!("{} in {}", identity.user, identity.team),
            StatusTone::Ok,
        ),
        (true, None) => StatusRow::new("Connection", "Connected", StatusTone::Ok),
    };
    let error = match &facts.last_error {
        Some((at, error)) => {
            StatusRow::new("Last error", format!("{at} · {error}"), StatusTone::Error)
        }
        None => StatusRow::new("Last error", "None", StatusTone::Ok),
    };
    StatusGroup::new("Slack", vec![connection, error])
}

/// What TimeTracker reports; `unlinked` are the active projects without TimeTracker projects.
pub struct TimeTrackerFacts {
    pub state: TtState,
    pub version: Option<String>,
    pub watch: WatchLink,
    pub linked: usize,
    pub unlinked: Vec<String>,
}

pub fn timetracker_group(facts: &TimeTrackerFacts) -> StatusGroup {
    let running = match facts.state {
        TtState::Available => StatusRow::new("TimeTracker", "Running", StatusTone::Ok),
        TtState::NotRunning => StatusRow::new("TimeTracker", "Not running", StatusTone::Warning)
            .offering("timetracker:show", "Open TimeTracker"),
        TtState::Missing => StatusRow::new("TimeTracker", "Not installed", StatusTone::Error)
            .offering("settings:timetracker", "Settings…"),
    };
    let version = match &facts.version {
        Some(version) => StatusRow::new("Version", version, StatusTone::Info),
        None => StatusRow::new("Version", "Unknown", StatusTone::Info),
    };
    let watch = match facts.watch {
        WatchLink::Connected => StatusRow::new("Live updates", "Connected", StatusTone::Ok),
        WatchLink::Polling => StatusRow::new(
            "Live updates",
            format!("Read every {} s (TimeTracker has no watch)", POLL.as_secs()),
            StatusTone::Info,
        ),
        WatchLink::Waiting => StatusRow::new("Live updates", "Not connected", StatusTone::Warning),
    };
    let total = facts.linked + facts.unlinked.len();
    let linked = StatusRow::new(
        "Linked projects",
        format!("{} of {total}", facts.linked),
        if facts.unlinked.is_empty() {
            StatusTone::Ok
        } else {
            StatusTone::Warning
        },
    );
    let mut rows = vec![running, version, watch, linked];
    if !facts.unlinked.is_empty() {
        rows.push(
            StatusRow::new("Not linked", facts.unlinked.join(", "), StatusTone::Warning)
                .offering("settings:projects", "Projects…"),
        );
    }
    StatusGroup::new("TimeTracker", rows)
}

/// What Jira issues open with: Taskboard, or the browser when a Jira URL is set.
pub struct JiraFacts {
    pub taskboard_installed: bool,
    pub browser_url_set: bool,
}

pub fn jira_group(facts: &JiraFacts) -> StatusGroup {
    let taskboard = match (facts.taskboard_installed, facts.browser_url_set) {
        (true, _) => StatusRow::new("Taskboard", "Installed", StatusTone::Ok),
        (false, true) => StatusRow::new(
            "Taskboard",
            "Not installed: issues open in the browser",
            StatusTone::Warning,
        ),
        (false, false) => StatusRow::new("Taskboard", "Not installed", StatusTone::Error)
            .offering("settings:jira", "Jira Settings…"),
    };
    StatusGroup::new("Jira", vec![taskboard])
}

pub fn permissions_group(calendar: CalendarAccess, accessibility: bool) -> StatusGroup {
    let not_ok = |value: &str, tone| {
        StatusRow::new("Calendar", value, tone).offering("settings:calendar", "Calendar Settings…")
    };
    let calendar = match calendar {
        CalendarAccess::FullAccess => StatusRow::new("Calendar", "Full access", StatusTone::Ok),
        CalendarAccess::NotDetermined => not_ok("Not asked yet", StatusTone::Warning),
        CalendarAccess::WriteOnly => not_ok("Can't read events", StatusTone::Warning),
        CalendarAccess::Denied => not_ok("Denied", StatusTone::Error),
        CalendarAccess::Restricted => not_ok("Restricted", StatusTone::Error),
    };
    let accessibility = if accessibility {
        StatusRow::new("Accessibility", "Allowed", StatusTone::Ok)
    } else {
        StatusRow::new("Accessibility", "Not allowed", StatusTone::Warning)
            .offering("settings:calls", "Call Detection…")
    };
    StatusGroup::new("Permissions", vec![calendar, accessibility])
}

/// The Permissions group's row for what System Settings → Notifications allows Daybook (ADR 0057).
pub fn notifications_row(permission: Permission) -> StatusRow {
    let fix = |value: &str, tone, label: &str| {
        StatusRow::new("Notifications", value, tone).offering("notifications:fix", label)
    };
    match permission {
        Permission::Persistent => StatusRow::new("Notifications", "Persistent", StatusTone::Ok),
        Permission::Temporary => fix(
            "Temporary: reminders disappear after a few seconds",
            StatusTone::Warning,
            "Notification Settings…",
        ),
        Permission::Off => fix(
            "Off: reminders can’t reach you",
            StatusTone::Error,
            "Notification Settings…",
        ),
        Permission::NotAsked => fix("Not asked yet", StatusTone::Warning, "Allow Notifications…"),
        Permission::Unknown => StatusRow::new("Notifications", "Unknown", StatusTone::Info),
    }
}

pub struct AutomationFacts {
    /// Where the `daybook` command is, from `~`.
    pub cli_path: String,
    pub cli: CliLink,
    pub api_running: bool,
    pub api_error: Option<String>,
    pub api_port: u16,
    /// URL scheme without "://", e.g. daybook.
    pub scheme: String,
}

pub fn automation_group(facts: &AutomationFacts) -> StatusGroup {
    let path = &facts.cli_path;
    let text = match &facts.cli {
        CliLink::Installed => format!("Linked: {path}"),
        CliLink::Missing => format!("{path} isn't installed"),
        CliLink::Elsewhere(_) => format!("{path} doesn't run this app"),
        CliLink::NotApplicable => "Not linked in a debug build".into(),
    };
    let cli = StatusRow::new("Command line", text, facts.cli.tone());
    let api = match (&facts.api_error, facts.api_running) {
        (Some(error), _) => StatusRow::new("HTTP API", error, StatusTone::Error)
            .offering("settings:automation", "Automation Settings…"),
        (None, true) => StatusRow::new(
            "HTTP API",
            format!("Listening on 127.0.0.1:{}", facts.api_port),
            StatusTone::Ok,
        ),
        (None, false) => StatusRow::new("HTTP API", "Off", StatusTone::Info),
    };
    let scheme = StatusRow::new(
        "URL scheme",
        format!("{}://", facts.scheme),
        StatusTone::Info,
    );
    StatusGroup::new("Automation", vec![cli, api, scheme])
}

#[cfg(test)]
mod tests {
    use super::*;

    use StatusTone::{Error, Info, Ok, Warning as Warn};

    /// `(label, value, tone, command)` of each row.
    fn shown(group: &StatusGroup) -> Vec<(&str, &str, StatusTone, Option<&str>)> {
        group
            .rows
            .iter()
            .map(|row| {
                (
                    row.label.as_str(),
                    row.value.as_str(),
                    row.tone,
                    row.command.as_deref(),
                )
            })
            .collect()
    }

    fn vault(today_note: Option<&str>, today_exists: bool, waiting: u32) -> VaultFacts {
        VaultFacts {
            path: Some("/Vault".into()),
            today_note: today_note.map(String::from),
            today_exists,
            waiting,
        }
    }

    #[test]
    fn without_a_vault_the_group_offers_to_choose_one() {
        let group = vault_group(&VaultFacts {
            path: None,
            ..vault(None, false, 0)
        });
        assert_eq!(group.title, "Vault");
        assert_eq!(
            shown(&group),
            [("Vault", "Not chosen", Error, Some("settings:vault"))]
        );
        assert_eq!(
            group.rows[0].command_label.as_deref(),
            Some("Choose Vault…")
        );
    }

    #[test]
    fn a_vault_with_todays_note_and_no_waiting_changes_is_all_good() {
        let group = vault_group(&vault(Some("2026-10-27.md"), true, 0));
        assert_eq!(
            shown(&group),
            [
                ("Vault", "/Vault", Info, None),
                ("Today’s note", "Found: 2026-10-27.md", Ok, None),
                ("Waiting note changes", "None", Ok, None),
            ]
        );
    }

    #[test]
    fn a_missing_todays_note_offers_to_create_it() {
        let group = vault_group(&vault(Some("2026-10-27.md"), false, 0));
        assert_eq!(
            shown(&group)[1],
            (
                "Today’s note",
                "Missing: 2026-10-27.md",
                Warn,
                Some("daily:create")
            )
        );
        assert_eq!(
            group.rows[1].command_label.as_deref(),
            Some("Create Today’s Note")
        );
    }

    #[test]
    fn an_unknown_todays_note_is_a_warning_without_a_button() {
        for exists in [true, false] {
            let group = vault_group(&vault(None, exists, 0));
            assert_eq!(
                shown(&group)[1],
                ("Today’s note", "Unknown", Warn, None),
                "{exists}"
            );
        }
    }

    #[test]
    fn waiting_note_changes_are_counted() {
        for (waiting, value, tone) in [
            (0, "None", Ok),
            (1, "1 change", Warn),
            (3, "3 changes", Warn),
        ] {
            let group = vault_group(&vault(Some("n.md"), true, waiting));
            assert_eq!(
                shown(&group)[2],
                ("Waiting note changes", value, tone, None),
                "{waiting}"
            );
        }
    }

    fn slack(connected: bool, identity: bool, last_error: Option<(&str, &str)>) -> SlackFacts {
        SlackFacts {
            connected,
            identity: identity.then(|| SlackIdentity {
                team: "Nexo".into(),
                user: "alex".into(),
            }),
            last_error: last_error.map(|(at, error)| (at.into(), error.into())),
        }
    }

    #[test]
    fn slack_not_connected_offers_to_connect() {
        let group = slack_group(&slack(false, true, None));
        assert_eq!(group.title, "Slack");
        assert_eq!(
            shown(&group),
            [
                ("Connection", "Not connected", Warn, Some("settings:slack")),
                ("Last error", "None", Ok, None),
            ]
        );
        assert_eq!(group.rows[0].command_label.as_deref(), Some("Connect…"));
    }

    #[test]
    fn slack_connected_names_the_user_and_team_when_known() {
        assert_eq!(
            shown(&slack_group(&slack(true, true, None)))[0],
            ("Connection", "alex in Nexo", Ok, None)
        );
        assert_eq!(
            shown(&slack_group(&slack(true, false, None)))[0],
            ("Connection", "Connected", Ok, None)
        );
    }

    #[test]
    fn slacks_last_error_shows_its_time_and_text() {
        let group = slack_group(&slack(true, true, Some(("09:41", "invalid_auth"))));
        assert_eq!(
            shown(&group)[1],
            ("Last error", "09:41 · invalid_auth", Error, None)
        );
    }

    fn timetracker(
        state: TtState,
        watch: WatchLink,
        linked: usize,
        unlinked: &[&str],
    ) -> TimeTrackerFacts {
        TimeTrackerFacts {
            state,
            version: Some("1.4.0".into()),
            watch,
            linked,
            unlinked: unlinked.iter().map(|name| name.to_string()).collect(),
        }
    }

    #[test]
    fn a_running_timetracker_with_everything_linked_is_all_good() {
        let group = timetracker_group(&timetracker(
            TtState::Available,
            WatchLink::Connected,
            3,
            &[],
        ));
        assert_eq!(group.title, "TimeTracker");
        assert_eq!(
            shown(&group),
            [
                ("TimeTracker", "Running", Ok, None),
                ("Version", "1.4.0", Info, None),
                ("Live updates", "Connected", Ok, None),
                ("Linked projects", "3 of 3", Ok, None),
            ]
        );
    }

    #[test]
    fn timetracker_not_running_offers_to_open_it() {
        let group = timetracker_group(&timetracker(
            TtState::NotRunning,
            WatchLink::Waiting,
            0,
            &[],
        ));
        assert_eq!(
            shown(&group)[0],
            ("TimeTracker", "Not running", Warn, Some("timetracker:show"))
        );
        assert_eq!(
            group.rows[0].command_label.as_deref(),
            Some("Open TimeTracker")
        );
    }

    #[test]
    fn a_missing_timetracker_is_an_error_pointing_to_its_settings() {
        let group = timetracker_group(&timetracker(TtState::Missing, WatchLink::Waiting, 0, &[]));
        assert_eq!(
            shown(&group)[0],
            (
                "TimeTracker",
                "Not installed",
                Error,
                Some("settings:timetracker")
            )
        );
    }

    #[test]
    fn the_live_updates_row_tells_how_timetracker_is_followed() {
        for (watch, value, tone) in [
            (WatchLink::Connected, "Connected", Ok),
            (
                WatchLink::Polling,
                "Read every 30 s (TimeTracker has no watch)",
                Info,
            ),
            (WatchLink::Waiting, "Not connected", Warn),
        ] {
            let group = timetracker_group(&timetracker(TtState::Available, watch, 1, &[]));
            assert_eq!(
                shown(&group)[2],
                ("Live updates", value, tone, None),
                "{watch:?}"
            );
        }
    }

    #[test]
    fn an_unknown_timetracker_version_reads_unknown() {
        let facts = TimeTrackerFacts {
            version: None,
            ..timetracker(TtState::Available, WatchLink::Connected, 1, &[])
        };
        assert_eq!(
            shown(&timetracker_group(&facts))[1],
            ("Version", "Unknown", Info, None)
        );
    }

    #[test]
    fn unlinked_projects_are_counted_and_listed_with_a_button() {
        let group = timetracker_group(&timetracker(
            TtState::Available,
            WatchLink::Connected,
            2,
            &["Apollo", "Oscorp"],
        ));
        assert_eq!(
            shown(&group)[3..],
            [
                ("Linked projects", "2 of 4", Warn, None),
                (
                    "Not linked",
                    "Apollo, Oscorp",
                    Warn,
                    Some("settings:projects")
                ),
            ]
        );
        assert_eq!(group.rows[4].command_label.as_deref(), Some("Projects…"));
    }

    #[test]
    fn calendar_access_is_a_row_with_a_button_unless_it_is_full() {
        for (access, value, tone, command) in [
            (CalendarAccess::FullAccess, "Full access", Ok, None),
            (
                CalendarAccess::NotDetermined,
                "Not asked yet",
                Warn,
                Some("settings:calendar"),
            ),
            (
                CalendarAccess::WriteOnly,
                "Can't read events",
                Warn,
                Some("settings:calendar"),
            ),
            (
                CalendarAccess::Denied,
                "Denied",
                Error,
                Some("settings:calendar"),
            ),
            (
                CalendarAccess::Restricted,
                "Restricted",
                Error,
                Some("settings:calendar"),
            ),
        ] {
            let group = permissions_group(access, true);
            assert_eq!(group.title, "Permissions");
            assert_eq!(
                shown(&group)[0],
                ("Calendar", value, tone, command),
                "{access:?}"
            );
        }
    }

    #[test]
    fn accessibility_not_allowed_points_to_the_call_detection_settings() {
        let group = permissions_group(CalendarAccess::FullAccess, false);
        assert_eq!(
            shown(&group)[1],
            ("Accessibility", "Not allowed", Warn, Some("settings:calls"))
        );
        assert_eq!(
            group.rows[1].command_label.as_deref(),
            Some("Call Detection…")
        );
        assert_eq!(
            shown(&permissions_group(CalendarAccess::FullAccess, true))[1],
            ("Accessibility", "Allowed", Ok, None)
        );
    }

    #[test]
    fn the_notifications_row_offers_a_fix_unless_reminders_are_persistent_or_unknown() {
        for (permission, value, tone, command, label) in [
            (Permission::Persistent, "Persistent", Ok, None, None),
            (
                Permission::Temporary,
                "Temporary: reminders disappear after a few seconds",
                Warn,
                Some("notifications:fix"),
                Some("Notification Settings…"),
            ),
            (
                Permission::Off,
                "Off: reminders can’t reach you",
                Error,
                Some("notifications:fix"),
                Some("Notification Settings…"),
            ),
            (
                Permission::NotAsked,
                "Not asked yet",
                Warn,
                Some("notifications:fix"),
                Some("Allow Notifications…"),
            ),
            (Permission::Unknown, "Unknown", Info, None, None),
        ] {
            let row = notifications_row(permission);
            assert_eq!(row.label, "Notifications", "{permission:?}");
            assert_eq!(row.value, value, "{permission:?}");
            assert_eq!(row.tone, tone, "{permission:?}");
            assert_eq!(row.command.as_deref(), command, "{permission:?}");
            assert_eq!(row.command_label.as_deref(), label, "{permission:?}");
        }
    }

    fn automation(cli: CliLink, api_running: bool, api_error: Option<&str>) -> AutomationFacts {
        AutomationFacts {
            cli_path: "~/.local/bin/daybook".into(),
            cli,
            api_running,
            api_error: api_error.map(String::from),
            api_port: 4747,
            scheme: "daybook".into(),
        }
    }

    #[test]
    fn a_linked_command_line_and_a_running_api_are_good() {
        let group = automation_group(&automation(CliLink::Installed, true, None));
        assert_eq!(group.title, "Automation");
        assert_eq!(
            shown(&group),
            [
                ("Command line", "Linked: ~/.local/bin/daybook", Ok, None),
                ("HTTP API", "Listening on 127.0.0.1:4747", Ok, None),
                ("URL scheme", "daybook://", Info, None),
            ]
        );
    }

    #[test]
    fn the_command_line_row_follows_the_link_state() {
        for (cli, value, tone) in [
            (CliLink::Installed, "Linked: ~/.local/bin/daybook", Ok),
            (
                CliLink::Missing,
                "~/.local/bin/daybook isn't installed",
                Warn,
            ),
            (
                CliLink::Elsewhere("/opt/other/daybook".into()),
                "~/.local/bin/daybook doesn't run this app",
                Error,
            ),
            (CliLink::NotApplicable, "Not linked in a debug build", Info),
        ] {
            let group = automation_group(&automation(cli.clone(), false, None));
            assert_eq!(
                shown(&group)[..2],
                [
                    ("Command line", value, tone, None),
                    ("HTTP API", "Off", Info, None)
                ],
                "{cli:?}"
            );
        }
    }

    #[test]
    fn an_api_error_wins_over_running_and_offers_the_automation_settings() {
        for running in [true, false] {
            let group = automation_group(&automation(
                CliLink::Installed,
                running,
                Some("Port 4747 is taken"),
            ));
            assert_eq!(
                shown(&group)[1],
                (
                    "HTTP API",
                    "Port 4747 is taken",
                    Error,
                    Some("settings:automation")
                ),
                "{running}"
            );
        }
    }

    #[test]
    fn an_installed_taskboard_is_good() {
        for browser_url_set in [true, false] {
            let group = jira_group(&JiraFacts {
                taskboard_installed: true,
                browser_url_set,
            });
            assert_eq!(group.title, "Jira");
            assert_eq!(
                shown(&group),
                [("Taskboard", "Installed", Ok, None)],
                "{browser_url_set}"
            );
        }
    }

    #[test]
    fn a_missing_taskboard_with_a_browser_url_is_a_warning() {
        let group = jira_group(&JiraFacts {
            taskboard_installed: false,
            browser_url_set: true,
        });
        assert_eq!(
            shown(&group),
            [(
                "Taskboard",
                "Not installed: issues open in the browser",
                Warn,
                None
            )]
        );
    }

    #[test]
    fn a_missing_taskboard_without_a_browser_url_is_an_error_pointing_to_the_jira_settings() {
        let group = jira_group(&JiraFacts {
            taskboard_installed: false,
            browser_url_set: false,
        });
        assert_eq!(
            shown(&group),
            [("Taskboard", "Not installed", Error, Some("settings:jira"))]
        );
        assert_eq!(
            group.rows[0].command_label.as_deref(),
            Some("Jira Settings…")
        );
    }

    #[test]
    fn diagnostics_serialize_with_camel_case_fields() {
        let diagnostics = Diagnostics {
            groups: vec![StatusGroup::new(
                "Vault",
                vec![
                    StatusRow::new("Vault", "Not chosen", Error)
                        .offering("settings:vault", "Choose Vault…"),
                    StatusRow::new("Version", "1.0", Info),
                ],
            )],
        };
        assert_eq!(
            serde_json::to_value(&diagnostics).unwrap(),
            serde_json::json!({
                "groups": [{
                    "title": "Vault",
                    "rows": [
                        {
                            "label": "Vault",
                            "value": "Not chosen",
                            "tone": "error",
                            "command": "settings:vault",
                            "commandLabel": "Choose Vault…",
                        },
                        {
                            "label": "Version",
                            "value": "1.0",
                            "tone": "info",
                        },
                    ],
                }],
            })
        );
    }
}
