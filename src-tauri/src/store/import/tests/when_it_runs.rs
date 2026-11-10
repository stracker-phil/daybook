use super::*;

#[test]
fn a_second_run_does_nothing() {
    let folders = folders(FIXTURE);
    fs::write(folders.prototype.join("mode.json"), r#"{"id":"work"}"#).unwrap();
    imported(run_import(&folders));
    let after_first = snapshot(&folders.daybook);

    assert_eq!(run_import(&folders), None);

    assert_eq!(snapshot(&folders.daybook), after_first);
}

#[test]
fn an_existing_daybook_settings_file_means_nothing_is_imported() {
    let folders = folders(FIXTURE);
    fs::write(folders.prototype.join("mode.json"), r#"{"id":"work"}"#).unwrap();
    fs::write(folders.daybook.join("settings.json"), "mine").unwrap();

    assert_eq!(run_import(&folders), None);

    let files: Vec<String> = snapshot(&folders.daybook).into_keys().collect();
    assert_eq!(files, ["settings.json"]);
    assert_eq!(
        fs::read_to_string(folders.daybook.join("settings.json")).unwrap(),
        "mine"
    );
}

#[test]
fn a_missing_prototype_folder_imports_nothing() {
    let daybook = temp_config_dir();
    let missing = daybook.path().join("no-prototype");

    assert_eq!(run(&missing, daybook.path()), None);

    assert!(snapshot(daybook.path()).is_empty());
}

#[test]
fn a_prototype_folder_without_settings_imports_nothing() {
    let prototype = temp_config_dir();
    let daybook = temp_config_dir();
    fs::write(prototype.path().join("mode.json"), r#"{"id":"work"}"#).unwrap();

    assert_eq!(run(prototype.path(), daybook.path()), None);

    assert!(snapshot(daybook.path()).is_empty());
}

#[test]
fn invalid_prototype_settings_fail_without_writing_settings_so_it_is_tried_again() {
    let folders = folders("{ not json");
    fs::write(folders.prototype.join("mode.json"), r#"{"id":"work"}"#).unwrap();

    assert!(matches!(run_import(&folders), Some(Import::Failed(_))));

    assert!(!folders.daybook.join("settings.json").exists());
    fs::write(folders.prototype.join("settings.json"), "{}").unwrap();
    imported(run_import(&folders));
    assert!(folders.daybook.join("settings.json").is_file());
}

#[test]
fn the_prototype_folder_is_unchanged_by_an_import() {
    let folders = folders(FIXTURE);
    fs::write(folders.prototype.join("mode.json"), r#"{"id":"work"}"#).unwrap();
    fs::write(
        folders.prototype.join("day-message.json"),
        r#"{"date":"Sat Oct 24 2026"}"#,
    )
    .unwrap();
    fs::write(folders.prototype.join("slack-token.bin"), [1u8, 2, 3]).unwrap();
    let before = snapshot(&folders.prototype);

    imported(run_import(&folders));

    assert_eq!(snapshot(&folders.prototype), before);
}
