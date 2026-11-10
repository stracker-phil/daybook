//! The demo seed's settings: the defaults with made-up contexts, projects and links, Slack, Jira and the
//! HTTP API off.

use std::path::Path;

use serde_json::{Value, json};

use crate::store::settings::Settings;

/// The vault the debug build uses unless a demo vault is asked for: the owner's scratch vault (ADR 0033).
pub const SANDBOX: &str = "Obsidian/Sandbox";

/// The settings of the demo seed, on the vault at `vault` named `vault_name`.
pub fn settings(vault: &Path, vault_name: &str) -> Value {
    let mut s = serde_json::to_value(Settings::default()).expect("the settings serialize");
    s["launchAtLogin"] = json!(false);
    s["vault"] = json!({ "path": vault, "name": vault_name, "obsidianCliPath": "" });
    let contexts = s["contexts"].as_array_mut().expect("default contexts");
    merge(
        &mut contexts[0],
        json!({ "label": "💼", "calendars": ["Work"], "features": ["status", "routines"] }),
    );
    merge(
        &mut contexts[1],
        json!({ "label": "🏡", "name": "Personal" }),
    );
    s["projects"] = json!([
        project(
            "Internal",
            "",
            &["standup", "planning"],
            &[("p-internal", "Internal")]
        ),
        project(
            "Acme",
            ":acme:",
            &["acme"],
            &[("p-acme-web", "Web Shop"), ("p-acme-app", "Mobile App")]
        ),
        project(
            "Globex",
            ":globex:",
            &["globex", "report"],
            &[("p-globex", "Globex")]
        ),
    ]);
    s["links"] = json!([
        link(
            "Team board",
            "https://example.com/board",
            json!({ "pinned": true })
        ),
        link(
            "Acme design system",
            "https://example.com/acme/design",
            json!({ "projects": ["Acme"] })
        ),
        link(
            "Standup notes",
            "2-Work/Standup.md",
            json!({ "event": "standup" })
        ),
        link(
            "Quarterly report draft",
            "2-Work/Globex report.md",
            json!({ "projects": ["Globex"] })
        ),
    ]);
    s["search"]["scopes"] = json!([
        { "name": "work", "entries": ["1-Journal/", "2-Work/"] },
        { "name": "all", "entries": ["/"] },
    ]);
    // An empty path is the TimeTracker stand-in in debug builds.
    s["timetracker"] = json!({ "path": "", "linked": true, "statusTimer": true });
    s["jira"] = json!({ "baseUrl": "", "defaultPrefix": "" });
    s["slack"]["channel"] = json!("");
    s["api"]["enabled"] = json!(false);
    s
}

fn merge(target: &mut Value, patch: Value) {
    if let (Some(target), Value::Object(patch)) = (target.as_object_mut(), patch) {
        target.extend(patch);
    }
}

fn project(name: &str, emoji: &str, keywords: &[&str], linked: &[(&str, &str)]) -> Value {
    let linked: Vec<Value> = linked
        .iter()
        .map(|(id, name)| json!({ "id": id, "name": name }))
        .collect();
    json!({
        "name": name, "slackEmoji": emoji, "active": true, "contexts": ["work"], "keywords": keywords,
        "launcherProjects": [], "timetrackerProjects": linked,
    })
}

fn link(title: &str, target: &str, extra: Value) -> Value {
    let mut link = json!({
        "title": title, "target": target, "contexts": ["work"], "projects": null, "days": null,
        "time": null, "event": null, "eventWindow": "until_end", "leadMinutes": 15, "pinned": false,
    });
    merge(&mut link, extra);
    link
}
