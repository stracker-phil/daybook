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
