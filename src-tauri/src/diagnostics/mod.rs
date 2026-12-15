//! Settings → Diagnostics's diagnostics: what the vault, Slack, TimeTracker, Jira, the permissions (notifications
//! included) and the automation entries report now (`groups` builds the texts).

pub mod groups;

use std::path::Path;

use burrow_core::paths::tilde_in;
use burrow_core::status::CliLink;
use tauri::{AppHandle, Manager};

use groups::{
    AutomationFacts, Diagnostics, JiraFacts, SlackFacts, TimeTrackerFacts, VaultFacts,
    automation_group, jira_group, notifications_row, permissions_group, slack_group,
    timetracker_group, vault_group,
};

use crate::jira::taskboard::Taskboard;
use crate::state::AppState;
use crate::{automation, calendar, calls, http_api, notify, slack, timetracker};

/// The URL scheme this build claims (`tauri.conf.json`, `tauri.debug.conf.json`).
const SCHEME: &str = if cfg!(debug_assertions) {
    "daybook-debug"
} else {
    "daybook"
};

/// A path as the page shows it, from `~`.
fn from_home(path: &str) -> String {
    tilde_in(path, std::env::home_dir().as_deref())
}

fn vault_facts(app: &AppHandle) -> VaultFacts {
    let state = app.state::<AppState>();
    let settings = state.settings.get();
    let today = state.notes.state(&settings);
    VaultFacts {
        path: settings.vault.path.as_deref().map(from_home),
        today_note: today.path.as_deref().map(from_home),
        today_exists: today.exists,
        waiting: today.waiting,
    }
}

fn timetracker_facts(
    app: &AppHandle,
    info: timetracker::commands::TimeTrackerInfo,
) -> TimeTrackerFacts {
    let settings = app.state::<AppState>().settings.get();
    let linked = settings
        .projects
        .iter()
        .filter(|project| project.active && !project.timetracker_projects.is_empty())
        .count();
    TimeTrackerFacts {
        state: info.state,
        version: info.version,
        watch: timetracker::watch_link(app),
        linked,
        unlinked: timetracker::link::unlinked_project_names(&settings.projects),
    }
}

fn jira_facts(app: &AppHandle) -> JiraFacts {
    let jira = app.state::<AppState>().settings.get().jira;
    JiraFacts {
        taskboard_installed: Taskboard::default().is_installed(),
        browser_url_set: !jira.base_url.trim().is_empty(),
    }
}

fn automation_facts(app: &AppHandle) -> AutomationFacts {
    let cli = automation::cli::cli_info();
    let api = http_api::api_status(app);
    let binary = std::env::current_exe().unwrap_or_default();
    AutomationFacts {
        cli: CliLink::of_build(Some(Path::new(&cli.path)), &binary, cfg!(debug_assertions)),
        cli_path: from_home(&cli.path),
        api_running: api.running,
        api_error: api.error,
        api_port: api.port,
        scheme: SCHEME.into(),
    }
}

async fn slack_facts(app: &AppHandle) -> SlackFacts {
    let info = slack::commands::slack_info(app.clone()).await;
    SlackFacts {
        connected: info.connected,
        identity: info.identity,
        last_error: slack::last_error(app),
    }
}

/// Settings → Diagnostics's groups, read now.
#[tauri::command]
pub async fn diagnostics_get(app: AppHandle) -> Diagnostics {
    let slack = slack_facts(&app).await;
    let tt = timetracker::info(&app).await;
    let calendar = calendar::calendar_info(app.clone()).await.access;
    let mut permissions = permissions_group(calendar, calls::access::is_trusted());
    permissions
        .rows
        .push(notifications_row(notify::read_permission().await));
    Diagnostics {
        groups: vec![
            vault_group(&vault_facts(&app)),
            slack_group(&slack),
            timetracker_group(&timetracker_facts(&app, tt)),
            jira_group(&jira_facts(&app)),
            permissions,
            automation_group(&automation_facts(&app)),
        ],
    }
}
