//! What System Settings → Notifications allows Daybook, and what the owner is told about it (ADR 0057).
//! Pure: `native` asks macOS.

use objc2_user_notifications::{UNAlertStyle, UNAuthorizationStatus};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Permission {
    /// Allowed, and each one stays until it is dismissed.
    Persistent,
    /// Allowed, but each one disappears after a few seconds.
    Temporary,
    /// Not allowed, or never shown on the desktop.
    Off,
    /// macOS hasn't asked the owner yet.
    NotAsked,
    /// macOS didn't answer, or this process can't ask.
    Unknown,
}

impl Permission {
    pub fn from_settings(status: UNAuthorizationStatus, style: UNAlertStyle) -> Self {
        match status {
            UNAuthorizationStatus::NotDetermined => Self::NotAsked,
            UNAuthorizationStatus::Denied => Self::Off,
            UNAuthorizationStatus::Authorized
            | UNAuthorizationStatus::Provisional
            | UNAuthorizationStatus::Ephemeral => match style {
                UNAlertStyle::Alert => Self::Persistent,
                UNAlertStyle::Banner => Self::Temporary,
                // Allowed, but only in the Notification Center, never on the desktop.
                _ => Self::Off,
            },
            _ => Self::Unknown,
        }
    }

    /// Parses a permission name as a debug build's switch writes it.
    pub fn from_name(name: &str) -> Option<Self> {
        match name {
            "persistent" => Some(Self::Persistent),
            "temporary" => Some(Self::Temporary),
            "off" => Some(Self::Off),
            "not_asked" => Some(Self::NotAsked),
            _ => None,
        }
    }
}

/// The page's launch notice when reminders could vanish; the fix is a button in Settings → Diagnostics.
pub fn launch_notice(permission: Permission) -> Option<String> {
    let problem = match permission {
        Permission::Temporary => {
            "Daybook’s notifications are set to Temporary, so a reminder disappears while you’re away."
        }
        Permission::Off => "Daybook’s notifications are off, so reminders can’t reach you.",
        Permission::NotAsked => {
            "Daybook may not post notifications yet, so reminders can’t reach you."
        }
        Permission::Persistent | Permission::Unknown => return None,
    };
    Some(format!(
        "{problem} Settings → Diagnostics → Notifications helps you choose Persistent."
    ))
}

/// System Settings → Notifications → the app with this bundle identifier.
pub fn settings_url(bundle_id: &str) -> String {
    format!("x-apple.systempreferences:com.apple.Notifications-Settings.extension?id={bundle_id}")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_allowed_status_maps_by_its_alert_style() {
        for status in [
            UNAuthorizationStatus::Authorized,
            UNAuthorizationStatus::Provisional,
            UNAuthorizationStatus::Ephemeral,
        ] {
            for (style, expected) in [
                (UNAlertStyle::Alert, Permission::Persistent),
                (UNAlertStyle::Banner, Permission::Temporary),
                (UNAlertStyle::None, Permission::Off),
            ] {
                assert_eq!(
                    Permission::from_settings(status, style),
                    expected,
                    "{status:?} {style:?}"
                );
            }
        }
    }

    #[test]
    fn denied_is_off_and_not_determined_is_not_asked_for_every_style() {
        for style in [
            UNAlertStyle::None,
            UNAlertStyle::Banner,
            UNAlertStyle::Alert,
        ] {
            assert_eq!(
                Permission::from_settings(UNAuthorizationStatus::Denied, style),
                Permission::Off,
                "{style:?}"
            );
            assert_eq!(
                Permission::from_settings(UNAuthorizationStatus::NotDetermined, style),
                Permission::NotAsked,
                "{style:?}"
            );
        }
    }

    #[test]
    fn a_pretended_permission_is_read_from_its_name() {
        for (name, expected) in [
            ("persistent", Some(Permission::Persistent)),
            ("temporary", Some(Permission::Temporary)),
            ("off", Some(Permission::Off)),
            ("not_asked", Some(Permission::NotAsked)),
            ("unknown", None),
            ("Persistent", None),
            ("", None),
        ] {
            assert_eq!(Permission::from_name(name), expected, "{name}");
        }
    }

    #[test]
    fn the_launch_notice_appears_only_when_reminders_could_vanish() {
        for (permission, expected) in [
            (Permission::Persistent, false),
            (Permission::Temporary, true),
            (Permission::Off, true),
            (Permission::NotAsked, true),
            (Permission::Unknown, false),
        ] {
            let notice = launch_notice(permission);
            assert_eq!(notice.is_some(), expected, "{permission:?}");
            if let Some(text) = notice {
                assert!(text.contains("Settings → Diagnostics"), "{permission:?}");
            }
        }
    }

    #[test]
    fn the_temporary_notice_names_the_temporary_style() {
        let text = launch_notice(Permission::Temporary).unwrap();
        assert!(text.contains("Temporary"));
    }

    #[test]
    fn the_settings_url_points_at_the_apps_notification_page() {
        assert_eq!(
            settings_url("com.example.daybook"),
            "x-apple.systempreferences:com.apple.Notifications-Settings.extension?id=com.example.daybook"
        );
    }
}
