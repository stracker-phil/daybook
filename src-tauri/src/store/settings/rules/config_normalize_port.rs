use super::*;

#[test]
fn broken_projects_fall_back_and_a_negative_check_in_interval_resets() {
    let settings = load(json!({
        "projects": "nope",
        "contexts": [{ "name": "Work", "checkInMinutes": -3 }]
    }));

    assert_eq!(settings.projects, defaults::projects());
    assert_eq!(settings.contexts[0].check_in_minutes, 15);
}

#[test]
fn routines_without_a_name_are_dropped_and_the_others_get_an_id() {
    let settings = load(json!({
        "routines": [
            {
                "name": "Evening Wrap",
                "steps": [{ "title": "" }, { "title": "Timesheet", "link": " https://x " }]
            },
            { "name": "" }
        ]
    }));

    assert_eq!(settings.routines.len(), 1);
    assert_eq!(settings.routines[0].id, "evening-wrap");
    assert_eq!(
        settings.routines[0].steps,
        vec![RoutineStep {
            title: "Timesheet".into(),
            link: "https://x".into(),
            days: vec![]
        }]
    );
}

#[test]
fn the_first_working_message_is_optional_and_check_in_intervals_stay_in_range() {
    let settings = load(json!({
        "contexts": [
            { "name": "A", "checkInMinutes": 20.4 },
            { "name": "B", "checkInMinutes": 999 }
        ]
    }));

    assert_eq!(settings.status_messages.first_working, "");
    let intervals: Vec<u32> = settings
        .contexts
        .iter()
        .map(|context| context.check_in_minutes)
        .collect();
    assert_eq!(intervals, [20, 15]);
}

#[test]
fn music_entries_and_a_contexts_start_entry_are_kept_only_while_they_exist() {
    let settings = load(json!({
        "music": [
            { "name": "Deep Focus", "source": "Deep Focus" },
            { "name": "", "source": "" },
            { "name": "Radio", "kind": "link", "source": "https://music.apple.com/at/station/x/ra.1" },
            { "name": "Cell", "kind": "artist", "source": "Cell", "artistId": "27067520", "storefront": "AT" }
        ],
        "contexts": [
            { "name": "A", "music": { "onCall": "pause", "startWith": "deep-focus", "callVolume": 500 } },
            { "name": "B", "music": { "startWith": "gone" } }
        ]
    }));

    let entries: Vec<(&str, MusicKind)> = settings
        .music
        .iter()
        .map(|entry| (entry.id.as_str(), entry.kind))
        .collect();
    assert_eq!(
        entries,
        [
            ("deep-focus", MusicKind::Playlist),
            ("radio", MusicKind::Link),
            ("cell", MusicKind::Artist)
        ]
    );
    assert_eq!(
        (
            settings.music[2].artist_id.as_str(),
            settings.music[2].storefront.as_str(),
            settings.music[0].artist_id.as_str()
        ),
        ("27067520", "at", "")
    );
    assert_eq!(
        settings.music[1].source,
        "https://music.apple.com/at/station/x/ra.1?app=music"
    );
    let music: Vec<(OnCall, &str, u8)> = settings
        .contexts
        .iter()
        .map(|context| {
            (
                context.music.on_call,
                context.music.start_with.as_str(),
                context.music.call_volume,
            )
        })
        .collect();
    assert_eq!(
        music,
        [(OnCall::Pause, "deep-focus", 2), (OnCall::Lower, "", 2)]
    );
}

#[test]
fn an_emptied_list_stays_empty() {
    let settings = load(json!({ "routines": [], "links": [] }));

    assert!(settings.routines.is_empty());
    assert!(settings.links.is_empty());
}

#[test]
fn contexts_get_a_palette_colour_valid_work_hours_and_the_timelines_hours_stay_in_order() {
    let settings = load(json!({
        "contexts": [
            {
                "name": "A",
                "color": "pink",
                "workHours": { "days": [1, 9], "from": "9:00", "to": "23:30" },
                "autoSwitch": true
            },
            { "name": "B", "color": "nope", "autoSwitch": true }
        ],
        "timeline": { "firstHour": 7, "lastHour": 3 }
    }));

    let colors: Vec<ContextColor> = settings.contexts.iter().map(|c| c.color).collect();
    assert_eq!(colors, [ContextColor::Pink, ContextColor::Purple]);
    let hours: Vec<Option<WorkHours>> = settings
        .contexts
        .iter()
        .map(|c| c.work_hours.clone())
        .collect();
    assert_eq!(
        hours,
        [
            Some(WorkHours {
                days: vec![1],
                from: "09:00".into(),
                to: "23:30".into()
            }),
            None
        ]
    );
    let auto: Vec<bool> = settings.contexts.iter().map(|c| c.auto_switch).collect();
    assert_eq!(auto, [true, false]);
    assert_eq!(
        settings.timeline,
        Timeline {
            first_hour: 7,
            last_hour: 24
        }
    );
}

#[test]
fn projects_stay_active_and_get_clean_keywords_contexts_and_launcher_projects() {
    let settings = load(json!({
        "projects": [{
            "name": "Oscorp",
            "keywords": [" QRS ", "qrs", "", "Initech"],
            "launcherProjects": [
                { "id": "p1", "name": "QRS" },
                { "id": "p1" },
                { "name": "no id" },
                { "id": "p2" }
            ]
        }]
    }));
    let project = &settings.projects[0];

    assert!(project.active);
    assert_eq!(project.contexts, Vec::<String>::new());
    assert_eq!(project.keywords, ["QRS", "Initech"]);
    assert_eq!(
        project.launcher_projects,
        [
            LinkedProject {
                id: "p1".into(),
                name: "QRS".into()
            },
            LinkedProject {
                id: "p2".into(),
                name: "p2".into()
            }
        ]
    );
    assert!(!load(json!({ "projects": [{ "name": "Old", "active": false }] })).projects[0].active);
    let linked = load(json!({
        "projects": [{
            "name": "Oscorp",
            "timetrackerProjects": [
                { "id": "t1", "name": "Oscorp Core" },
                { "id": "t1", "name": "again" },
                { "name": "no id" },
                { "id": "t2" }
            ]
        }]
    }));
    assert_eq!(
        linked.projects[0].timetracker_projects,
        [
            LinkedProject {
                id: "t1".into(),
                name: "Oscorp Core".into()
            },
            LinkedProject {
                id: "t2".into(),
                name: "t2".into()
            }
        ]
    );
    assert_eq!(linked.projects[0].launcher_projects, []);
    assert_eq!(
        load(json!({ "projects": [{ "name": "W", "contexts": ["work", "work", " "] }] })).projects
            [0]
        .contexts,
        ["work"]
    );
}
