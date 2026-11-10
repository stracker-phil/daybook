use super::*;

#[test]
fn missing_or_broken_values_fall_back_to_the_defaults() {
    assert_eq!(load(json!({})).rail, Rail::default());
    assert_eq!(
        rail(json!({ "shape": "hexagon", "triggerWidth": "wide" })),
        Rail::default()
    );
}

#[test]
fn an_older_file_keeps_its_edge_and_look() {
    let slim = rail(json!({ "enabled": false, "side": "left", "shape": "slim" }));

    assert!(!slim.enabled);
    assert_eq!(slim.edges, RailEdges::Left);
    assert_eq!(slim.shape, RailShape::Pill);
    assert_eq!(slim.size, RailSize::Compact);
    assert!(!slim.captions);
    assert_eq!(
        rail(json!({ "shape": "borderless" })).shape,
        RailShape::Floating
    );
}

#[test]
fn a_call_has_its_own_edge_and_place_right_and_centered_unless_set() {
    assert_eq!(Rail::default().call_edge, RailCallEdge::Right);
    assert_eq!(Rail::default().call_position, RailCallPosition::Center);

    let set = rail(json!({
        "edges": "both",
        "position": "pointer",
        "callEdge": "left",
        "callPosition": "top"
    }));
    assert_eq!(set.edges, RailEdges::Both);
    assert_eq!(set.position, RailPosition::Pointer);
    assert_eq!(set.call_edge, RailCallEdge::Left);
    assert_eq!(set.call_position, RailCallPosition::Top);

    let odd = rail(json!({ "callEdge": "both", "callPosition": "pointer" }));
    assert_eq!(odd.call_edge, RailCallEdge::Right);
    assert_eq!(odd.call_position, RailCallPosition::Center);
}

#[test]
fn numbers_stay_in_range() {
    let numbers = rail(json!({
        "triggerWidth": 500,
        "showDelay": -10,
        "hideDelay": 20,
        "tooltipDelay": 12.6
    }));

    assert_eq!(
        (
            numbers.trigger_width,
            numbers.show_delay,
            numbers.hide_delay,
            numbers.tooltip_delay
        ),
        (40, 0, 100, 13)
    );
}
