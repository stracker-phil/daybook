use super::*;

fn import_fixture() -> (Folders, ImportReport, Settings) {
    let folders = folders(FIXTURE);
    let report = imported(run_import(&folders));
    let saved = JsonFile::new(folders.daybook.join("settings.json")).load::<Settings>();
    (folders, report, saved)
}

#[test]
fn the_fixture_carries_the_tracking_keys_that_the_import_drops() {
    let prototype: Value = serde_json::from_str(FIXTURE).unwrap();
    let config = &prototype["config"];

    assert!(prototype["dailyNote"]["activity"].is_object());
    assert!(
        prototype["dailyNote"]["order"]
            .as_array()
            .unwrap()
            .contains(&json!("activity"))
    );
    assert!(config["activityFormat"]["activity"].is_string());
    assert!(config["activityFormat"]["working"].is_string());
    assert!(config["activityFormat"]["afk"].is_string());
    assert!(config["statusLogLines"].is_object());
    assert!(config["clients"][0]["color"].is_string());
    assert!(
        config["modes"][1]["features"]
            .as_array()
            .unwrap()
            .contains(&json!("tracking"))
    );
}

#[test]
fn the_report_counts_what_was_imported() {
    let (_folders, report, _saved) = import_fixture();

    assert_eq!(
        report,
        ImportReport {
            contexts: 2,
            projects: 4,
            links: 5,
            routines: 2,
            journal_groups: 3,
            state_files: vec![],
            skipped: vec![],
            slack_token: false,
        }
    );
}

#[test]
fn modes_become_contexts_and_tracking_becomes_status() {
    let (_folders, _report, saved) = import_fixture();

    let contexts: Vec<(&str, &Vec<Feature>)> = saved
        .contexts
        .iter()
        .map(|context| (context.id.as_str(), &context.features))
        .collect();
    assert_eq!(
        contexts,
        [
            ("private", &vec![Feature::Routines]),
            (
                "work",
                &vec![
                    Feature::Status,
                    Feature::Slack,
                    Feature::Jira,
                    Feature::Routines
                ]
            ),
        ]
    );
    assert_eq!(saved.contexts[1].search_scope, "work");
    assert!(saved.contexts[1].auto_switch);
}

#[test]
fn clients_become_projects_with_their_contexts_keywords_and_launcher_projects() {
    let (_folders, _report, saved) = import_fixture();

    let names: Vec<&str> = saved.projects.iter().map(|p| p.name.as_str()).collect();
    assert_eq!(names, ["Internal", "Acme", "Globex", "Hobby"]);
    let globex = &saved.projects[2];
    assert_eq!(globex.contexts, strings(&["work"]));
    assert_eq!(globex.keywords, strings(&["GLX", "Globex"]));
    assert_eq!(globex.slack_emoji, ":globex:");
    assert_eq!(globex.launcher_projects.len(), 4);
    assert_eq!(
        globex.launcher_projects[0],
        LinkedProject {
            id: "proj-0003".into(),
            name: "Globex Payments".into()
        }
    );
    assert!(saved.projects[0].launcher_projects.is_empty());
    assert_eq!(saved.projects[3].contexts, strings(&["private"]));
}

#[test]
fn links_and_routines_carry_the_old_modes_and_clients_as_contexts_and_projects() {
    let (_folders, _report, saved) = import_fixture();

    assert_eq!(saved.links[0].title, "Team: Weekly Planning");
    assert_eq!(saved.links[0].contexts, Some(strings(&["work"])));
    assert_eq!(saved.links[0].projects, None);
    assert_eq!(saved.links[4].projects, Some(strings(&["Globex"])));
    assert!(saved.links[4].pinned);
    assert_eq!(saved.links[0].event.as_deref(), Some("weekly planning"));
    let routines: Vec<(&str, &Vec<String>)> = saved
        .routines
        .iter()
        .map(|routine| (routine.id.as_str(), &routine.contexts))
        .collect();
    assert_eq!(
        routines,
        [
            ("morning", &strings(&["work"])),
            ("evening", &strings(&["work"]))
        ]
    );
    assert_eq!(saved.routines[0].steps.len(), 4);
}

#[test]
fn the_journal_groups_keep_their_titles() {
    let (_folders, _report, saved) = import_fixture();

    let titles: Vec<&str> = saved.journal.iter().map(|g| g.title.as_str()).collect();
    assert_eq!(titles, ["Dawn", "Dusk", "Health"]);
    assert_eq!(saved.journal[2].callout, "HEART");
    assert!(saved.journal[2].folded);
}

#[test]
fn status_messages_come_from_the_activity_format() {
    let (_folders, _report, saved) = import_fixture();

    assert_eq!(saved.status_messages.working, "re");
    assert_eq!(saved.status_messages.first_working, "good morning :wave:");
    assert_eq!(saved.status_messages.break_, "afk");
    assert_eq!(saved.status_messages.off, "off for today :wave:");
}

#[test]
fn the_slack_channel_statuses_and_manual_workflows_move_into_slack() {
    let (_folders, _report, saved) = import_fixture();

    assert_eq!(saved.slack.channel, "#team-updates");
    assert_eq!(saved.slack.statuses.working.emoji, ":white_check_mark:");
    assert_eq!(saved.slack.statuses.working.text, "9:00 - 18:00");
    assert_eq!(saved.slack.statuses.break_.text, "AFK");
    assert_eq!(saved.slack.statuses.off.text, "Day's done");
    assert!(saved.slack.manual_workflows.working);
    assert!(!saved.slack.manual_workflows.break_);
    assert!(saved.slack.manual_workflows.off);
}

#[test]
fn meeting_detection_and_rules_move_into_meetings() {
    let (_folders, _report, saved) = import_fixture();

    assert!(saved.meetings.detection);
    let apps: Vec<&str> = saved
        .meetings
        .rules
        .iter()
        .map(|r| r.app.as_str())
        .collect();
    assert_eq!(apps, ["Zoom", "Meet", "Teams"]);
    assert_eq!(
        saved.meetings.rules[0].window_title.as_deref(),
        Some("Zoom Meeting")
    );
}

#[test]
fn search_scopes_and_excludes_move_into_search() {
    let (_folders, _report, saved) = import_fixture();

    let scopes: Vec<&str> = saved
        .search
        .scopes
        .iter()
        .map(|s| s.name.as_str())
        .collect();
    assert_eq!(
        scopes,
        ["journal", "private", "work", "hobby", "inbox", "all"]
    );
    assert_eq!(
        saved.search.exclude,
        strings(&["_/", ".obsidian/", ".trash/"])
    );
}

#[test]
fn the_daily_note_groups_merge_without_the_activity_section() {
    let (_folders, _report, saved) = import_fixture();

    assert_eq!(saved.daily_note.fallback_folder, "1-Journal");
    assert_eq!(saved.daily_note.fallback_format, "YYYY-MM-DD");
    assert_eq!(saved.daily_note.notes, "## Notes");
    assert_eq!(saved.daily_note.plan.text, "Plan for Today");
    assert_eq!(
        saved.daily_note.order,
        [
            DailySection::Journal,
            DailySection::Focus,
            DailySection::Plan,
            DailySection::Notes
        ]
    );
}

#[test]
fn vault_hotkeys_api_jira_and_tools_are_kept() {
    let (folders, _report, _saved) = import_fixture();
    let saved = json_of(&folders.daybook.join("settings.json"));

    assert_eq!(saved["vault"]["path"], json!("/Users/example/Vault"));
    assert_eq!(saved["vault"]["name"], json!("Example Vault"));
    assert_eq!(saved["hotkeys"]["hub"], json!("alt+cmd+enter"));
    assert_eq!(saved["hotkeys"]["toggleRail"], json!("f10"));
    assert_eq!(
        saved["api"]["token"],
        json!("fake-api-token-0123456789abcdef")
    );
    assert_eq!(saved["jira"]["defaultPrefix"], json!("QRS"));
    assert_eq!(saved["music"].as_array().unwrap().len(), 3);
    let search_tool = saved["tools"]
        .as_array()
        .unwrap()
        .iter()
        .find(|tool| tool["id"] == json!("search"))
        .unwrap();
    assert_eq!(
        search_tool,
        &json!({ "id": "search", "rail": false, "window": true })
    );
}

#[test]
fn the_rail_settings_are_kept() {
    let (folders, _report, _saved) = import_fixture();
    let saved = json_of(&folders.daybook.join("settings.json"));

    let rail = &saved["rail"];
    assert_eq!(rail["edges"], json!("both"));
    assert_eq!(rail["shape"], json!("docked"));
    assert_eq!(rail["theme"], json!("dark"));
    assert_eq!(rail["highlight"], json!("filled"));
    assert_eq!(rail["position"], json!("pointer"));
    assert_eq!(rail["showDelay"], json!(200));
    assert_eq!(rail["hideDelay"], json!(700));
    assert_eq!(rail["triggerWidth"], json!(6));
    assert_eq!(rail["captions"], json!(false));
}

#[test]
fn nothing_of_time_tracking_is_saved() {
    let (folders, _report, _saved) = import_fixture();
    let saved = json_of(&folders.daybook.join("settings.json"));

    let mut keys = BTreeSet::new();
    all_keys(&saved, &mut keys);
    for dropped in [
        "activityFormat",
        "statusLogLines",
        "clients",
        "modes",
        "afk",
    ] {
        assert!(!keys.contains(dropped), "{dropped}");
    }
    assert!(saved["dailyNote"].get("activity").is_none());
    assert!(
        !saved["dailyNote"]["order"]
            .as_array()
            .unwrap()
            .contains(&json!("activity"))
    );
    for project in saved["projects"].as_array().unwrap() {
        assert!(project.get("color").is_none(), "{project}");
    }
}
