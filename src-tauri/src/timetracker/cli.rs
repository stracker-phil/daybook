//! The real `timetracker` command line tool behind the `TimeTracker` trait, and its running `watch`.

use std::io::{BufRead, BufReader, Lines};
use std::path::{Path, PathBuf};
use std::process::ChildStdout;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use burrow_core::process::{Run, Running};

use super::client::{RawReply, RunFailure, TIMEOUT, TimeTracker, Watch, changes_data};
use super::logged;
use super::reply::TtProject;
use crate::lock::MutexExt;
use crate::process::{self, RunError};

/// A debug build talks to the stand-in next to the demo scripts, never the owner's TimeTracker (ADR 0033); a
/// path in the settings still wins.
pub const DEFAULT_PATH: &str = if cfg!(debug_assertions) {
    concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../scripts/dev/demo/timetracker"
    )
} else {
    "~/.local/bin/timetracker"
};

/// The tool at `path`; empty is the default, `~/` is the home folder.
pub fn resolve_path(path: &str) -> PathBuf {
    let path = path.trim();
    let path = if path.is_empty() { DEFAULT_PATH } else { path };
    match (path.strip_prefix("~/"), std::env::home_dir()) {
        (Some(rest), Some(home)) => home.join(rest),
        _ => PathBuf::from(path),
    }
}

/// The real tool. A debug build only logs commands that change data and answers as if they ran.
pub struct Cli {
    path: PathBuf,
    dry_run: bool,
    /// TimeTracker's project ids and names, for the action log.
    names: Vec<(String, String)>,
    /// The running `watch`, so quitting can end it.
    watching: Arc<Mutex<Option<Running>>>,
}

impl Cli {
    pub fn new(path: PathBuf, watching: Arc<Mutex<Option<Running>>>) -> Self {
        Self {
            path,
            dry_run: cfg!(debug_assertions),
            names: Vec::new(),
            watching,
        }
    }

    /// Names projects in the action log.
    pub fn with_names(mut self, projects: &[TtProject]) -> Self {
        self.names = projects
            .iter()
            .map(|project| (project.id.clone(), project.name.clone()))
            .collect();
        self
    }

    fn name_of(&self, id: &str) -> Option<String> {
        self.names
            .iter()
            .find(|(known, _)| known == id)
            .map(|(_, name)| name.clone())
    }

    pub fn path(&self) -> &Path {
        &self.path
    }
}

impl TimeTracker for Cli {
    fn run(&self, args: &[&str]) -> Result<RawReply, RunFailure> {
        let writes = changes_data(args);
        if self.dry_run && writes {
            let command: Vec<&str> = args
                .iter()
                .take(2)
                .take_while(|a| !a.starts_with('-'))
                .copied()
                .collect();
            log::info!("debug build: would run timetracker {}", command.join(" "));
            if !logged::is_quiet(args) {
                logged::log_write(args, |id| self.name_of(id), None);
            }
            return Ok(RawReply {
                code: Some(0),
                stdout: String::new(),
                stderr: String::new(),
            });
        }
        let owned: Vec<String> = args.iter().map(|arg| arg.to_string()).collect();
        let reply = match process::run(&self.path, &owned, TIMEOUT) {
            Ok(output) => Ok(RawReply {
                code: output.code,
                stdout: output.stdout,
                stderr: output.stderr,
            }),
            Err(RunError::Spawn { .. }) => Err(RunFailure::Missing),
            Err(RunError::Wait { .. } | RunError::TimedOut { .. }) => Err(RunFailure::TimedOut),
        };
        if writes && !logged::is_quiet(args) {
            logged::log_write(args, |id| self.name_of(id), Some(&reply));
        }
        reply
    }

    /// `watch` streams until it is stopped; stopping it stops its process group.
    fn watch(&self) -> Result<Box<dyn Watch>, RunFailure> {
        let mut running = Run::program(&self.path)
            .args(["watch", "--json"])
            .max_output(MAX_STDERR_BYTES)
            .start()
            .map_err(|_| RunFailure::Missing)?;
        let stdout = running.take_stdout().ok_or(RunFailure::Missing)?;
        *self.watching.lock_unpoisoned() = Some(running);
        Ok(Box::new(CliWatch {
            lines: BufReader::new(stdout).lines(),
            watching: Arc::clone(&self.watching),
        }))
    }
}

/// What `watch` says on stderr that is kept.
const MAX_STDERR_BYTES: usize = 64 * 1024;
/// How long an ended `watch` may take to exit before it is stopped.
const END_WAIT: Duration = Duration::from_secs(5);

struct CliWatch {
    lines: Lines<BufReader<ChildStdout>>,
    watching: Arc<Mutex<Option<Running>>>,
}

impl Watch for CliWatch {
    /// A line that isn't UTF-8 is skipped; only the end of the output ends the watch.
    fn next_line(&mut self) -> Option<String> {
        loop {
            match self.lines.next()? {
                Ok(line) => return Some(line),
                Err(e) if e.kind() == std::io::ErrorKind::InvalidData => {}
                Err(_) => return None,
            }
        }
    }

    fn end(self: Box<Self>) -> RawReply {
        let running = self.watching.lock_unpoisoned().take();
        let output = running.map(|running| running.finish(END_WAIT));
        RawReply {
            code: output.as_ref().and_then(|output| output.code),
            stdout: String::new(),
            stderr: output.map(|output| output.stderr).unwrap_or_default(),
        }
    }
}

/// Ends a running `watch` (Daybook quits, or the path changed): dropping it stops its group.
pub fn stop_watching(watching: &Mutex<Option<Running>>) {
    let running = watching.lock_unpoisoned().take();
    drop(running);
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Instant;

    #[test]
    fn recordings_and_suggestions_are_reads_that_a_debug_build_still_runs() {
        for args in [
            ["recordings", "2026-10-23", "--json"],
            ["suggestions", "2026-10-23", "--json"],
        ] {
            assert!(!changes_data(&args), "{args:?}");
        }
        #[cfg(debug_assertions)]
        {
            let cli = cli_at_nothing();
            for command in ["recordings", "suggestions"] {
                assert_eq!(
                    cli.run(&[command, "2026-10-23", "--json"]),
                    Err(RunFailure::Missing),
                    "{command}"
                );
            }
        }
    }

    #[test]
    fn an_empty_path_is_the_demo_stand_in_in_a_debug_build() {
        for path in ["", "   "] {
            let resolved = resolve_path(path);
            assert!(
                resolved.ends_with("scripts/dev/demo/timetracker"),
                "{path:?}: {resolved:?}"
            );
            assert!(resolved.exists(), "{path:?}: {resolved:?}");
            assert_ne!(
                resolved,
                std::env::home_dir().unwrap().join(".local/bin/timetracker"),
                "{path:?}"
            );
        }
    }

    #[test]
    fn a_path_starting_with_tilde_slash_is_under_the_home_folder() {
        let home = std::env::home_dir().unwrap();
        assert_eq!(resolve_path(" ~/bin/tt "), home.join("bin/tt"));
    }

    #[test]
    fn an_absolute_path_is_kept() {
        assert_eq!(
            resolve_path("/opt/tt/timetracker"),
            PathBuf::from("/opt/tt/timetracker")
        );
    }

    fn cli_at_nothing() -> Cli {
        Cli::new(
            PathBuf::from("/nonexistent/daybook-test/timetracker"),
            Arc::new(Mutex::new(None)),
        )
    }

    #[test]
    fn a_tool_that_is_not_there_is_missing_for_reads_and_watch() {
        let cli = cli_at_nothing();
        assert_eq!(cli.run(&["status", "--json"]), Err(RunFailure::Missing));
        assert!(matches!(cli.watch(), Err(RunFailure::Missing)));
    }

    #[cfg(debug_assertions)]
    #[test]
    fn a_debug_build_answers_writes_without_running_the_tool() {
        let cli = cli_at_nothing();
        assert_eq!(
            cli.run(&["timer", "start", "p1", "--note=x", "--json"]),
            Ok(RawReply {
                code: Some(0),
                stdout: String::new(),
                stderr: String::new(),
            })
        );
    }

    /// A `timetracker` stand-in in a temp folder that runs `body`.
    fn cli_running(body: &str) -> (tempfile::TempDir, Cli) {
        use std::os::unix::fs::PermissionsExt;
        let dir = tempfile::tempdir().unwrap();
        let tool = dir.path().join("timetracker");
        std::fs::write(&tool, format!("#!/bin/sh\n{body}\n")).unwrap();
        std::fs::set_permissions(&tool, std::fs::Permissions::from_mode(0o755)).unwrap();
        let cli = Cli::new(tool, Arc::new(Mutex::new(None)));
        (dir, cli)
    }

    fn lines_of(watch: &mut dyn Watch) -> Vec<String> {
        std::iter::from_fn(|| watch.next_line()).collect()
    }

    #[test]
    fn a_watch_ends_with_its_exit_code_and_at_most_64_kib_of_stderr() {
        let (_dir, cli) = cli_running(
            "echo '{\"kind\":\"timer\"}'; head -c 100000 /dev/zero | tr '\\0' e >&2; exit 3",
        );
        let mut watch = cli.watch().unwrap();

        assert_eq!(lines_of(watch.as_mut()), ["{\"kind\":\"timer\"}"]);
        let reply = watch.end();

        assert_eq!(reply.code, Some(3));
        assert_eq!(reply.stderr, "e".repeat(64 * 1024));
    }

    #[test]
    fn stop_watching_ends_a_running_watch_and_empties_its_slot() {
        let (_dir, cli) = cli_running("echo '{\"kind\":\"timer\"}'; sleep 60");
        let mut watch = cli.watch().unwrap();
        assert_eq!(watch.next_line().as_deref(), Some("{\"kind\":\"timer\"}"));
        assert!(cli.watching.lock_unpoisoned().is_some());

        stop_watching(&cli.watching);

        assert!(cli.watching.lock_unpoisoned().is_none());
        assert!(lines_of(watch.as_mut()).is_empty());
    }

    #[test]
    #[ignore = "waits for the end limit"]
    fn a_watch_that_closes_its_output_but_keeps_running_is_killed() {
        let (_dir, cli) = cli_running("exec 1>&-; sleep 60");
        let mut watch = cli.watch().unwrap();
        let started = Instant::now();

        assert!(lines_of(watch.as_mut()).is_empty());
        let reply = watch.end();

        assert_eq!(reply.code, None);
        assert!(started.elapsed() < Duration::from_secs(15));
    }

    #[test]
    #[ignore = "waits for the end limit"]
    fn stopping_a_watch_also_stops_the_processes_it_started() {
        let pids = tempfile::tempdir().unwrap();
        let pid_file = pids.path().join("grandchild.pid");
        let (_dir, cli) = cli_running(&format!(
            "exec 1>&-; sleep 60 & echo $! > '{}'; wait",
            pid_file.display()
        ));
        let mut watch = cli.watch().unwrap();

        assert!(lines_of(watch.as_mut()).is_empty());
        watch.end();

        let pid = std::fs::read_to_string(&pid_file)
            .unwrap()
            .trim()
            .to_string();
        let is_running = || {
            std::process::Command::new("/bin/kill")
                .args(["-0", &pid])
                .stderr(std::process::Stdio::null())
                .status()
                .unwrap()
                .success()
        };
        let deadline = Instant::now() + Duration::from_secs(3);
        while is_running() && Instant::now() < deadline {
            std::thread::sleep(Duration::from_millis(50));
        }
        assert!(!is_running(), "grandchild {pid} is still running");
    }
}
