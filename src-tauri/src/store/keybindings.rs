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
        Self::open_reported(dir).0
    }

    /// [`open`](Self::open), and whether a broken file was moved aside.
    pub fn open_reported(dir: &Path) -> (Self, Loaded) {
        let (store, loaded) =
            keybindings::KeybindingsStore::open_reported(dir.join("keybindings.json"), &[], |_| {
                true
            });
        (Self { store }, loaded)
    }

    pub fn get(&self) -> Keybindings {
        self.store.overrides()
    }

    /// Replaces all overrides and returns them as saved; unreadable entries are dropped.
    pub async fn update(&self, bindings: Keybindings) -> AppResult<Keybindings> {
        // With no defaults known, Burrow keeps every override, `null` included.
        self.store
            .apply_async(KeyEdit::replace(bindings), KeyDefaults::default())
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

    #[tokio::test]
    async fn overrides_including_an_unbound_command_survive_a_reopen() {
        let dir = tempfile::tempdir().unwrap();
        let bindings = overrides([("note.new", Some("Mod+Shift+K")), ("search.open", None)]);

        KeybindingsStore::open(dir.path())
            .update(bindings.clone())
            .await
            .unwrap();

        assert_eq!(KeybindingsStore::open(dir.path()).get(), bindings);
    }

    #[tokio::test]
    async fn update_returns_the_stored_form_and_drops_unreadable_entries() {
        let dir = tempfile::tempdir().unwrap();
        let store = KeybindingsStore::open(dir.path());

        let saved = store
            .update(overrides([
                ("note.new", Some("CmdOrCtrl+Shift+K")),
                ("search.open", Some("")),
                ("", Some("Mod+J")),
            ]))
            .await
            .unwrap();

        let expected = overrides([("note.new", Some("Mod+Shift+K"))]);
        assert_eq!(saved, expected);
        assert_eq!(store.get(), expected);
    }

    #[tokio::test]
    async fn update_replaces_all_earlier_overrides() {
        let dir = tempfile::tempdir().unwrap();
        let store = KeybindingsStore::open(dir.path());
        store
            .update(overrides([("note.new", Some("Mod+Shift+K"))]))
            .await
            .unwrap();

        let saved = store
            .update(overrides([("search.open", Some("Mod+Shift+F"))]))
            .await
            .unwrap();

        assert_eq!(saved, overrides([("search.open", Some("Mod+Shift+F"))]));
    }
}
