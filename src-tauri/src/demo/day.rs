//! The demo day: a vault with today's note and a few others, and the app state of a day under way, for
//! screenshots (`scripts/dev/demo/screens.sh`).

use std::path::Path;

use chrono::{Days, NaiveDate};
use serde_json::{Value, json};

/// The notes of the demo vault, by path inside it; `{today}` and `{earlier}` are daily-note names.
const NOTES: &[(&str, &str)] = &[
    ("1-Journal/{today}.md", include_str!("notes/today.md")),
    ("1-Journal/{earlier}.md", include_str!("notes/earlier.md")),
    ("2-Work/Standup.md", include_str!("notes/standup.md")),
    (
        "2-Work/Globex report.md",
        include_str!("notes/globex-report.md"),
    ),
    (
        "2-Work/Onboarding ideas.md",
        include_str!("notes/onboarding-ideas.md"),
    ),
];

/// Writes the demo vault into `vault`, today's note dated `today`.
pub fn write_vault(vault: &Path, today: NaiveDate) -> std::io::Result<()> {
    let earlier = today - Days::new(2);
    for (path, text) in NOTES {
        let path = path
            .replace("{today}", &today.to_string())
            .replace("{earlier}", &earlier.to_string());
        let file = vault.join(path);
        if let Some(folder) = file.parent() {
            std::fs::create_dir_all(folder)?;
        }
        std::fs::write(file, text)?;
    }
    Ok(())
}

/// The data files of a day under way, by file name: the work context, working since 08:45, an activity,
/// and everything that opens by itself today already fired, so nothing pops up while capturing.
pub fn state(today: NaiveDate) -> Vec<(&'static str, Value)> {
    let day = today.to_string();
    vec![
        (
            "context.json",
            json!({ "id": "work", "setAt": format!("{day}T07:45:00.000Z") }),
        ),
        (
            "status-memory.json",
            json!({ "date": day, "status": "working", "since": "08:45", "workedToday": true }),
        ),
        (
            "activity.json",
            json!({ "day": day, "activity": { "project": "Acme", "note": "ACME-139: Login fails offline" } }),
        ),
        (
            "routines.json",
            json!({ "date": day, "fired": [
                "routine:morning@due", "routine:morning@start", "routine:evening@due", "routine:evening@off",
                "journal:Dawn@due", "journal:Dusk@due",
            ] }),
        ),
        (
            "ui_state.json",
            json!({
                "sidebarHidden": false, "inspectorHidden": false, "hidePastEvents": false,
                "collapsedTodoGroups": [], "inspectorTab": "todos", "activityView": "timeline",
            }),
        ),
    ]
}
