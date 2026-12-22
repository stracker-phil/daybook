//! Reading and fixing what macOS allows Daybook's notifications (ADR 0057): read at launch and whenever
//! Settings → Diagnostics shows; `notifications:fix` asks macOS once, then opens System Settings.

use tauri::AppHandle;
use tauri_plugin_opener::OpenerExt;

use super::permission::{self, Permission};
use crate::bus::{Command, CommandBus};
use crate::error::{AppError, AppResult, blocking};
use crate::launch::{self, LaunchEvent};

/// The release build always asks macOS; the debug build only with `DAYBOOK_NOTIFICATIONS=system`. Blocks
/// until macOS answers, so never on the main thread.
fn read_blocking() -> Permission {
    #[cfg(debug_assertions)]
    if let Some(pretended) = crate::dev::notifications() {
        return pretended;
    }
    burrow_tauri::notifications::read()
}

pub async fn read() -> Permission {
    blocking(|| Ok(read_blocking()))
        .await
        .unwrap_or(Permission::Unknown)
}

/// Leaves the page a notice when reminders could go unseen.
pub fn check_at_launch(app: &AppHandle) {
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let permission = read().await;
        log::info!("Notifications: {permission:?}");
        if let Some(message) = permission::launch_notice(permission) {
            launch::send(&app, LaunchEvent::Notice { message });
        }
    });
}

/// Shows macOS's question when it never asked; unless that made them persistent, opens Daybook's page in
/// System Settings → Notifications.
async fn fix(app: AppHandle) -> AppResult<()> {
    let mut permission = read().await;
    if permission == Permission::NotAsked {
        permission = blocking(|| {
            // Daybook shows no Dock badge, so it asks for alerts and sounds only.
            burrow_tauri::notifications::ask(false);
            Ok(read_blocking())
        })
        .await?;
    }
    if permission == Permission::Persistent {
        return Ok(());
    }
    let url = permission::settings_url(&app.config().identifier);
    app.opener()
        .open_url(url, None::<&str>)
        .map_err(|e| AppError::Io(format!("Couldn't open System Settings: {e}")))
}

pub fn register(bus: &mut CommandBus<AppHandle>) {
    bus.add(
        Command::new("notifications:fix", "Notification Settings…")
            .help("Allow Daybook's notifications, then open them in System Settings")
            .run(fix),
    );
}
