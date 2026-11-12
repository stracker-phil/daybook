//! The action log's recent events in memory, oldest first, and the rules for adding to them: lines join
//! their trigger's event, a line with the same target and text is updated instead of added twice, a merged
//! trigger repeats the last event of its title, old and empty events go. Pure.

use chrono::{DateTime, Duration, Local};

/// Days an event is kept, so a late update (a note write that waited) still finds its line.
pub const KEEP_DAYS: i64 = 14;
pub const MAX_EVENTS: usize = 2000;
/// Lines this soon after their trigger's start still belong to it (a Slack retry comes after 30 s).
pub const TRIGGER_OPEN: Duration = Duration::minutes(2);
/// Repeats of a merged trigger (an autosave) within this time become one event.
pub const MERGE_WITHIN: Duration = Duration::minutes(15);
/// The title of a line logged outside any trigger without a title of its own.
pub const OTHER: &str = "Other";

/// Where an action went.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ActionTarget {
    Obsidian,
    SlackStatus,
    SlackMessage,
    Timetracker,
    Daybook,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ActionState {
    Sending,
    Done,
    /// Kept until today's note exists or stops changing.
    Waiting,
    /// Not sent.
    Skipped,
    Failed,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Line {
    pub target: ActionTarget,
    pub text: String,
    pub state: ActionState,
    pub detail: Option<String>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Event {
    pub id: String,
    /// The trigger's start; for merged repeats, the latest.
    pub at: DateTime<Local>,
    pub title: String,
    pub lines: Vec<Line>,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct LineRef {
    pub event: String,
    pub index: usize,
}

/// The events, oldest first.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Log {
    pub events: Vec<Event>,
}

impl Log {
    fn event_mut(&mut self, id: &str) -> Option<&mut Event> {
        self.events.iter_mut().rev().find(|event| event.id == id)
    }

    pub fn event(&self, id: &str) -> Option<&Event> {
        self.events.iter().rev().find(|event| event.id == id)
    }

    /// The line and the title of its event.
    pub fn line(&self, line: &LineRef) -> Option<(&str, &Line)> {
        let event = self.event(&line.event)?;
        Some((&event.title, event.lines.get(line.index)?))
    }

    /// Starts an event titled `title`, or with `merge` repeats the last event when it has the same title
    /// and is less than `MERGE_WITHIN` old. Returns its id.
    pub fn open(&mut self, title: &str, merge: bool, now: DateTime<Local>) -> String {
        if merge
            && let Some(last) = self.events.last_mut()
            && last.title == title
            && now - last.at < MERGE_WITHIN
        {
            last.at = now;
            return last.id.clone();
        }
        let id = uuid::Uuid::new_v4().to_string();
        self.events.push(Event {
            id: id.clone(),
            at: now,
            title: title.to_string(),
            lines: Vec::new(),
        });
        id
    }

    /// Adds a line to event `id`, or updates its line with the same target and text. `None` when the
    /// event is gone.
    pub fn add(
        &mut self,
        id: &str,
        target: ActionTarget,
        text: &str,
        state: ActionState,
        detail: Option<String>,
    ) -> Option<LineRef> {
        let event = self.event_mut(id)?;
        let index = upsert_line(event, target, text, state, detail);
        Some(LineRef {
            event: id.to_string(),
            index,
        })
    }

    fn line_mut(&mut self, line: &LineRef) -> Option<&mut Line> {
        self.event_mut(&line.event)?.lines.get_mut(line.index)
    }

    /// Whether the line is still there.
    pub fn update(&mut self, line: &LineRef, state: ActionState, detail: Option<String>) -> bool {
        let Some(line) = self.line_mut(line) else {
            return false;
        };
        line.state = state;
        line.detail = detail;
        true
    }

    /// The former title, while the event is there.
    pub fn rename_event(&mut self, id: &str, title: &str) -> Option<String> {
        let event = self.event_mut(id)?;
        Some(std::mem::replace(&mut event.title, title.to_string()))
    }

    pub fn rename_line(&mut self, line: &LineRef, text: &str) -> bool {
        let Some(line) = self.line_mut(line) else {
            return false;
        };
        line.text = text.to_string();
        true
    }

    /// Drops events older than `KEEP_DAYS`, empty ones once their trigger closed, and the oldest
    /// beyond `MAX_EVENTS`.
    pub fn prune(&mut self, now: DateTime<Local>) {
        let cutoff = now - Duration::days(KEEP_DAYS);
        let closed = now - TRIGGER_OPEN;
        self.events
            .retain(|event| event.at >= cutoff && (!event.lines.is_empty() || event.at >= closed));
        let excess = self.events.len().saturating_sub(MAX_EVENTS);
        self.events.drain(..excess);
    }
}

/// Updates the line with the same target and text, else appends one. Returns its index.
fn upsert_line(
    event: &mut Event,
    target: ActionTarget,
    text: &str,
    state: ActionState,
    detail: Option<String>,
) -> usize {
    let existing = event
        .lines
        .iter()
        .position(|line| line.target == target && line.text == text);
    match existing {
        Some(index) => {
            let line = &mut event.lines[index];
            line.state = state;
            line.detail = detail;
            index
        }
        None => {
            event.lines.push(Line {
                target,
                text: text.to_string(),
                state,
                detail,
            });
            event.lines.len() - 1
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::TimeZone;

    fn at(hour: u32, minute: u32) -> DateTime<Local> {
        Local
            .with_ymd_and_hms(2026, 10, 27, hour, minute, 0)
            .single()
            .expect("a valid local time")
    }

    fn now() -> DateTime<Local> {
        at(12, 0)
    }

    fn line(text: &str) -> Line {
        Line {
            target: ActionTarget::Obsidian,
            text: text.to_string(),
            state: ActionState::Done,
            detail: None,
        }
    }

    fn event(id: &str, at: DateTime<Local>, lines: usize) -> Event {
        Event {
            id: id.to_string(),
            at,
            title: format!("Event {id}"),
            lines: (0..lines).map(|i| line(&format!("line {i}"))).collect(),
        }
    }

    fn log_of(events: Vec<Event>) -> Log {
        Log { events }
    }

    fn ids(log: &Log) -> Vec<&str> {
        log.events.iter().map(|event| event.id.as_str()).collect()
    }

    #[test]
    fn a_new_title_opens_an_empty_event_at_the_given_time() {
        let mut log = Log::default();
        let id = log.open("Focus saved", false, now());
        assert_eq!(
            log.events,
            vec![Event {
                id,
                at: now(),
                title: "Focus saved".into(),
                lines: Vec::new(),
            }]
        );
    }

    #[test]
    fn a_merged_open_repeats_the_last_event_of_the_same_title() {
        let mut log = Log::default();
        let first = log.open("Quick note: Ideas", true, at(12, 0));
        let second = log.open("Quick note: Ideas", true, at(12, 14));
        let third = log.open("Quick note: Ideas", true, at(12, 28));
        assert_eq!(first, second);
        assert_eq!(first, third);
        assert_eq!(log.events.len(), 1);
        assert_eq!(log.events[0].at, at(12, 28));
    }

    #[test]
    fn an_open_starts_a_new_event_when_merging_does_not_apply() {
        let cases = [
            ("another title", "Quick note: Other", true, at(12, 5)),
            (
                "older than the merge window",
                "Quick note: Ideas",
                true,
                at(12, 16),
            ),
            (
                "merging not asked for",
                "Quick note: Ideas",
                false,
                at(12, 5),
            ),
        ];
        for (name, title, merge, when) in cases {
            let mut log = Log::default();
            let first = log.open("Quick note: Ideas", true, at(12, 0));
            let second = log.open(title, merge, when);
            assert_ne!(first, second, "{name}");
            assert_eq!(log.events.len(), 2, "{name}");
            assert_eq!(log.events[0].at, at(12, 0), "{name}");
        }
    }

    #[test]
    fn a_merge_only_looks_at_the_last_event() {
        let mut log = Log::default();
        let first = log.open("Quick note: Ideas", true, at(12, 0));
        log.open("Focus saved", false, at(12, 1));
        let again = log.open("Quick note: Ideas", true, at(12, 2));
        assert_ne!(first, again);
        assert_eq!(log.events.len(), 3);
    }

    #[test]
    fn adding_a_line_appends_it_and_returns_where_it_is() {
        let mut log = Log::default();
        let id = log.open("Focus saved", false, now());
        let first = log.add(
            &id,
            ActionTarget::Obsidian,
            "Focus: 2 lines",
            ActionState::Done,
            None,
        );
        let second = log.add(
            &id,
            ActionTarget::SlackMessage,
            "#team: focus list",
            ActionState::Sending,
            Some("queued".into()),
        );
        assert_eq!(
            first,
            Some(LineRef {
                event: id.clone(),
                index: 0
            })
        );
        let second = second.unwrap();
        assert_eq!(second.index, 1);
        assert_eq!(
            log.line(&second),
            Some((
                "Focus saved",
                &Line {
                    target: ActionTarget::SlackMessage,
                    text: "#team: focus list".into(),
                    state: ActionState::Sending,
                    detail: Some("queued".into()),
                }
            ))
        );
    }

    #[test]
    fn a_line_with_the_same_target_and_text_is_updated_instead_of_duplicated() {
        let mut log = Log::default();
        let id = log.open("Focus saved", false, now());
        log.add(
            &id,
            ActionTarget::Obsidian,
            "Focus: 2 lines",
            ActionState::Sending,
            Some("old".into()),
        );
        let again = log.add(
            &id,
            ActionTarget::Obsidian,
            "Focus: 2 lines",
            ActionState::Failed,
            None,
        );
        assert_eq!(again.map(|line| line.index), Some(0));
        assert_eq!(
            log.events[0].lines,
            vec![Line {
                target: ActionTarget::Obsidian,
                text: "Focus: 2 lines".into(),
                state: ActionState::Failed,
                detail: None,
            }]
        );
    }

    #[test]
    fn the_same_text_for_another_target_is_a_second_line() {
        let mut log = Log::default();
        let id = log.open("Status set: Off", false, now());
        for target in [ActionTarget::SlackStatus, ActionTarget::Timetracker] {
            log.add(&id, target, "Off", ActionState::Done, None);
        }
        assert_eq!(log.events[0].lines.len(), 2);
    }

    #[test]
    fn adding_to_an_event_that_is_gone_returns_none() {
        let mut log = Log::default();
        let added = log.add(
            "missing",
            ActionTarget::Obsidian,
            "x",
            ActionState::Done,
            None,
        );
        assert_eq!(added, None);
        assert!(log.events.is_empty());
    }

    #[test]
    fn an_update_changes_state_and_detail_of_the_line() {
        let mut log = Log::default();
        let id = log.open("Focus saved", false, now());
        let line = log
            .add(
                &id,
                ActionTarget::SlackStatus,
                "Off",
                ActionState::Sending,
                None,
            )
            .unwrap();
        assert!(log.update(&line, ActionState::Failed, Some("Not connected".into())));
        let (_, updated) = log.line(&line).unwrap();
        assert_eq!(updated.state, ActionState::Failed);
        assert_eq!(updated.detail.as_deref(), Some("Not connected"));
    }

    #[test]
    fn an_update_of_a_missing_line_changes_nothing() {
        let mut log = Log::default();
        let id = log.open("Focus saved", false, now());
        let before = log.clone();
        for line in [
            LineRef {
                event: "missing".into(),
                index: 0,
            },
            LineRef {
                event: id,
                index: 4,
            },
        ] {
            assert!(!log.update(&line, ActionState::Done, None), "{line:?}");
            assert_eq!(log.line(&line), None, "{line:?}");
        }
        assert_eq!(log, before);
    }

    #[test]
    fn renaming_changes_the_title_of_the_event_and_returns_the_old_one() {
        let mut log = Log::default();
        let id = log.open("Context change", false, now());
        assert_eq!(
            log.rename_event(&id, "Context: Work → Home"),
            Some("Context change".into())
        );
        assert_eq!(log.events[0].title, "Context: Work → Home");
        assert_eq!(log.rename_event("missing", "x"), None);
    }

    #[test]
    fn renaming_a_line_changes_its_text_and_keeps_its_place() {
        let mut log = Log::default();
        let id = log.open("Context change", false, now());
        log.add(&id, ActionTarget::Daybook, "a", ActionState::Done, None);
        let line = log
            .add(&id, ActionTarget::Daybook, "b", ActionState::Done, None)
            .unwrap();
        assert!(log.rename_line(&line, "c"));
        let texts: Vec<&str> = log.events[0]
            .lines
            .iter()
            .map(|l| l.text.as_str())
            .collect();
        assert_eq!(texts, ["a", "c"]);
        let gone = LineRef {
            event: id,
            index: 9,
        };
        assert!(!log.rename_line(&gone, "d"));
    }

    #[test]
    fn prune_drops_events_older_than_fourteen_days() {
        let mut log = log_of(vec![
            event("old", now() - Duration::days(15), 1),
            event("recent", now() - Duration::days(13), 1),
        ]);
        log.prune(now());
        assert_eq!(ids(&log), ["recent"]);
    }

    #[test]
    fn prune_drops_empty_events_once_their_trigger_closed() {
        let mut log = log_of(vec![
            event("closed", at(11, 57), 0),
            event("open", at(11, 59), 0),
            event("with-lines", at(11, 0), 1),
        ]);
        log.prune(now());
        assert_eq!(ids(&log), ["open", "with-lines"]);
    }

    #[test]
    fn prune_keeps_the_newest_two_thousand_events() {
        let start = now() - Duration::days(2);
        let mut log = log_of(
            (0..MAX_EVENTS + 5)
                .map(|i| event(&format!("e{i}"), start + Duration::minutes(i as i64), 1))
                .collect(),
        );
        log.prune(now());
        assert_eq!(log.events.len(), MAX_EVENTS);
        assert_eq!(log.events.first().map(|e| e.id.as_str()), Some("e5"));
        assert_eq!(log.events.last().map(|e| e.id.as_str()), Some("e2004"));
    }
}
