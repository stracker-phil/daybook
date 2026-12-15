//! `AppState`: the stores and feature state Tauri manages, opened from the config folder.

use std::path::Path;
use std::sync::Arc;

use crate::action_log::ActionLog;
use crate::activity::current::CurrentActivity;
use crate::activity::pause::CheckInPause;
use crate::contexts::Contexts;
use crate::jira::tickets::JiraTickets;
use crate::launch::{self, LaunchEvent, LaunchQueue};
use crate::launcher::Launcher;
use crate::links::Links;
use crate::music::rules::Lowered;
use crate::quick_notes::QuickNotes;
use crate::routines::Fired;
use crate::search::Search;
use crate::slack::SlackFiles;
use crate::status::Statuses;
use crate::store::json_store::JsonStore;
use burrow_core::json_file::Loaded;

use crate::store::keybindings::KeybindingsStore;
use crate::store::settings::{SETTINGS_FILE, SettingsStore};
use crate::store::ui_state::UiStateStore;
use crate::todos::NotesIndex;
use crate::vault::DailyNotes;

pub struct AppState {
    pub settings: SettingsStore,
    pub keybindings: KeybindingsStore,
    pub ui_state: UiStateStore,
    pub launches: LaunchQueue,
    pub notes: Arc<DailyNotes>,
    pub contexts: Contexts,
    pub statuses: Statuses,
    pub slack: SlackFiles,
    /// The music volume a call lowered, until it is back (`music-held.json`), for a quit mid-call.
    pub music_held: JsonStore<Option<Lowered>>,
    pub fired: Fired,
    pub todos: NotesIndex,
    pub quick_notes: QuickNotes,
    pub search: Search,
    pub links: Links,
    pub jira: JiraTickets,
    pub launcher: Launcher,
    pub check_in_pause: CheckInPause,
    /// The Daybook project and note picked last (`activity.json`), with or without a timer.
    pub current_activity: CurrentActivity,
    pub action_log: Arc<ActionLog>,
}

/// `settings.json` holds the vault path, the only way to the owner's data.
const SETTINGS_MOVED_ASIDE: &str = "Daybook couldn't read its settings and started with the defaults. \
     The old file is in the data folder (Help → Show Data Folder), its name ending in .corrupt.";
const KEYBINDINGS_MOVED_ASIDE: &str = "Daybook couldn't read your shortcuts and started with the default \
     keys. The old file is in the data folder (Help → Show Data Folder), its name ending in .corrupt.";

impl AppState {
    pub fn open(config_dir: &Path) -> Self {
        crate::action_log::remove_retired_file(config_dir);
        let settings_file = config_dir.join(SETTINGS_FILE);
        let had_settings = settings_file.exists();
        let (keybindings, keybindings_loaded) = KeybindingsStore::open_reported(config_dir);
        let state = Self {
            settings: SettingsStore::open(config_dir),
            keybindings,
            ui_state: UiStateStore::open(config_dir),
            launches: LaunchQueue::default(),
            notes: Arc::new(DailyNotes::open(config_dir)),
            contexts: Contexts::open(config_dir),
            statuses: Statuses::open(config_dir),
            slack: SlackFiles::open(config_dir),
            music_held: JsonStore::open(config_dir.join(crate::music::HELD_FILE)),
            fired: Fired::open(config_dir),
            todos: NotesIndex::default(),
            quick_notes: QuickNotes::open(config_dir),
            search: Search::default(),
            links: Links::default(),
            jira: JiraTickets::open(config_dir),
            launcher: Launcher::default(),
            check_in_pause: CheckInPause::open(config_dir),
            current_activity: CurrentActivity::open(config_dir),
            action_log: ActionLog::open(),
        };
        let moved_aside = [
            (
                had_settings && !settings_file.exists(),
                SETTINGS_MOVED_ASIDE,
            ),
            (
                matches!(keybindings_loaded, Loaded::MovedAside { .. }),
                KEYBINDINGS_MOVED_ASIDE,
            ),
        ];
        for (_, message) in moved_aside.into_iter().filter(|(moved, _)| *moved) {
            let message = message.into();
            launch::hold_for_page(&state.launches, LaunchEvent::Notice { message });
        }
        state
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::launch::LaunchEvent;
    use crate::test_support::temp_config_dir;

    fn launch_notices(dir: &Path) -> Vec<String> {
        let state = AppState::open(dir);
        let mut events = Vec::new();
        state.launches.listen(|event| events.push(event));
        events
            .into_iter()
            .filter_map(|event| match event {
                LaunchEvent::Notice { message } => Some(message),
                _ => None,
            })
            .collect()
    }

    #[test]
    fn an_unreadable_settings_file_gives_one_launch_notice_about_the_defaults_and_the_backup() {
        let dir = temp_config_dir();
        std::fs::write(dir.path().join(SETTINGS_FILE), "{ not json").unwrap();

        let notices = launch_notices(dir.path());

        assert_eq!(notices.len(), 1);
        assert!(notices[0].contains("defaults"), "{}", notices[0]);
        assert!(notices[0].contains(".corrupt"), "{}", notices[0]);
    }

    #[test]
    fn an_unreadable_keybindings_file_gives_one_launch_notice_about_the_shortcuts() {
        let dir = temp_config_dir();
        std::fs::write(dir.path().join("keybindings.json"), "{ not json").unwrap();

        let notices = launch_notices(dir.path());

        assert_eq!(notices.len(), 1);
        assert!(notices[0].contains("shortcuts"), "{}", notices[0]);
        assert!(notices[0].contains(".corrupt"), "{}", notices[0]);
        assert!(!dir.path().join("keybindings.json").exists());
    }

    #[test]
    fn both_files_unreadable_give_two_launch_notices() {
        let dir = temp_config_dir();
        std::fs::write(dir.path().join(SETTINGS_FILE), "{ not json").unwrap();
        std::fs::write(dir.path().join("keybindings.json"), "{ not json").unwrap();

        let notices = launch_notices(dir.path());

        assert_eq!(notices.len(), 2);
        assert!(
            notices.iter().any(|n| n.contains("settings")),
            "{notices:?}"
        );
        assert!(
            notices.iter().any(|n| n.contains("shortcuts")),
            "{notices:?}"
        );
    }

    #[test]
    fn a_readable_settings_file_gives_no_launch_notice() {
        let dir = temp_config_dir();
        std::fs::write(dir.path().join(SETTINGS_FILE), r#"{"accent": "teal"}"#).unwrap();

        assert!(launch_notices(dir.path()).is_empty());
    }

    #[test]
    fn a_first_launch_without_a_settings_file_gives_no_launch_notice() {
        let dir = temp_config_dir();

        assert!(launch_notices(dir.path()).is_empty());
    }
}
