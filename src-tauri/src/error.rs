//! The app's error type and its JSON shape across the Tauri boundary (`{ kind, message, field? }`).

use burrow_core::bus::BusError;
use burrow_core::error::ErrorClass;
use burrow_core::json_file::SaveError;
use burrow_core::keybindings::KeyError;
use burrow_core::process::RunError;
use burrow_core::secrets::SecretError;
use burrow_tauri::autostart::AutostartError;
use serde::{Deserialize, Serialize, Serializer};
use ts_rs::TS;

pub type AppResult<T> = Result<T, AppError>;

/// Every error that crosses the Tauri boundary. Serialized as `{ kind, message, field? }` so the UI can
/// branch on `kind`.
#[derive(Debug, Clone, PartialEq, thiserror::Error)]
pub enum AppError {
    #[error("File error: {0}")]
    Io(String),
    #[error("{0}")]
    InvalidInput(String),
    /// Invalid input in one form field; `field` is its path (`appearance.accent`).
    #[error("`{field}`: {message}")]
    InvalidField { field: String, message: String },
    #[error("{0}")]
    NotFound(String),
    /// A remote service failed or couldn't be reached (Slack).
    #[error("{0}")]
    Network(String),
    #[error("Cancelled")]
    Cancelled,
    #[error("{0}")]
    TimeTrackerNotRunning(String),
    #[error("{0}")]
    TimeTrackerRefused(String),
    #[error("{0}")]
    TimeTrackerMissing(String),
}

impl AppError {
    pub fn kind(&self) -> ErrorKind {
        match self {
            AppError::Io(_) => ErrorKind::Io,
            AppError::InvalidInput(_) | AppError::InvalidField { .. } => ErrorKind::InvalidInput,
            AppError::NotFound(_) => ErrorKind::NotFound,
            AppError::Network(_) => ErrorKind::Network,
            AppError::Cancelled => ErrorKind::Cancelled,
            AppError::TimeTrackerNotRunning(_) => ErrorKind::TimetrackerNotRunning,
            AppError::TimeTrackerRefused(_) => ErrorKind::TimetrackerRefused,
            AppError::TimeTrackerMissing(_) => ErrorKind::TimetrackerMissing,
        }
    }

    pub fn field(&self) -> Option<FieldJson<'_>> {
        match self {
            AppError::InvalidField { field, message } => Some(FieldJson {
                path: field,
                message,
            }),
            _ => None,
        }
    }
}

impl Serialize for AppError {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        ErrorJson {
            kind: self.kind(),
            message: self.to_string(),
            field: self.field(),
        }
        .serialize(serializer)
    }
}

/// The JSON shape of an `AppError`.
#[derive(Serialize, TS)]
#[ts(export, export_to = "src/api/types.gen.ts", rename = "AppError")]
struct ErrorJson<'a> {
    kind: ErrorKind,
    message: String,
    /// The form field the error is about (`InvalidField` only).
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    field: Option<FieldJson<'a>>,
}

/// `message` is the error's message without the `` `path`: `` prefix.
#[derive(Serialize, TS, Debug, PartialEq, Eq)]
#[ts(export, export_to = "src/api/types.gen.ts", rename = "AppErrorField")]
pub struct FieldJson<'a> {
    pub path: &'a str,
    pub message: &'a str,
}

#[derive(Serialize, Deserialize, TS, Debug, Clone, Copy, PartialEq, Eq)]
#[ts(export, export_to = "src/api/types.gen.ts")]
#[serde(rename_all = "snake_case")]
pub enum ErrorKind {
    Io,
    InvalidInput,
    NotFound,
    Network,
    Cancelled,
    TimetrackerNotRunning,
    TimetrackerRefused,
    TimetrackerMissing,
}

/// Runs blocking work (a file, a spawned program, a system call) on the blocking pool.
pub async fn blocking<T: Send + 'static>(
    work: impl FnOnce() -> AppResult<T> + Send + 'static,
) -> AppResult<T> {
    tauri::async_runtime::spawn_blocking(work)
        .await
        .map_err(|e| AppError::Io(format!("The work stopped: {e}")))?
}

/// Burrow's errors by their class; a store, the Keychain or a program that can't be used now is a
/// file error to the page, which has no kind of its own for it.
fn from_burrow(class: ErrorClass, message: String) -> AppError {
    match class {
        ErrorClass::Io | ErrorClass::Unavailable | ErrorClass::Internal => AppError::Io(message),
        ErrorClass::InvalidInput => AppError::InvalidInput(message),
        ErrorClass::NotFound => AppError::NotFound(message),
    }
}

burrow_core::from_burrow_errors!(AppError, from_burrow; SaveError, SecretError, RunError, KeyError, AutostartError);

/// By hand rather than by class: a disabled command is the caller's mistake to the page, not a file error.
impl From<BusError> for AppError {
    fn from(e: BusError) -> Self {
        match e {
            BusError::Unknown(_) => AppError::NotFound(e.to_string()),
            BusError::Disabled(_) => AppError::InvalidInput(e.to_string()),
        }
    }
}

impl From<std::io::Error> for AppError {
    fn from(e: std::io::Error) -> Self {
        AppError::Io(e.to_string())
    }
}

impl From<serde_json::Error> for AppError {
    fn from(e: serde_json::Error) -> Self {
        AppError::InvalidInput(e.to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn serializes_kind_and_message() {
        assert_eq!(
            serde_json::to_value(AppError::NotFound("Note 3".into())).unwrap(),
            json!({ "kind": "not_found", "message": "Note 3" })
        );
    }

    #[test]
    fn invalid_field_serializes_its_path_and_message_without_prefix() {
        let err = AppError::InvalidField {
            field: "appearance.accent".into(),
            message: "must be a hue".into(),
        };
        assert_eq!(
            serde_json::to_value(&err).unwrap(),
            json!({
                "kind": "invalid_input",
                "message": "`appearance.accent`: must be a hue",
                "field": { "path": "appearance.accent", "message": "must be a hue" }
            })
        );
    }

    #[test]
    fn field_is_absent_for_other_errors() {
        assert_eq!(
            serde_json::to_value(AppError::Cancelled).unwrap(),
            json!({ "kind": "cancelled", "message": "Cancelled" })
        );
    }

    #[test]
    fn every_variant_has_its_kind() {
        let cases = [
            (AppError::Io(String::new()), ErrorKind::Io),
            (
                AppError::InvalidInput(String::new()),
                ErrorKind::InvalidInput,
            ),
            (
                AppError::InvalidField {
                    field: "a".into(),
                    message: "b".into(),
                },
                ErrorKind::InvalidInput,
            ),
            (AppError::NotFound(String::new()), ErrorKind::NotFound),
            (AppError::Network(String::new()), ErrorKind::Network),
            (AppError::Cancelled, ErrorKind::Cancelled),
        ];
        for (err, kind) in cases {
            assert_eq!(err.kind(), kind, "{err:?}");
        }
    }

    #[test]
    fn network_errors_serialize_with_the_network_kind() {
        assert_eq!(
            serde_json::to_value(AppError::Network("Slack is down".into())).unwrap(),
            json!({ "kind": "network", "message": "Slack is down" })
        );
    }

    #[test]
    fn io_errors_convert_to_io_with_a_file_error_message() {
        let err = AppError::from(std::io::Error::new(
            std::io::ErrorKind::PermissionDenied,
            "denied",
        ));
        assert_eq!(err, AppError::Io("denied".into()));
        assert_eq!(err.to_string(), "File error: denied");
    }

    #[test]
    fn burrow_errors_convert_to_their_kind_with_their_display_text_and_name_files_without_their_folder()
     {
        let spawn = || RunError::Spawn {
            program: "tool".into(),
            source: std::io::Error::other("not found"),
        };
        let timed_out = || RunError::TimedOut {
            program: "tool".into(),
            timeout: std::time::Duration::from_millis(1500),
            output: Box::new(burrow_core::process::Output {
                success: false,
                code: None,
                stdout: String::new(),
                stderr: String::new(),
                combined: String::new(),
            }),
        };
        let cases: [(AppError, ErrorKind, &str); 7] = [
            (
                SaveError::Io(std::io::Error::other("disk full")).into(),
                ErrorKind::Io,
                "disk full",
            ),
            (
                SaveError::Unreadable("/data/settings.json".into()).into(),
                ErrorKind::Io,
                "settings.json could not be read or moved aside, so it is not overwritten",
            ),
            (
                SaveError::ReadOnly("/data/settings.json".into()).into(),
                ErrorKind::Io,
                "settings.json is open read-only",
            ),
            (
                SecretError::NotText.into(),
                ErrorKind::InvalidInput,
                "The stored secret is not text",
            ),
            (
                SecretError::Keychain("Keychain locked".into()).into(),
                ErrorKind::Io,
                "The Keychain refused: Keychain locked",
            ),
            (
                timed_out().into(),
                ErrorKind::Io,
                "tool didn't finish within 1500 ms",
            ),
            (
                spawn().into(),
                ErrorKind::Io,
                "Couldn't start tool: not found",
            ),
        ];
        for (err, kind, message) in cases {
            assert_eq!(err.kind(), kind, "{message}");
            assert!(!message.contains("/data"), "{message}");
            assert_eq!(
                serde_json::to_value(&err).unwrap()["message"],
                if kind == ErrorKind::Io {
                    format!("File error: {message}")
                } else {
                    message.to_string()
                },
                "{message}"
            );
        }
    }

    #[test]
    fn autostart_errors_convert_to_io() {
        let cases = [
            AutostartError::Failed("agent not writable".into()),
            AutostartError::DebugBuild,
        ];
        for source in cases {
            let message = source.to_string();
            let err = AppError::from(source);
            assert_eq!(err, AppError::Io(message.clone()), "{message}");
            assert_eq!(err.kind(), ErrorKind::Io, "{message}");
        }
    }

    #[test]
    fn json_errors_convert_to_invalid_input() {
        let parse_error = serde_json::from_str::<serde_json::Value>("{").unwrap_err();
        let message = parse_error.to_string();
        let err = AppError::from(parse_error);
        assert_eq!(err.kind(), ErrorKind::InvalidInput);
        assert_eq!(err.to_string(), message);
    }
}
