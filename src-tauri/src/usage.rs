//! The usage log (catalog `usage-log`, ADR 0061) on Burrow's `usage`: one JSON line per thing the owner did,
//! in `<log dir>/usage/usage-YYYY-MM.jsonl`. Lines carry ids and kinds only: a command is recorded by the id
//! the bus registered it under, without a family's argument (a context, link or routine id is the owner's word).

use burrow_core::usage::UsageSource;
pub use burrow_core::usage::{LaunchHow, UsageEvent, Via, WindowAction};
pub use burrow_tauri::usage::{close, record, record_command, set_enabled};
use tauri::{AppHandle, Manager};

use crate::bus;
use crate::error::AppResult;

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

/// What the page saw the owner do: commands by key or button, views, overlays and error kinds.
#[tauri::command]
pub fn usage_record(app: AppHandle, event: UsageEvent) {
    burrow_tauri::usage::record_from_page(&app, event);
}

pub async fn show_folder(app: AppHandle) -> AppResult<()> {
    crate::error::blocking(move || {
        let dir = burrow_tauri::usage::folder(&app)?;
        Ok(burrow_tauri::folders::reveal(&dir)?)
    })
    .await
}
