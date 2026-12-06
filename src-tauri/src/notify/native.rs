//! Daybook's notification settings from the UserNotifications framework (ADR 0057). Each call blocks until
//! macOS answers, so never on the main thread. The framework stops a process without a bundle (`tauri dev`,
//! tests), so outside an `.app` nothing is asked.

use std::sync::mpsc;
use std::time::Duration;

use block2::RcBlock;
use objc2::runtime::Bool;
use objc2_foundation::NSError;
use objc2_user_notifications::{
    UNAuthorizationOptions, UNNotificationSettings, UNUserNotificationCenter,
};

use super::permission::Permission;

/// The notification center answers on its own queue; past this the answer counts as unknown.
const WAIT: Duration = Duration::from_secs(3);
/// macOS's question waits for the owner.
const ASK_WAIT: Duration = Duration::from_secs(60);

fn bundled() -> bool {
    std::env::current_exe()
        .map(|exe| exe.to_string_lossy().contains(".app/Contents/MacOS/"))
        .unwrap_or(false)
}

/// What macOS allows now; Unknown outside a bundle or when the center doesn't answer within `WAIT`.
pub fn read() -> Permission {
    if !bundled() {
        return Permission::Unknown;
    }
    let (send, receive) = mpsc::channel();
    let handler = RcBlock::new(move |settings: std::ptr::NonNull<UNNotificationSettings>| {
        // SAFETY: the framework passes a valid settings object for the duration of the call.
        let settings = unsafe { settings.as_ref() };
        let _ = send.send(Permission::from_settings(
            settings.authorizationStatus(),
            settings.alertStyle(),
        ));
    });
    UNUserNotificationCenter::currentNotificationCenter()
        .getNotificationSettingsWithCompletionHandler(&handler);
    receive.recv_timeout(WAIT).unwrap_or(Permission::Unknown)
}

/// Shows macOS's one-time question; returns once answered or after `ASK_WAIT`.
pub fn ask() {
    if !bundled() {
        return;
    }
    let (send, receive) = mpsc::channel();
    let handler = RcBlock::new(move |_granted: Bool, _error: *mut NSError| {
        let _ = send.send(());
    });
    UNUserNotificationCenter::currentNotificationCenter()
        .requestAuthorizationWithOptions_completionHandler(
            UNAuthorizationOptions::Alert | UNAuthorizationOptions::Sound,
            &handler,
        );
    let _ = receive.recv_timeout(ASK_WAIT);
}
