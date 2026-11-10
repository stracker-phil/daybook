use std::collections::{BTreeMap, BTreeSet};
use std::fs;
use std::path::Path;
use std::time::SystemTime;

use serde_json::{Value, json};

use super::*;
use crate::store::settings::{DailySection, Feature, LinkedProject, Settings};
use crate::test_support::temp_config_dir;

const FIXTURE: &str = include_str!("../fixtures/prototype-settings.json");

struct Folders {
    _prototype: tempfile::TempDir,
    _daybook: tempfile::TempDir,
    prototype: PathBuf,
    daybook: PathBuf,
}

/// A prototype folder with a `settings.json` and an empty Daybook folder.
fn folders(prototype_settings: &str) -> Folders {
    let prototype = temp_config_dir();
    let daybook = temp_config_dir();
    fs::write(prototype.path().join("settings.json"), prototype_settings).unwrap();
    Folders {
        prototype: prototype.path().to_path_buf(),
        daybook: daybook.path().to_path_buf(),
        _prototype: prototype,
        _daybook: daybook,
    }
}

fn run_import(folders: &Folders) -> Option<Import> {
    run(&folders.prototype, &folders.daybook)
}

fn imported(result: Option<Import>) -> ImportReport {
    match result {
        Some(Import::Imported(report)) => report,
        other => panic!("not imported: {other:?}"),
    }
}

fn json_of(path: &Path) -> Value {
    serde_json::from_str(&fs::read_to_string(path).unwrap()).unwrap()
}

/// Every file below `dir` with its bytes and modification time.
fn snapshot(dir: &Path) -> BTreeMap<String, (Vec<u8>, SystemTime)> {
    fn walk(root: &Path, dir: &Path, into: &mut BTreeMap<String, (Vec<u8>, SystemTime)>) {
        for entry in fs::read_dir(dir).unwrap() {
            let path = entry.unwrap().path();
            if path.is_dir() {
                walk(root, &path, into);
            } else {
                let name = path.strip_prefix(root).unwrap().display().to_string();
                let modified = fs::metadata(&path).unwrap().modified().unwrap();
                into.insert(name, (fs::read(&path).unwrap(), modified));
            }
        }
    }
    let mut files = BTreeMap::new();
    walk(dir, dir, &mut files);
    files
}

fn all_keys(value: &Value, into: &mut BTreeSet<String>) {
    match value {
        Value::Object(map) => {
            for (key, inner) in map {
                into.insert(key.clone());
                all_keys(inner, into);
            }
        }
        Value::Array(items) => items.iter().for_each(|item| all_keys(item, into)),
        _ => {}
    }
}

fn import_state(name: &str, prototype_state: &Value) -> Value {
    let folders = folders("{}");
    fs::write(folders.prototype.join(name), prototype_state.to_string()).unwrap();
    imported(run_import(&folders));
    let target = if name == "mode.json" {
        "context.json"
    } else {
        name
    };
    json_of(&folders.daybook.join(target))
}

fn strings(items: &[&str]) -> Vec<String> {
    items.iter().map(|item| item.to_string()).collect()
}

mod settings_fixture;
mod slack_token;
mod state_files;
mod when_it_runs;
