use super::*;

#[test]
fn the_active_context_is_copied_as_context_json() {
    let state = import_state(
        "mode.json",
        &json!({ "id": "work", "setAt": "2026-10-24T08:00:00Z" }),
    );

    assert_eq!(
        state,
        json!({ "id": "work", "setAt": "2026-10-24T08:00:00Z" })
    );
}

#[test]
fn an_empty_context_becomes_null() {
    let state = import_state("mode.json", &json!({ "id": "", "setAt": "" }));

    assert_eq!(state, json!({ "id": null, "setAt": null }));
}

#[test]
fn the_status_memory_date_becomes_iso() {
    let state = import_state(
        "status-memory.json",
        &json!({
            "date": "Sat Oct 24 2026",
            "status": "working",
            "since": "2026-10-24T08:00:00Z",
            "workedToday": true
        }),
    );

    assert_eq!(
        state,
        json!({
            "date": "2026-10-24",
            "status": "working",
            "since": "2026-10-24T08:00:00Z",
            "workedToday": true
        })
    );
}

#[test]
fn a_status_memory_with_unknown_values_is_repaired() {
    let state = import_state(
        "status-memory.json",
        &json!({ "date": "yesterday", "status": "sleeping", "since": "" }),
    );

    assert_eq!(
        state,
        json!({ "date": "", "status": null, "since": null, "workedToday": false })
    );
}

#[test]
fn jira_tickets_keep_their_days_and_drop_what_is_not_a_list() {
    let state = import_state(
        "jira-tickets.json",
        &json!({
            "Sat Oct 24 2026": ["QRS-1", "QRS-2"],
            "Fri Oct 23 2026": ["QRS-3"],
            "broken": "QRS-4"
        }),
    );

    assert_eq!(
        state,
        json!({
            "Sat Oct 24 2026": ["QRS-1", "QRS-2"],
            "Fri Oct 23 2026": ["QRS-3"]
        })
    );
}

#[test]
fn fired_routines_keep_their_date_as_it_was() {
    let state = import_state(
        "routines.json",
        &json!({ "date": "Sat Oct 24 2026", "fired": ["morning", "evening"] }),
    );

    assert_eq!(
        state,
        json!({ "date": "Sat Oct 24 2026", "fired": ["morning", "evening"] })
    );
}

#[test]
fn the_day_message_date_becomes_iso() {
    let state = import_state(
        "day-message.json",
        &json!({
            "date": "Sat Oct 24 2026",
            "channel": "C0000001",
            "ts": "1761292800.000100",
            "greeting": "good morning :wave:",
            "eodSent": true
        }),
    );

    assert_eq!(
        state,
        json!({
            "date": "2026-10-24",
            "channel": "C0000001",
            "ts": "1761292800.000100",
            "greeting": "good morning :wave:",
            "eodSent": true
        })
    );
}

#[test]
fn the_shown_slack_status_keeps_known_presence_and_expiry() {
    let state = import_state(
        "slack-shown.json",
        &json!({
            "emoji": ":spiral_calendar_pad:",
            "text": "In a Zoom Call",
            "presence": "away",
            "expiresAt": 1761300000000.0
        }),
    );

    assert_eq!(
        state,
        json!({
            "emoji": ":spiral_calendar_pad:",
            "text": "In a Zoom Call",
            "presence": "away",
            "expiresAt": 1761300000000.0
        })
    );
}

#[test]
fn an_unknown_slack_presence_becomes_null() {
    let state = import_state(
        "slack-shown.json",
        &json!({ "emoji": ":x:", "text": "t", "presence": "keep" }),
    );

    assert_eq!(
        state,
        json!({ "emoji": ":x:", "text": "t", "presence": null, "expiresAt": null })
    );
}

#[test]
fn pending_entries_lose_the_note_changes_that_only_wrote_the_activity_log() {
    let kept = |file: &str, created_at: u32, kind: &str| json!({ "file": file, "createdAt": created_at, "op": { "kind": kind } });
    let state = import_state(
        "pending-entries.json",
        &json!({
            "entries": [
                kept("a.md", 1, "append"),
                kept("b.md", 2, "activity"),
                kept("c.md", 3, "status"),
                kept("d.md", 4, "meeting"),
                kept("e.md", 5, "journal"),
                { "createdAt": 6, "op": { "kind": "append" } }
            ]
        }),
    );

    assert_eq!(
        state,
        json!({ "entries": [kept("a.md", 1, "append"), kept("e.md", 5, "journal")] })
    );
}

#[test]
fn every_present_state_file_is_written_under_its_daybook_name() {
    let folders = folders("{}");
    for name in [
        "mode.json",
        "status-memory.json",
        "jira-tickets.json",
        "routines.json",
        "day-message.json",
        "slack-shown.json",
        "pending-entries.json",
    ] {
        fs::write(folders.prototype.join(name), "{}").unwrap();
    }

    let report = imported(run_import(&folders));

    assert_eq!(
        report.state_files,
        strings(&[
            "context.json",
            "status-memory.json",
            "jira-tickets.json",
            "routines.json",
            "day-message.json",
            "slack-shown.json",
            "pending-entries.json"
        ])
    );
    assert!(report.skipped.is_empty());
    for name in &report.state_files {
        assert!(folders.daybook.join(name).is_file(), "{name}");
    }
}

#[test]
fn missing_state_files_are_not_copied() {
    let folders = folders("{}");
    fs::write(folders.prototype.join("routines.json"), "{}").unwrap();

    let report = imported(run_import(&folders));

    assert_eq!(report.state_files, strings(&["routines.json"]));
    assert!(report.skipped.is_empty());
    let mut files: Vec<String> = snapshot(&folders.daybook).into_keys().collect();
    files.sort();
    assert_eq!(files, ["routines.json", "settings.json"]);
}

#[test]
fn an_existing_daybook_state_file_is_kept_and_reported_as_skipped() {
    let folders = folders("{}");
    fs::write(folders.prototype.join("day-message.json"), "{}").unwrap();
    fs::write(folders.prototype.join("routines.json"), "{}").unwrap();
    fs::write(folders.daybook.join("day-message.json"), "mine").unwrap();

    let report = imported(run_import(&folders));

    assert_eq!(
        fs::read_to_string(folders.daybook.join("day-message.json")).unwrap(),
        "mine"
    );
    assert_eq!(report.state_files, strings(&["routines.json"]));
    assert_eq!(report.skipped.len(), 1);
    assert!(
        report.skipped[0].contains("day-message.json"),
        "{:?}",
        report.skipped
    );
    assert!(folders.daybook.join("settings.json").is_file());
}

#[test]
fn a_state_file_with_invalid_json_is_skipped_and_the_rest_is_imported() {
    let folders = folders("{}");
    fs::write(folders.prototype.join("routines.json"), "{ nope").unwrap();
    fs::write(folders.prototype.join("mode.json"), r#"{"id":"work"}"#).unwrap();

    let report = imported(run_import(&folders));

    assert_eq!(report.state_files, strings(&["context.json"]));
    assert_eq!(report.skipped.len(), 1);
    assert!(
        report.skipped[0].contains("routines.json"),
        "{:?}",
        report.skipped
    );
    assert!(!folders.daybook.join("routines.json").exists());
    assert!(folders.daybook.join("settings.json").is_file());
}
