//! One line of the menu-bar menu and the helpers that build lines. Pure.

#[derive(Clone, Debug, PartialEq)]
pub enum MenuEntry {
    Command {
        label: String,
        command: String,
        /// A global shortcut, shown only (Settings notation).
        shortcut: Option<String>,
        enabled: bool,
    },
    Radio {
        label: String,
        command: String,
        checked: bool,
    },
    /// An on/off setting; its command toggles it.
    Checkbox {
        label: String,
        command: String,
        checked: bool,
    },
    /// A greyed line that only tells something.
    Info(String),
    Submenu {
        label: String,
        items: Vec<MenuEntry>,
    },
    Separator,
}

impl MenuEntry {
    pub fn label(&self) -> Option<&str> {
        match self {
            Self::Command { label, .. }
            | Self::Radio { label, .. }
            | Self::Checkbox { label, .. }
            | Self::Info(label)
            | Self::Submenu { label, .. } => Some(label),
            Self::Separator => None,
        }
    }

    /// Whether this line, or one in its submenu, runs `id`.
    pub fn runs(&self, id: &str) -> bool {
        match self {
            Self::Command { command, .. }
            | Self::Radio { command, .. }
            | Self::Checkbox { command, .. } => command == id,
            Self::Submenu { items, .. } => items.iter().any(|item| item.runs(id)),
            Self::Info(_) | Self::Separator => false,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_line_runs_a_command_in_a_nested_submenu_but_not_an_info_line() {
        let menu = submenu(
            "Tools",
            vec![
                MenuEntry::Info("focus:start".into()),
                MenuEntry::Separator,
                submenu("More", vec![plain("Settings", "settings:open")]),
            ],
        );

        assert!(menu.runs("settings:open"));
        assert!(!menu.runs("focus:start"));
        assert!(!menu.runs("missing"));
    }

    #[test]
    fn radios_and_checkboxes_run_their_command() {
        let radio = MenuEntry::Radio {
            label: "Deep".into(),
            command: "mode:deep".into(),
            checked: true,
        };
        let checkbox = MenuEntry::Checkbox {
            label: "Quiet".into(),
            command: "quiet:toggle".into(),
            checked: false,
        };

        assert!(radio.runs("mode:deep"));
        assert!(checkbox.runs("quiet:toggle"));
        assert!(!radio.runs("quiet:toggle"));
    }
}

/// A command with its global shortcut; an empty one shows none.
pub(super) fn command(label: &str, id: &str, shortcut: &str) -> MenuEntry {
    MenuEntry::Command {
        label: label.into(),
        command: id.into(),
        shortcut: (!shortcut.is_empty()).then(|| shortcut.to_string()),
        enabled: true,
    }
}

/// A command without a shortcut.
pub(super) fn plain(label: &str, id: &str) -> MenuEntry {
    command(label, id, "")
}

pub(super) fn submenu(label: impl Into<String>, items: Vec<MenuEntry>) -> MenuEntry {
    MenuEntry::Submenu {
        label: label.into(),
        items,
    }
}
