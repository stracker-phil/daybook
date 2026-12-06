//! What a launch or a deep link leaves for the page, held in Burrow's `LaunchQueue` until the page
//! listens (`useLaunchEvents` calls `launch_listen`); a page that loads again holds it once more.

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};
use ts_rs::TS;

use crate::events::LAUNCH_EVENT;
use crate::ipc::IpcMessage;
use crate::state::AppState;
use crate::window;

/// Something the page acts on once it listens: from the launch that started the app, a later launch,
/// or a deep link.
#[derive(Serialize, Debug, Clone, PartialEq, TS)]
#[ts(export, export_to = "src/api/types.gen.ts")]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum LaunchEvent {
    Error {
        message: String,
    },
    /// Something the user should know that went fine, such as a data migration.
    Notice {
        message: String,
    },
    Activate,
}

impl LaunchEvent {
    /// What a launch message asks of the page; `None` for a hidden activation and the CLI's requests.
    pub fn from_message(message: IpcMessage) -> Option<Self> {
        match message {
            IpcMessage::Error { message } => Some(Self::Error { message }),
            IpcMessage::Activate { hidden: false } | IpcMessage::Show { .. } => {
                Some(Self::Activate)
            }
            _ => None,
        }
    }
}

pub type LaunchQueue = burrow_core::launch::LaunchQueue<LaunchEvent>;

/// Holds `event` for the page while the app is still being built: no page listens yet, so nothing is
/// delivered here.
pub fn hold_for_page(queue: &LaunchQueue, event: LaunchEvent) {
    queue.send(event, |_| {});
}

/// Also shows the window, except for a hidden activation.
pub fn queue(handle: &AppHandle, message: IpcMessage) {
    let show = !matches!(message, IpcMessage::Activate { hidden: true });
    if let Some(event) = LaunchEvent::from_message(message) {
        send(handle, event);
    }
    if show {
        window::show_main(handle);
    }
}

/// Hands the page an event without touching the window.
pub fn send(handle: &AppHandle, event: LaunchEvent) {
    launches(handle).send(event, |event| deliver(handle, event));
}

/// The page listens: what was held reaches it in order.
pub fn listen(handle: &AppHandle) {
    launches(handle).listen(|event| deliver(handle, event));
}

/// The main window's page is loading again: events wait for its next `listen`.
pub fn hold(handle: &AppHandle) {
    launches(handle).hold();
}

fn launches(handle: &AppHandle) -> &LaunchQueue {
    &handle.state::<AppState>().inner().launches
}

fn deliver(handle: &AppHandle, event: LaunchEvent) {
    if let Err(e) = handle.emit_to(window::MAIN, LAUNCH_EVENT, event) {
        log::warn!("Couldn't hand the page a launch event: {e}");
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_launch_message_maps_to_what_the_page_does() {
        let mut cases = vec![
            (
                IpcMessage::Error {
                    message: "boom".into(),
                },
                Some(LaunchEvent::Error {
                    message: "boom".into(),
                }),
            ),
            (
                IpcMessage::Activate { hidden: false },
                Some(LaunchEvent::Activate),
            ),
            (
                IpcMessage::Show { focus: true },
                Some(LaunchEvent::Activate),
            ),
            (
                IpcMessage::Show { focus: false },
                Some(LaunchEvent::Activate),
            ),
            (IpcMessage::Activate { hidden: true }, None),
            (IpcMessage::Hide, None),
            (IpcMessage::Quit, None),
            (IpcMessage::Status, None),
            (
                IpcMessage::Cli {
                    words: vec!["status".into()],
                    json: false,
                },
                None,
            ),
        ];
        #[cfg(debug_assertions)]
        cases.push((IpcMessage::Eval { js: "1 + 1".into() }, None));
        for (message, expected) in cases {
            assert_eq!(
                LaunchEvent::from_message(message.clone()),
                expected,
                "{message:?}"
            );
        }
    }

    #[test]
    fn launch_events_serialize_with_a_type_tag() {
        assert_eq!(
            serde_json::to_value(LaunchEvent::Notice {
                message: "Moved your data".into()
            })
            .unwrap(),
            serde_json::json!({ "type": "notice", "message": "Moved your data" })
        );
        assert_eq!(
            serde_json::to_value(LaunchEvent::Error {
                message: "boom".into()
            })
            .unwrap(),
            serde_json::json!({ "type": "error", "message": "boom" })
        );
        assert_eq!(
            serde_json::to_value(LaunchEvent::Activate).unwrap(),
            serde_json::json!({ "type": "activate" })
        );
    }
}
