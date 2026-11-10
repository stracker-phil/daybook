use super::*;

#[test]
fn status_rules_are_sorted_by_hours_and_invalid_ones_dropped() {
    let rules = load(json!({
        "statusRules": {
            "rules": [
                { "hours": 48 },
                { "hours": 0 },
                { "hours": "x" },
                { "hours": 4.5 },
                { "hours": 100000 },
                "bad",
                { "hours": 8, "enabled": false }
            ]
        }
    }))
    .status_rules
    .rules;

    let summary: Vec<(u32, bool)> = rules.iter().map(|r| (r.hours, r.enabled)).collect();
    assert_eq!(summary, [(5, true), (8, false), (48, true)]);
    assert_eq!(rules[0].slack, StatusRules::default().rules[0].slack);
}

#[test]
fn an_emptied_rule_list_stays_empty_and_a_broken_one_gives_the_defaults() {
    assert!(
        load(json!({ "statusRules": { "rules": [] } }))
            .status_rules
            .rules
            .is_empty()
    );
    assert_eq!(
        load(json!({ "statusRules": { "rules": "x" } })).status_rules,
        StatusRules::default()
    );
}

#[test]
fn status_messages_keep_empty_optional_texts_but_not_an_empty_off_message() {
    let messages = load(json!({
        "statusMessages": { "working": "", "firstWorking": "gm", "break": "brb", "off": "" }
    }))
    .status_messages;

    assert_eq!(
        messages,
        StatusMessages {
            working: String::new(),
            first_working: "gm".into(),
            break_: "brb".into(),
            off: StatusMessages::default().off
        }
    );
}

#[test]
fn the_end_of_day_check_needs_a_question_and_both_messages() {
    let end = load(json!({
        "endOfDay": { "enabled": false, "question": " ", "url": "", "done": "ok", "incomplete": "" }
    }))
    .end_of_day;
    let defaults = EndOfDay::default();

    assert_eq!(
        end,
        EndOfDay {
            enabled: false,
            reminder: String::new(),
            question: defaults.question,
            url: String::new(),
            done: "ok".into(),
            incomplete: defaults.incomplete
        }
    );
}

#[test]
fn slack_statuses_fall_back_per_field() {
    let slack = load(json!({
        "slack": {
            "channel": "#team",
            "statuses": { "working": { "text": "Busy", "presence": "nope" }, "off": 3 },
            "manualWorkflows": { "break": false }
        }
    }))
    .slack;
    let defaults = Slack::default();

    assert_eq!(slack.channel, "#team");
    assert_eq!(
        slack.statuses.working,
        SlackStatus {
            keep_status: false,
            emoji: defaults.statuses.working.emoji.clone(),
            text: "Busy".into(),
            presence: Presence::Auto
        }
    );
    assert_eq!(slack.statuses.off, defaults.statuses.off);
    assert_eq!(
        slack.manual_workflows,
        StatusMap {
            working: true,
            break_: false,
            off: true
        }
    );
}
