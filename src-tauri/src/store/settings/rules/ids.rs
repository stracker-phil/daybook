use super::*;

#[test]
fn duplicate_ids_get_a_two_suffix() {
    let settings = load(json!({
        "contexts": [
            { "name": "Work" },
            { "name": "Work" },
            { "name": "Other", "id": "x" },
            { "name": "Third", "id": "x" },
            { "name": "!!!" }
        ],
        "routines": [{ "name": "Lunch" }, { "name": "Lunch" }],
        "music": [{ "name": "Focus" }, { "name": "Focus" }]
    }));

    let contexts: Vec<&str> = settings.contexts.iter().map(|c| c.id.as_str()).collect();
    assert_eq!(contexts, ["work", "work-2", "x", "x-2", "context"]);
    let routines: Vec<&str> = settings.routines.iter().map(|r| r.id.as_str()).collect();
    assert_eq!(routines, ["lunch", "lunch-2"]);
    let music: Vec<&str> = settings.music.iter().map(|m| m.id.as_str()).collect();
    assert_eq!(music, ["focus", "focus-2"]);
}

#[test]
fn ids_of_removed_contexts_are_dropped_so_an_emptied_list_means_every_context() {
    let raw = json!({
        "contexts": [{ "id": "studio", "name": "Studio" }],
        "projects": [
            { "name": "Orbit", "contexts": ["gone"] },
            { "name": "Comet", "contexts": ["studio", "gone"] },
        ],
        "routines": [{ "id": "dawn", "name": "Dawn", "contexts": ["gone"] }],
        "links": [
            { "target": "https://example.com/a", "contexts": ["gone"] },
            { "target": "https://example.com/b", "contexts": ["gone", "studio"] },
        ],
    });

    let settings = load(raw);

    let project_contexts: Vec<&[String]> = settings
        .projects
        .iter()
        .map(|p| p.contexts.as_slice())
        .collect();
    assert_eq!(project_contexts, [&[][..], &["studio".to_string()][..]]);
    assert_eq!(settings.routines[0].contexts, Vec::<String>::new());
    let link_contexts: Vec<Option<Vec<String>>> =
        settings.links.iter().map(|l| l.contexts.clone()).collect();
    assert_eq!(link_contexts, [None, Some(vec!["studio".to_string()])]);
}
