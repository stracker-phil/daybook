//! Daybook's library: the modules and `run`, which reads the command line, hands off to a running
//! Daybook or starts the app.

pub mod about;
pub mod action_log;
pub mod activity;
mod app;
pub mod automation;
pub mod autostart;
pub mod bus;
pub mod calendar;
pub mod calls;
pub mod cli;
pub mod clock;
pub mod commands;
pub mod contexts;
pub mod deep_link;
#[cfg(debug_assertions)]
mod demo;
#[cfg(debug_assertions)]
mod dev;
pub mod diagnostics;
pub mod error;
pub mod events;
pub mod focus;
mod handlers;
pub mod help;
pub mod http_api;
pub mod hub;
mod instance;
pub mod ipc;
pub mod jira;
pub mod journal;
pub mod launch;
pub mod launcher;
pub mod links;
pub mod locale;
pub mod lock;
pub mod menu;
pub mod music;
pub mod net;
pub mod notify;
pub mod palette;
pub use burrow_core::pending;
pub mod presence;
pub mod process;
pub mod projects;
pub mod quick_notes;
pub mod rail;
pub mod reminders;
pub mod remote;
pub mod routines;
pub mod scheduler;
pub mod search;
pub use burrow_core::secrets;
pub mod shortcuts;
pub mod slack;
pub mod stage;
pub mod state;
pub mod status;
pub mod status_rules;
pub mod store;
#[cfg(any(test, feature = "test-util"))]
pub use burrow_core::test_util as test_support;
pub mod timetracker;
pub mod todos;
pub mod tools;
pub mod tray;
pub mod usage;
pub mod vault;
pub mod window;
pub mod wizard;

use std::io::Write;
use std::path::PathBuf;

use crate::cli::{CliError, CliOutcome};
use crate::ipc::IpcMessage;
use burrow_core::cli::fail;
use burrow_core::fs::create_private_dir;

/// The bundle identifier and config folder name; the debug build's own keeps its data apart (ADR 0033).
const IDENTIFIER: &str = if cfg!(debug_assertions) {
    "com.philippstracker.daybook.debug"
} else {
    "com.philippstracker.daybook"
};
/// Debug builds go by their own name in the menu bar and the tray.
pub const APP_NAME: &str = if cfg!(debug_assertions) {
    "Daybook (Debug)"
} else {
    "Daybook"
};
const SOCKET_NAME: &str = "daybook.sock";
/// The environment prefix of the debug build's switches (`DAYBOOK_*`); the release build reads none.
pub(crate) const DEV_PREFIX: &str = "DAYBOOK";
/// Debug builds claim their own scheme (`tauri.debug.conf.json`), so links reach the installed app.
pub const LINK_SCHEME: &str = if cfg!(debug_assertions) {
    "daybook-debug"
} else {
    "daybook"
};

const NO_HOME: &str = "Cannot locate the home directory for Daybook's settings";

/// The folder Tauri resolves as `app_config_dir`, known before the app starts.
fn config_dir() -> PathBuf {
    burrow_core::cli::config_dir(IDENTIFIER).unwrap_or_else(|| fail(NO_HOME))
}

/// The demo seed's scratch vault lives under it (debug builds only).
#[cfg(debug_assertions)]
pub(crate) fn home() -> PathBuf {
    std::env::home_dir().unwrap_or_else(|| fail(NO_HOME))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let config_dir = config_dir();
    if let Err(e) = create_private_dir(&config_dir) {
        eprintln!("Cannot create {}: {e}", config_dir.display());
    }
    let socket = config_dir.join(SOCKET_NAME);
    #[cfg(debug_assertions)]
    if let Some(code) = demo::run_cli(
        &std::env::args().skip(1).collect::<Vec<_>>(),
        &config_dir,
        &home(),
    ) {
        std::process::exit(code);
    }

    let outcome = cli::parse(std::env::args_os());
    let (message, log_level, hidden) = match outcome {
        Ok(CliOutcome::Exit { message }) => {
            let _ = write!(std::io::stdout(), "{message}");
            std::process::exit(0);
        }
        Ok(CliOutcome::Run { hidden, log_level }) => {
            (IpcMessage::Activate { hidden }, log_level, hidden)
        }
        Ok(CliOutcome::Remote { message, json }) => {
            if let Some(code) = instance::ask(&socket, &message, json) {
                std::process::exit(code);
            }
            (message, None, false)
        }
        Ok(CliOutcome::Ask { message, json }) => match instance::ask(&socket, &message, json) {
            Some(code) => std::process::exit(code),
            None => fail("Daybook isn't running"),
        },
        Ok(CliOutcome::Words { words, json }) => {
            if let Some(code) = instance::ask_words(&socket, words.clone(), json) {
                std::process::exit(code);
            }
            match cli::help_without_app(&words) {
                Some(text) => {
                    let _ = writeln!(std::io::stdout(), "{text}");
                    std::process::exit(0);
                }
                None => fail("Daybook isn't running"),
            }
        }
        Err(CliError {
            message,
            in_app: false,
        }) => fail(&message),
        Err(CliError { message, .. }) => {
            eprintln!("{message}");
            (IpcMessage::Error { message }, None, false)
        }
    };
    let exit_code = if matches!(message, IpcMessage::Error { .. }) {
        2
    } else {
        0
    };

    let log_level = log_level.unwrap_or_default();
    burrow_tauri::log::start(log_level.into());
    // Held while the app runs: the stores open later, inside the app (`app::open_state`).
    let instance_lock = instance::forward_or_lock(&config_dir, &socket, &message, exit_code);
    app::start(
        config_dir,
        &socket,
        instance_lock,
        message,
        log_level,
        hidden,
    );
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn identifier_matches_the_tauri_config() {
        let release: serde_json::Value =
            serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
        let debug: serde_json::Value =
            serde_json::from_str(include_str!("../tauri.debug.conf.json")).unwrap();
        let expected = if cfg!(debug_assertions) {
            &debug
        } else {
            &release
        };
        assert_eq!(expected["identifier"], serde_json::json!(IDENTIFIER));
    }

    #[test]
    fn version_is_the_same_in_cargo_tauri_config_and_package_json() {
        let release: serde_json::Value =
            serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
        let package: serde_json::Value = serde_json::from_str(
            &std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/../package.json"))
                .unwrap(),
        )
        .unwrap();
        let cargo = env!("CARGO_PKG_VERSION");

        assert_eq!(
            release["version"],
            serde_json::json!(cargo),
            "tauri.conf.json"
        );
        assert_eq!(package["version"], serde_json::json!(cargo), "package.json");
        let parts: Vec<&str> = cargo.split('.').collect();
        assert!(
            parts.len() == 3
                && parts
                    .iter()
                    .all(|part| !part.is_empty() && part.chars().all(|c| c.is_ascii_digit())),
            "{cargo}"
        );
    }

    #[test]
    fn app_name_matches_the_product_name_in_the_tauri_config() {
        let release: serde_json::Value =
            serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
        let debug: serde_json::Value =
            serde_json::from_str(include_str!("../tauri.debug.conf.json")).unwrap();
        let expected = if cfg!(debug_assertions) {
            &debug
        } else {
            &release
        };
        assert_eq!(expected["productName"], serde_json::json!(APP_NAME));
        assert_eq!(release["productName"], serde_json::json!("Daybook"));
        assert_eq!(debug["productName"], serde_json::json!("Daybook (Debug)"));
        assert_ne!(debug["productName"], release["productName"]);
    }

    #[test]
    fn link_scheme_matches_the_deep_link_scheme_in_the_tauri_config() {
        let release: serde_json::Value =
            serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
        let debug: serde_json::Value =
            serde_json::from_str(include_str!("../tauri.debug.conf.json")).unwrap();
        let expected = if cfg!(debug_assertions) {
            &debug
        } else {
            &release
        };
        assert_eq!(
            expected["plugins"]["deep-link"]["desktop"]["schemes"],
            serde_json::json!([LINK_SCHEME])
        );
    }

    #[test]
    fn the_debug_link_scheme_differs_from_the_release_one() {
        let release: serde_json::Value =
            serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
        let debug: serde_json::Value =
            serde_json::from_str(include_str!("../tauri.debug.conf.json")).unwrap();
        assert_eq!(
            release["plugins"]["deep-link"]["desktop"]["schemes"],
            serde_json::json!(["daybook"])
        );
        assert_eq!(
            debug["plugins"]["deep-link"]["desktop"]["schemes"],
            serde_json::json!(["daybook-debug"])
        );
    }

    #[test]
    fn the_debug_identifier_differs_from_the_release_one() {
        let release: serde_json::Value =
            serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
        let debug: serde_json::Value =
            serde_json::from_str(include_str!("../tauri.debug.conf.json")).unwrap();
        assert_ne!(debug["identifier"], release["identifier"]);
        assert_eq!(
            debug["identifier"],
            serde_json::json!(format!("{}.debug", release["identifier"].as_str().unwrap()))
        );
    }
}
