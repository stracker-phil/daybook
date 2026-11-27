//! The real `timetracker` command line tool behind the `TimeTracker` trait, and its running `watch`.

use std::io::{BufRead, BufReader, Lines};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdout, Command, Stdio};
use std::sync::{Arc, Mutex};
use std::thread;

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
    watching: Arc<Mutex<Option<Child>>>,
}

impl Cli {
    pub fn new(path: PathBuf, watching: Arc<Mutex<Option<Child>>>) -> Self {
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
            log::info!("debug build: would run timetracker {}", args.join(" "));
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

    fn watch(&self) -> Result<Box<dyn Watch>, RunFailure> {
        let mut child = Command::new(&self.path)
            .args(["watch", "--json"])
            .env("PATH", process::path_with_tools())
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(|_| RunFailure::Missing)?;
        let stdout = child.stdout.take().ok_or(RunFailure::Missing)?;
        let stderr = child.stderr.take();
        let stderr = thread::spawn(move || {
            let mut text = String::new();
            if let Some(mut pipe) = stderr {
                let _ = std::io::Read::read_to_string(&mut pipe, &mut text);
            }
            text
        });
        *self.watching.lock_unpoisoned() = Some(child);
        Ok(Box::new(CliWatch {
            lines: BufReader::new(stdout).lines(),
            stderr,
            watching: Arc::clone(&self.watching),
        }))
    }
}

struct CliWatch {
    lines: Lines<BufReader<ChildStdout>>,
    stderr: thread::JoinHandle<String>,
    watching: Arc<Mutex<Option<Child>>>,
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
        let child = self.watching.lock_unpoisoned().take();
        let code = child
            .and_then(|mut child| child.wait().ok())
            .and_then(|status| status.code());
        RawReply {
            code,
            stdout: String::new(),
            stderr: self.stderr.join().unwrap_or_default(),
        }
    }
}

/// Ends a running `watch` (Daybook quits).
pub fn stop_watching(watching: &Mutex<Option<Child>>) {
    if let Some(mut child) = watching.lock_unpoisoned().take() {
        let _ = child.kill();
        let _ = child.wait();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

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
}
