//! The detectors' questions to the Mac: `lsappinfo`, `pgrep`, `pmset` and `ps` (no permission needed),
//! the window server, browser tabs through AppleScript (Automation) and window titles through
//! Accessibility. Blocking.

use std::collections::{HashMap, HashSet};
use std::path::Path;
use std::ptr::NonNull;
use std::sync::Mutex;
use std::time::Duration;

use objc2::msg_send;
use objc2::rc::{Retained, autoreleasepool};
use objc2::runtime::AnyObject;
use objc2_app_kit::NSRunningApplication;
use objc2_application_services::{AXError, AXUIElement};
use objc2_core_foundation::{CFArray, CFRetained, CFString, CFType};
use objc2_core_graphics::{CGWindowListCopyWindowInfo, CGWindowListOption, kCGNullWindowID};
use objc2_foundation::NSString;

use super::access;
use super::checks::{
    automation_refused, bundle_path, microphone_pids, parse_tabs, running_bundle_ids,
    runs_from_bundle, webrtc_pids,
};
use super::detect::{Missing, Probe, ProbeError};
use crate::lock::MutexExt;
use crate::process::{self, Output};

const LIST_TIMEOUT: Duration = Duration::from_secs(5);
const SCRIPT_TIMEOUT: Duration = Duration::from_secs(8);
/// A hung app must not stall the check; a busy one in a call may take a moment.
const AX_TIMEOUT_SECONDS: f32 = 2.0;
/// Teams shows a window on this level only during a call, on any Space.
const TEAMS_CALL_LAYER: f64 = 19.0;
const TEAMS_OWNER: &str = "Microsoft Teams";

/// Its argument is the browser's bundle id.
const TABS_JXA: &str = r#"function run(argv) {
  var browser = Application(argv[0]);
  if (!browser.running()) return "{}";
  return JSON.stringify({ urls: browser.windows.tabs.url(), titles: browser.windows.tabs.title() });
}"#;

fn run(program: &str, args: &[&str], timeout: Duration) -> Result<Output, String> {
    let args: Vec<String> = args.iter().map(|arg| arg.to_string()).collect();
    process::run(Path::new(program), &args, timeout).map_err(|e| e.to_string())
}

/// Where each app is installed, from Launch Services; cached per bundle id.
#[derive(Default)]
pub struct MacProbe {
    bundle_paths: Mutex<HashMap<String, String>>,
}

impl MacProbe {
    fn bundle_path(&self, bundle_id: &str) -> Option<String> {
        if let Some(known) = self.bundle_paths.lock_unpoisoned().get(bundle_id) {
            return Some(known.clone());
        }
        let args = ["info", "-only", "bundlepath", "-app", bundle_id];
        let output = run("/usr/bin/lsappinfo", &args, LIST_TIMEOUT).ok()?;
        let found = bundle_path(&output.stdout)?;
        self.bundle_paths
            .lock_unpoisoned()
            .insert(bundle_id.to_string(), found.clone());
        Some(found)
    }

    fn assertions(&self) -> Result<String, String> {
        let assertions = run("/usr/bin/pmset", &["-g", "assertions"], LIST_TIMEOUT)?;
        if !assertions.success {
            return Err(format!("pmset failed: {}", assertions.stderr.trim()));
        }
        Ok(assertions.stdout)
    }

    /// Whether one of the processes is the app or one of its helpers.
    fn any_from_bundle(&self, pids: &[u32], bundle_id: &str) -> Result<bool, String> {
        if pids.is_empty() {
            return Ok(false);
        }
        let Some(app_path) = self.bundle_path(bundle_id) else {
            return Ok(false);
        };
        let pids = pids
            .iter()
            .map(u32::to_string)
            .collect::<Vec<_>>()
            .join(",");
        // ps fails when none of the processes exists any more.
        let executables = run("/bin/ps", &["-o", "comm=", "-p", &pids], LIST_TIMEOUT)?;
        Ok(runs_from_bundle(&executables.stdout, &app_path))
    }
}

impl Probe for MacProbe {
    fn running(&self) -> Result<HashSet<String>, String> {
        let output = run("/usr/bin/lsappinfo", &["list"], LIST_TIMEOUT)?;
        if !output.success {
            return Err(format!("lsappinfo failed: {}", output.stderr.trim()));
        }
        Ok(running_bundle_ids(&output.stdout))
    }

    /// Zoom runs CptHost only while in a meeting; pgrep fails without a match.
    fn zoom_in_call(&self) -> Result<bool, String> {
        let output = run("/usr/bin/pgrep", &["-x", "CptHost"], LIST_TIMEOUT)?;
        match (output.success, output.stderr.trim()) {
            (true, _) => Ok(true),
            (false, "") => Ok(false),
            (false, error) => Err(format!("pgrep failed: {error}")),
        }
    }

    fn uses_microphone(&self, bundle_id: &str) -> Result<bool, String> {
        let pids = microphone_pids(&self.assertions()?);
        self.any_from_bundle(&pids, bundle_id)
    }

    fn browser_in_call(&self, bundle_id: &str) -> Result<bool, String> {
        let assertions = self.assertions()?;
        let mut pids = webrtc_pids(&assertions);
        pids.extend(microphone_pids(&assertions));
        self.any_from_bundle(&pids, bundle_id)
    }

    fn teams_call_window(&self) -> bool {
        autoreleasepool(|_| has_window(TEAMS_OWNER, TEAMS_CALL_LAYER))
    }

    fn browser_tabs(&self, bundle_id: &str) -> Result<(Vec<String>, Vec<String>), ProbeError> {
        let args = ["-l", "JavaScript", "-e", TABS_JXA, "--", bundle_id];
        let output =
            run("/usr/bin/osascript", &args, SCRIPT_TIMEOUT).map_err(ProbeError::Failed)?;
        if !output.success {
            if automation_refused(&output.stderr) {
                return Err(ProbeError::Missing(Missing::Automation));
            }
            let error = output.stderr.trim();
            return Err(ProbeError::Failed(format!(
                "Reading {bundle_id}'s tabs failed: {error}"
            )));
        }
        parse_tabs(&output.stdout).map_err(ProbeError::Failed)
    }

    fn window_titles(&self, bundle_id: &str) -> Result<Vec<String>, ProbeError> {
        if !access::is_trusted() {
            return Err(ProbeError::Missing(Missing::Accessibility));
        }
        autoreleasepool(|_| {
            let apps = NSRunningApplication::runningApplicationsWithBundleIdentifier(
                &NSString::from_str(bundle_id),
            );
            let Some(app) = apps.firstObject() else {
                return Ok(Vec::new());
            };
            ax_window_titles(app.processIdentifier())
        })
    }
}

/// An app without windows, or one that quit meanwhile, has none; a refused or timed-out request
/// (a hung app) is no answer, never "no windows".
fn windows_failure(error: AXError) -> Result<Vec<String>, ProbeError> {
    match error {
        AXError::NoValue | AXError::AttributeUnsupported | AXError::InvalidUIElement => {
            Ok(Vec::new())
        }
        AXError::APIDisabled => Err(ProbeError::Missing(Missing::Accessibility)),
        AXError::CannotComplete => Err(ProbeError::Failed(
            "The app didn't answer for its window titles in time".into(),
        )),
        other => Err(ProbeError::Failed(format!(
            "Reading the window titles failed (AXError {})",
            other.0
        ))),
    }
}

fn ax_window_titles(pid: i32) -> Result<Vec<String>, ProbeError> {
    // SAFETY: an application element of a live pid; attributes are read with a timeout.
    unsafe {
        let app = AXUIElement::new_application(pid);
        app.set_messaging_timeout(AX_TIMEOUT_SECONDS);
        let windows = match attribute(&app, "AXWindows") {
            Ok(windows) => windows,
            Err(error) => return windows_failure(error),
        };
        let Ok(windows) = windows.downcast::<CFArray>() else {
            return Err(ProbeError::Failed(
                "The app's windows came back as something else than a list".into(),
            ));
        };
        let windows: &CFArray<AXUIElement> = windows.cast_unchecked();
        Ok(windows
            .iter()
            .filter_map(|window| {
                let title = attribute(&window, "AXTitle").ok()?;
                title.downcast_ref::<CFString>().map(ToString::to_string)
            })
            .filter(|title| !title.is_empty())
            .collect())
    }
}

/// # Safety
/// `element` must be a valid accessibility element.
unsafe fn attribute(element: &AXUIElement, name: &str) -> Result<CFRetained<CFType>, AXError> {
    let mut value: *const CFType = std::ptr::null();
    // SAFETY: as the caller promises; `value` is an out pointer.
    let err = unsafe {
        element.copy_attribute_value(&CFString::from_str(name), NonNull::from(&mut value))
    };
    if err != AXError::Success {
        return Err(err);
    }
    NonNull::new(value.cast_mut())
        // SAFETY: a copied attribute value is owned by the caller.
        .map(|value| unsafe { CFRetained::from_raw(value) })
        .ok_or(AXError::NoValue)
}

/// Whether `owner` has a window on `layer`, on any Space (the window server; no permission needed).
fn has_window(owner: &str, layer: f64) -> bool {
    let Some(list) = CGWindowListCopyWindowInfo(CGWindowListOption::OptionAll, kCGNullWindowID)
    else {
        return false;
    };
    let list: *const CFArray = &*list;
    // SAFETY: a CFArray of CFDictionary is toll-free bridged to an NSArray of NSDictionary.
    let (windows, count): (&AnyObject, usize) = unsafe {
        let windows: &AnyObject = &*list.cast();
        (windows, msg_send![windows, count])
    };
    (0..count).any(|i| {
        // SAFETY: an element of the window list.
        let info: Retained<AnyObject> = unsafe { msg_send![windows, objectAtIndex: i] };
        text(&info, "kCGWindowOwnerName").as_deref() == Some(owner)
            && number(&info, "kCGWindowLayer") == Some(layer)
    })
}

fn object_for_key(dictionary: &AnyObject, key: &str) -> Option<Retained<AnyObject>> {
    let key = NSString::from_str(key);
    // SAFETY: `dictionary` is an NSDictionary keyed by strings.
    unsafe { msg_send![dictionary, objectForKey: &*key] }
}

fn number(dictionary: &AnyObject, key: &str) -> Option<f64> {
    // SAFETY: the window list holds NSNumbers under numeric keys.
    object_for_key(dictionary, key).map(|number| unsafe { msg_send![&number, doubleValue] })
}

fn text(dictionary: &AnyObject, key: &str) -> Option<String> {
    object_for_key(dictionary, key)?
        .downcast::<NSString>()
        .ok()
        .map(|text| text.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_app_without_windows_or_that_quit_has_no_window_titles() {
        for error in [
            AXError::NoValue,
            AXError::AttributeUnsupported,
            AXError::InvalidUIElement,
        ] {
            assert_eq!(windows_failure(error), Ok(Vec::new()), "{}", error.0);
        }
    }

    #[test]
    fn disabled_accessibility_is_a_missing_permission() {
        assert_eq!(
            windows_failure(AXError::APIDisabled),
            Err(ProbeError::Missing(Missing::Accessibility))
        );
    }

    #[test]
    fn an_app_that_does_not_answer_in_time_is_a_failure_not_no_windows() {
        assert_eq!(
            windows_failure(AXError::CannotComplete),
            Err(ProbeError::Failed(
                "The app didn't answer for its window titles in time".into()
            ))
        );
    }

    #[test]
    fn any_other_accessibility_error_is_a_failure_naming_its_code() {
        assert_eq!(
            windows_failure(AXError::Failure),
            Err(ProbeError::Failed(format!(
                "Reading the window titles failed (AXError {})",
                AXError::Failure.0
            )))
        );
    }
}
