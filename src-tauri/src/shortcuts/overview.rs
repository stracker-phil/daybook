//! What Settings → Shortcuts lists: the global shortcuts of the commands that exist, and the fixed keys
//! of the app menu as Burrow's `MenuShortcut`.

use std::collections::BTreeMap;

use burrow_core::keys::normalize;
use burrow_tauri::hotkeys::REGISTERED;
use burrow_tauri::menu::MenuShortcut;
use serde::Serialize;
use tauri::{AppHandle, Manager};
use ts_rs::TS;

use super::{HOTKEY_ACTIONS, Refused};
use crate::bus::{self, CommandBus, Host};
use crate::menu::command_shortcuts::MENU_ITEMS;
use crate::store::settings::Hotkeys;

#[derive(Serialize, Clone, Debug, PartialEq, TS)]
#[ts(export, export_to = "src/api/types.gen.ts")]
#[serde(rename_all = "camelCase")]
pub struct GlobalShortcut {
    /// Its key in `Settings.hotkeys`.
    pub action: String,
    pub command: String,
    pub title: String,
    pub help: String,
    /// The shortcut a new install has, in Settings notation; `""` for none. Reset goes back to it.
    pub default_shortcut: String,
    /// Why its shortcut isn't registered: another app holds the key, or a global shortcut can't have it.
    pub refused: Option<String>,
}

#[derive(Serialize, Clone, Debug, PartialEq, TS)]
#[ts(export, export_to = "src/api/types.gen.ts")]
#[serde(rename_all = "camelCase")]
pub struct ShortcutOverview {
    /// Whether this build registers global shortcuts (ADR 0030).
    pub registered: bool,
    pub global: Vec<GlobalShortcut>,
    /// The app menu's keys, in the stored form (`Mod+K`); the owner can't change them.
    pub menu: Vec<MenuShortcut>,
}

/// The shortcuts of the commands `bus` knows; `refused` holds why a global one isn't registered, by action.
pub fn overview<H: Host>(
    bus: &CommandBus<H>,
    registered: bool,
    refused: &BTreeMap<String, String>,
) -> ShortcutOverview {
    let defaults = Hotkeys::default();
    ShortcutOverview {
        registered,
        global: HOTKEY_ACTIONS
            .iter()
            .filter_map(|hotkey| {
                let info = bus.info(hotkey.command)?;
                Some(GlobalShortcut {
                    action: hotkey.action.to_string(),
                    command: hotkey.command.to_string(),
                    title: info.title.to_string(),
                    help: info.help().to_string(),
                    default_shortcut: (hotkey.shortcut)(&defaults).clone(),
                    refused: refused.get(hotkey.action).cloned(),
                })
            })
            .collect(),
        menu: MENU_ITEMS
            .iter()
            .filter_map(|(menu, key)| {
                let shortcut = normalize(key.shortcut);
                Some(MenuShortcut {
                    menu: menu.to_string(),
                    label: bus.info(key.command)?.title.to_string(),
                    command: key.command.to_string(),
                    default_key: shortcut.clone(),
                    key: shortcut,
                })
            })
            .collect(),
    }
}

#[tauri::command]
pub fn shortcut_overview(app: AppHandle) -> ShortcutOverview {
    let commands = app.state::<bus::Commands>();
    overview(&commands, REGISTERED, &app.state::<Refused>().get())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::bus::Command;
    use crate::error::AppError;

    #[derive(Clone)]
    struct TestHost;

    impl Host for TestHost {
        fn has_vault(&self) -> bool {
            true
        }

        fn choose_vault(&self) {}

        fn report_failure(&self, _id: &str, _error: &AppError) {}
    }

    fn bus_with(commands: &[(&'static str, &'static str, &'static str)]) -> CommandBus<TestHost> {
        let mut bus = CommandBus::default();
        for &(id, title, help) in commands {
            bus.add(Command::new(id, title).help(help).run_now(|_| {}));
        }
        bus
    }

    #[test]
    fn global_shortcuts_list_the_existing_commands_in_the_pages_order() {
        let bus = bus_with(&[
            ("search:open", "Search vault", "Searches the vault."),
            ("palette:open", "Command palette", "Opens the palette."),
            ("app:settings", "Settings", "Opens Settings."),
        ]);

        let global = overview(&bus, true, &BTreeMap::new()).global;

        assert_eq!(
            global,
            [
                GlobalShortcut {
                    action: "palette".into(),
                    command: "palette:open".into(),
                    title: "Command palette".into(),
                    help: "Opens the palette.".into(),
                    default_shortcut: "".into(),
                    refused: None,
                },
                GlobalShortcut {
                    action: "search".into(),
                    command: "search:open".into(),
                    title: "Search vault".into(),
                    help: "Searches the vault.".into(),
                    default_shortcut: "ctrl+alt+cmd+f".into(),
                    refused: None,
                },
            ]
        );
    }

    #[test]
    fn a_refused_action_carries_its_reason_and_the_others_carry_none() {
        let bus = bus_with(&[
            ("search:open", "Search vault", ""),
            ("palette:open", "Command palette", ""),
        ]);
        let refused = BTreeMap::from([(
            "palette".to_string(),
            "Another app already uses this key.".to_string(),
        )]);

        let global = overview(&bus, true, &refused).global;

        let refused_of = |action: &str| {
            global
                .iter()
                .find(|shortcut| shortcut.action == action)
                .map(|shortcut| shortcut.refused.clone())
        };
        assert_eq!(
            refused_of("palette"),
            Some(Some("Another app already uses this key.".to_string()))
        );
        assert_eq!(refused_of("search"), Some(None));
    }

    #[test]
    fn global_shortcuts_report_their_default_or_an_empty_one() {
        let bus = bus_with(&[
            ("rail:toggle", "Toggle rail", ""),
            ("hub:toggle", "Hub", ""),
        ]);

        let global = overview(&bus, true, &BTreeMap::new()).global;

        let default_of = |action: &str| {
            global
                .iter()
                .find(|shortcut| shortcut.action == action)
                .map(|shortcut| shortcut.default_shortcut.clone())
        };
        assert_eq!(default_of("toggleRail"), Some("ctrl+alt+cmd+r".to_string()));
        assert_eq!(default_of("hub"), Some(String::new()));
    }

    #[test]
    fn menu_shortcuts_list_the_existing_commands_with_their_keys() {
        let bus = bus_with(&[
            ("window:close", "Close window", ""),
            ("app:settings", "Settings", ""),
            ("search:open", "Search vault", ""),
        ]);

        let menu = overview(&bus, true, &BTreeMap::new()).menu;

        let row = |menu: &str, command: &str, label: &str, key: &str| MenuShortcut {
            menu: menu.into(),
            label: label.into(),
            command: command.into(),
            default_key: Some(key.into()),
            key: Some(key.into()),
        };
        assert_eq!(
            menu,
            [
                row(crate::APP_NAME, "app:settings", "Settings", "Mod+,"),
                row(crate::APP_NAME, "window:close", "Close window", "Mod+Q"),
                row("File", "search:open", "Search vault", "Mod+F"),
                row("File", "window:close", "Close window", "Mod+W"),
            ]
        );
    }

    #[test]
    fn an_empty_bus_lists_nothing_and_registered_is_passed_through() {
        let bus = CommandBus::<TestHost>::default();
        for registered in [true, false] {
            assert_eq!(
                overview(&bus, registered, &BTreeMap::new()),
                ShortcutOverview {
                    registered,
                    global: Vec::new(),
                    menu: Vec::new(),
                },
                "{registered}"
            );
        }
    }
}
