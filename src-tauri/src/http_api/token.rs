//! The API token in the Keychain, read once and then kept in memory; made when there is none.
//! Blocking.

use std::sync::Mutex;

use crate::error::{AppError, AppResult};
use crate::lock::MutexExt;
use crate::secrets::{Keychain, Secret, SecretStore};

pub const ACCOUNT: &str = "api-token";
const TOKEN_BYTES: usize = 32;

pub struct ApiToken {
    store: Box<dyn SecretStore>,
    cached: Mutex<Option<Secret>>,
}

impl Default for ApiToken {
    fn default() -> Self {
        Self::new(Box::new(Keychain::new(crate::IDENTIFIER)))
    }
}

/// 32 random bytes as 64 hex digits.
pub fn new_token() -> AppResult<Secret> {
    let mut bytes = [0u8; TOKEN_BYTES];
    security_framework::random::SecRandom::default()
        .copy_bytes(&mut bytes)
        .map_err(|e| AppError::Io(e.to_string()))?;
    Ok(Secret::new(
        bytes.iter().map(|b| format!("{b:02x}")).collect::<String>(),
    ))
}

impl ApiToken {
    pub fn new(store: Box<dyn SecretStore>) -> Self {
        Self {
            store,
            cached: Mutex::default(),
        }
    }

    /// The stored token, or a new one stored now.
    pub fn get(&self) -> AppResult<Secret> {
        let mut cached = self.cached.lock_unpoisoned();
        if let Some(token) = cached.as_ref() {
            return Ok(token.clone());
        }
        let token = match self.store.get(ACCOUNT)? {
            Some(token) if !token.expose().is_empty() => token,
            _ => {
                let token = new_token()?;
                self.store.set(ACCOUNT, &token)?;
                token
            }
        };
        *cached = Some(token.clone());
        Ok(token)
    }

    /// Replaces the token: scripts with the old one stop working.
    pub fn renew(&self) -> AppResult<Secret> {
        self.adopt(new_token()?)
    }

    /// Stores `token`, e.g. one that was in `settings.json`.
    pub fn adopt(&self, token: Secret) -> AppResult<Secret> {
        self.store.set(ACCOUNT, &token)?;
        *self.cached.lock_unpoisoned() = Some(token.clone());
        Ok(token)
    }
}

#[cfg(test)]
mod tests {
    use std::sync::Arc;

    use burrow_core::secrets::{MemorySecrets, SecretError};

    use super::*;
    use crate::error::ErrorKind;

    /// Lets a test keep a handle on the store the `ApiToken` owns.
    struct Shared(Arc<MemorySecrets>);

    impl SecretStore for Shared {
        fn get(&self, account: &str) -> Result<Option<Secret>, SecretError> {
            self.0.get(account)
        }

        fn set(&self, account: &str, secret: &Secret) -> Result<(), SecretError> {
            self.0.set(account, secret)
        }

        fn remove(&self, account: &str) -> Result<(), SecretError> {
            self.0.remove(account)
        }
    }

    struct LockedKeychain;

    impl SecretStore for LockedKeychain {
        fn get(&self, _account: &str) -> Result<Option<Secret>, SecretError> {
            Ok(None)
        }

        fn set(&self, _account: &str, _secret: &Secret) -> Result<(), SecretError> {
            Err(SecretError::Keychain("Keychain locked".into()))
        }

        fn remove(&self, _account: &str) -> Result<(), SecretError> {
            Ok(())
        }
    }

    fn store_with(value: &str) -> Arc<MemorySecrets> {
        Arc::new(MemorySecrets::with(ACCOUNT, value))
    }

    fn stored(store: &MemorySecrets) -> Option<String> {
        store
            .get(ACCOUNT)
            .unwrap()
            .map(|secret| secret.expose().to_string())
    }

    fn api_token(store: &Arc<MemorySecrets>) -> ApiToken {
        ApiToken::new(Box::new(Shared(store.clone())))
    }

    fn is_hex_token(token: &str) -> bool {
        token.len() == 64
            && token
                .bytes()
                .all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
    }

    #[test]
    fn new_tokens_are_64_lowercase_hex_digits_and_differ() {
        let first = new_token().unwrap();
        let second = new_token().unwrap();

        assert!(is_hex_token(first.expose()), "{}", first.expose());
        assert!(is_hex_token(second.expose()), "{}", second.expose());
        assert_ne!(first.expose(), second.expose());
    }

    #[test]
    fn get_makes_and_stores_a_token_when_there_is_none() {
        let store = Arc::new(MemorySecrets::default());

        let token = api_token(&store).get().unwrap();

        assert!(is_hex_token(token.expose()));
        assert_eq!(stored(&store).as_deref(), Some(token.expose()));
    }

    #[test]
    fn get_returns_the_stored_token() {
        let store = store_with("kept-token");

        assert_eq!(api_token(&store).get().unwrap().expose(), "kept-token");
    }

    #[test]
    fn an_empty_stored_token_is_replaced() {
        let store = store_with("");

        let token = api_token(&store).get().unwrap();

        assert!(is_hex_token(token.expose()));
        assert_eq!(stored(&store).as_deref(), Some(token.expose()));
    }

    #[test]
    fn get_keeps_returning_the_same_token() {
        let api = api_token(&Arc::new(MemorySecrets::default()));

        assert_eq!(api.get().unwrap().expose(), api.get().unwrap().expose());
    }

    #[test]
    fn adopt_stores_the_given_token_and_get_returns_it() {
        let store = store_with("old");
        let api = api_token(&store);

        let adopted = api.adopt(Secret::new("imported-token")).unwrap();

        assert_eq!(adopted.expose(), "imported-token");
        assert_eq!(stored(&store).as_deref(), Some("imported-token"));
        assert_eq!(api.get().unwrap().expose(), "imported-token");
    }

    #[test]
    fn renew_replaces_the_token_in_the_store_and_in_memory() {
        let store = store_with("old");
        let api = api_token(&store);
        assert_eq!(api.get().unwrap().expose(), "old");

        let renewed = api.renew().unwrap();

        assert!(is_hex_token(renewed.expose()));
        assert_eq!(stored(&store).as_deref(), Some(renewed.expose()));
        assert_eq!(api.get().unwrap().expose(), renewed.expose());
    }

    #[test]
    fn a_store_that_refuses_the_token_reports_its_error() {
        let api = ApiToken::new(Box::new(LockedKeychain));
        let expected = AppError::Io("The Keychain refused: Keychain locked".into());

        for (action, err) in [
            ("get", api.get().unwrap_err()),
            ("adopt", api.adopt(Secret::new("x")).unwrap_err()),
            ("renew", api.renew().unwrap_err()),
        ] {
            assert_eq!(err.kind(), ErrorKind::Io, "{action}");
            assert_eq!(err, expected, "{action}");
        }
        assert_eq!(
            expected.to_string(),
            "File error: The Keychain refused: Keychain locked"
        );
    }
}
