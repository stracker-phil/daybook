//! Turns a shown menu into the next one item by item; a rebuild only when its items or keys differ, since
//! every new menu makes macOS redraw it. Pure.

use super::entry::MenuEntry;

#[derive(Clone, Debug, PartialEq)]
pub enum ItemChange {
    Text(String),
    Enabled(bool),
    Checked(bool),
}

/// An item by position: its index in the menu, then in each submenu down to it.
pub type ItemPath = Vec<usize>;

pub type Changes = Vec<(ItemPath, ItemChange)>;

/// `None` when `next` has other items or keys than `shown`, so the menu has to be rebuilt; the walk stops at
/// the first such difference.
pub fn changes(shown: &[MenuEntry], next: &[MenuEntry]) -> Option<Changes> {
    let mut found = Vec::new();
    diff_items(shown, next, &mut Vec::new(), &mut found).then_some(found)
}

/// Every check item's state, to undo the tick macOS sets by itself on a click.
pub fn checks(entries: &[MenuEntry]) -> Changes {
    let mut found = Vec::new();
    collect_checks(entries, &mut Vec::new(), &mut found);
    found
}

fn diff_items(
    shown: &[MenuEntry],
    next: &[MenuEntry],
    path: &mut ItemPath,
    found: &mut Changes,
) -> bool {
    if shown.len() != next.len() {
        return false;
    }
    shown
        .iter()
        .zip(next)
        .enumerate()
        .all(|(index, (old, new))| {
            path.push(index);
            let same = diff_item(old, new, path, found);
            path.pop();
            same
        })
}

fn diff_item(old: &MenuEntry, new: &MenuEntry, path: &mut ItemPath, found: &mut Changes) -> bool {
    use MenuEntry::*;
    let mut set = |change| found.push((path.clone(), change));
    match (old, new) {
        (Separator, Separator) => true,
        (Info(a), Info(b)) => {
            if a != b {
                set(ItemChange::Text(b.clone()));
            }
            true
        }
        (
            Command {
                label: la,
                command: ca,
                shortcut: sa,
                enabled: ea,
            },
            Command {
                label: lb,
                command: cb,
                shortcut: sb,
                enabled: eb,
            },
        ) => {
            if ca != cb || sa != sb {
                return false;
            }
            if la != lb {
                set(ItemChange::Text(lb.clone()));
            }
            if ea != eb {
                set(ItemChange::Enabled(*eb));
            }
            true
        }
        (
            Radio {
                label: la,
                command: ca,
                checked: xa,
            },
            Radio {
                label: lb,
                command: cb,
                checked: xb,
            },
        )
        | (
            Checkbox {
                label: la,
                command: ca,
                checked: xa,
            },
            Checkbox {
                label: lb,
                command: cb,
                checked: xb,
            },
        ) => {
            if ca != cb {
                return false;
            }
            if la != lb {
                set(ItemChange::Text(lb.clone()));
            }
            if xa != xb {
                set(ItemChange::Checked(*xb));
            }
            true
        }
        (
            Submenu {
                label: la,
                items: ia,
            },
            Submenu {
                label: lb,
                items: ib,
            },
        ) => {
            if la != lb {
                set(ItemChange::Text(lb.clone()));
            }
            diff_items(ia, ib, path, found)
        }
        _ => false,
    }
}

fn collect_checks(entries: &[MenuEntry], path: &mut ItemPath, found: &mut Changes) {
    for (index, entry) in entries.iter().enumerate() {
        path.push(index);
        match entry {
            MenuEntry::Radio { checked, .. } | MenuEntry::Checkbox { checked, .. } => {
                found.push((path.clone(), ItemChange::Checked(*checked)));
            }
            MenuEntry::Submenu { items, .. } => collect_checks(items, path, found),
            _ => {}
        }
        path.pop();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::menu::entry::{plain, submenu};

    fn command(label: &str, id: &str, shortcut: Option<&str>, enabled: bool) -> MenuEntry {
        MenuEntry::Command {
            label: label.into(),
            command: id.into(),
            shortcut: shortcut.map(String::from),
            enabled,
        }
    }

    fn radio(label: &str, id: &str, checked: bool) -> MenuEntry {
        MenuEntry::Radio {
            label: label.into(),
            command: id.into(),
            checked,
        }
    }

    fn checkbox(label: &str, id: &str, checked: bool) -> MenuEntry {
        MenuEntry::Checkbox {
            label: label.into(),
            command: id.into(),
            checked,
        }
    }

    fn info(text: &str) -> MenuEntry {
        MenuEntry::Info(text.into())
    }

    fn menu() -> Vec<MenuEntry> {
        vec![
            info("Working"),
            MenuEntry::Separator,
            submenu(
                "Status",
                vec![
                    radio("Focus", "status:focus", true),
                    plain("Reset", "status:reset"),
                ],
            ),
            checkbox("Mute", "mute:toggle", false),
            command("Open", "hub:open", Some("cmd+o"), true),
        ]
    }

    #[test]
    fn identical_menus_have_no_changes() {
        assert_eq!(changes(&menu(), &menu()), Some(vec![]));
    }

    #[test]
    fn a_changed_label_is_a_text_change() {
        let mut next = menu();
        next[4] = command("Open Hub", "hub:open", Some("cmd+o"), true);
        assert_eq!(
            changes(&menu(), &next),
            Some(vec![(vec![4], ItemChange::Text("Open Hub".into()))])
        );
    }

    #[test]
    fn a_changed_enabled_flag_is_an_enabled_change() {
        let mut next = menu();
        next[4] = command("Open", "hub:open", Some("cmd+o"), false);
        assert_eq!(
            changes(&menu(), &next),
            Some(vec![(vec![4], ItemChange::Enabled(false))])
        );
    }

    #[test]
    fn a_changed_checked_flag_is_a_checked_change() {
        let mut next = menu();
        next[3] = checkbox("Mute", "mute:toggle", true);
        assert_eq!(
            changes(&menu(), &next),
            Some(vec![(vec![3], ItemChange::Checked(true))])
        );
    }

    #[test]
    fn a_changed_info_text_is_a_text_change() {
        let mut next = menu();
        next[0] = info("On a break");
        assert_eq!(
            changes(&menu(), &next),
            Some(vec![(vec![0], ItemChange::Text("On a break".into()))])
        );
    }

    #[test]
    fn a_changed_submenu_label_is_a_text_change() {
        let mut next = menu();
        next[2] = submenu(
            "Mode",
            vec![
                radio("Focus", "status:focus", true),
                plain("Reset", "status:reset"),
            ],
        );
        assert_eq!(
            changes(&menu(), &next),
            Some(vec![(vec![2], ItemChange::Text("Mode".into()))])
        );
    }

    #[test]
    fn changes_inside_a_submenu_are_addressed_by_nested_path() {
        let mut next = menu();
        next[2] = submenu(
            "Status",
            vec![
                radio("Focus", "status:focus", false),
                plain("Reset all", "status:reset"),
            ],
        );
        assert_eq!(
            changes(&menu(), &next),
            Some(vec![
                (vec![2, 0], ItemChange::Checked(false)),
                (vec![2, 1], ItemChange::Text("Reset all".into())),
            ])
        );
    }

    #[test]
    fn several_changes_are_listed_in_menu_order() {
        let mut next = menu();
        next[0] = info("On a break");
        next[2] = submenu(
            "Status",
            vec![
                radio("Focus", "status:focus", false),
                plain("Reset", "status:reset"),
            ],
        );
        next[3] = checkbox("Muted", "mute:toggle", true);
        assert_eq!(
            changes(&menu(), &next),
            Some(vec![
                (vec![0], ItemChange::Text("On a break".into())),
                (vec![2, 0], ItemChange::Checked(false)),
                (vec![3], ItemChange::Text("Muted".into())),
                (vec![3], ItemChange::Checked(true)),
            ])
        );
    }

    #[test]
    fn an_added_or_removed_entry_needs_a_rebuild() {
        let mut longer = menu();
        longer.push(MenuEntry::Separator);
        let mut shorter = menu();
        shorter.pop();
        assert_eq!(changes(&menu(), &longer), None);
        assert_eq!(changes(&menu(), &shorter), None);
    }

    #[test]
    fn an_added_or_removed_entry_inside_a_submenu_needs_a_rebuild() {
        let mut longer = menu();
        longer[2] = submenu(
            "Status",
            vec![
                radio("Focus", "status:focus", true),
                plain("Reset", "status:reset"),
                plain("More", "status:more"),
            ],
        );
        let mut shorter = menu();
        shorter[2] = submenu("Status", vec![radio("Focus", "status:focus", true)]);
        assert_eq!(changes(&menu(), &longer), None);
        assert_eq!(changes(&menu(), &shorter), None);
    }

    #[test]
    fn a_changed_command_id_needs_a_rebuild() {
        let mut command_next = menu();
        command_next[4] = command("Open", "hub:close", Some("cmd+o"), true);
        let mut radio_next = menu();
        radio_next[2] = submenu(
            "Status",
            vec![
                radio("Focus", "status:other", true),
                plain("Reset", "status:reset"),
            ],
        );
        let mut checkbox_next = menu();
        checkbox_next[3] = checkbox("Mute", "mute:other", false);
        for (next, name) in [
            (command_next, "command"),
            (radio_next, "radio"),
            (checkbox_next, "checkbox"),
        ] {
            assert_eq!(changes(&menu(), &next), None, "{name}");
        }
    }

    #[test]
    fn a_changed_shortcut_needs_a_rebuild() {
        for shortcut in [Some("cmd+p"), None] {
            let mut next = menu();
            next[4] = command("Open", "hub:open", shortcut, true);
            assert_eq!(changes(&menu(), &next), None, "{shortcut:?}");
        }
    }

    #[test]
    fn a_changed_kind_needs_a_rebuild() {
        let cases = [
            (
                "command to radio",
                command("Open", "x", None, true),
                radio("Open", "x", false),
            ),
            (
                "radio to command",
                radio("Open", "x", false),
                command("Open", "x", None, true),
            ),
            (
                "radio to checkbox",
                radio("Open", "x", false),
                checkbox("Open", "x", false),
            ),
            (
                "checkbox to radio",
                checkbox("Open", "x", false),
                radio("Open", "x", false),
            ),
            ("separator to info", MenuEntry::Separator, info("Open")),
            ("info to separator", info("Open"), MenuEntry::Separator),
        ];
        for (name, shown, next) in cases {
            assert_eq!(changes(&[shown], &[next]), None, "{name}");
        }
    }

    #[test]
    fn checks_list_every_radio_and_checkbox_including_submenus() {
        assert_eq!(
            checks(&menu()),
            vec![
                (vec![2, 0], ItemChange::Checked(true)),
                (vec![3], ItemChange::Checked(false)),
            ]
        );
    }

    #[test]
    fn checks_of_a_menu_without_check_items_are_empty() {
        let entries = vec![
            info("Idle"),
            MenuEntry::Separator,
            plain("Open", "hub:open"),
        ];
        assert_eq!(checks(&entries), vec![]);
    }
}
