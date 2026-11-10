use super::*;

#[test]
fn a_missing_tool_is_inserted_after_its_default_predecessor() {
    let all = default_tools();
    for removed in 0..all.len() {
        let stored: Vec<Value> = all
            .iter()
            .enumerate()
            .filter(|(index, _)| *index != removed)
            .map(|(_, tool)| json!({ "id": tool.id }))
            .collect();

        let settings = load(json!({ "tools": stored }));

        assert_eq!(
            tool_ids(&settings),
            default_tool_ids(),
            "without {:?}",
            all[removed].id
        );
    }
}

#[test]
fn every_tool_appears_once_and_unknown_ids_are_dropped() {
    use ToolId::*;
    let settings = load(json!({
        "tools": [{ "id": "music" }, { "id": "nope" }, { "id": "context" }, { "id": "music" }, 7]
    }));

    assert_eq!(
        tool_ids(&settings),
        [
            Music, Context, Status, Activity, Call, Separator1, Journal, Hub, Search, Jira,
            QuickNotes, Separator2, Links, Projects
        ]
    );
}

#[test]
fn the_hub_is_never_in_the_window_and_placements_are_kept() {
    let settings = load(json!({
        "tools": [
            { "id": "hub", "window": true },
            { "id": "search", "rail": false, "window": false }
        ]
    }));
    let find = |id| settings.tools.iter().find(|tool| tool.id == id).unwrap();

    assert_eq!(
        (find(ToolId::Hub).rail, find(ToolId::Hub).window),
        (true, false)
    );
    assert_eq!(
        (find(ToolId::Search).rail, find(ToolId::Search).window),
        (false, false)
    );
    assert_eq!(
        (find(ToolId::Jira).rail, find(ToolId::Jira).window),
        (true, true)
    );
}

#[test]
fn broken_tools_give_the_default_tools() {
    assert_eq!(load(json!({ "tools": "x" })).tools, default_tools());
}
