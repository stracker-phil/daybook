use super::*;

#[test]
fn links_need_a_target_and_unset_rules_are_none() {
    let links = load(json!({
        "links": [
            { "title": "No target" },
            { "title": " Plain ", "target": " https://x ", "contexts": [], "days": [], "event": " " },
            {
                "target": "t",
                "contexts": ["work"],
                "projects": ["Oscorp"],
                "days": [3, 1, 1, 9],
                "time": { "from": "540", "to": 600 },
                "event": "Standup",
                "eventWindow": "before",
                "leadMinutes": 5,
                "pinned": true
            },
            { "target": "u", "time": { "from": 600, "to": 540 }, "leadMinutes": -1, "eventWindow": "nope" }
        ]
    }))
    .links;

    assert_eq!(links.len(), 3);
    assert_eq!(
        links[0],
        QuickLink {
            title: "Plain".into(),
            target: "https://x".into(),
            contexts: None,
            projects: None,
            days: None,
            time: None,
            event: None,
            event_window: EventWindow::UntilEnd,
            lead_minutes: 15.0,
            pinned: false
        }
    );
    assert_eq!(
        links[1],
        QuickLink {
            title: String::new(),
            target: "t".into(),
            contexts: Some(vec!["work".into()]),
            projects: Some(vec!["Oscorp".into()]),
            days: Some(vec![1, 3]),
            time: Some(MinuteRange {
                from: 540.0,
                to: 600.0
            }),
            event: Some("Standup".into()),
            event_window: EventWindow::Before,
            lead_minutes: 5.0,
            pinned: true
        }
    );
    assert_eq!(
        (
            links[2].time.clone(),
            links[2].lead_minutes,
            links[2].event_window
        ),
        (None, 15.0, EventWindow::UntilEnd)
    );
}
