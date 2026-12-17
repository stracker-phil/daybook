//! The app menu (Daybook, File, Edit, Window, Help) as Burrow's `MenuSpec` table, shown and updated in
//! place through Burrow's `MenuBar` (`refresh`), and clicks on any menu item: every item's id is the
//! command it runs. The menu-bar menu (the tray) is built in `model` and shown through `tray_spec` on its own
//! `MenuBar::tray`.

mod activity;
mod choices;
pub mod command_shortcuts;
mod entry;
pub mod model;
mod prune;
mod title;
pub mod tray_spec;

use burrow_tauri::menu::{
    Entry, Item, KeyOverrides, MenuBar, MenuSpec, Native, PlanOptions, plan_with,
};
use tauri::{AppHandle, Manager};

use self::command_shortcuts::{
    CLOSE, CLOSE_WITH_Q, DAYBOOK, JOURNAL, MenuKey, PALETTE, SEARCH, SETTINGS,
};
use crate::usage::Via;
use crate::{bus, shortcuts, tray};

fn keyed(label: &str, key: &MenuKey) -> Entry {
    Item::new(label, key.command).key(key.shortcut).into()
}

fn plain(label: &str, command: &str) -> Entry {
    Item::new(label, command).into()
}

fn help_items() -> Vec<Entry> {
    let mut items = vec![
        plain("Show Data Folder", "app:data"),
        plain("Open Log Folder", "app:logs"),
        plain("README", "app:readme"),
    ];
    if cfg!(debug_assertions) {
        items.push(plain("Sample Overlay", "sample:open"));
        items.push(plain("Sample Overlay (Sticky)", "sample:sticky"));
    }
    items
}

/// The app menu's groups; the plan leaves out items of commands no feature registered.
pub fn menus() -> Vec<MenuSpec> {
    vec![
        MenuSpec::grouped(
            crate::APP_NAME,
            [
                vec![Native::About.into()],
                vec![keyed("Settings…", &SETTINGS)],
                vec![Native::Services.into()],
                vec![
                    Native::Hide.into(),
                    Native::HideOthers.into(),
                    Native::ShowAll.into(),
                ],
                vec![keyed("Close Window", &CLOSE_WITH_Q)],
            ],
        ),
        MenuSpec::grouped(
            "File",
            [
                vec![
                    keyed("Command Palette…", &PALETTE),
                    keyed("Search Vault…", &SEARCH),
                    keyed("Journal…", &JOURNAL),
                    keyed("Daybook", &DAYBOOK),
                ],
                vec![keyed("Close Window", &CLOSE)],
            ],
        ),
        MenuSpec::grouped(
            "Edit",
            [
                vec![Native::Undo.into(), Native::Redo.into()],
                vec![
                    Native::Cut.into(),
                    Native::Copy.into(),
                    Native::Paste.into(),
                    Native::SelectAll.into(),
                ],
            ],
        ),
        MenuSpec::grouped(
            "Window",
            [
                vec![Native::Minimize.into(), Native::Maximize.into()],
                vec![Native::BringAllToFront.into()],
            ],
        ),
        MenuSpec::new("Help", help_items()),
    ]
}

/// Brings the app menu up to the bus's enabled states, in place unless its items or keys changed. While
/// Settings records a shortcut (`shortcuts::paused`) its keys rest and macOS's own items are left out.
/// Any thread: `MenuBar` makes the native calls on the main thread.
pub fn refresh(app: &AppHandle) {
    let bar = app.state::<MenuBar>();
    let turn = bar.begin();
    let registry = app.state::<bus::Commands>();
    let commands = registry.available(app);
    let options = PlanOptions {
        keys_paused: shortcuts::paused(app),
    };
    // The app menu's keys are fixed (`command_shortcuts`); the owner binds only global shortcuts.
    let plan = plan_with(&menus(), &commands, &KeyOverrides::new(), options);
    bar.show(app, turn, plan);
}

/// A click on any menu item, the app menu's or the menu-bar menu's.
pub fn clicked(app: &AppHandle, id: &str) {
    if !app.state::<bus::Commands>().knows(id) {
        return;
    }
    let via = if tray::shows(app, id) {
        Via::Tray
    } else {
        Via::Menu
    };
    bus::spawn(app, id, via);
    tray::clicked(app, id);
    tray::refresh(app);
}

#[cfg(test)]
mod tests {
    use std::collections::BTreeSet;

    use burrow_core::bus::CommandStatus;
    use burrow_tauri::menu::{Plan, PlannedEntry, PlannedItem};

    use super::*;
    use crate::APP_NAME;

    struct Status {
        known: BTreeSet<String>,
        disabled: BTreeSet<&'static str>,
    }

    impl Status {
        fn all() -> Self {
            let known = menus()
                .iter()
                .flat_map(|menu| &menu.entries)
                .filter_map(|entry| match entry {
                    Entry::Item(item) => Some(item.command.clone()),
                    _ => None,
                })
                .collect();
            Self {
                known,
                disabled: BTreeSet::new(),
            }
        }

        fn without(mut self, commands: &[&str]) -> Self {
            for command in commands {
                self.known.remove(*command);
            }
            self
        }

        fn disabling(mut self, command: &'static str) -> Self {
            self.disabled.insert(command);
            self
        }
    }

    impl CommandStatus for Status {
        fn knows(&self, id: &str) -> bool {
            self.known.contains(id)
        }

        fn is_enabled(&self, id: &str) -> bool {
            self.known.contains(id) && !self.disabled.contains(id)
        }

        fn is_checked(&self, _id: &str) -> bool {
            false
        }
    }

    fn planned(status: &Status, keys_paused: bool) -> Plan {
        plan_with(
            &menus(),
            status,
            &KeyOverrides::new(),
            PlanOptions { keys_paused },
        )
    }

    fn entries_of<'a>(plan: &'a Plan, title: &str) -> &'a [PlannedEntry] {
        &plan
            .menus
            .iter()
            .find(|menu| menu.title == title)
            .unwrap_or_else(|| panic!("no menu {title}"))
            .entries
    }

    fn outline(entries: &[PlannedEntry]) -> Vec<&str> {
        entries
            .iter()
            .map(|entry| match entry {
                PlannedEntry::Item(item) => item.command.as_str(),
                PlannedEntry::Separator => "-",
                _ => "native",
            })
            .collect()
    }

    fn item<'a>(plan: &'a Plan, command: &str) -> &'a PlannedItem {
        plan.item(command)
            .unwrap_or_else(|| panic!("no item {command}"))
    }

    #[test]
    fn the_menu_bar_lists_its_five_menus_in_order() {
        let plan = planned(&Status::all(), false);
        let titles: Vec<&str> = plan.menus.iter().map(|menu| menu.title.as_str()).collect();
        assert_eq!(titles, [APP_NAME, "File", "Edit", "Window", "Help"]);
    }

    #[test]
    fn the_keyed_items_carry_their_accelerators() {
        let plan = planned(&Status::all(), false);
        let keyed: Vec<(&str, &str, &str)> = plan
            .items()
            .filter_map(|(menu, item)| {
                Some((menu, item.command.as_str(), item.accelerator.as_deref()?))
            })
            .collect();
        assert_eq!(
            keyed,
            [
                (APP_NAME, "app:settings", "CmdOrCtrl+Comma"),
                (APP_NAME, "window:close", "CmdOrCtrl+Q"),
                ("File", "palette:open", "CmdOrCtrl+K"),
                ("File", "search:open", "CmdOrCtrl+F"),
                ("File", "journal:open", "CmdOrCtrl+J"),
                ("File", "hub:open", "CmdOrCtrl+0"),
                ("File", "window:close", "CmdOrCtrl+W"),
            ]
        );
    }

    #[test]
    fn an_unknown_command_leaves_only_its_item_out() {
        let plan = planned(&Status::all().without(&["search:open"]), false);
        assert_eq!(
            outline(entries_of(&plan, "File")),
            [
                "palette:open",
                "journal:open",
                "hub:open",
                "-",
                "window:close"
            ]
        );
    }

    #[test]
    fn a_group_without_known_commands_leaves_no_separator_behind() {
        let plan = planned(
            &Status::all().without(&["palette:open", "search:open", "journal:open", "hub:open"]),
            false,
        );
        assert_eq!(outline(entries_of(&plan, "File")), ["window:close"]);
    }

    #[test]
    fn a_disabled_command_keeps_its_item_greyed() {
        let plan = planned(&Status::all().disabling("journal:open"), false);
        assert!(!item(&plan, "journal:open").enabled);
        assert!(item(&plan, "palette:open").enabled);
    }

    #[test]
    fn paused_keys_leave_no_accelerator_and_no_native_entries() {
        let plan = planned(&Status::all(), true);
        assert!(plan.items().all(|(_, item)| item.accelerator.is_none()));
        for menu in &plan.menus {
            assert!(
                menu.entries
                    .iter()
                    .all(|entry| !matches!(entry, PlannedEntry::Native(..))),
                "{}",
                menu.title
            );
        }
        let titles: Vec<&str> = plan.menus.iter().map(|menu| menu.title.as_str()).collect();
        assert_eq!(titles, [APP_NAME, "File", "Edit", "Window", "Help"]);
    }

    #[test]
    fn the_keyed_items_are_the_ones_the_shortcut_table_lists() {
        let plan = planned(&Status::all(), false);
        let keyed: Vec<(&str, &str)> = plan
            .items()
            .filter(|(_, item)| item.key.is_some())
            .map(|(menu, item)| (menu, item.command.as_str()))
            .collect();
        let table: Vec<(&str, &str)> = command_shortcuts::MENU_ITEMS
            .iter()
            .map(|(menu, key)| (*menu, key.command))
            .collect();
        assert_eq!(keyed, table);
    }
}
