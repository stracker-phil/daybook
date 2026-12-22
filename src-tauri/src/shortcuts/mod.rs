//! Global shortcuts (Settings → Shortcuts): system-wide keys that run commands, and the pause while
//! Settings records a new one.

pub mod overview;

use std::collections::{BTreeMap, BTreeSet};
use std::sync::Mutex;

use burrow_core::keys::Chord;
use burrow_tauri::hotkeys::{self, Hotkey, HotkeyError, REGISTERED, hotkey_accelerator};
use burrow_tauri::menu::MenuBar;
use tauri::{AppHandle, Manager};

use crate::lock::MutexExt;
use crate::state::AppState;
use crate::store::settings::Hotkeys;
use crate::{bus, menu};

/// A shortcut in Settings notation (`shift+cmd+k`) as the accelerator menus and global shortcuts parse;
/// `None` for an empty shortcut, one without a single key, or a key they cannot name.
pub fn accelerator(shortcut: &str) -> Option<String> {
    Chord::parse(shortcut)?.accelerator()
}

/// Why a global shortcut isn't registered, by its action (`palette`): another app holds the key, or it isn't
/// one a global shortcut can have.
#[derive(Default)]
pub struct Refused(Mutex<BTreeMap<String, String>>);

impl Refused {
    pub fn get(&self) -> BTreeMap<String, String> {
        self.0.lock_unpoisoned().clone()
    }

    fn set(&self, refused: BTreeMap<String, String>) {
        *self.0.lock_unpoisoned() = refused;
    }
}

pub struct HotkeyAction {
    /// Its key in `Settings.hotkeys`, as stored.
    pub action: &'static str,
    pub command: &'static str,
    pub shortcut: fn(&Hotkeys) -> &String,
}

const fn action(
    action: &'static str,
    command: &'static str,
    shortcut: fn(&Hotkeys) -> &String,
) -> HotkeyAction {
    HotkeyAction {
        action,
        command,
        shortcut,
    }
}

/// Every global shortcut and the command it runs, in the Shortcuts page's order.
pub const HOTKEY_ACTIONS: [HotkeyAction; 15] = [
    action("palette", "palette:open", |h| &h.palette),
    action("switchActivity", "activity:switch", |h| &h.switch_activity),
    action("hub", "hub:toggle", |h| &h.hub),
    action("switchContext", "context:switch", |h| &h.switch_context),
    action("toggleStatus", "status:toggle", |h| &h.toggle_status),
    action("focus", "focus:open", |h| &h.focus),
    action("jiraOpen", "jira:open", |h| &h.jira_open),
    action("journal", "journal:open", |h| &h.journal),
    action("search", "search:open", |h| &h.search),
    action("quickNotes", "notes:quick", |h| &h.quick_notes),
    action("links", "links:open", |h| &h.links),
    action("newLink", "links:new", |h| &h.new_link),
    action("projects", "projects:open", |h| &h.projects),
    action("music", "music:open", |h| &h.music),
    action("toggleRail", "rail:toggle", |h| &h.toggle_rail),
];

pub fn hotkey_commands(hotkeys: &Hotkeys) -> [(&str, &'static str); 15] {
    HOTKEY_ACTIONS.map(|hotkey| ((hotkey.shortcut)(hotkeys).as_str(), hotkey.command))
}

/// What the menus show next to their items: the shortcuts that work.
pub fn shown(app: &AppHandle) -> Hotkeys {
    if REGISTERED {
        app.state::<AppState>().settings.get().hotkeys
    } else {
        Hotkeys::none()
    }
}

/// Registers the Settings shortcuts whose commands exist, replacing the ones before, and records why any
/// of them is refused.
pub fn apply(app: &AppHandle) {
    let mut refused = BTreeMap::new();
    let mut actions = BTreeMap::new();
    let wanted = if app.state::<MenuBar>().keys_paused() {
        Vec::new()
    } else {
        wanted_hotkeys(app, &mut actions, &mut refused)
    };
    if let Err(errors) = hotkeys::replace(app, wanted) {
        for error in errors {
            if let Some(action) = actions.get(error.binding()) {
                refused.insert(action.to_string(), error.to_string());
            }
        }
    }
    if !refused.is_empty() {
        log::warn!("{} global shortcuts aren't registered", refused.len());
    }
    app.state::<Refused>().set(refused);
}

/// The hotkeys to register, each binding's action in `actions`. A key that can't be a global shortcut is
/// refused on its own, since Burrow would refuse the whole list for it.
fn wanted_hotkeys(
    app: &AppHandle,
    actions: &mut BTreeMap<String, &'static str>,
    refused: &mut BTreeMap<String, String>,
) -> Vec<Hotkey<tauri::Wry>> {
    let settings = app.state::<AppState>().settings.get();
    let commands = app.state::<bus::Commands>();
    let mut accelerators = BTreeSet::new();
    let mut wanted = Vec::new();
    for hotkey in &HOTKEY_ACTIONS {
        let binding = (hotkey.shortcut)(&settings.hotkeys);
        if binding.is_empty() || !commands.knows(hotkey.command) {
            continue;
        }
        let checked = hotkey_accelerator(binding).and_then(|accelerator| {
            accelerators
                .insert(accelerator)
                .then_some(())
                .ok_or_else(|| HotkeyError::Duplicate(binding.clone()))
        });
        if let Err(e) = checked {
            refused.insert(hotkey.action.to_string(), e.to_string());
            continue;
        }
        let command = hotkey.command;
        actions.insert(binding.clone(), hotkey.action);
        wanted.push(Hotkey::new(binding.clone(), move |app: &AppHandle| {
            bus::spawn(app, command, crate::usage::Via::Key);
        }));
    }
    wanted
}

/// Settings records a shortcut: global shortcuts and the menu's key equivalents step aside meanwhile.
#[tauri::command]
pub fn shortcuts_pause(app: AppHandle, paused: bool) {
    if app.state::<MenuBar>().pause_keys(paused) {
        keys_changed(&app);
    }
}

/// Registers the global shortcuts again and plans the app menu after its keys rested or woke.
pub fn keys_changed(app: &AppHandle) {
    apply(app);
    menu::refresh(app);
}

#[cfg(test)]
mod tests {
    use super::*;

    fn distinct_hotkeys() -> Hotkeys {
        Hotkeys {
            switch_activity: "1".into(),
            toggle_status: "2".into(),
            jira_open: "3".into(),
            journal: "4".into(),
            search: "5".into(),
            toggle_rail: "6".into(),
            hub: "7".into(),
            links: "8".into(),
            quick_notes: "9".into(),
            switch_context: "10".into(),
            focus: "11".into(),
            music: "12".into(),
            palette: "13".into(),
            projects: "14".into(),
            new_link: "15".into(),
        }
    }

    #[test]
    fn each_hotkey_action_reads_the_field_it_is_named_after() {
        let hotkeys = distinct_hotkeys();
        let json = serde_json::to_value(&hotkeys).unwrap();
        for entry in &HOTKEY_ACTIONS {
            assert_eq!(
                json[entry.action].as_str(),
                Some((entry.shortcut)(&hotkeys).as_str()),
                "{}",
                entry.action
            );
        }
    }

    #[test]
    fn hotkey_actions_and_commands_are_unique_and_cover_every_field() {
        let json = serde_json::to_value(distinct_hotkeys()).unwrap();
        let mut actions: Vec<&str> = HOTKEY_ACTIONS.iter().map(|entry| entry.action).collect();
        let mut commands: Vec<&str> = HOTKEY_ACTIONS.iter().map(|entry| entry.command).collect();
        let mut fields: Vec<&str> = json
            .as_object()
            .unwrap()
            .keys()
            .map(String::as_str)
            .collect();
        actions.sort_unstable();
        commands.sort_unstable();
        fields.sort_unstable();
        let (action_count, command_count) = (actions.len(), commands.len());
        actions.dedup();
        commands.dedup();
        assert_eq!(actions.len(), action_count);
        assert_eq!(commands.len(), command_count);
        assert_eq!(actions, fields);
    }

    #[test]
    fn each_hotkey_runs_its_command() {
        let hotkeys = distinct_hotkeys();
        let mut pairs = hotkey_commands(&hotkeys).to_vec();
        pairs.sort_by_key(|(key, _)| key.parse::<u32>().unwrap());
        assert_eq!(
            pairs,
            [
                ("1", "activity:switch"),
                ("2", "status:toggle"),
                ("3", "jira:open"),
                ("4", "journal:open"),
                ("5", "search:open"),
                ("6", "rail:toggle"),
                ("7", "hub:toggle"),
                ("8", "links:open"),
                ("9", "notes:quick"),
                ("10", "context:switch"),
                ("11", "focus:open"),
                ("12", "music:open"),
                ("13", "palette:open"),
                ("14", "projects:open"),
                ("15", "links:new"),
            ]
        );
    }

    #[test]
    fn every_menu_key_converts() {
        for (_, key) in crate::menu::command_shortcuts::MENU_ITEMS {
            assert!(accelerator(key.shortcut).is_some(), "{}", key.shortcut);
        }
    }

    #[test]
    fn the_new_link_action_sits_between_links_and_projects() {
        let actions: Vec<&str> = HOTKEY_ACTIONS.iter().map(|entry| entry.action).collect();
        let at = actions.iter().position(|a| *a == "newLink").unwrap();
        assert_eq!(&actions[at - 1..=at + 1], ["links", "newLink", "projects"]);
    }

    #[test]
    fn the_new_link_hotkey_is_unbound_by_default() {
        assert_eq!(Hotkeys::default().new_link, "");
        assert_eq!(Hotkeys::none().new_link, "");
    }
}
