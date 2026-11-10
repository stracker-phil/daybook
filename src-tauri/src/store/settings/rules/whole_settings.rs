use super::*;

#[test]
fn input_that_is_not_an_object_gives_the_defaults() {
    for raw in [
        json!(null),
        json!(7),
        json!("x"),
        json!(true),
        json!([1, 2]),
    ] {
        assert_eq!(load(raw.clone()), Settings::default(), "{raw}");
    }
}

#[test]
fn serialized_settings_load_back_unchanged() {
    let rich = load(json!({
        "accent": "teal",
        "lightScheme": "light",
        "textSize": "large",
        "vault": { "path": "/tmp/vault", "name": "Notes" },
        "slack": { "channel": "#status", "statuses": { "break": { "keepStatus": true } } },
        "projects": [{ "name": "Nexo", "slackEmoji": "nexo", "keywords": ["a", "A", "b"] }],
        "contexts": [
            { "name": "Work", "workHours": { "from": "9:00", "to": "17:00" }, "autoSwitch": true,
              "features": ["status", "bogus", "jira"], "music": { "startWith": "focus" } },
            { "name": "Work" }
        ],
        "links": [{ "title": "T", "target": "https://x", "days": [3, 1], "time": { "from": 60, "to": 120 } }],
        "music": [{ "name": "Focus", "source": "Focus" }, { "name": "Radio", "kind": "link",
                  "source": "https://music.apple.com/at/station/x/ra.1" }],
        "routines": [{ "name": "Lunch", "timing": { "due": { "from": "12:00" }, "openWhenDue": true } }],
        "tools": [{ "id": "music", "rail": false }, { "id": "hub", "window": true }],
        "hotkeys": { "search": "" },
        "api": { "enabled": true, "port": 4000, "token": "t" }
    }));

    let back = load(serde_json::to_value(&rich).unwrap());

    assert_eq!(back, rich);
    assert_eq!(rich.clone().sanitized(), rich);
}

#[test]
fn the_appearance_keeps_working_beside_the_groups() {
    let settings = load(json!({
        "lightScheme": "light",
        "darkScheme": "nope",
        "accent": "chartreuse",
        "textSize": "large",
        "launchAtLogin": true
    }));

    assert_eq!(
        (
            settings.light_scheme,
            settings.dark_scheme,
            settings.accent.as_str(),
            settings.text_size,
            settings.launch_at_login
        ),
        (Scheme::Light, Scheme::Dark, "system", TextSize::Large, true)
    );
}

#[test]
fn the_api_is_off_by_default() {
    assert!(!Settings::default().api.enabled);
}
