//! The usage log (catalog `usage-log`, ADR 0061) on Burrow's `usage`: one JSON line per thing the owner did,
//! in `<log dir>/usage/usage-YYYY-MM.jsonl`. Lines carry ids and kinds only: a command is recorded by the id
//! the bus registered it under, without a family's argument (a context, link or routine id is the owner's word).

pub use burrow_core::usage::{LaunchHow, UsageEvent, Via, WindowAction};
use burrow_core::usage::{UsageLog, UsageSource};
pub use burrow_tauri::usage::{close, record};
use tauri::{AppHandle, Manager, State};

use crate::bus;
use crate::error::{AppError, AppResult};

const SOURCE: UsageSource = UsageSource {
    app: "daybook",
    build: env!("CARGO_PKG_VERSION"),
};

/// Starts the log, recording while `enabled` (Settings → Privacy & Data).
pub fn manage(app: &AppHandle, enabled: bool) {
    burrow_tauri::usage::manage(app, SOURCE, enabled);
    let handle = app.clone();
    burrow_tauri::usage::name_commands_by(app, move |id| {
        handle
            .state::<bus::Commands>()
            .registered_id(id)
            .map(Into::into)
    });
}

/// Starts or stops recording at once.
pub fn set_enabled(app: &AppHandle, on: bool) {
    if let Some(log) = app.try_state::<UsageLog>() {
        log.set_enabled(on);
    }
}

/// A window opening: `main`, `settings` or `quicknotes`.
pub fn record_window(app: &AppHandle, name: &str) {
    let name = name.to_string();
    record(
        app,
        UsageEvent::Window {
            name,
            action: WindowAction::Open,
        },
    );
}

/// A command by the id the bus registered it under; an id the bus doesn't know isn't recorded.
pub fn record_command(app: &AppHandle, id: &str, via: Via) {
    let id = id.to_string();
    record(app, UsageEvent::Command { id, via });
}

/// What the page saw the owner do: commands by key or button, views, overlays and error kinds.
#[tauri::command]
pub fn usage_record(log: State<'_, UsageLog>, event: UsageEvent) {
    log.record_from_page(event);
}

/// Shows the usage folder in Finder.
pub fn show_folder(app: &AppHandle) -> AppResult<()> {
    use tauri_plugin_opener::OpenerExt;
    let log = app
        .try_state::<UsageLog>()
        .ok_or_else(|| AppError::NotFound("The usage log isn't running.".into()))?;
    let dir = log.dir();
    burrow_core::fs::create_private_dir(dir)?;
    app.opener()
        .open_path(dir.to_string_lossy(), None::<&str>)
        .map_err(|e| AppError::Io(e.to_string()))
}
