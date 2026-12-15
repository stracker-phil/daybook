//! The overlay window as a non-activating `NSPanel` (Burrow's `panel`), like Spotlight: it takes the keyboard
//! without activating Daybook, so the app in front stays in front and closing never switches Spaces. The
//! rail's windows are panels that never become key (`make_inert_panel`). Every function runs on the main
//! thread with a live `NSWindow`.

use std::ffi::{CStr, c_void};

use burrow_tauri::panel::{Keyboard, Level, Panel, Spaces};

const OVERLAY_CLASS: &CStr = c"DaybookPanel";
const INERT_CLASS: &CStr = c"DaybookInertPanel";

/// Turns the window into the overlay panel, unseen until shown; one whose class has an unexpected layout
/// stays a plain window.
///
/// # Safety
/// `ns_window` is a live `NSWindow`, on the main thread.
pub unsafe fn make_panel(ns_window: *mut c_void) {
    // SAFETY: as the caller promises.
    let panel = unsafe { Panel::new(ns_window) };
    if panel.make(OVERLAY_CLASS, Keyboard::Takes) {
        panel.set_alpha(0.0);
    } else {
        log::warn!("The overlay stays a plain window: its class has an unexpected layout");
    }
}

/// Turns the window into a panel that never becomes key, so clicking it never activates Daybook.
///
/// # Safety
/// `ns_window` is a live `NSWindow`, on the main thread.
pub unsafe fn make_inert_panel(ns_window: *mut c_void, what: &str) -> bool {
    // SAFETY: as the caller promises.
    let made = unsafe { Panel::new(ns_window) }.make(INERT_CLASS, Keyboard::Never);
    if !made {
        log::warn!("{what} stays a plain window: its class has an unexpected layout");
    }
    made
}

/// Sticky: on every Space above normal windows. Otherwise it appears on the active Space (also over a
/// full-screen app) and stays there.
pub fn set_sticky(panel: &Panel, sticky: bool) {
    if sticky {
        panel.place(Spaces::All, Level::Floating);
    } else {
        panel.place(Spaces::Active, Level::PopUpMenu);
    }
}
