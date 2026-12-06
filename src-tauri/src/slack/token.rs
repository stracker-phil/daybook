//! The Slack token in the Keychain, read once and then kept in memory. Blocking.

use std::sync::Mutex;

use crate::lock::MutexExt;
use crate::secrets::{Keychain, Secret, SecretError, SecretStore};

pub const ACCOUNT: &str = "slack-token";

pub struct Tokens {
    store: Box<dyn SecretStore>,
    /// `None` until read.
    cached: Mutex<Option<Option<Secret>>>,
}

impl Default for Tokens {
    fn default() -> Self {
        Self::new(Box::new(Keychain::new(crate::IDENTIFIER)))
    }
}

impl Tokens {
    pub fn new(store: Box<dyn SecretStore>) -> Self {
        Self {
            store,
            cached: Mutex::default(),
        }
    }

    /// An unreadable Keychain entry counts as none.
    pub fn get(&self) -> Option<Secret> {
        let mut cached = self.cached.lock_unpoisoned();
        cached
            .get_or_insert_with(|| {
                self.store.get(ACCOUNT).unwrap_or_else(|e| {
                    log::warn!("Couldn't read the Slack token from the Keychain: {e}");
                    None
                })
            })
            .clone()
    }

    pub fn save(&self, token: Secret) -> Result<(), SecretError> {
        self.store.set(ACCOUNT, &token)?;
        *self.cached.lock_unpoisoned() = Some(Some(token));
        Ok(())
    }

    pub fn remove(&self) -> Result<(), SecretError> {
        self.store.remove(ACCOUNT)?;
        *self.cached.lock_unpoisoned() = Some(None);
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use burrow_core::secrets::MemorySecrets;

    use super::*;

    struct LockedKeychain;

    impl SecretStore for LockedKeychain {
        fn get(&self, _account: &str) -> Result<Option<Secret>, SecretError> {
            Err(SecretError::Keychain("locked".into()))
        }

        fn set(&self, _account: &str, _secret: &Secret) -> Result<(), SecretError> {
            Err(SecretError::Keychain("locked".into()))
        }

        fn remove(&self, _account: &str) -> Result<(), SecretError> {
            Err(SecretError::Keychain("locked".into()))
        }
    }

    fn tokens() -> Tokens {
        Tokens::new(Box::new(MemorySecrets::default()))
    }

    #[test]
    fn there_is_no_token_until_one_is_saved() {
        assert!(tokens().get().is_none());
    }

    #[test]
    fn a_saved_token_is_returned() {
        let tokens = tokens();

        tokens.save(Secret::new("xoxp-test-token")).unwrap();

        assert_eq!(tokens.get().unwrap().expose(), "xoxp-test-token");
    }

    #[test]
    fn a_removed_token_is_gone() {
        let tokens = tokens();
        tokens.save(Secret::new("xoxp-test-token")).unwrap();

        tokens.remove().unwrap();

        assert!(tokens.get().is_none());
    }

    #[test]
    fn a_token_already_in_the_store_is_read() {
        let store = MemorySecrets::with(ACCOUNT, "xoxp-stored");

        let tokens = Tokens::new(Box::new(store));

        assert_eq!(tokens.get().unwrap().expose(), "xoxp-stored");
    }

    #[test]
    fn an_unreadable_store_reads_as_no_token() {
        assert!(Tokens::new(Box::new(LockedKeychain)).get().is_none());
    }

    #[test]
    fn a_store_that_refuses_the_token_reports_its_error_and_keeps_nothing() {
        let tokens = Tokens::new(Box::new(LockedKeychain));

        assert_eq!(
            tokens.save(Secret::new("xoxp-test-token")),
            Err(SecretError::Keychain("locked".into()))
        );
        assert_eq!(tokens.remove(), Err(SecretError::Keychain("locked".into())));
    }
}
