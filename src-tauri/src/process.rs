//! Runs other programs through `burrow_core::process`: a time limit, the usual tool folders on the `PATH`,
//! capped output, and the whole process group stopped on a timeout.

use std::path::Path;
use std::time::Duration;

use burrow_core::process::Run;
pub use burrow_core::process::{
    Output, RunError, find_tool, is_executable, path_with_tools, stop_all, user_tool_folders,
};

pub fn run(program: &Path, args: &[String], timeout: Duration) -> Result<Output, RunError> {
    Run::program(program).args(args).timeout(timeout).run()
}

/// Through `zsh -l -c`, for the user's own `PATH`.
pub fn run_in_login_shell(command: &str, timeout: Duration) -> Result<Output, RunError> {
    Run::login_shell(command).timeout(timeout).run()
}

#[cfg(test)]
mod tests {
    use std::path::PathBuf;
    use std::time::Instant;

    use super::*;

    fn sh(script: &str, timeout: Duration) -> Result<Output, RunError> {
        run(
            Path::new("/bin/sh"),
            &["-c".to_string(), script.to_string()],
            timeout,
        )
    }

    #[test]
    fn a_command_that_succeeds_returns_its_stdout() {
        let output = run(
            Path::new("/bin/echo"),
            &["hello".to_string(), "there".to_string()],
            Duration::from_secs(5),
        )
        .unwrap();

        assert_eq!(
            output,
            Output {
                success: true,
                code: Some(0),
                stdout: "hello there\n".into(),
                stderr: String::new(),
                combined: "hello there\n".into(),
            }
        );
    }

    #[test]
    fn a_non_zero_exit_is_reported_with_its_stderr() {
        let output = sh("echo out; echo oops >&2; exit 3", Duration::from_secs(5)).unwrap();

        assert!(!output.success);
        assert_eq!(output.code, Some(3));
        assert_eq!(output.stdout, "out\n");
        assert_eq!(output.stderr, "oops\n");
        assert!(output.combined.contains("out\n"));
        assert!(output.combined.contains("oops\n"));
    }

    #[test]
    fn output_that_is_not_valid_utf8_keeps_its_valid_text() {
        let output = sh(
            r"printf 'before\325after\n'; printf 'err\325or\n' >&2",
            Duration::from_secs(5),
        )
        .unwrap();

        assert_eq!(output.stdout, "before\u{FFFD}after\n");
        assert_eq!(output.stderr, "err\u{FFFD}or\n");
    }

    #[test]
    fn a_command_past_its_timeout_is_killed_quickly() {
        let started = Instant::now();

        let result = run(
            Path::new("/bin/sleep"),
            &["30".to_string()],
            Duration::from_millis(100),
        );

        assert!(matches!(
            result,
            Err(RunError::TimedOut { timeout, .. }) if timeout == Duration::from_millis(100)
        ));
        assert!(started.elapsed() < Duration::from_secs(5));
    }

    #[test]
    fn a_background_child_holding_the_output_open_does_not_delay_the_result() {
        let started = Instant::now();

        let output = sh("sleep 30 & echo started", Duration::from_secs(2)).unwrap();

        assert_eq!(output.stdout, "started\n");
        assert!(output.success);
        assert!(started.elapsed() < Duration::from_secs(5));
    }

    #[test]
    fn a_command_past_its_timeout_with_a_child_of_its_own_is_stopped_quickly() {
        let started = Instant::now();

        let result = sh("sleep 30 & sleep 30", Duration::from_millis(200));

        assert!(matches!(result, Err(RunError::TimedOut { .. })));
        assert!(started.elapsed() < Duration::from_secs(5));
    }

    #[test]
    fn a_program_that_does_not_exist_fails_to_start() {
        let result = run(Path::new("/nonexistent/tool"), &[], Duration::from_secs(5));

        assert!(
            matches!(result, Err(RunError::Spawn { program, .. }) if program == "/nonexistent/tool")
        );
    }

    #[test]
    fn the_usual_tool_folders_are_on_the_path() {
        let output = sh("echo \"$PATH\"", Duration::from_secs(5)).unwrap();

        assert!(
            output
                .stdout
                .starts_with("/opt/homebrew/bin:/usr/local/bin:")
        );
    }

    #[test]
    fn only_regular_files_with_an_execute_bit_are_executable() {
        use std::os::unix::fs::PermissionsExt;
        let dir = tempfile::tempdir().unwrap();
        let tool = dir.path().join("tool");
        std::fs::write(&tool, "#!/bin/sh\n").unwrap();

        std::fs::set_permissions(&tool, std::fs::Permissions::from_mode(0o644)).unwrap();
        assert!(!is_executable(&tool));
        std::fs::set_permissions(&tool, std::fs::Permissions::from_mode(0o755)).unwrap();
        assert!(is_executable(&tool));
        assert!(!is_executable(dir.path()));
        assert!(!is_executable(&dir.path().join("missing")));
    }

    #[test]
    fn a_tool_is_found_in_the_first_folder_that_has_it_executable() {
        use std::os::unix::fs::PermissionsExt;
        let (first, second, third) = (
            tempfile::tempdir().unwrap(),
            tempfile::tempdir().unwrap(),
            tempfile::tempdir().unwrap(),
        );
        for (dir, mode) in [(&first, 0o644), (&second, 0o755), (&third, 0o755)] {
            let tool = dir.path().join("tool");
            std::fs::write(&tool, "#!/bin/sh\n").unwrap();
            std::fs::set_permissions(&tool, std::fs::Permissions::from_mode(mode)).unwrap();
        }
        let folders = vec![
            PathBuf::from("/nonexistent"),
            first.path().into(),
            second.path().into(),
            third.path().into(),
        ];

        assert_eq!(
            find_tool(&folders, "tool"),
            Some(second.path().join("tool"))
        );
        assert_eq!(find_tool(&folders, "other"), None);
        assert_eq!(find_tool(&[], "tool"), None);
    }
}
