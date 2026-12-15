use super::*;

#[test]
fn callouts_are_normalized_to_upper_case_words() {
    for (stored, expected) in [
        (json!("[!heart]"), "HEART"),
        (json!("warning"), "WARNING"),
        (json!(" [!Note] "), "NOTE"),
        (json!("bad name!"), "NOTE"),
        (json!(""), "NOTE"),
        (json!(null), "NOTE"),
    ] {
        let settings = load(json!({ "journal": [{ "title": "G", "callout": stored }] }));
        assert_eq!(settings.journal[0].callout, expected, "{stored}");
    }
}

#[test]
fn groups_need_a_title_and_questions_need_a_question() {
    let settings = load(json!({
        "journal": [
            { "title": "" },
            {
                "title": "Morning",
                "questions": [
                    { "question": "" },
                    { "question": " Why? ", "hint": " h ", "kind": "nope" },
                    { "question": "Todo", "kind": "task" }
                ]
            }
        ]
    }));

    assert_eq!(settings.journal.len(), 1);
    assert_eq!(
        settings.journal[0].questions,
        [
            JournalQuestion::new("Why?", "h", AnswerKind::Text),
            JournalQuestion::new("Todo", "", AnswerKind::Task)
        ]
    );
}

#[test]
fn a_due_window_is_cleaned_and_a_stored_open_when_due_is_ignored() {
    let settings = load(json!({
        "journal": [
            { "title": "A", "timing": { "due": { "from": "9:00" }, "openWhenDue": true, "openOn": ["start", "bogus", "start", "meeting-end"] } },
            { "title": "B", "timing": { "due": { "from": "late" }, "openWhenDue": true } },
            { "title": "C", "timing": { "due": { "from": "22:00", "to": "06:30" } } }
        ]
    }));
    let timings: Vec<&Timing> = settings.journal.iter().map(|g| &g.timing).collect();

    assert_eq!(
        timings[0],
        &Timing {
            due: Some(TimeWindow::new("09:00", "")),
            open_on: vec![OpenEvent::Start, OpenEvent::MeetingEnd],
            ..Timing::default()
        }
    );
    assert_eq!(timings[1], &Timing::default());
    assert_eq!(
        timings[2],
        &Timing {
            due: Some(TimeWindow::new("22:00", "06:30")),
            open_on: vec![],
            ..Timing::default()
        }
    );
}

#[test]
fn back_from_a_break_is_a_stored_open_event() {
    let settings = load(json!({
        "journal": [{ "title": "A", "timing": { "openOn": ["break"] } }]
    }));

    assert_eq!(settings.journal[0].timing.open_on, [OpenEvent::Break]);
}

fn start_minutes_of(timing: serde_json::Value) -> u32 {
    load(json!({ "journal": [{ "title": "G", "timing": timing }] })).journal[0]
        .timing
        .start_minutes
}

#[test]
fn start_minutes_default_to_thirty_when_missing() {
    assert_eq!(start_minutes_of(json!({ "openOn": ["start"] })), 30);
    assert_eq!(start_minutes_of(json!({})), 30);
}

#[test]
fn start_minutes_are_clamped_and_rounded() {
    for (stored, expected) in [
        (json!(45), 45),
        (json!(0), 0),
        (json!(500), 240),
        (json!(-5), 0),
        (json!(12.6), 13),
    ] {
        assert_eq!(
            start_minutes_of(json!({ "startMinutes": stored })),
            expected,
            "{stored}"
        );
    }
}

#[test]
fn skip_when_focus_posted_is_read_and_defaults_to_false() {
    for (timing, expected) in [
        (json!({ "skipWhenFocusPosted": true }), true),
        (json!({ "skipWhenFocusPosted": false }), false),
        (json!({}), false),
    ] {
        let settings = load(json!({ "journal": [{ "title": "G", "timing": timing }] }));
        assert_eq!(
            settings.journal[0].timing.skip_when_focus_posted, expected,
            "{timing}"
        );
    }
}

#[test]
fn routine_steps_keep_sorted_distinct_weekdays() {
    let settings = load(json!({
        "routines": [{ "name": "R", "steps": [{ "title": "S", "days": [5, 1, 1, 7, 2.5] }] }]
    }));

    assert_eq!(settings.routines[0].steps[0].days, [1, 5]);
}
