//! The `taskboard` tool: opens an issue in Taskboard, which starts when it isn't running, and names the issue
//! open in it. A debug build opens the debug Taskboard through its link scheme instead (`DebugTaskboard`,
//! ADR 0033).

use std::path::{Path, PathBuf};
use std::time::Duration;

use super::key::exact_issue_key;
use crate::error::AppError;
use crate::process;

const TOOL: &str = "taskboard";
/// Long enough for Taskboard to start.
const TIMEOUT: Duration = Duration::from_secs(10);
/// Short: the activity overlay waits for the answer.
const CURRENT_TIMEOUT: Duration = Duration::from_secs(2);
/// Bounds what stray output costs before the key check.
const MAX_CURRENT_LEN: usize = 32;

/// Why Taskboard didn't open an issue.
#[derive(Debug, Clone, PartialEq)]
pub enum Failure {
    Missing,
    Failed(String),
}

/// Something that shows an issue by its key; `Taskboard`, or a fake in tests.
pub trait IssueApp {
    fn open(&self, key: &str) -> Result<(), Failure>;
}

pub struct Taskboard {
    folders: Vec<PathBuf>,
}

impl Default for Taskboard {
    fn default() -> Self {
        Self::new(process::user_tool_folders())
    }
}

impl Taskboard {
    pub fn new(folders: Vec<PathBuf>) -> Self {
        Self { folders }
    }

    pub fn is_installed(&self) -> bool {
        process::find_tool(&self.folders, TOOL).is_some()
    }

    /// The issue open in Taskboard (`taskboard current`); `None` when it shows none, isn't running, or the
    /// tool is missing or fails.
    pub fn current(&self) -> Option<String> {
        let tool = process::find_tool(&self.folders, TOOL)?;
        process::run(&tool, &["current".to_string()], CURRENT_TIMEOUT)
            .map_err(AppError::from)
            .inspect_err(|e| log::warn!("Couldn't ask Taskboard for its issue ({:?})", e.kind()))
            .ok()
            .filter(|output| output.success)
            .and_then(|output| current_key(&output.stdout))
    }
}

/// The key in what `taskboard current` printed: one issue key or nothing.
pub fn current_key(output: &str) -> Option<String> {
    let text = output.trim();
    if text.len() > MAX_CURRENT_LEN {
        return None;
    }
    exact_issue_key(text)
}

impl IssueApp for Taskboard {
    fn open(&self, key: &str) -> Result<(), Failure> {
        let tool = process::find_tool(&self.folders, TOOL).ok_or(Failure::Missing)?;
        let args = ["open".to_string(), key.to_string()];
        let output =
            process::run(&tool, &args, TIMEOUT).map_err(|e| Failure::Failed(e.to_string()))?;
        if output.success {
            return Ok(());
        }
        let said = [output.stderr.trim(), output.stdout.trim()]
            .into_iter()
            .find(|text| !text.is_empty());
        Err(Failure::Failed(said.map_or_else(
            || format!("Taskboard couldn't open {key}."),
            str::to_string,
        )))
    }
}

/// The debug Taskboard, reached through its link scheme so a debug build never opens the owner's Taskboard.
pub struct DebugTaskboard;

/// The link that shows `key` in the debug Taskboard.
pub fn debug_issue_link(key: &str) -> String {
    const KEY: &percent_encoding::AsciiSet = &percent_encoding::NON_ALPHANUMERIC.remove(b'-');
    let key = percent_encoding::utf8_percent_encode(key, KEY);
    format!("taskboard-debug://issue/{key}")
}

impl IssueApp for DebugTaskboard {
    fn open(&self, key: &str) -> Result<(), Failure> {
        let output = process::run(
            Path::new("/usr/bin/open"),
            &[debug_issue_link(key)],
            TIMEOUT,
        )
        .map_err(|e| Failure::Failed(e.to_string()))?;
        // `open` fails when no app claims the scheme: the debug Taskboard was never built.
        if output.success {
            Ok(())
        } else {
            Err(Failure::Missing)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::os::unix::fs::PermissionsExt;

    fn taskboard_with(script: &str, mode: u32) -> (tempfile::TempDir, Taskboard) {
        let dir = tempfile::tempdir().unwrap();
        let tool = dir.path().join("taskboard");
        std::fs::write(&tool, script).unwrap();
        std::fs::set_permissions(&tool, std::fs::Permissions::from_mode(mode)).unwrap();
        let taskboard = Taskboard::new(vec![dir.path().to_path_buf()]);
        (dir, taskboard)
    }

    fn script(body: &str) -> (tempfile::TempDir, Taskboard) {
        taskboard_with(&format!("#!/bin/sh\n{body}\n"), 0o755)
    }

    #[test]
    fn the_current_issue_is_the_key_the_tool_prints_in_capitals() {
        let (_dir, taskboard) = script("echo acme-42");

        assert_eq!(taskboard.current(), Some("ACME-42".to_string()));
    }

    #[test]
    fn the_tool_is_asked_for_current_with_no_other_argument() {
        let (_dir, taskboard) =
            script(r#"[ "$1" = current ] && [ $# -eq 1 ] && echo QRS-1 || echo wrong"#);

        assert_eq!(taskboard.current(), Some("QRS-1".to_string()));
    }

    #[test]
    fn no_current_issue_without_the_tool() {
        let dir = tempfile::tempdir().unwrap();
        let taskboard = Taskboard::new(vec![dir.path().to_path_buf()]);

        assert_eq!(taskboard.current(), None);
    }

    #[test]
    fn no_current_issue_when_the_tool_prints_nothing() {
        let (_dir, taskboard) = script("exit 0");

        assert_eq!(taskboard.current(), None);
    }

    #[test]
    fn no_current_issue_when_the_tool_fails_even_with_a_key_on_stdout() {
        let (_dir, taskboard) = script("echo ACME-42\nexit 1");

        assert_eq!(taskboard.current(), None);
    }

    #[test]
    fn no_current_issue_when_the_tool_prints_something_else() {
        let (_dir, taskboard) = script("echo 'not a key'");

        assert_eq!(taskboard.current(), None);
    }

    #[test]
    fn the_key_of_an_output_is_trimmed_and_must_be_the_only_thing_in_it() {
        let too_long = format!("ACME-{}", "1".repeat(28));
        let longest = format!("ACME-{}", "1".repeat(27));
        for (output, expected) in [
            ("ACME-42\n", Some("ACME-42".to_string())),
            ("  qrs-1  \n", Some("QRS-1".to_string())),
            (longest.as_str(), Some(longest.to_uppercase())),
            (too_long.as_str(), None),
            ("", None),
            ("ACME-42\nQRS-1\n", None),
            ("42", None),
        ] {
            assert_eq!(current_key(output), expected, "{output:?}");
        }
    }

    #[test]
    fn the_debug_link_keeps_the_dash_of_an_issue_key() {
        assert_eq!(debug_issue_link("NW-12"), "taskboard-debug://issue/NW-12");
    }

    #[test]
    fn the_debug_link_encodes_a_key_so_it_stays_one_path_segment() {
        for (key, expected) in [
            ("NW 12", "taskboard-debug://issue/NW%2012"),
            ("NW/12", "taskboard-debug://issue/NW%2F12"),
        ] {
            assert_eq!(debug_issue_link(key), expected, "{key}");
        }
    }

    #[test]
    fn without_the_tool_taskboard_is_missing() {
        let dir = tempfile::tempdir().unwrap();
        let taskboard = Taskboard::new(vec![dir.path().to_path_buf()]);

        assert!(!taskboard.is_installed());
        assert_eq!(taskboard.open("QRS-1"), Err(Failure::Missing));
    }

    #[test]
    fn a_file_without_an_execute_bit_is_not_installed() {
        let (_dir, taskboard) = taskboard_with("#!/bin/sh\nexit 0\n", 0o644);

        assert!(!taskboard.is_installed());
        assert_eq!(taskboard.open("QRS-1"), Err(Failure::Missing));
    }

    #[test]
    fn a_tool_that_exits_cleanly_has_opened_the_issue() {
        let (_dir, taskboard) = script("exit 0");

        assert!(taskboard.is_installed());
        assert_eq!(taskboard.open("QRS-1"), Ok(()));
    }

    #[test]
    fn the_tool_is_called_with_open_and_the_key() {
        let (_dir, taskboard) = script(r#"[ "$1" = open ] && [ "$2" = QRS-1 ] && [ $# -eq 2 ]"#);

        assert_eq!(taskboard.open("QRS-1"), Ok(()));
        assert!(taskboard.open("QRS-2").is_err());
    }

    #[test]
    fn a_failure_is_reported_with_what_the_tool_said_on_stderr() {
        let (_dir, taskboard) = script("echo 'No issue QRS-1' >&2\nexit 1");

        assert_eq!(
            taskboard.open("QRS-1"),
            Err(Failure::Failed("No issue QRS-1".into()))
        );
    }

    #[test]
    fn a_failure_falls_back_to_stdout_when_stderr_is_empty() {
        let (_dir, taskboard) = script("echo 'Not running'\nexit 1");

        assert_eq!(
            taskboard.open("QRS-1"),
            Err(Failure::Failed("Not running".into()))
        );
    }

    #[test]
    fn a_silent_failure_names_the_issue_that_didnt_open() {
        let (_dir, taskboard) = script("exit 1");

        assert_eq!(
            taskboard.open("QRS-1"),
            Err(Failure::Failed("Taskboard couldn't open QRS-1.".into()))
        );
    }
}
