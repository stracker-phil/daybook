//! The core Tauri commands: settings, keybindings and UI state, and the small OS helpers (links,
//! folders, the log folder) the page calls.

use burrow_core::keybindings::KeyEdit;
use burrow_core::log_text::sanitize_log_text;
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;

use crate::autostart;
use crate::error::{AppError, AppResult};
use crate::events::{KEYBINDINGS_CHANGED_EVENT, SETTINGS_CHANGED_EVENT};
use crate::state::AppState;
use crate::store::keybindings::Keybindings;
use crate::store::settings::{Jira, Settings};
use crate::store::ui_state::UiState;
use crate::{calls, jira, journal, projects, rail, shortcuts, timetracker, tray, usage};

#[tauri::command]
pub fn get_settings(state: State<'_, AppState>) -> Settings {
    state.settings.get()
}

/// What a settings change has to apply outside the store.
#[derive(Debug, PartialEq)]
pub struct SettingsEffects {
    pub launch_at_login: Option<bool>,
    pub record_usage: Option<bool>,
}

/// Without `previous` (at startup) everything applies.
pub fn settings_effects(previous: Option<&Settings>, saved: &Settings) -> SettingsEffects {
    SettingsEffects {
        launch_at_login: changed(previous, saved, |s| s.launch_at_login),
        record_usage: changed(previous, saved, |s| s.record_usage),
    }
}

/// The saved value of a field when it differs from the previous one, or always at startup.
fn changed<T: PartialEq>(
    previous: Option<&Settings>,
    saved: &Settings,
    field: impl Fn(&Settings) -> T,
) -> Option<T> {
    previous
        .is_none_or(|p| field(p) != field(saved))
        .then(|| field(saved))
}

/// Applies a saved change outside the store; at startup (`previous` is `None`) everything.
pub fn apply_settings(app: &AppHandle, previous: Option<&Settings>, saved: &Settings) {
    let effects = settings_effects(previous, saved);
    // At startup this reconciles a LaunchAgent that went missing (a moved or reinstalled bundle).
    if let Some(enabled) = effects.launch_at_login
        && let Err(e) = autostart::apply(app, enabled)
    {
        log::warn!("Couldn't apply launch at login: {:?}", e.kind());
    }
    if let Some(on) = effects.record_usage {
        usage::set_enabled(app, on);
    }
}

#[tauri::command]
pub async fn update_settings(
    app: AppHandle,
    state: State<'_, AppState>,
    mut patch: serde_json::Map<String, serde_json::Value>,
) -> AppResult<Settings> {
    // The page sends only the parts it changed, so what Rust saved meanwhile (a link, a project link,
    // a cleared token) stays.
    if let Some(raw) = patch.get("jira") {
        let checked = jira::checked_settings(Jira::read(Some(raw)))?;
        patch.insert("jira".into(), serde_json::to_value(checked)?);
    }
    // Only `autostart::set` changes launch at login.
    patch.remove("launchAtLogin");
    change_settings(&app, &state, move |current| {
        let mut settings = current.patched(&patch);
        projects::follow_projects(&current.projects, &settings.projects, &mut settings.links);
        journal::follow_renamed_groups(
            &current.journal,
            &settings.journal,
            &mut settings.reminders,
        );
        *current = settings;
    })
    .await
}

/// Changes the settings under the store's lock (`SettingsStore::change`) and applies the result.
pub(crate) async fn change_settings(
    app: &AppHandle,
    state: &AppState,
    edit: impl FnOnce(&mut Settings) + Send + 'static,
) -> AppResult<Settings> {
    let (previous, saved) = state.settings.change(edit).await?;
    settings_saved(app, &previous, &saved);
    Ok(saved)
}

fn settings_saved(app: &AppHandle, previous: &Settings, saved: &Settings) {
    apply_settings(app, Some(previous), saved);
    app.state::<AppState>().notes.watch_daily_notes(saved);
    crate::search::start(app);
    if previous.hotkeys != saved.hotkeys {
        shortcuts::apply(app);
    }
    rail::settings_changed(app, saved);
    if previous.api != saved.api {
        crate::http_api::restart(app);
    }
    timetracker::settings_saved(app, previous, saved);
    calls::settings_changed(app, previous, saved);
    tray::refresh(app);
    if let Err(e) = app.emit(SETTINGS_CHANGED_EVENT, saved) {
        log::warn!("Couldn't announce the saved settings: {e}");
    }
    log::info!("Settings updated");
}

#[tauri::command]
pub fn get_keybindings(state: State<'_, AppState>) -> Keybindings {
    state.keybindings.get()
}

#[tauri::command]
pub async fn keybinding_edit(
    app: AppHandle,
    state: State<'_, AppState>,
    edit: KeyEdit,
) -> AppResult<Keybindings> {
    let saved = state.keybindings.apply(edit).await?;
    if let Err(e) = app.emit(KEYBINDINGS_CHANGED_EVENT, &saved) {
        log::warn!("Couldn't announce the saved shortcuts: {e}");
    }
    Ok(saved)
}

#[tauri::command]
pub fn get_ui_state(state: State<'_, AppState>) -> UiState {
    state.ui_state.get()
}

#[tauri::command]
pub async fn set_ui_state(state: State<'_, AppState>, ui: UiState) -> AppResult<UiState> {
    state.ui_state.set(ui).await
}

#[tauri::command]
pub async fn open_log_folder(app: AppHandle) -> AppResult<()> {
    crate::error::blocking(move || open_folder(&app, app.path().app_log_dir())).await
}

pub fn show_data_folder(app: AppHandle) -> AppResult<()> {
    open_folder(&app, app.path().app_config_dir())
}

fn open_folder(app: &AppHandle, dir: tauri::Result<std::path::PathBuf>) -> AppResult<()> {
    let dir = dir.map_err(|e| AppError::Io(e.to_string()))?;
    app.opener()
        .open_path(dir.to_string_lossy(), None::<&str>)
        .map_err(|e| AppError::Io(e.to_string()))
}

/// http(s) only, and without credentials, which the browser would send on.
pub fn is_web_url(url: &str) -> bool {
    url::Url::parse(url).is_ok_and(|u| {
        matches!(u.scheme(), "http" | "https") && u.username().is_empty() && u.password().is_none()
    })
}

#[tauri::command]
pub async fn open_url(app: AppHandle, url: String) -> AppResult<()> {
    if !is_web_url(&url) {
        return Err(AppError::InvalidInput(format!("Not a web link: {url}")));
    }
    crate::error::blocking(move || {
        app.opener()
            .open_url(url, None::<&str>)
            .map_err(|e| AppError::Io(e.to_string()))
    })
    .await
}

/// The native folder panel, which can also create a folder; `None` when the user cancels.
#[tauri::command]
pub async fn choose_folder(app: AppHandle) -> AppResult<Option<String>> {
    let (tx, rx) = tokio::sync::oneshot::channel();
    app.dialog().file().pick_folder(move |path| {
        let _ = tx.send(path);
    });
    let chosen = rx
        .await
        .map_err(|_| AppError::Io("The folder panel closed without an answer".into()))?;
    let Some(path) = chosen else { return Ok(None) };
    let path = path
        .into_path()
        .map_err(|e| AppError::Io(format!("The chosen folder is not a file path: {e}")))?;
    Ok(Some(path.to_string_lossy().into_owned()))
}

/// The page listens: what waited for it arrives as `LAUNCH_EVENT`s, and links waiting for it run.
#[tauri::command]
pub fn launch_listen(app: AppHandle) {
    crate::deep_link::page_ready(&app);
    crate::launch::listen(&app);
}

#[tauri::command]
pub fn log_frontend_error(message: String) {
    log::error!(target: "frontend", "{}", sanitize_log_text(&message));
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::store::settings::{Scheme, TextSize};

    #[test]
    fn web_url_rules_cover_scheme_case_and_credentials() {
        for (url, allowed) in [
            ("https://example.com/path", true),
            ("http://localhost:8080", true),
            ("HTTPS://example.com", true),
            ("file:///etc/passwd", false),
            ("javascript:alert(1)", false),
            ("mailto:a@b.c", false),
            ("not a url", false),
            ("https://user:pw@example.com", false),
            ("https://user@example.com", false),
        ] {
            assert_eq!(is_web_url(url), allowed, "{url}");
        }
    }

    fn settings(edit: impl FnOnce(&mut Settings)) -> Settings {
        let mut settings = Settings::default();
        edit(&mut settings);
        settings
    }

    #[test]
    fn startup_applies_everything() {
        let saved = settings(|s| s.launch_at_login = true);
        assert_eq!(
            settings_effects(None, &saved),
            SettingsEffects {
                launch_at_login: Some(true),
                record_usage: Some(true),
            }
        );
    }

    #[test]
    fn a_scheme_change_alone_applies_nothing_outside_the_page() {
        let previous = Settings::default();
        let nothing = SettingsEffects {
            launch_at_login: None,
            record_usage: None,
        };
        for saved in [
            settings(|s| s.light_scheme = Scheme::Dark),
            settings(|s| s.dark_scheme = Scheme::Light),
        ] {
            assert_eq!(
                settings_effects(Some(&previous), &saved),
                nothing,
                "{saved:?}"
            );
        }
    }

    #[test]
    fn only_launch_at_login_has_an_effect_outside_the_store() {
        let previous = Settings::default();
        let nothing = SettingsEffects {
            launch_at_login: None,
            record_usage: None,
        };
        for (name, saved) in [
            ("text size", settings(|s| s.text_size = TextSize::Large)),
            ("accent", settings(|s| s.accent = "teal".into())),
        ] {
            assert_eq!(settings_effects(Some(&previous), &saved), nothing, "{name}");
        }
        let saved = settings(|s| {
            s.text_size = TextSize::Small;
            s.launch_at_login = true;
        });
        assert_eq!(
            settings_effects(Some(&previous), &saved),
            SettingsEffects {
                launch_at_login: Some(true),
                record_usage: None,
            }
        );
    }

    #[test]
    fn unchanged_settings_apply_nothing() {
        let current = Settings::default();
        assert_eq!(
            settings_effects(Some(&current), &current),
            SettingsEffects {
                launch_at_login: None,
                record_usage: None,
            }
        );
    }

    #[test]
    fn record_usage_is_applied_only_when_it_changes() {
        let on = Settings::default();
        let off = settings(|s| s.record_usage = false);
        assert_eq!(settings_effects(Some(&on), &off).record_usage, Some(false));
        assert_eq!(settings_effects(Some(&off), &on).record_usage, Some(true));
        assert_eq!(settings_effects(Some(&on), &on).record_usage, None);
    }

    #[test]
    fn launch_at_login_is_applied_only_when_it_changes() {
        let off = Settings::default();
        let on = settings(|s| s.launch_at_login = true);
        assert_eq!(
            settings_effects(Some(&off), &on).launch_at_login,
            Some(true)
        );
        assert_eq!(
            settings_effects(Some(&on), &off).launch_at_login,
            Some(false)
        );
        assert_eq!(settings_effects(Some(&on), &on).launch_at_login, None);
    }
}
