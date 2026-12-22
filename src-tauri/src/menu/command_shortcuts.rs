//! The keys that run commands while a Daybook window is in front, in Settings notation. The app menu
//! takes its key equivalents from here. Pure.

use burrow_core::bus::standard;

pub struct MenuKey {
    pub command: &'static str,
    pub shortcut: &'static str,
}

const fn key(command: &'static str, shortcut: &'static str) -> MenuKey {
    MenuKey { command, shortcut }
}

pub const SETTINGS: MenuKey = key(standard::SETTINGS, "cmd+,");
/// ⌘Q only closes the window in front; quitting is left to the menu-bar menu.
pub const CLOSE_WITH_Q: MenuKey = key(standard::WINDOW_CLOSE, "cmd+q");
pub const PALETTE: MenuKey = key("palette:open", "cmd+k");
pub const SEARCH: MenuKey = key("search:open", "cmd+f");
pub const JOURNAL: MenuKey = key("journal:open", "cmd+j");
pub const DAYBOOK: MenuKey = key("hub:open", "cmd+0");
pub const CLOSE: MenuKey = key(standard::WINDOW_CLOSE, "cmd+w");
/// The Daybook window's own key (its page binds `inspector.toggle`); not in the app menu.
pub const INSPECTOR: MenuKey = key("view:toggleInspector", "ctrl+cmd+i");
/// The quick-notes editor's own key (its page binds `quickNotes.present`); not in the app menu.
pub const PRESENT_QUICK_NOTE: MenuKey = key("notes:present", "alt+cmd+p");

/// The app menu's keys with the title of the menu that holds each (`menu::menus`), in menu order.
pub const MENU_ITEMS: [(&str, &MenuKey); 7] = [
    (crate::APP_NAME, &SETTINGS),
    (crate::APP_NAME, &CLOSE_WITH_Q),
    ("File", &PALETTE),
    ("File", &SEARCH),
    ("File", &JOURNAL),
    ("File", &DAYBOOK),
    ("File", &CLOSE),
];

/// Every key that runs a command while a Daybook window is in front: the menu's, the inspector's and
/// the quick-notes editor's.
/// Stage presses them by running the command, since a synthetic key press never reaches the menu.
pub const COMMAND_SHORTCUTS: [&MenuKey; 9] = [
    &SETTINGS,
    &CLOSE_WITH_Q,
    &PALETTE,
    &SEARCH,
    &JOURNAL,
    &DAYBOOK,
    &CLOSE,
    &INSPECTOR,
    &PRESENT_QUICK_NOTE,
];
