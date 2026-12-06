//! Launch at login through Burrow's `autostart`: a LaunchAgent written by `tauri-plugin-autostart` that
//! starts the app with `--hidden`. The LaunchAgent is the truth; `settings.launchAtLogin` mirrors it and
//! is applied again on every start (`commands::apply_settings`).

use burrow_tauri::autostart;
use tauri::plugin::TauriPlugin;
use tauri::{AppHandle, State, Wry};

use crate::commands;
use crate::error::AppResult;
use crate::state::AppState;

/// Burrow's plugin, started with `--hidden`; the debug build gets a LaunchAgent of its own under its
/// product name, so trying launch at login there never touches the installed app's.
pub fn plugin() -> TauriPlugin<Wry> {
    autostart::plugin_with_debug_agent(&["--hidden"], crate::APP_NAME)
}

/// Whether the LaunchAgent is installed.
pub fn status(app: &AppHandle) -> bool {
    autostart::is_on(app)
}

/// Installs or removes the LaunchAgent unless it already matches.
pub fn apply(app: &AppHandle, enabled: bool) -> AppResult<()> {
    autostart::set(app, enabled)?;
    Ok(())
}

/// Applies the choice, then stores it in the settings; returns whether it is on now.
pub async fn set(app: &AppHandle, state: &AppState, enabled: bool) -> AppResult<bool> {
    let handle = app.clone();
    crate::error::blocking(move || apply(&handle, enabled)).await?;
    commands::change_settings(app, state, move |settings| {
        settings.launch_at_login = enabled;
    })
    .await?;
    let handle = app.clone();
    crate::error::blocking(move || Ok(status(&handle))).await
}

#[tauri::command]
pub async fn autostart_set(
    app: AppHandle,
    state: State<'_, AppState>,
    enabled: bool,
) -> AppResult<bool> {
    set(&app, &state, enabled).await
}

/// Reads the LaunchAgent's file, so it runs on the blocking pool.
#[tauri::command]
pub async fn autostart_status(app: AppHandle) -> AppResult<bool> {
    crate::error::blocking(move || Ok(status(&app))).await
}
