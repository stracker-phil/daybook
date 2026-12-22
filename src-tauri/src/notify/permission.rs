//! What System Settings → Notifications allows Daybook, and what the owner is told about it (ADR 0057).
//! Pure; Burrow's `notifications` asks macOS.

pub use burrow_tauri::notifications::{Permission, settings_url};

/// A permission name as a debug build's switch writes it.
pub fn named(name: &str) -> Option<Permission> {
    match name {
        "persistent" => Some(Permission::Persistent),
        "temporary" => Some(Permission::Temporary),
        "off" => Some(Permission::Off),
        "not_asked" => Some(Permission::NotAsked),
        _ => None,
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

#[cfg(test)]
mod tests {
    use super::*;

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
            assert_eq!(named(name), expected, "{name}");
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
}
