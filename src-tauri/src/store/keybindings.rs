//! The owner's shortcut overrides (`keybindings.json`) on Burrow's `KeybindingsStore`:
//! `{ "commandId": "Mod+Shift+X" | null }`, `null` for a command left without a key. The defaults live
//! in the page, which Rust does not know, so the store keeps whatever the page saves, in Burrow's stored
//! form.

use std::path::Path;

use burrow_core::json_file::Loaded;
use burrow_core::keybindings::{self, KeyDefaults, KeyEdit};

use crate::error::{AppError, AppResult};

/// `None` means the owner unbound the command.
pub type Keybindings = burrow_core::keys::KeyOverrides;

pub struct KeybindingsStore {
    store: keybindings::KeybindingsStore,
}

impl KeybindingsStore {
    /// Reads bindings in any spelling and drops unreadable ones; the next change writes the stored form.
    pub fn open(dir: &Path) -> Self {
        let store =
            keybindings::KeybindingsStore::open_known(dir.join("keybindings.json"), &[], |_| true);
        Self { store }
    }

    /// How the file loaded: whether a broken file was moved aside.
    pub fn loaded(&self) -> &Loaded {
        self.store.loaded()
    }

    pub fn get(&self) -> Keybindings {
        self.store.overrides()
    }

    /// Applies one edit from Settings → Shortcuts in one write and returns the overrides as saved.
    pub async fn apply(&self, edit: KeyEdit) -> AppResult<Keybindings> {
        // With no defaults known, Burrow keeps every override, `null` included; Reset drops it.
        self.store
            .apply_async(edit, KeyDefaults::default())
            .await
            .map_err(AppError::from)?;
        Ok(self.store.overrides())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn overrides<const N: usize>(entries: [(&str, Option<&str>); N]) -> Keybindings {
        entries
            .into_iter()
            .map(|(command, binding)| (command.to_string(), binding.map(str::to_string)))
            .collect()
    }

    #[test]
    fn no_file_means_no_overrides() {
        let dir = tempfile::tempdir().unwrap();

        assert_eq!(KeybindingsStore::open(dir.path()).get(), Keybindings::new());
    }

    fn set(command: &str, binding: &str, taken_from: &[&str]) -> KeyEdit {
        serde_json::from_value(serde_json::json!({
            "action": "set",
            "command": command,
            "binding": binding,
            "takenFrom": taken_from,
        }))
        .unwrap()
    }

    fn clear(command: &str) -> KeyEdit {
        serde_json::from_value(serde_json::json!({ "action": "clear", "command": command }))
            .unwrap()
    }

    fn reset(command: &str) -> KeyEdit {
        serde_json::from_value(
            serde_json::json!({ "action": "reset", "command": command, "takenFrom": [] }),
        )
        .unwrap()
    }

    #[tokio::test]
    async fn a_set_stores_the_key_in_the_stored_form_and_survives_a_reopen() {
        let dir = tempfile::tempdir().unwrap();

        let saved = KeybindingsStore::open(dir.path())
            .apply(set("note.new", "CmdOrCtrl+Shift+K", &[]))
            .await
            .unwrap();

        let expected = overrides([("note.new", Some("Mod+Shift+K"))]);
        assert_eq!(saved, expected);
        assert_eq!(KeybindingsStore::open(dir.path()).get(), expected);
    }

    #[tokio::test]
    async fn a_set_with_a_holder_leaves_the_holder_unbound_in_the_same_write() {
        let dir = tempfile::tempdir().unwrap();

        KeybindingsStore::open(dir.path())
            .apply(set("note.new", "Mod+Shift+K", &["search.open"]))
            .await
            .unwrap();

        assert_eq!(
            KeybindingsStore::open(dir.path()).get(),
            overrides([("note.new", Some("Mod+Shift+K")), ("search.open", None)])
        );
    }

    #[tokio::test]
    async fn a_clear_stores_null_for_the_command() {
        let dir = tempfile::tempdir().unwrap();
        let store = KeybindingsStore::open(dir.path());

        let saved = store.apply(clear("note.new")).await.unwrap();

        let expected = overrides([("note.new", None)]);
        assert_eq!(saved, expected);
        assert_eq!(KeybindingsStore::open(dir.path()).get(), expected);
    }

    #[tokio::test]
    async fn a_reset_drops_the_override() {
        let dir = tempfile::tempdir().unwrap();
        let store = KeybindingsStore::open(dir.path());
        store
            .apply(set("note.new", "Mod+Shift+K", &[]))
            .await
            .unwrap();
        store
            .apply(set("search.open", "Mod+Shift+F", &[]))
            .await
            .unwrap();

        let saved = store.apply(reset("note.new")).await.unwrap();

        let expected = overrides([("search.open", Some("Mod+Shift+F"))]);
        assert_eq!(saved, expected);
        assert_eq!(KeybindingsStore::open(dir.path()).get(), expected);
    }

    #[tokio::test]
    async fn an_edit_keeps_the_overrides_of_other_commands() {
        let dir = tempfile::tempdir().unwrap();
        let store = KeybindingsStore::open(dir.path());
        store
            .apply(set("note.new", "Mod+Shift+K", &[]))
            .await
            .unwrap();

        let saved = store
            .apply(set("search.open", "Mod+Shift+F", &[]))
            .await
            .unwrap();

        let expected = overrides([
            ("note.new", Some("Mod+Shift+K")),
            ("search.open", Some("Mod+Shift+F")),
        ]);
        assert_eq!(saved, expected);
        assert_eq!(KeybindingsStore::open(dir.path()).get(), expected);
    }
}
