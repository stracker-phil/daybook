//! The messages a second `daybook` process sends the running app, and their answers.

use std::fmt;
use std::time::Duration;

use serde::{Deserialize, Serialize};

use crate::error::{AppError, ErrorKind};

/// Every request another process can make. Each CLI subcommand is one message; `remote::handle`
/// dispatches them.
#[derive(Serialize, Deserialize, Clone, Debug)]
#[cfg_attr(test, derive(PartialEq))]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum IpcMessage {
    /// Another launch: bring the window to the front unless `hidden`.
    Activate {
        #[serde(default)]
        hidden: bool,
    },
    Error {
        message: String,
    },
    /// Shows the window; `focus` also brings it to the front.
    Show {
        focus: bool,
    },
    Hide,
    Quit,
    Status,
    /// The `daybook` command's words; the app parses them and answers with a `CliReply`.
    Cli {
        words: Vec<String>,
        #[serde(default)]
        json: bool,
    },
    /// Runs JavaScript in the window (used by scripts/dev to drive the UI).
    #[cfg(debug_assertions)]
    Eval {
        js: String,
    },
}

impl IpcMessage {
    /// The message type for logs; never its contents (scripts).
    pub fn kind(&self) -> &'static str {
        match self {
            IpcMessage::Activate { .. } => "Activate",
            IpcMessage::Error { .. } => "Error",
            IpcMessage::Show { .. } => "Show",
            IpcMessage::Hide => "Hide",
            IpcMessage::Quit => "Quit",
            IpcMessage::Status => "Status",
            IpcMessage::Cli { .. } => "Cli",
            #[cfg(debug_assertions)]
            IpcMessage::Eval { .. } => "Eval",
        }
    }

    /// How long the sender waits for the answer: the command's words may wait for Slack or a command
    /// that takes a while.
    pub fn reply_timeout(&self) -> Duration {
        match self {
            IpcMessage::Cli { .. } => CLI_TIMEOUT,
            _ => TIMEOUT,
        }
    }
}

/// Why a request failed, as its sender sees it.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct IpcError {
    pub kind: ErrorKind,
    pub message: String,
}

impl IpcError {
    pub fn new(kind: ErrorKind, message: impl Into<String>) -> Self {
        Self {
            kind,
            message: message.into(),
        }
    }

    /// The answer to a line that is no message this build knows.
    pub fn unknown_request() -> Self {
        Self::new(
            ErrorKind::InvalidInput,
            "The running Daybook does not know this request; it may be older than this command",
        )
    }
}

impl fmt::Display for IpcError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.message)
    }
}

impl From<AppError> for IpcError {
    fn from(e: AppError) -> Self {
        Self::new(e.kind(), e.to_string())
    }
}

/// What handling a message produced: a JSON result, or an error for the sender.
pub type HandlerResult = Result<serde_json::Value, IpcError>;

/// How long either side waits for the other: a client to send its line, the running app to take a
/// launch or answer a request, a starting app to listen.
pub const TIMEOUT: Duration = Duration::from_secs(5);
const CLI_TIMEOUT: Duration = Duration::from_secs(30);

#[cfg(test)]
mod tests {
    use std::path::{Path, PathBuf};

    use burrow_core::instance::InstanceLock;
    use burrow_core::ipc::Handler;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::sync::mpsc;

    use super::*;

    #[test]
    fn messages_have_their_wire_shape() {
        let cases = vec![
            (
                IpcMessage::Activate { hidden: true },
                serde_json::json!({ "type": "activate", "hidden": true }),
            ),
            (
                IpcMessage::Error {
                    message: "boom".into(),
                },
                serde_json::json!({ "type": "error", "message": "boom" }),
            ),
            (
                IpcMessage::Show { focus: true },
                serde_json::json!({ "type": "show", "focus": true }),
            ),
            (IpcMessage::Hide, serde_json::json!({ "type": "hide" })),
            (IpcMessage::Quit, serde_json::json!({ "type": "quit" })),
            (IpcMessage::Status, serde_json::json!({ "type": "status" })),
        ];
        for (message, wire) in cases {
            assert_eq!(serde_json::to_value(&message).unwrap(), wire, "{wire}");
            assert_eq!(
                serde_json::from_value::<IpcMessage>(wire.clone()).unwrap(),
                message,
                "{wire}"
            );
        }
    }

    #[test]
    fn ipc_error_from_an_app_error_keeps_its_kind_and_display_text() {
        let cases = [
            (
                AppError::InvalidField {
                    field: "title".into(),
                    message: "must not be empty".into(),
                },
                IpcError::new(ErrorKind::InvalidInput, "`title`: must not be empty"),
            ),
            (
                AppError::Io("denied".into()),
                IpcError::new(ErrorKind::Io, "File error: denied"),
            ),
        ];
        for (error, expected) in cases {
            assert_eq!(IpcError::from(error.clone()), expected, "{error:?}");
        }
    }

    struct Answering {
        seen: mpsc::UnboundedSender<IpcMessage>,
    }

    impl Handler for Answering {
        type Message = IpcMessage;
        type Result = serde_json::Value;
        type Error = IpcError;

        fn kind(message: &IpcMessage) -> &'static str {
            message.kind()
        }

        async fn handle(&self, message: IpcMessage) -> HandlerResult {
            let _ = self.seen.send(message.clone());
            match message {
                IpcMessage::Error { message } => Err(IpcError::new(
                    ErrorKind::InvalidInput,
                    format!("failed: {message}"),
                )),
                other => Ok(serde_json::json!({ "handled": other.kind() })),
            }
        }

        fn malformed(&self) -> IpcError {
            IpcError::unknown_request()
        }
    }

    struct Served {
        socket: PathBuf,
        seen: mpsc::UnboundedReceiver<IpcMessage>,
        _lock: InstanceLock,
    }

    fn serve_answering(dir: &Path) -> Served {
        let socket = dir.join("test.sock");
        let lock = burrow_core::instance::lock(dir, "test.lock")
            .unwrap()
            .unwrap();
        let listener = burrow_core::ipc::bind(&socket, &lock).unwrap();
        let (seen_tx, seen) = mpsc::unbounded_channel();
        tokio::spawn(burrow_core::ipc::serve(
            listener,
            Answering { seen: seen_tx },
            TIMEOUT,
        ));
        Served {
            socket,
            seen,
            _lock: lock,
        }
    }

    async fn ask(socket: &Path, message: IpcMessage) -> Result<serde_json::Value, IpcError> {
        let socket = socket.to_path_buf();
        tokio::task::spawn_blocking(move || {
            burrow_core::ipc::request::<_, serde_json::Value, IpcError>(&socket, &message, TIMEOUT)
        })
        .await
        .unwrap()
        .unwrap()
        .expect("an instance is listening")
    }

    async fn raw_reply(socket: &Path, bytes: &[u8]) -> serde_json::Value {
        let mut stream = tokio::net::UnixStream::connect(socket).await.unwrap();
        stream.write_all(bytes).await.unwrap();
        let mut reply = String::new();
        stream.read_to_string(&mut reply).await.unwrap();
        serde_json::from_str(reply.trim()).unwrap()
    }

    #[tokio::test]
    async fn a_request_returns_the_handler_result() {
        let dir = tempfile::tempdir().unwrap();
        let served = serve_answering(dir.path());

        let result = ask(&served.socket, IpcMessage::Activate { hidden: false }).await;

        assert_eq!(result, Ok(serde_json::json!({ "handled": "Activate" })));
    }

    #[tokio::test]
    async fn a_cli_request_reaches_the_handler_with_its_words() {
        let dir = tempfile::tempdir().unwrap();
        let mut served = serve_answering(dir.path());
        let message = IpcMessage::Cli {
            words: vec!["todos".into(), "list".into()],
            json: true,
        };

        let result = ask(&served.socket, message.clone()).await;

        assert_eq!(result, Ok(serde_json::json!({ "handled": "Cli" })));
        assert_eq!(served.seen.recv().await, Some(message));
    }

    #[tokio::test]
    async fn a_failing_request_returns_the_handler_error() {
        let dir = tempfile::tempdir().unwrap();
        let served = serve_answering(dir.path());

        let result = ask(
            &served.socket,
            IpcMessage::Error {
                message: "x".into(),
            },
        )
        .await;

        assert_eq!(
            result,
            Err(IpcError::new(ErrorKind::InvalidInput, "failed: x"))
        );
    }

    #[tokio::test]
    async fn a_failed_reply_carries_the_error_kind_and_message_on_the_wire() {
        let dir = tempfile::tempdir().unwrap();
        let served = serve_answering(dir.path());

        let reply = raw_reply(
            &served.socket,
            b"{\"id\":\"7\",\"message\":{\"type\":\"error\",\"message\":\"x\"}}\n",
        )
        .await;

        assert_eq!(
            reply,
            serde_json::json!({
                "id": "7",
                "ok": false,
                "result": null,
                "error": { "kind": "invalid_input", "message": "failed: x" }
            })
        );
    }

    #[tokio::test]
    async fn a_malformed_line_gets_the_unknown_request_error_and_reaches_no_handler() {
        let dir = tempfile::tempdir().unwrap();
        let mut served = serve_answering(dir.path());

        let reply = raw_reply(&served.socket, b"{\"type\": nope\n").await;

        assert_eq!(
            reply,
            serde_json::json!({
                "id": "",
                "ok": false,
                "result": null,
                "error": serde_json::to_value(IpcError::unknown_request()).unwrap()
            })
        );
        assert_eq!(IpcError::unknown_request().kind, ErrorKind::InvalidInput);

        ask(&served.socket, IpcMessage::Hide).await.unwrap();
        assert_eq!(served.seen.recv().await, Some(IpcMessage::Hide));
    }

    #[tokio::test]
    async fn a_request_with_an_unknown_message_type_gets_the_unknown_request_error_under_its_id() {
        let dir = tempfile::tempdir().unwrap();
        let mut served = serve_answering(dir.path());

        let reply = raw_reply(
            &served.socket,
            b"{\"id\":\"7\",\"message\":{\"type\":\"teleport\"}}\n",
        )
        .await;

        assert_eq!(
            reply,
            serde_json::json!({
                "id": "7",
                "ok": false,
                "result": null,
                "error": { "kind": "invalid_input", "message": IpcError::unknown_request().message }
            })
        );

        ask(&served.socket, IpcMessage::Hide).await.unwrap();
        assert_eq!(served.seen.recv().await, Some(IpcMessage::Hide));
    }

    #[test]
    fn only_the_cli_request_waits_thirty_seconds_for_its_reply() {
        let cli = IpcMessage::Cli {
            words: vec![],
            json: false,
        };
        assert_eq!(cli.reply_timeout(), Duration::from_secs(30));
        for message in [
            IpcMessage::Activate { hidden: false },
            IpcMessage::Error {
                message: "x".into(),
            },
            IpcMessage::Show { focus: false },
            IpcMessage::Hide,
            IpcMessage::Quit,
            IpcMessage::Status,
        ] {
            assert_eq!(
                message.reply_timeout(),
                Duration::from_secs(5),
                "{message:?}"
            );
        }
    }

    #[test]
    fn activate_without_hidden_deserializes_as_not_hidden() {
        let message: IpcMessage = serde_json::from_str(r#"{"type":"activate"}"#).unwrap();
        assert_eq!(message, IpcMessage::Activate { hidden: false });
    }
}
