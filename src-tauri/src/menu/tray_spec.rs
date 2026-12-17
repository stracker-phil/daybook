//! The menu-bar menu's entries as Burrow's flat `MenuSpec`, which `MenuBar::tray` shows and updates in place.

use burrow_tauri::menu::{Entry, Item, MenuSpec, Submenu};

use super::entry::MenuEntry;

pub fn tray_spec(entries: &[MenuEntry]) -> MenuSpec {
    MenuSpec::flat(specs(entries, "tray"))
}

/// A submenu's id is its position, so a submenu whose label changes (a count, the current context) is
/// refilled in place.
fn specs(entries: &[MenuEntry], parent: &str) -> Vec<Entry> {
    entries
        .iter()
        .enumerate()
        .map(|(index, entry)| spec(entry, &format!("{parent}.{index}")))
        .collect()
}

fn spec(entry: &MenuEntry, id: &str) -> Entry {
    match entry {
        MenuEntry::Command {
            label,
            command,
            shortcut,
            enabled,
        } => {
            // Shown only: the global shortcut, not the menu, runs it.
            let item = Item::new(label, command).enabled(*enabled);
            match shortcut {
                Some(shortcut) => item.key(shortcut),
                None => item,
            }
            .into()
        }
        MenuEntry::Radio {
            label,
            command,
            checked,
        }
        | MenuEntry::Checkbox {
            label,
            command,
            checked,
        } => Item::new(label, command).checked(*checked).into(),
        MenuEntry::Info(label) => Entry::placeholder(label),
        MenuEntry::Submenu { label, items } => {
            Entry::Submenu(Submenu::new(id, label, specs(items, id)))
        }
        MenuEntry::Separator => Entry::Separator,
    }
}

#[cfg(test)]
mod tests {
    use burrow_core::bus::CommandStatus;
    use burrow_tauri::menu::{KeyOverrides, Plan, PlannedEntry, PlannedItem, plan};

    use super::super::entry::{command, plain, submenu};
    use super::*;

    struct Status {
        checked: bool,
    }

    impl CommandStatus for Status {
        fn knows(&self, _id: &str) -> bool {
            true
        }
        fn is_enabled(&self, _id: &str) -> bool {
            true
        }
        fn is_checked(&self, _id: &str) -> bool {
            self.checked
        }
    }

    fn planned(entries: &[MenuEntry], status_checked: bool) -> Plan {
        plan(
            &[tray_spec(entries)],
            &Status {
                checked: status_checked,
            },
            &KeyOverrides::new(),
        )
    }

    fn only_item(entry: MenuEntry, status_checked: bool) -> PlannedItem {
        let plan = planned(&[entry], status_checked);
        match plan.menus[0].entries.as_slice() {
            [PlannedEntry::Item(item)] => item.clone(),
            other => panic!("expected one item, got {other:?}"),
        }
    }

    #[test]
    fn a_command_keeps_its_label_and_command() {
        let item = only_item(plain("Start Focus", "demo:focus"), false);

        assert_eq!(item.label, "Start Focus");
        assert_eq!(item.command, "demo:focus");
        assert!(item.enabled);
        assert!(!item.check);
    }

    #[test]
    fn a_disabled_command_is_greyed_although_the_status_says_enabled() {
        let entry = MenuEntry::Command {
            label: "Start Focus".into(),
            command: "demo:focus".into(),
            shortcut: None,
            enabled: false,
        };

        assert!(!only_item(entry, false).enabled);
    }

    #[test]
    fn a_global_shortcut_is_shown_as_the_items_key() {
        let with = only_item(command("Start Focus", "demo:focus", "Mod+Alt+F2"), false);
        let without = only_item(plain("Start Focus", "demo:focus"), false);

        assert_eq!(with.key.as_deref(), Some("Mod+Alt+F2"));
        assert_eq!(without.key, None);
    }

    #[test]
    fn radios_and_checkboxes_are_check_items_with_the_models_checkmark() {
        for checked in [true, false] {
            let radio = MenuEntry::Radio {
                label: "Deep".into(),
                command: "demo:mode".into(),
                checked,
            };
            let checkbox = MenuEntry::Checkbox {
                label: "Quiet".into(),
                command: "demo:quiet".into(),
                checked,
            };

            for entry in [radio, checkbox] {
                for status_checked in [true, false] {
                    let item = only_item(entry.clone(), status_checked);
                    assert!(item.check, "{entry:?}");
                    assert_eq!(item.checked, checked, "{entry:?} status {status_checked}");
                }
            }
        }
    }

    #[test]
    fn an_info_line_is_a_greyed_placeholder_with_its_text() {
        let plan = planned(&[MenuEntry::Info("Nothing planned".into())], true);

        assert_eq!(
            plan.menus[0].entries,
            vec![PlannedEntry::Placeholder("Nothing planned".into())]
        );
    }

    #[test]
    fn a_submenu_keeps_its_label_and_nested_items() {
        let plan = planned(
            &[submenu(
                "Routines",
                vec![
                    plain("Morning", "demo:morning"),
                    MenuEntry::Separator,
                    plain("Evening", "demo:evening"),
                ],
            )],
            false,
        );

        let [PlannedEntry::Submenu(menu)] = plan.menus[0].entries.as_slice() else {
            panic!("expected one submenu, got {:?}", plan.menus[0].entries);
        };
        assert_eq!(menu.title, "Routines");
        let nested: Vec<_> = menu
            .entries
            .iter()
            .map(|entry| match entry {
                PlannedEntry::Item(item) => item.label.as_str(),
                PlannedEntry::Separator => "-",
                other => panic!("unexpected {other:?}"),
            })
            .collect();
        assert_eq!(nested, ["Morning", "-", "Evening"]);
    }

    #[test]
    fn a_submenu_keeps_its_id_when_only_its_label_changes() {
        let id_of = |label: &str| {
            let plan = planned(
                &[
                    plain("Open", "demo:open"),
                    submenu(label, vec![plain("Morning", "demo:morning")]),
                ],
                false,
            );
            match &plan.menus[0].entries[1] {
                PlannedEntry::Submenu(menu) => menu.id.clone(),
                other => panic!("expected a submenu, got {other:?}"),
            }
        };

        assert_eq!(id_of("Routines (2)"), id_of("Routines (3)"));
    }

    #[test]
    fn separators_stay_between_items() {
        let plan = planned(
            &[
                plain("Open", "demo:open"),
                MenuEntry::Separator,
                plain("Quit", "demo:quit"),
            ],
            false,
        );

        let kinds: Vec<_> = plan.menus[0]
            .entries
            .iter()
            .map(|entry| matches!(entry, PlannedEntry::Separator))
            .collect();
        assert_eq!(kinds, [false, true, false]);
    }
}
