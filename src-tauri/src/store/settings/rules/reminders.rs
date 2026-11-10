use super::*;

fn routine(id: &str, enabled: bool) -> ReminderRule {
    ReminderRule::Routine {
        enabled,
        routine: id.into(),
    }
}

fn journal(group: &str) -> ReminderRule {
    ReminderRule::Journal {
        enabled: true,
        group: group.into(),
    }
}

#[test]
fn the_defaults_have_one_rule_per_routine_and_journal_group() {
    assert_eq!(
        load(json!({})).reminders,
        vec![
            ReminderRule::Meeting {
                enabled: true,
                minutes_before: 60
            },
            routine("morning", true),
            routine("evening", true),
            journal("Dawn"),
            journal("Dusk"),
            journal("Health"),
            ReminderRule::Todos {
                enabled: false,
                span: TodoSpan::Today,
                from: "16:00".into(),
                to: String::new()
            }
        ]
    );
}

#[test]
fn new_items_get_a_rule_at_the_end_and_rules_of_removed_items_are_dropped() {
    let settings = load(json!({ "routines": [{ "name": "Lunch" }], "journal": [] }));

    assert_eq!(
        settings.reminders,
        vec![
            ReminderRule::Meeting {
                enabled: true,
                minutes_before: 60
            },
            ReminderRule::Todos {
                enabled: false,
                span: TodoSpan::Today,
                from: "16:00".into(),
                to: String::new()
            },
            routine("lunch", true)
        ]
    );
}

#[test]
fn every_item_has_exactly_one_rule_and_the_stored_order_wins() {
    let settings = load(json!({
        "reminders": [
            { "kind": "routine", "routine": "evening", "enabled": false },
            { "kind": "routine", "routine": "evening" },
            { "kind": "routine", "routine": "gone" },
            { "kind": "journal", "group": "Dawn" }
        ]
    }));

    assert_eq!(
        settings.reminders,
        vec![
            routine("evening", false),
            journal("Dawn"),
            routine("morning", true),
            journal("Dusk"),
            journal("Health")
        ]
    );
}

#[test]
fn rules_are_repaired_and_invalid_ones_dropped() {
    let settings = load(json!({
        "routines": [],
        "journal": [],
        "reminders": [
            { "kind": "meeting", "minutesBefore": 30, "enabled": false },
            { "kind": "meeting", "minutesBefore": 999 },
            { "kind": "bogus" },
            { "kind": "routine" },
            { "kind": "todos", "span": "week", "from": "8:00" },
            { "kind": "todos", "span": "week", "from": "late" }
        ]
    }));

    assert_eq!(
        settings.reminders,
        vec![
            ReminderRule::Meeting {
                enabled: false,
                minutes_before: 30
            },
            ReminderRule::Meeting {
                enabled: true,
                minutes_before: 60
            },
            ReminderRule::Todos {
                enabled: true,
                span: TodoSpan::Week,
                from: "08:00".into(),
                to: String::new()
            }
        ]
    );
}

#[test]
fn rules_serialize_with_their_kind_and_camel_case_fields() {
    let value = serde_json::to_value(vec![
        ReminderRule::Meeting {
            enabled: true,
            minutes_before: 60,
        },
        routine("morning", false),
        journal("Dawn"),
        ReminderRule::Todos {
            enabled: true,
            span: TodoSpan::All,
            from: "16:00".into(),
            to: String::new(),
        },
    ])
    .unwrap();

    assert_eq!(
        value,
        json!([
            { "kind": "meeting", "enabled": true, "minutesBefore": 60 },
            { "kind": "routine", "enabled": false, "routine": "morning" },
            { "kind": "journal", "enabled": true, "group": "Dawn" },
            { "kind": "todos", "enabled": true, "span": "all", "from": "16:00", "to": "" }
        ])
    );
}
