//! The Activity tab's view of a day, built from TimeTracker's replies. Pure: Daybook shows TimeTracker's
//! numbers and counts nothing of its own.

use chrono::{DateTime, FixedOffset, NaiveDate};
use serde::Serialize;
use ts_rs::TS;

use super::cards::{DayActivityCard, cards};
use super::records::{Recording, Span, Suggestion};
use crate::clock::iso_day;
use crate::timetracker::reply::TtProject;

/// TimeTracker's day as the Activity tab shows it.
#[derive(Serialize, Clone, Debug, PartialEq, TS)]
#[ts(export, export_to = "src/api/types.gen.ts")]
#[serde(rename_all = "camelCase")]
pub struct DayActivity {
    /// `YYYY-MM-DD`.
    pub day: String,
    pub is_today: bool,
    /// Recordings and suggestions as TimeTracker's timesheet lists them.
    pub cards: Vec<DayActivityCard>,
    /// The recordings' sum as TimeTracker counts it, suggestions left out: "3h 00m".
    pub total: String,
    pub total_ms: i64,
    /// "Nothing recorded yet" today, "Nothing recorded" on another day; `None` once there are cards.
    pub empty: Option<String>,
    /// A timer runs on the day.
    pub running: bool,
}

/// TimeTracker's duration format: whole minutes, "0m", "45m", "1h 05m", "12h 30m".
pub fn format_duration(ms: i64) -> String {
    let minutes = ms.max(0) / 60_000;
    match (minutes / 60, minutes % 60) {
        (0, m) => format!("{m}m"),
        (h, m) => format!("{h}h {m:02}m"),
    }
}

/// The Activity tab for `day` at `now` (in the local offset).
pub fn day_view(
    recordings: &[Recording],
    suggestions: &[Suggestion],
    projects: &[TtProject],
    now: DateTime<FixedOffset>,
    day: NaiveDate,
) -> DayActivity {
    let is_today = day == now.date_naive();
    let cards = cards(recordings, suggestions, projects, &now);
    let total_ms = recordings.iter().map(|r| r.duration_ms).sum();
    let empty = cards.is_empty().then(|| {
        if is_today {
            "Nothing recorded yet"
        } else {
            "Nothing recorded"
        }
        .to_string()
    });
    DayActivity {
        day: iso_day(day),
        is_today,
        running: recordings
            .iter()
            .any(|r| r.running || r.spans.iter().any(Span::is_open)),
        cards,
        total: format_duration(total_ms),
        total_ms,
        empty,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn now() -> DateTime<FixedOffset> {
        DateTime::parse_from_rfc3339("2026-10-23T14:00:00+02:00").unwrap()
    }

    fn today() -> NaiveDate {
        NaiveDate::from_ymd_opt(2026, 10, 23).unwrap()
    }

    fn span(start: &str, end: Option<&str>) -> Span {
        let ms = |hm: &str| {
            DateTime::parse_from_rfc3339(&format!("2026-10-23T{hm}:00+02:00"))
                .unwrap()
                .timestamp_millis()
        };
        Span {
            start: ms(start),
            end: end.map(ms),
            start_iso: format!("2026-10-23T{start}:00+02:00"),
            end_iso: end.map(|end| format!("2026-10-23T{end}:00+02:00")),
        }
    }

    fn recording(duration_ms: i64, running: bool, spans: Vec<Span>) -> Recording {
        Recording {
            id: "r1".into(),
            running,
            duration_ms,
            spans,
            project_id: "p1".into(),
            project: "Apollo".into(),
            client: Some("Acme".into()),
            tag: None,
            note: String::new(),
        }
    }

    fn suggestion() -> Suggestion {
        Suggestion {
            id: "s1".into(),
            kind: "rule".into(),
            by: "TimeTracker".into(),
            spans: vec![span("09:00", Some("10:00"))],
            project_id: Some("p1".into()),
            project: Some("Apollo".into()),
            client: None,
            tag: None,
            note: String::new(),
        }
    }

    #[test]
    fn durations_are_whole_minutes_with_zero_padded_minutes_after_hours() {
        for (ms, expected) in [
            (0, "0m"),
            (59_999, "0m"),
            (45 * 60_000, "45m"),
            (65 * 60_000, "1h 05m"),
            (750 * 60_000, "12h 30m"),
            (-60_000, "0m"),
        ] {
            assert_eq!(format_duration(ms), expected, "{ms}");
        }
    }

    #[test]
    fn the_total_sums_the_recordings_and_leaves_suggestions_out() {
        let recordings = [
            recording(3_600_000, false, vec![span("08:00", Some("09:00"))]),
            recording(5_400_000, false, vec![span("10:00", Some("11:30"))]),
        ];
        let view = day_view(&recordings, &[suggestion()], &[], now(), today());
        assert_eq!(view.total_ms, 9_000_000);
        assert_eq!(view.total, "2h 30m");
        assert_eq!(view.cards.len(), 3);
    }

    #[test]
    fn an_empty_day_says_nothing_recorded_yet_today_and_nothing_recorded_otherwise() {
        let yesterday = NaiveDate::from_ymd_opt(2026, 10, 22).unwrap();
        let cases = [
            (today(), true, "Nothing recorded yet"),
            (yesterday, false, "Nothing recorded"),
        ];
        for (day, is_today, text) in cases {
            let view = day_view(&[], &[], &[], now(), day);
            assert_eq!(view.is_today, is_today, "{day}");
            assert_eq!(view.empty.as_deref(), Some(text), "{day}");
            assert_eq!(view.total, "0m", "{day}");
            assert!(!view.running, "{day}");
        }
    }

    #[test]
    fn a_day_with_only_a_suggestion_is_not_empty_and_has_no_total() {
        let view = day_view(&[], &[suggestion()], &[], now(), today());
        assert_eq!(view.empty, None);
        assert_eq!(view.total_ms, 0);
        assert!(!view.running);
    }

    #[test]
    fn the_day_runs_when_a_recording_runs_or_has_an_open_span() {
        let closed = || vec![span("08:00", Some("09:00"))];
        let cases = [
            (recording(0, false, closed()), false),
            (recording(0, true, closed()), true),
            (recording(0, false, vec![span("12:00", None)]), true),
        ];
        for (r, expected) in cases {
            let view = day_view(std::slice::from_ref(&r), &[], &[], now(), today());
            assert_eq!(view.running, expected, "{r:?}");
        }
    }

    #[test]
    fn an_open_suggestion_does_not_make_the_day_run() {
        let mut s = suggestion();
        s.spans = vec![span("12:00", None)];
        assert!(!day_view(&[], &[s], &[], now(), today()).running);
    }

    #[test]
    fn the_view_serializes_with_camel_case_names() {
        let view = day_view(&[], &[], &[], now(), today());
        assert_eq!(
            serde_json::to_value(&view).unwrap(),
            serde_json::json!({
                "day": "2026-10-23",
                "isToday": true,
                "cards": [],
                "total": "0m",
                "totalMs": 0,
                "empty": "Nothing recorded yet",
                "running": false
            })
        );
    }
}
