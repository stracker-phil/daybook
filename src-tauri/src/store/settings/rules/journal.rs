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
fn a_due_window_is_cleaned_and_opening_when_due_needs_one() {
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
            open_when_due: true,
            open_on: vec![OpenEvent::Start, OpenEvent::MeetingEnd]
        }
    );
    assert_eq!(timings[1], &Timing::default());
    assert_eq!(
        timings[2],
        &Timing {
            due: Some(TimeWindow::new("22:00", "06:30")),
            open_when_due: false,
            open_on: vec![]
        }
    );
}

#[test]
fn routine_steps_keep_sorted_distinct_weekdays() {
    let settings = load(json!({
        "routines": [{ "name": "R", "steps": [{ "title": "S", "days": [5, 1, 1, 7, 2.5] }] }]
    }));

    assert_eq!(settings.routines[0].steps[0].days, [1, 5]);
}
