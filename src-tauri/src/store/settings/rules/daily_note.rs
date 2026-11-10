use super::*;

fn order(raw: Value) -> Vec<DailySection> {
    load(json!({ "dailyNote": { "order": raw } }))
        .daily_note
        .order
}

#[test]
fn the_section_order_fills_in_missing_sections_after_the_one_they_follow_by_default() {
    use DailySection::*;
    for (stored, expected) in [
        (json!([]), vec![Journal, Focus, Plan, Notes]),
        (json!("nope"), vec![Journal, Focus, Plan, Notes]),
        (
            json!(["notes", "journal"]),
            vec![Notes, Journal, Focus, Plan],
        ),
        (json!(["notes"]), vec![Journal, Focus, Plan, Notes]),
        (
            json!(["plan", "notes", "focus", "journal"]),
            vec![Plan, Notes, Focus, Journal],
        ),
        (
            json!(["journal", "plan", "notes"]),
            vec![Journal, Focus, Plan, Notes],
        ),
    ] {
        assert_eq!(order(stored.clone()), expected, "{stored}");
    }
}

#[test]
fn duplicate_and_unknown_sections_including_a_stored_activity_are_dropped() {
    use DailySection::*;
    for (stored, expected) in [
        (
            json!(["journal", "journal", "activity", "notes", "focus"]),
            vec![Journal, Notes, Focus, Plan],
        ),
        (json!(["activity"]), vec![Journal, Focus, Plan, Notes]),
        (
            json!(["plan", 3, null, "plan"]),
            vec![Journal, Focus, Plan, Notes],
        ),
    ] {
        assert_eq!(order(stored.clone()), expected, "{stored}");
    }
}

#[test]
fn blank_texts_and_unknown_levels_fall_back_to_the_defaults() {
    let note = load(json!({
        "dailyNote": {
            "fallbackFolder": "  ",
            "fallbackFormat": "DD.MM.YYYY",
            "notes": null,
            "journal": { "level": "#####", "text": "" },
            "plan": { "level": "###", "text": " Plan " }
        }
    }))
    .daily_note;

    let defaults = DailyNote::default();
    assert_eq!(note.fallback_folder, defaults.fallback_folder);
    assert_eq!(note.fallback_format, "DD.MM.YYYY");
    assert_eq!(note.notes, defaults.notes);
    assert_eq!(note.journal, defaults.journal);
    assert_eq!(note.focus, defaults.focus);
    assert_eq!(
        note.plan,
        SectionPlacement {
            level: HeadingLevel::H3,
            text: "Plan".into()
        }
    );
}
