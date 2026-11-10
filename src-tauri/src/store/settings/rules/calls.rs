use super::*;

fn open_with(raw: Value) -> OpenWith {
    load(json!({ "joining": { "openWith": raw } }))
        .joining
        .open_with
}

fn app(name: &str, bundle_id: &str) -> Option<AppRef> {
    Some(AppRef {
        app: name.into(),
        bundle_id: bundle_id.into(),
    })
}

#[test]
fn a_service_left_out_keeps_its_default() {
    let defaults = Joining::default().open_with;

    assert_eq!(open_with(json!({})), defaults);
    assert_eq!(load(json!({})).joining, Joining::default());
    assert_eq!(
        open_with(json!({ "Zoom": { "app": "Zoom", "bundleId": "us.zoom.xos" } })).meet,
        defaults.meet
    );
}

#[test]
fn a_service_stored_as_null_or_without_a_bundle_opens_with_macos() {
    assert_eq!(open_with(json!({ "Meet": null })).meet, None);
    assert_eq!(open_with(json!({ "Meet": { "bundleId": " " } })).meet, None);
    assert_eq!(open_with(json!({ "Meet": "x" })).meet, None);
}

#[test]
fn a_picked_app_shows_its_bundle_id_when_it_has_no_name() {
    let with = open_with(json!({
        "Zoom": { "bundleId": " x.y " },
        "Teams": { "app": "Teams", "bundleId": "com.microsoft.teams2" }
    }));

    assert_eq!(with.zoom, app("x.y", "x.y"));
    assert_eq!(with.teams, app("Teams", "com.microsoft.teams2"));
}

#[test]
fn apps_started_first_need_a_bundle_id_and_an_empty_list_stays_empty() {
    let joining = load(json!({
        "joining": { "startFirst": [{ "app": "A" }, { "bundleId": "b.c" }] }
    }))
    .joining;
    assert_eq!(
        joining.start_first,
        [AppRef {
            app: "b.c".into(),
            bundle_id: "b.c".into()
        }]
    );

    assert!(
        load(json!({ "joining": { "startFirst": [] } }))
            .joining
            .start_first
            .is_empty()
    );
    assert_eq!(
        load(json!({ "joining": { "startFirst": "x" } }))
            .joining
            .start_first,
        Joining::default().start_first
    );
}

#[test]
fn meeting_rules_need_an_app_and_a_bundle_id_and_get_a_status_text() {
    let meetings = load(json!({
        "meetings": {
            "detection": false,
            "rules": [
                { "app": "Webex", "bundleId": "com.webex", "windowTitle": " " },
                { "app": "NoBundle" },
                { "bundleId": "no.app" },
                { "app": "Slack", "bundleId": "com.slack", "windowTitle": "Huddle", "enabled": false }
            ]
        }
    }))
    .meetings;

    assert!(!meetings.detection);
    assert_eq!(meetings.rules.len(), 2);
    assert_eq!(meetings.rules[0].window_title, None);
    assert_eq!(meetings.rules[0].slack.text, "In a Webex meeting");
    assert!(meetings.rules[0].enabled);
    assert_eq!(meetings.rules[1].window_title.as_deref(), Some("Huddle"));
    assert!(!meetings.rules[1].enabled);
}

#[test]
fn a_meeting_rule_needs_the_microphone_only_when_stored_as_true() {
    for (stored, expected) in [
        (Some(json!(true)), true),
        (Some(json!(false)), false),
        (Some(json!("true")), false),
        (Some(json!(1)), false),
        (Some(json!(null)), false),
        (None, false),
    ] {
        let mut rule = json!({ "app": "Webex", "bundleId": "com.webex" });
        if let Some(stored) = stored.clone() {
            rule["needsMicrophone"] = stored;
        }

        let meetings = load(json!({ "meetings": { "rules": [rule] } })).meetings;

        assert_eq!(meetings.rules[0].needs_microphone, expected, "{stored:?}");
    }
}

#[test]
fn a_meeting_rule_writes_needs_microphone_only_while_it_is_on() {
    let mut rule = load(json!({
        "meetings": { "rules": [{ "app": "Webex", "bundleId": "com.webex" }] }
    }))
    .meetings
    .rules
    .remove(0);

    assert!(
        serde_json::to_value(&rule)
            .unwrap()
            .get("needsMicrophone")
            .is_none()
    );

    rule.needs_microphone = true;

    assert_eq!(
        serde_json::to_value(&rule).unwrap()["needsMicrophone"],
        json!(true)
    );
}

#[test]
fn the_built_in_meeting_rules_do_not_need_the_microphone() {
    for rule in Meetings::default().rules {
        assert!(!rule.needs_microphone, "{}", rule.app);
    }
}

#[test]
fn removed_meeting_rules_stay_removed() {
    assert!(
        load(json!({ "meetings": { "rules": [] } }))
            .meetings
            .rules
            .is_empty()
    );
}
