//! The action log (docs/backend.md#action-log, ADR 0049): what Daybook sent to Obsidian, Slack and
//! TimeTracker, grouped by what triggered it, written to `Actions.log` in the log folder. A trigger opens
//! an event (`traced`, `begin`); lines logged while it is current (`scope`) join it for two minutes. Writers
//! log through the free functions, which do nothing until `install` ran (tests, startup).

pub mod model;
mod record;
mod scope;

use std::path::Path;
use std::sync::{Arc, Mutex, OnceLock};

use chrono::{DateTime, Local};
use tauri::{AppHandle, Manager};

pub use model::{ActionState, ActionTarget, LineRef};
pub use scope::{Trigger, carry, carry_sync, current, within};

use self::model::{Log, OTHER};
use crate::lock::MutexExt;
use crate::state::AppState;

/// The log target whose records go to `Actions.log` only (`app::log_plugin`).
pub const TARGET: &str = "actions";
/// `Actions.log` in the log folder, beside the app's own log.
pub const FILE_NAME: &str = "Actions";
/// Where earlier versions kept the log; removed on startup.
const RETIRED_FILE: &str = "action-log.json";

type Writer = Box<dyn Fn(&str) + Send + Sync>;

/// The recent events in memory, for grouping lines and finding a line again; every change is written as a
/// record.
pub struct ActionLog {
    log: Mutex<Log>,
    write: Writer,
}

impl ActionLog {
    /// Writes to `Actions.log`.
    pub fn open() -> Arc<Self> {
        Self::writing_to(|record| log::info!(target: TARGET, "{record}"))
    }

    pub fn writing_to(write: impl Fn(&str) + Send + Sync + 'static) -> Arc<Self> {
        Arc::new(Self {
            log: Mutex::new(Log::default()),
            write: Box::new(write),
        })
    }

    fn change<R>(
        &self,
        now: DateTime<Local>,
        edit: impl FnOnce(&mut Log, &mut Vec<String>) -> R,
    ) -> R {
        let mut records = Vec::new();
        let result = {
            let mut log = self.log.lock_unpoisoned();
            log.prune(now);
            edit(&mut log, &mut records)
        };
        for record in &records {
            (self.write)(record);
        }
        result
    }

    /// Opens an event at `now`, or a "Daybook" line in `parent`'s event while `parent` is open.
    pub fn begin(
        &self,
        title: &str,
        merge: bool,
        parent: Option<&Trigger>,
        now: DateTime<Local>,
    ) -> Trigger {
        self.change(now, |log, records| {
            if let Some(parent) = parent.filter(|parent| parent.open_at(now))
                && let Some(line) = log.add(
                    &parent.event,
                    ActionTarget::Daybook,
                    title,
                    ActionState::Done,
                    None,
                )
            {
                records.extend(line_record(log, &line));
                return Trigger {
                    event: parent.event.clone(),
                    started: parent.started,
                    nested: Some(line),
                };
            }
            Trigger {
                event: log.open(title, merge, now),
                started: now,
                nested: None,
            }
        })
    }

    /// Adds a line to `trigger`'s event while it is open, else to a new event titled `title` (or
    /// "Other").
    #[allow(clippy::too_many_arguments)]
    pub fn line(
        &self,
        trigger: Option<&Trigger>,
        title: Option<&str>,
        target: ActionTarget,
        text: &str,
        state: ActionState,
        detail: Option<String>,
        now: DateTime<Local>,
    ) -> Option<LineRef> {
        self.change(now, |log, records| {
            let joined = trigger
                .filter(|trigger| trigger.open_at(now))
                .and_then(|trigger| log.add(&trigger.event, target, text, state, detail.clone()));
            let line = joined.or_else(|| {
                let event = log.open(title.unwrap_or(OTHER), false, now);
                log.add(&event, target, text, state, detail)
            })?;
            records.extend(line_record(log, &line));
            Some(line)
        })
    }

    pub fn update(&self, line: &LineRef, state: ActionState, detail: Option<String>) {
        self.change(Local::now(), |log, records| {
            if log.update(line, state, detail) {
                records.extend(line_record(log, line));
            }
        });
    }

    /// Renames the event, or the line of a nested trigger.
    pub fn rename(&self, trigger: &Trigger, title: &str) {
        self.change(Local::now(), |log, records| match &trigger.nested {
            Some(line) => {
                if log.rename_line(line, title) {
                    records.extend(line_record(log, line));
                }
            }
            None => {
                let had_lines = log
                    .event(&trigger.event)
                    .is_some_and(|event| !event.lines.is_empty());
                // Lines still to come carry the new title; only written ones need the rename.
                if let Some(old) = log.rename_event(&trigger.event, title)
                    && had_lines
                {
                    records.push(record::renamed(&old, title));
                }
            }
        });
    }

    /// Writes the event's title even without lines (a context switch); nothing for a nested trigger.
    pub fn keep(&self, trigger: &Trigger) {
        if trigger.nested.is_some() {
            return;
        }
        self.change(Local::now(), |log, records| {
            if let Some(event) = log.event(&trigger.event) {
                records.push(event.title.clone());
            }
        });
    }
}

fn line_record(log: &Log, line: &LineRef) -> Option<String> {
    log.line(line)
        .map(|(title, line)| record::line(title, line))
}

/// Removes the file earlier versions kept the log in (`action-log.json`).
pub fn remove_retired_file(config_dir: &Path) {
    match std::fs::remove_file(config_dir.join(RETIRED_FILE)) {
        Ok(()) => {
            log::info!("Removed {RETIRED_FILE}; the action log is Actions.log in the log folder")
        }
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
        Err(e) => log::warn!("Couldn't remove {RETIRED_FILE}: {e}"),
    }
}

static LOG: OnceLock<Arc<ActionLog>> = OnceLock::new();

pub fn install(app: &AppHandle) {
    let _ = LOG.set(Arc::clone(&app.state::<AppState>().action_log));
}

/// A logged line; `update` moves it on (sending → done, waiting → done when written).
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Logged(Option<LineRef>);

impl Logged {
    pub fn update(&self, state: ActionState, detail: Option<String>) {
        if let (Some(log), Some(line)) = (LOG.get(), &self.0) {
            log.update(line, state, detail);
        }
    }

    pub fn is_logged(&self) -> bool {
        self.0.is_some()
    }
}

fn open_trigger(title: &str, merge: bool) -> Trigger {
    let now = Local::now();
    match LOG.get() {
        Some(log) => log.begin(title, merge, current().as_ref(), now),
        None => Trigger::inert(now),
    }
}

/// Opens a trigger; lines join it while it is current (`Trigger::scope`, `Trigger::enter`).
pub fn begin(title: &str) -> Trigger {
    open_trigger(title, false)
}

/// Opens a trigger that counts as a repeat of the last event with its title (autosaves).
pub fn begin_merged(title: &str) -> Trigger {
    open_trigger(title, true)
}

impl Trigger {
    pub fn rename(&self, title: &str) {
        if let Some(log) = LOG.get() {
            log.rename(self, title);
        }
    }

    pub fn keep(&self) {
        if let Some(log) = LOG.get() {
            log.keep(self);
        }
    }
}

pub async fn traced<F: Future>(title: &str, work: F) -> F::Output {
    begin(title).scope(work).await
}

/// Repeats the last event with its title instead of opening another (autosaves).
pub async fn traced_merged<F: Future>(title: &str, work: F) -> F::Output {
    begin_merged(title).scope(work).await
}

pub fn traced_sync<R>(title: &str, work: impl FnOnce(&Trigger) -> R) -> R {
    let trigger = begin(title);
    let _entered = trigger.enter();
    work(&trigger)
}

/// Logs a line in the current trigger, else in an event titled `title` (or "Other").
pub fn log_titled(
    title: Option<&str>,
    target: ActionTarget,
    text: &str,
    state: ActionState,
    detail: Option<String>,
) -> Logged {
    Logged(LOG.get().and_then(|log| {
        log.line(
            current().as_ref(),
            title,
            target,
            text,
            state,
            detail,
            Local::now(),
        )
    }))
}

pub fn log(target: ActionTarget, text: &str, state: ActionState, detail: Option<String>) -> Logged {
    log_titled(None, target, text, state, detail)
}

pub fn done(target: ActionTarget, text: &str) -> Logged {
    log(target, text, ActionState::Done, None)
}

/// A line whose outcome `Logged::update` reports later.
pub fn sending(target: ActionTarget, text: &str) -> Logged {
    log(target, text, ActionState::Sending, None)
}

/// Spawns `work` on the async runtime with the current trigger.
pub fn spawn<F>(work: F)
where
    F: Future<Output = ()> + Send + 'static,
{
    tauri::async_runtime::spawn(carry(work));
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_support::temp_config_dir;
    use chrono::Duration;

    /// A log whose records land in the returned list.
    fn capturing() -> (Arc<ActionLog>, Arc<Mutex<Vec<String>>>) {
        let records = Arc::new(Mutex::new(Vec::new()));
        let sink = Arc::clone(&records);
        let log =
            ActionLog::writing_to(move |record| sink.lock().unwrap().push(record.to_string()));
        (log, records)
    }

    fn written(records: &Mutex<Vec<String>>) -> Vec<String> {
        records.lock().unwrap().clone()
    }

    fn line_done(
        log: &ActionLog,
        trigger: Option<&Trigger>,
        text: &str,
        now: DateTime<Local>,
    ) -> Option<LineRef> {
        log.line(
            trigger,
            None,
            ActionTarget::Obsidian,
            text,
            ActionState::Done,
            None,
            now,
        )
    }

    #[test]
    fn begin_alone_writes_nothing_until_a_line_joins() {
        let (log, records) = capturing();
        let now = Local::now();
        let trigger = log.begin("Focus saved", false, None, now);
        assert_eq!(trigger.nested, None);
        assert_eq!(trigger.started, now);
        assert!(written(&records).is_empty());
        let line = line_done(&log, Some(&trigger), "Focus: 1 lines", now);
        assert_eq!(line.map(|line| line.index), Some(0));
        assert_eq!(
            written(&records),
            ["Focus saved · obsidian done: Focus: 1 lines"]
        );
    }

    #[test]
    fn begin_inside_an_open_parent_writes_a_daybook_line_under_the_parents_title() {
        let (log, records) = capturing();
        let now = Local::now();
        let parent = log.begin("Context change", false, None, now);
        let child = log.begin(
            "Status set: Off",
            false,
            Some(&parent),
            now + Duration::minutes(1),
        );
        assert_eq!(child.event, parent.event);
        assert_eq!(child.started, parent.started);
        assert!(child.nested.is_some());
        assert_eq!(
            written(&records),
            ["Context change · daybook done: Status set: Off"]
        );
    }

    #[test]
    fn lines_logged_in_a_nested_trigger_join_the_parents_event() {
        let (log, records) = capturing();
        let now = Local::now();
        let parent = log.begin("Context change", false, None, now);
        let child = log.begin("Status set: Off", false, Some(&parent), now);
        line_done(
            &log,
            Some(&child),
            "Plan: 1 item",
            now + Duration::minutes(1),
        );
        assert_eq!(
            written(&records).last().map(String::as_str),
            Some("Context change · obsidian done: Plan: 1 item")
        );
    }

    #[test]
    fn begin_after_the_parent_is_over_two_minutes_old_starts_a_new_event() {
        let (log, records) = capturing();
        let now = Local::now();
        let parent = log.begin("Context change", false, None, now);
        let later = now + Duration::minutes(3);
        let child = log.begin("Status set: Off", false, Some(&parent), later);
        assert_ne!(child.event, parent.event);
        assert_eq!(child.nested, None);
        assert_eq!(child.started, later);
        line_done(&log, Some(&child), "Plan: 1 item", later);
        assert_eq!(
            written(&records),
            ["Status set: Off · obsidian done: Plan: 1 item"]
        );
    }

    #[test]
    fn a_merged_begin_repeats_the_last_event() {
        let (log, _records) = capturing();
        let now = Local::now();
        let first = log.begin("Journal saved: Morning", true, None, now);
        line_done(&log, Some(&first), "Journal: Morning", now);
        let second = log.begin(
            "Journal saved: Morning",
            true,
            None,
            now + Duration::minutes(5),
        );
        assert_eq!(second.event, first.event);
    }

    #[test]
    fn a_line_without_a_trigger_is_written_under_the_given_title_or_other() {
        let (log, records) = capturing();
        let now = Local::now();
        let line = log.line(
            None,
            Some("Waiting entries"),
            ActionTarget::Obsidian,
            "Focus: 2 lines",
            ActionState::Done,
            None,
            now,
        );
        assert!(line.is_some());
        line_done(&log, None, "Plan: 1 item", now);
        assert_eq!(
            written(&records),
            [
                "Waiting entries · obsidian done: Focus: 2 lines",
                "Other · obsidian done: Plan: 1 item",
            ]
        );
    }

    #[test]
    fn a_line_after_its_trigger_closed_goes_to_a_new_event() {
        let (log, records) = capturing();
        let now = Local::now();
        let trigger = log.begin("Focus saved", false, None, now);
        let later = now + Duration::minutes(3);
        log.line(
            Some(&trigger),
            Some("Retry"),
            ActionTarget::SlackMessage,
            "#team: focus list",
            ActionState::Done,
            None,
            later,
        );
        assert_eq!(
            written(&records),
            ["Retry · slackMessage done: #team: focus list"]
        );
    }

    #[test]
    fn the_same_line_logged_again_is_the_same_line() {
        let (log, _records) = capturing();
        let now = Local::now();
        let trigger = log.begin("Focus saved", false, None, now);
        let first = line_done(&log, Some(&trigger), "Focus: 2 lines", now);
        let again = line_done(&log, Some(&trigger), "Focus: 2 lines", now);
        assert_eq!(first, again);
    }

    #[test]
    fn an_update_writes_the_line_with_its_text_and_new_state() {
        let (log, records) = capturing();
        let now = Local::now();
        let line = log
            .line(
                None,
                Some("Status changed: Working → Off"),
                ActionTarget::SlackStatus,
                "Off",
                ActionState::Sending,
                None,
                now,
            )
            .unwrap();
        log.update(&line, ActionState::Failed, Some("Not connected".into()));
        assert_eq!(
            written(&records),
            [
                "Status changed: Working → Off · slackStatus sending: Off",
                "Status changed: Working → Off · slackStatus failed: Off (Not connected)",
            ]
        );
    }

    #[test]
    fn renaming_an_event_with_lines_writes_the_rename() {
        let (log, records) = capturing();
        let now = Local::now();
        let trigger = log.begin("Context change", false, None, now);
        line_done(&log, Some(&trigger), "Plan: 1 item", now);
        log.rename(&trigger, "Context: Work → Home");
        line_done(&log, Some(&trigger), "Plan: 2 items", now);
        assert_eq!(
            written(&records),
            [
                "Context change · obsidian done: Plan: 1 item",
                "Context: Work → Home · renamed from Context change",
                "Context: Work → Home · obsidian done: Plan: 2 items",
            ]
        );
    }

    #[test]
    fn renaming_an_event_without_lines_writes_nothing() {
        let (log, records) = capturing();
        let trigger = log.begin("Context change", false, None, Local::now());
        log.rename(&trigger, "Context: Work → Home");
        assert!(written(&records).is_empty());
    }

    #[test]
    fn renaming_a_nested_trigger_writes_its_line_again() {
        let (log, records) = capturing();
        let now = Local::now();
        let parent = log.begin("Context change", false, None, now);
        let child = log.begin("Status set", false, Some(&parent), now);
        log.rename(&child, "Status set: Off");
        assert_eq!(
            written(&records),
            [
                "Context change · daybook done: Status set",
                "Context change · daybook done: Status set: Off",
            ]
        );
    }

    #[test]
    fn keep_writes_the_title_of_an_event_without_lines() {
        let (log, records) = capturing();
        let now = Local::now();
        let trigger = log.begin("Context change", false, None, now);
        log.keep(&trigger);
        assert_eq!(written(&records), ["Context change"]);
    }

    #[test]
    fn keep_on_a_nested_trigger_writes_nothing() {
        let (log, records) = capturing();
        let now = Local::now();
        let parent = log.begin("Context change", false, None, now);
        let child = log.begin("Status set", false, Some(&parent), now);
        log.keep(&child);
        assert_eq!(written(&records).len(), 1);
    }

    #[test]
    fn the_file_earlier_versions_kept_the_log_in_is_removed() {
        let dir = temp_config_dir();
        let retired = dir.path().join(RETIRED_FILE);
        std::fs::write(&retired, "[]").unwrap();
        remove_retired_file(dir.path());
        assert!(!retired.exists());
    }

    #[test]
    fn a_missing_retired_file_is_fine() {
        let dir = temp_config_dir();
        remove_retired_file(dir.path());
        assert!(!dir.path().join(RETIRED_FILE).exists());
    }
}
