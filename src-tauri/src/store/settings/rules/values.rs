use super::*;

#[test]
fn the_api_port_must_be_a_whole_number_from_1024_to_65535() {
    for (port, expected) in [
        (json!(8080), 8080),
        (json!(1024), 1024),
        (json!(65535), 65535),
        (json!(1023), 27180),
        (json!(65536), 27180),
        (json!(80), 27180),
        (json!(8080.5), 27180),
        (json!("8080"), 27180),
        (json!(null), 27180),
    ] {
        assert_eq!(
            load(json!({ "api": { "port": port } })).api.port,
            expected,
            "{port}"
        );
    }
}

#[test]
fn the_timelines_last_hour_stays_after_its_first_hour() {
    for ((first, last), expected) in [
        ((json!(7), json!(3)), (7, 24)),
        ((json!(9), json!(18)), (9, 18)),
        ((json!(23), json!(24)), (23, 24)),
        ((json!(10), json!(10)), (10, 24)),
        ((json!(-1), json!(10)), (0, 10)),
        ((json!(24), json!(30)), (0, 24)),
        ((json!(5.4), json!(12.6)), (5, 13)),
        ((json!("x"), json!(null)), (0, 24)),
    ] {
        let timeline =
            load(json!({ "timeline": { "firstHour": first, "lastHour": last } })).timeline;
        assert_eq!(
            (timeline.first_hour, timeline.last_hour),
            expected,
            "{first}/{last}"
        );
    }
}

#[test]
fn slack_emojis_get_colons_around_the_name() {
    for (stored, expected) in [
        ("nexo", ":nexo:"),
        (":nexo:", ":nexo:"),
        (" :ne xo: ", ":nexo:"),
        ("", ""),
        (":", ""),
    ] {
        let settings = load(json!({ "projects": [{ "name": "P", "slackEmoji": stored }] }));
        assert_eq!(settings.projects[0].slack_emoji, expected, "{stored:?}");
    }
}

#[test]
fn music_links_open_in_the_music_app_and_other_links_stay_as_they_are() {
    for (source, expected) in [
        (
            "https://music.apple.com/at/station/x/ra.1",
            "https://music.apple.com/at/station/x/ra.1?app=music",
        ),
        (
            "https://music.apple.com/at/album/x?i=1&app=itunes",
            "https://music.apple.com/at/album/x?i=1&app=music",
        ),
        (
            "https://music.apple.com/at/album/x?app=music",
            "https://music.apple.com/at/album/x?app=music",
        ),
        ("https://example.com/x", "https://example.com/x"),
        (
            "https://evilmusic.apple.com/x",
            "https://evilmusic.apple.com/x",
        ),
        (
            "https://evilmusic.apple.com.example.com/x",
            "https://evilmusic.apple.com.example.com/x",
        ),
    ] {
        let settings =
            load(json!({ "music": [{ "name": "L", "kind": "link", "source": source }] }));
        assert_eq!(settings.music[0].source, expected, "{source}");
    }
}

#[test]
fn artist_ids_and_storefronts_are_only_kept_when_valid_for_an_artist() {
    for (entry, expected) in [
        (
            json!({ "kind": "artist", "artistId": "123", "storefront": "AT" }),
            ("123", "at"),
        ),
        (
            json!({ "kind": "artist", "artistId": "12a", "storefront": "AUT" }),
            ("", ""),
        ),
        (
            json!({ "kind": "artist", "artistId": "", "storefront": "a1" }),
            ("", ""),
        ),
        (
            json!({ "kind": "playlist", "artistId": "123", "storefront": "at" }),
            ("", ""),
        ),
    ] {
        let mut raw = entry.clone();
        raw["name"] = json!("E");
        let settings = load(json!({ "music": [raw] }));
        assert_eq!(
            (
                settings.music[0].artist_id.as_str(),
                settings.music[0].storefront.as_str()
            ),
            expected,
            "{entry}"
        );
    }
}

#[test]
fn context_volume_and_start_entry_defaults() {
    let settings = load(json!({
        "music": [{ "name": "Focus", "source": "Focus" }],
        "contexts": [{ "name": "A", "music": { "callVolume": "30", "startWith": " focus ", "resume": false } }]
    }));
    let music = &settings.contexts[0].music;

    assert_eq!(
        (
            music.call_volume,
            music.start_with.as_str(),
            music.resume,
            music.pause_when_away
        ),
        (30, "focus", false, true)
    );
}

#[test]
fn contexts_keep_only_known_features_and_valid_work_hours() {
    let settings = load(json!({
        "contexts": [
            { "name": "A", "features": ["slack", "bogus", "status"], "searchScope": " ",
              "workHours": { "from": "25:00", "to": "18:00" }, "autoSwitch": true, "checkInMinutes": 0 }
        ]
    }));
    let context = &settings.contexts[0];

    assert_eq!(context.features, [Feature::Slack, Feature::Status]);
    assert_eq!(context.search_scope, "all");
    assert_eq!(context.work_hours, None);
    assert!(!context.auto_switch);
    assert_eq!(context.check_in_minutes, 0);
}

#[test]
fn project_keywords_are_unique_whatever_their_case() {
    let settings = load(json!({
        "projects": [{ "name": "P", "keywords": ["Foo", "foo", "FOO", "Bar", " bar "] }]
    }));

    assert_eq!(settings.projects[0].keywords, ["Foo", "Bar"]);
}

#[test]
fn the_vault_needs_a_name_and_an_empty_path_means_none() {
    let vault =
        load(json!({ "vault": { "path": "", "name": "  ", "obsidianCliPath": "/bin/obsidian" } }))
            .vault;

    assert_eq!(
        vault,
        Vault {
            path: None,
            name: "Vault".into(),
            obsidian_cli_path: "/bin/obsidian".into()
        }
    );
}
