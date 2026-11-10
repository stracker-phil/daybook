use super::*;

#[test]
fn an_encrypted_slack_token_is_reported_and_has_to_be_entered_again() {
    let folders = folders(FIXTURE);
    fs::write(folders.prototype.join("slack-token.bin"), [9u8; 8]).unwrap();

    let report = imported(run_import(&folders));

    assert!(report.slack_token);
    assert!(report.notice().contains("Slack"), "{}", report.notice());
    assert!(report.log_text().contains("Slack"), "{}", report.log_text());
}

#[test]
fn without_a_slack_token_the_notice_does_not_mention_slack() {
    let folders = folders(FIXTURE);

    let report = imported(run_import(&folders));

    assert!(!report.slack_token);
    assert!(!report.notice().contains("Slack"), "{}", report.notice());
    assert!(
        !report.log_text().contains("Slack"),
        "{}",
        report.log_text()
    );
}

#[test]
fn the_notice_names_the_counts() {
    let folders = folders(FIXTURE);

    let notice = imported(run_import(&folders)).notice();

    for count in [
        "2 contexts",
        "4 projects",
        "5 links",
        "2 routines",
        "3 journal groups",
    ] {
        assert!(notice.contains(count), "{count} in {notice}");
    }
}

#[test]
fn a_single_item_is_not_pluralized() {
    let report = ImportReport {
        contexts: 1,
        projects: 1,
        links: 1,
        routines: 1,
        journal_groups: 1,
        state_files: vec![],
        skipped: vec![],
        slack_token: false,
    };

    let notice = report.notice();

    for count in [
        "1 context,",
        "1 project,",
        "1 link,",
        "1 routine,",
        "1 journal group.",
    ] {
        assert!(notice.contains(count), "{count} in {notice}");
    }
}

#[test]
fn the_log_lists_state_files_and_what_was_skipped() {
    let report = ImportReport {
        contexts: 0,
        projects: 0,
        links: 0,
        routines: 0,
        journal_groups: 0,
        state_files: strings(&["context.json"]),
        skipped: strings(&["day-message.json: Daybook already has day-message.json"]),
        slack_token: false,
    };

    let text = report.log_text();

    assert!(text.contains("context.json"), "{text}");
    assert!(
        text.contains("day-message.json: Daybook already has day-message.json"),
        "{text}"
    );
}
