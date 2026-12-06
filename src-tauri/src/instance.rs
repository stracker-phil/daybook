//! A new process and the running Daybook: handing a launch over or taking the instance lock, and
//! asking the running app on behalf of a subcommand.

use std::path::Path;

use burrow_core::instance::{self, InstanceLock, Launch, LaunchError, Timeouts};
use burrow_core::ipc;

use crate::cli::reply::CliReply;
use crate::ipc::{IpcError, IpcMessage, TIMEOUT};
use crate::{cli, fail};

const LOCK_NAME: &str = "daybook.lock";
const TIMEOUTS: Timeouts = Timeouts {
    reply: TIMEOUT,
    startup: TIMEOUT,
};

/// Exits with `exit_code` when a running instance takes the message; otherwise returns the instance
/// lock, held for the app's lifetime so two launches that both find no listener can't both start. Exits
/// when the lock cannot be taken at all: without it a second process could open and repair the data
/// beside the owner.
pub fn forward_or_lock(
    config_dir: &Path,
    socket: &Path,
    message: &IpcMessage,
    exit_code: i32,
) -> InstanceLock {
    match instance::forward_or_lock(config_dir, LOCK_NAME, socket, message, TIMEOUTS) {
        Ok(Launch::Forwarded) => std::process::exit(exit_code),
        Ok(Launch::Owner(lock)) => lock,
        Err(LaunchError::Rejected) => fail("The running Daybook did not accept the request"),
        Err(LaunchError::Unreachable(e)) => {
            fail(&format!("Could not reach the running Daybook: {e}"))
        }
        Err(LaunchError::Lock(e)) => fail(&format!("Cannot lock the Daybook instance: {e}")),
        Err(LaunchError::NoAnswer) => fail("Another Daybook is starting but does not answer"),
    }
}

/// The instance lock alone (`dev seed`); `None` while another process holds it.
#[cfg(debug_assertions)]
pub fn lock(config_dir: &Path) -> std::io::Result<Option<InstanceLock>> {
    instance::lock(config_dir, LOCK_NAME)
}

/// Asks the running app; `None` when nothing listens. Exits when it can't be asked.
fn request<R: serde::de::DeserializeOwned>(
    socket: &Path,
    message: &IpcMessage,
) -> Option<Result<R, IpcError>> {
    match ipc::request(socket, message, message.reply_timeout()) {
        Ok(outcome) => outcome,
        Err(e) if ipc::is_unusable_reply(&e) => fail(
            "The running Daybook did not answer the request; it may be older than this command",
        ),
        Err(e) => fail(&format!("Could not reach the running Daybook: {e}")),
    }
}

/// Sends a subcommand's message to the running app and prints its answer; returns the exit code, or
/// `None` when nothing listens.
pub fn ask(socket: &Path, message: &IpcMessage, json: bool) -> Option<i32> {
    match request::<serde_json::Value>(socket, message)? {
        Ok(result) => {
            print_result(message, &result, json);
            Some(0)
        }
        Err(error) => {
            print_error(&error, json);
            Some(1)
        }
    }
}

/// Hands the command's words to the running app and prints its answer; returns the exit code, or
/// `None` when nothing listens.
pub fn ask_words(socket: &Path, words: Vec<String>, json: bool) -> Option<i32> {
    let reply: CliReply = match request(socket, &IpcMessage::Cli { words, json })? {
        Ok(reply) => reply,
        Err(error) => {
            print_error(&error, json);
            return Some(1);
        }
    };
    if !reply.stdout.is_empty() {
        println!("{}", reply.stdout);
    }
    if !reply.stderr.is_empty() {
        eprintln!("{}", reply.stderr);
    }
    Some(reply.code)
}

fn print_error(error: &IpcError, json: bool) {
    if json {
        println!("{}", serde_json::to_value(error).unwrap_or_default());
    } else {
        eprintln!("{}", error.message);
    }
}

fn print_result(message: &IpcMessage, result: &serde_json::Value, json: bool) {
    if json {
        if !result.is_null() {
            println!("{result}");
        }
        return;
    }
    match cli::reply::render(message, result) {
        Ok(Some(text)) => println!("{text}"),
        Ok(None) => {}
        Err(e) => fail(&e),
    }
}
