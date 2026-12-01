use super::*;

#[test]
fn a_stored_empty_shortcut_stays_cleared_and_missing_ones_get_their_default() {
    let hotkeys = load(json!({
        "hotkeys": { "search": "", "journal": "cmd+j", "links": 7, "hub": "cmd+h" }
    }))
    .hotkeys;
    let defaults = Hotkeys::default();

    assert_eq!(hotkeys.search, "");
    assert_eq!(hotkeys.journal, "cmd+j");
    assert_eq!(hotkeys.hub, "cmd+h");
    assert_eq!(hotkeys.links, defaults.links);
    assert_eq!(hotkeys.toggle_rail, defaults.toggle_rail);
    assert_eq!(hotkeys.quick_notes, defaults.quick_notes);
}

#[test]
fn a_stored_new_link_shortcut_is_read_and_a_missing_one_stays_unbound() {
    let stored = load(json!({ "hotkeys": { "newLink": "cmd+shift+l" } })).hotkeys;
    assert_eq!(stored.new_link, "cmd+shift+l");
    let missing = load(json!({ "hotkeys": { "search": "cmd+f" } })).hotkeys;
    assert_eq!(missing.new_link, "");
}

#[test]
fn none_leaves_every_shortcut_empty() {
    let value = serde_json::to_value(Hotkeys::none()).unwrap();
    let fields = value.as_object().unwrap();
    assert_eq!(fields.len(), 15);
    for (name, shortcut) in fields {
        assert_eq!(shortcut, "", "{name}");
    }
}
