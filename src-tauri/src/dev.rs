//! Daybook's own debug-build conveniences beside Burrow's `dev` (window placement, background launches and
//! running scripts, under `PREFIX`): a check of the vault write path, firing the wizard and the demo
//! events. Only compiled into debug builds (`#[cfg(debug_assertions)]` on the module and its call sites).

use std::sync::Arc;

use chrono::{NaiveDateTime, NaiveTime};

use burrow_tauri::dev;
use tauri::State;

use crate::calendar::events::{CalendarEvent, Event};
use crate::error::{AppError, AppResult};
use crate::state::AppState;
use crate::vault::ops::NoteOp;
use crate::vault::{WriteOutcome, commands::blocking};
use crate::wizard::prompts::{Moment, Reason};

/// The environment prefix of the debug build's switches (`DAYBOOK_*`).
pub const PREFIX: &str = "DAYBOOK";

/// Applies a note op to today's note, for checking the write path from `scripts/dev/js.sh`.
#[tauri::command]
pub async fn dev_edit_today_note(
    state: State<'_, AppState>,
    op: NoteOp,
) -> AppResult<WriteOutcome> {
    let notes = Arc::clone(&state.notes);
    let settings = state.settings.get();
    blocking(move || notes.edit_today(&settings, op)).await
}

/// Gives the wizard a chance as if `reason` (`due` or an `OpenEvent` such as `off`) happened today at
/// `at` (`HH:MM`, default now), also while away; `start` counts as worked long enough. Once-a-day triggers
/// stay once a day (`routines.json`).
#[tauri::command]
pub async fn dev_wizard_fire(
    app: tauri::AppHandle,
    reason: String,
    at: Option<String>,
) -> AppResult<()> {
    let reason = Reason::from_name(&reason)
        .ok_or_else(|| AppError::InvalidInput(format!("Not a reason: {reason}")))?;
    let now = chrono::Local::now().naive_local();
    let when = match at.as_deref() {
        Some(at) => chrono::NaiveTime::parse_from_str(at, "%H:%M")
            .map(|time| now.date().and_time(time))
            .map_err(|_| AppError::InvalidInput(format!("Not a time: {at}")))?,
        None => now,
    };
    let moment = Moment {
        at: when,
        worked: Some(u32::MAX),
    };
    crate::wizard::fire(&app, reason, moment).await;
    Ok(())
}

/// What a debug build's notifications count as (ADR 0057): `DAYBOOK_NOTIFICATIONS=temporary|off|not_asked`
/// pretends macOS set them so, `system` asks macOS for the debug app's real settings (`None`). Unset, they
/// count as persistent, so the demo day shows no warning.
pub fn notifications() -> Option<crate::notify::permission::Permission> {
    use crate::notify::permission::Permission;
    match dev::var(PREFIX, "NOTIFICATIONS").as_deref() {
        Some("system") => None,
        Some(name) => Some(Permission::from_name(name).unwrap_or(Permission::Persistent)),
        None => Some(Permission::Persistent),
    }
}

/// The issue a debug build takes as open in Taskboard: `DAYBOOK_TASKBOARD_CURRENT=<key>`, else none.
pub fn taskboard_current() -> Option<String> {
    dev::var(PREFIX, "TASKBOARD_CURRENT")
        .and_then(|text| crate::jira::taskboard::current_key(&text))
}

/// The made-up events a debug build shows instead of the calendar (ADR 0033), repeated on every day from
/// `from` until `to`. `DAYBOOK_DEMO_EVENTS=<file.json>` swaps in other ones; `DAYBOOK_REAL_CALENDAR=1` reads
/// the calendar after all (`None`).
pub fn demo_events(from: NaiveDateTime, to: NaiveDateTime) -> Option<Vec<CalendarEvent>> {
    let source = if dev::flag(PREFIX, "REAL_CALENDAR") {
        EventSource::Calendar
    } else {
        match dev::var(PREFIX, "DEMO_EVENTS") {
            Some(file) => EventSource::File(file.into()),
            None => EventSource::BuiltIn,
        }
    };
    events_from(&source, from, to)
}

/// Where a debug build's events come from.
pub enum EventSource {
    /// `scripts/dev/demo/events.json`, compiled in.
    BuiltIn,
    /// A list of `{ "title", "calendar", "start": "HH:MM:SS", "end": "HH:MM:SS", "url"? }`.
    File(std::path::PathBuf),
    Calendar,
}

/// The demo events of `source` from `from` until `to`; `None` for the real calendar, none for an unreadable
/// file.
pub fn events_from(
    source: &EventSource,
    from: NaiveDateTime,
    to: NaiveDateTime,
) -> Option<Vec<CalendarEvent>> {
    let raw = match source {
        EventSource::Calendar => return None,
        EventSource::BuiltIn => DEMO_EVENTS.to_string(),
        EventSource::File(file) => std::fs::read_to_string(file)
            .inspect_err(|e| log::warn!("DAYBOOK_DEMO_EVENTS couldn't be read: {e}"))
            .unwrap_or_default(),
    };
    let demo: Vec<DemoEvent> = serde_json::from_str(&raw)
        .inspect_err(|e| log::warn!("The demo events couldn't be read: {e}"))
        .unwrap_or_default();
    Some(demo_days(&demo, from, to))
}

const DEMO_EVENTS: &str = include_str!("../../scripts/dev/demo/events.json");

#[derive(serde::Deserialize)]
struct DemoEvent {
    title: String,
    calendar: String,
    start: NaiveTime,
    end: NaiveTime,
    url: Option<String>,
}

fn demo_days(demo: &[DemoEvent], from: NaiveDateTime, to: NaiveDateTime) -> Vec<CalendarEvent> {
    from.date()
        .iter_days()
        .take_while(|day| day.and_time(NaiveTime::MIN) < to)
        .flat_map(|day| {
            demo.iter().map(move |event| CalendarEvent {
                event: Event {
                    title: event.title.clone(),
                    calendar: event.calendar.clone(),
                    start: day.and_time(event.start),
                    end: day.and_time(event.end),
                    url: event.url.clone(),
                    location: None,
                    notes: None,
                },
                all_day: false,
                canceled: false,
                declined: false,
                busy: true,
            })
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn at(day: u32, h: u32, m: u32) -> NaiveDateTime {
        chrono::NaiveDate::from_ymd_opt(2026, 3, day)
            .unwrap()
            .and_hms_opt(h, m, 0)
            .unwrap()
    }

    fn demo_list() -> Vec<DemoEvent> {
        serde_json::from_str(
            r#"[
                { "title": "Standup", "calendar": "Work", "start": "09:30:00", "end": "09:45:00",
                  "url": "https://meet.example.com/standup" },
                { "title": "Lunch", "calendar": "Home", "start": "12:00:00", "end": "13:00:00" }
            ]"#,
        )
        .unwrap()
    }

    fn expected(
        title: &str,
        calendar: &str,
        start: NaiveDateTime,
        end: NaiveDateTime,
        url: Option<&str>,
    ) -> CalendarEvent {
        CalendarEvent {
            event: Event {
                title: title.into(),
                calendar: calendar.into(),
                start,
                end,
                url: url.map(Into::into),
                location: None,
                notes: None,
            },
            all_day: false,
            canceled: false,
            declined: false,
            busy: true,
        }
    }

    #[test]
    fn a_one_day_range_yields_each_demo_event_once_with_its_times() {
        let events = demo_days(&demo_list(), at(10, 0, 0), at(11, 0, 0));
        assert_eq!(
            events,
            vec![
                expected(
                    "Standup",
                    "Work",
                    at(10, 9, 30),
                    at(10, 9, 45),
                    Some("https://meet.example.com/standup")
                ),
                expected("Lunch", "Home", at(10, 12, 0), at(10, 13, 0), None),
            ]
        );
    }

    #[test]
    fn a_three_day_range_repeats_the_events_on_each_day() {
        let events = demo_days(&demo_list(), at(10, 8, 0), at(13, 0, 0));
        let starts: Vec<_> = events.iter().map(|e| e.event.start).collect();
        assert_eq!(
            starts,
            vec![
                at(10, 9, 30),
                at(10, 12, 0),
                at(11, 9, 30),
                at(11, 12, 0),
                at(12, 9, 30),
                at(12, 12, 0),
            ]
        );
    }

    fn titles_and_times(events: &[CalendarEvent]) -> Vec<(String, NaiveDateTime)> {
        events
            .iter()
            .map(|e| (e.event.title.clone(), e.event.start))
            .collect()
    }

    fn file_with(contents: &str) -> (tempfile::TempDir, EventSource) {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("events.json");
        std::fs::write(&file, contents).unwrap();
        (dir, EventSource::File(file))
    }

    #[test]
    fn the_built_in_source_gives_the_four_demo_events_of_a_day() {
        let events = events_from(&EventSource::BuiltIn, at(10, 0, 0), at(11, 0, 0)).unwrap();
        assert_eq!(
            titles_and_times(&events),
            vec![
                ("Team standup".to_string(), at(10, 9, 30)),
                ("Acme sync".to_string(), at(10, 12, 0)),
                ("Design review".to_string(), at(10, 15, 0)),
                ("Weekly planning".to_string(), at(10, 17, 0)),
            ]
        );
        assert_eq!(events[0].event.end, at(10, 9, 45));
    }

    #[test]
    fn the_built_in_source_repeats_on_each_day_of_the_range() {
        let events = events_from(&EventSource::BuiltIn, at(10, 0, 0), at(12, 0, 0)).unwrap();
        assert_eq!(events.len(), 8);
        assert_eq!(
            events
                .iter()
                .filter(|e| e.event.start.date() == at(11, 0, 0).date())
                .count(),
            4
        );
    }

    #[test]
    fn the_calendar_source_leaves_the_events_to_the_real_calendar() {
        assert!(events_from(&EventSource::Calendar, at(10, 0, 0), at(11, 0, 0)).is_none());
    }

    #[test]
    fn a_file_source_gives_the_events_of_the_file() {
        let (_dir, source) = file_with(
            r#"[{ "title": "Lunch", "calendar": "Home", "start": "12:00:00", "end": "13:00:00",
                  "url": "https://example.com/lunch" }]"#,
        );
        assert_eq!(
            events_from(&source, at(10, 0, 0), at(11, 0, 0)),
            Some(vec![expected(
                "Lunch",
                "Home",
                at(10, 12, 0),
                at(10, 13, 0),
                Some("https://example.com/lunch")
            )])
        );
    }

    #[test]
    fn a_missing_or_invalid_file_gives_no_events() {
        let dir = tempfile::tempdir().unwrap();
        let missing = EventSource::File(dir.path().join("nope.json"));
        let (_dir, invalid) = file_with("not json");
        for (name, source) in [("missing", missing), ("invalid", invalid)] {
            assert_eq!(
                events_from(&source, at(10, 0, 0), at(11, 0, 0)),
                Some(vec![]),
                "{name}"
            );
        }
    }

    #[test]
    fn a_range_ending_at_the_first_midnight_yields_no_events() {
        assert!(demo_days(&demo_list(), at(10, 0, 0), at(10, 0, 0)).is_empty());
        assert!(demo_days(&demo_list(), at(10, 8, 0), at(10, 0, 0)).is_empty());
    }
}
