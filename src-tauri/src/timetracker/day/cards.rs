//! The day as TimeTracker's timesheet shows it: one card per recording and per suggestion, in the order
//! their first span starts.

use chrono::{DateTime, FixedOffset};
use serde::Serialize;
use ts_rs::TS;

use super::records::{Recording, Span, Suggestion};
use super::view::format_duration;
use crate::timetracker::reply::TtProject;

const NO_PROJECT: &str = "No project";

/// A recording, or a suggestion still to review in TimeTracker.
#[derive(Serialize, Clone, Debug, PartialEq, TS)]
#[ts(export, export_to = "src/api/types.gen.ts")]
#[serde(rename_all = "camelCase")]
pub struct DayActivityCard {
    pub id: String,
    /// The note, else the project.
    pub title: String,
    /// "Apollo | Acme" under a note, else the client; `None` without either.
    pub subtitle: Option<String>,
    pub tag: Option<String>,
    /// "10:30–11:30, 12:00–now".
    pub spans: String,
    pub span_count: usize,
    /// "1h 05m".
    pub duration: String,
    pub duration_ms: i64,
    /// An accent name; `None` for a project TimeTracker didn't list.
    pub color: Option<String>,
    /// 0 to 8, darkest first.
    pub shade: Option<u8>,
    pub running: bool,
    /// "Suggested by Slack: Oscorp" on a suggestion; `None` on a recording.
    pub suggested_by: Option<String>,
}

/// The wall-clock time TimeTracker gave, else `ms` in `now`'s offset, in the Mac's clock.
fn clock(iso: Option<&str>, ms: i64, now: &DateTime<FixedOffset>) -> String {
    iso.and_then(|iso| DateTime::parse_from_rfc3339(iso).ok())
        .or_else(|| DateTime::from_timestamp_millis(ms).map(|at| at.with_timezone(now.offset())))
        .map_or_else(String::new, |at| crate::locale::system().time(at.time()))
}

fn span_label(span: &Span, now: &DateTime<FixedOffset>) -> String {
    let start = clock(Some(&span.start_iso), span.start, now);
    let end = span.end.map_or_else(
        || "now".to_string(),
        |end| clock(span.end_iso.as_deref(), end, now),
    );
    format!("{start}–{end}")
}

fn spans_label(spans: &[Span], now: &DateTime<FixedOffset>) -> String {
    spans
        .iter()
        .map(|span| span_label(span, now))
        .collect::<Vec<_>>()
        .join(", ")
}

fn first_start(spans: &[Span]) -> i64 {
    spans
        .iter()
        .map(|span| span.start)
        .min()
        .unwrap_or(i64::MAX)
}

/// The fields a card shows, from a recording or a suggestion.
struct Entry<'a> {
    project_id: Option<&'a str>,
    project: Option<&'a str>,
    client: Option<&'a str>,
    note: &'a str,
}

impl Entry<'_> {
    fn title(&self) -> String {
        match self.note.trim() {
            "" => self.project.unwrap_or(NO_PROJECT).to_string(),
            _ => self.note.to_string(),
        }
    }

    /// TimeTracker's card: project and client under a note, the client alone under the project.
    fn subtitle(&self) -> Option<String> {
        if self.note.trim().is_empty() {
            return self.client.map(String::from);
        }
        let project = self.project.unwrap_or(NO_PROJECT);
        Some(match self.client {
            Some(client) => format!("{project} | {client}"),
            None => project.to_string(),
        })
    }

    fn colour(&self, projects: &[TtProject]) -> (Option<String>, Option<u8>) {
        let listed = self
            .project_id
            .and_then(|id| projects.iter().find(|project| project.id == id));
        (
            listed.map(|project| project.color.clone()),
            listed.map(|project| project.shade),
        )
    }
}

fn recording_card(
    recording: &Recording,
    projects: &[TtProject],
    now: &DateTime<FixedOffset>,
) -> DayActivityCard {
    let entry = Entry {
        project_id: Some(&recording.project_id),
        project: Some(&recording.project),
        client: recording.client.as_deref(),
        note: &recording.note,
    };
    let (color, shade) = entry.colour(projects);
    DayActivityCard {
        id: recording.id.clone(),
        title: entry.title(),
        subtitle: entry.subtitle(),
        tag: recording.tag.clone(),
        spans: spans_label(&recording.spans, now),
        span_count: recording.spans.len(),
        duration: format_duration(recording.duration_ms),
        duration_ms: recording.duration_ms,
        color,
        shade,
        running: recording.running || recording.spans.iter().any(Span::is_open),
        suggested_by: None,
    }
}

fn suggestion_card(
    suggestion: &Suggestion,
    projects: &[TtProject],
    now: &DateTime<FixedOffset>,
) -> DayActivityCard {
    let entry = Entry {
        project_id: suggestion.project_id.as_deref(),
        project: suggestion.project.as_deref(),
        client: suggestion.client.as_deref(),
        note: &suggestion.note,
    };
    let (color, shade) = entry.colour(projects);
    let duration_ms = suggestion
        .spans
        .iter()
        .map(|span| span.end.unwrap_or(now.timestamp_millis()) - span.start)
        .sum();
    let by = match suggestion.by.trim() {
        "" => "TimeTracker",
        by => by,
    };
    DayActivityCard {
        id: suggestion.id.clone(),
        title: entry.title(),
        subtitle: entry.subtitle(),
        tag: suggestion.tag.clone(),
        spans: spans_label(&suggestion.spans, now),
        span_count: suggestion.spans.len(),
        duration: format_duration(duration_ms),
        duration_ms,
        color,
        shade,
        running: suggestion.spans.iter().any(Span::is_open),
        suggested_by: Some(format!("Suggested by {by}")),
    }
}

/// The cards in the order their first span starts; on a tie the recording comes first.
pub(super) fn cards(
    recordings: &[Recording],
    suggestions: &[Suggestion],
    projects: &[TtProject],
    now: &DateTime<FixedOffset>,
) -> Vec<DayActivityCard> {
    let recorded = recordings.iter().map(|r| {
        (
            first_start(&r.spans),
            false,
            recording_card(r, projects, now),
        )
    });
    let suggested = suggestions.iter().map(|s| {
        (
            first_start(&s.spans),
            true,
            suggestion_card(s, projects, now),
        )
    });
    let mut ordered: Vec<_> = recorded.chain(suggested).collect();
    ordered.sort_by_key(|(start, suggested, _)| (*start, *suggested));
    ordered.into_iter().map(|(_, _, card)| card).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn at(hm: &str) -> DateTime<FixedOffset> {
        DateTime::parse_from_rfc3339(&format!("2026-10-23T{hm}:00+02:00")).unwrap()
    }

    fn now() -> DateTime<FixedOffset> {
        at("14:00")
    }

    fn span(start: &str, end: Option<&str>) -> Span {
        Span {
            start: at(start).timestamp_millis(),
            end: end.map(|end| at(end).timestamp_millis()),
            start_iso: at(start).to_rfc3339(),
            end_iso: end.map(|end| at(end).to_rfc3339()),
        }
    }

    fn recording(note: &str, spans: Vec<Span>) -> Recording {
        Recording {
            id: "r1".into(),
            running: false,
            duration_ms: 3_600_000,
            spans,
            project_id: "p1".into(),
            project: "Apollo".into(),
            client: Some("Acme".into()),
            tag: None,
            note: note.into(),
        }
    }

    fn suggestion(note: &str, spans: Vec<Span>) -> Suggestion {
        Suggestion {
            id: "s1".into(),
            kind: "rule".into(),
            by: "Slack: Oscorp".into(),
            spans,
            project_id: Some("p1".into()),
            project: Some("Apollo".into()),
            client: Some("Acme".into()),
            tag: None,
            note: note.into(),
        }
    }

    fn project(id: &str, color: &str, shade: u8) -> TtProject {
        TtProject {
            id: id.into(),
            name: "Apollo".into(),
            client_id: None,
            client: None,
            color: color.into(),
            shade,
            billable: false,
            archived: false,
        }
    }

    fn one(recording: Recording) -> DayActivityCard {
        cards(&[recording], &[], &[], &now()).remove(0)
    }

    #[test]
    fn a_recording_with_a_note_shows_the_note_and_project_with_client() {
        let card = one(recording("QRS-7061", vec![span("10:30", Some("11:30"))]));
        assert_eq!(card.title, "QRS-7061");
        assert_eq!(card.subtitle.as_deref(), Some("Apollo | Acme"));
    }

    #[test]
    fn a_note_without_a_client_shows_the_project_alone_as_subtitle() {
        let mut r = recording("Review", vec![span("10:30", Some("11:30"))]);
        r.client = None;
        assert_eq!(one(r).subtitle.as_deref(), Some("Apollo"));
    }

    #[test]
    fn a_recording_without_a_note_shows_the_project_with_the_client_as_subtitle() {
        for note in ["", "   "] {
            let card = one(recording(note, vec![span("10:30", Some("11:30"))]));
            assert_eq!(card.title, "Apollo", "{note:?}");
            assert_eq!(card.subtitle.as_deref(), Some("Acme"), "{note:?}");
        }
    }

    #[test]
    fn a_recording_without_note_and_client_has_no_subtitle() {
        let mut r = recording("", vec![span("10:30", Some("11:30"))]);
        r.client = None;
        assert_eq!(one(r).subtitle, None);
    }

    #[test]
    fn a_suggestion_without_a_project_is_titled_no_project() {
        let mut s = suggestion("", vec![span("09:00", Some("09:30"))]);
        s.project_id = None;
        s.project = None;
        s.client = None;
        let card = cards(&[], &[s], &[], &now()).remove(0);
        assert_eq!(card.title, "No project");
        assert_eq!(card.subtitle, None);
        assert_eq!((card.color, card.shade), (None, None));
    }

    #[test]
    fn a_suggestion_note_without_a_project_shows_no_project_as_subtitle() {
        let mut s = suggestion("Zoom - Dentist", vec![span("09:00", Some("09:30"))]);
        s.project_id = None;
        s.project = None;
        s.client = None;
        let card = cards(&[], &[s], &[], &now()).remove(0);
        assert_eq!(card.title, "Zoom - Dentist");
        assert_eq!(card.subtitle.as_deref(), Some("No project"));
    }

    #[test]
    fn spans_list_each_range_and_an_open_span_ends_now() {
        let card = one(recording(
            "",
            vec![span("10:30", Some("11:30")), span("12:00", None)],
        ));
        assert_eq!(card.spans, "10:30–11:30, 12:00–now");
        assert_eq!(card.span_count, 2);
    }

    #[test]
    fn a_span_without_wall_clock_end_falls_back_to_the_end_time_in_the_local_offset() {
        let mut closed = span("10:30", Some("11:30"));
        closed.end_iso = None;
        let card = one(recording("", vec![closed]));
        assert_eq!(card.spans, "10:30–11:30");
    }

    #[test]
    fn a_recording_takes_its_duration_from_timetracker() {
        let mut r = recording("", vec![span("10:30", Some("11:30"))]);
        r.duration_ms = 3_900_000;
        let card = one(r);
        assert_eq!(card.duration, "1h 05m");
        assert_eq!(card.duration_ms, 3_900_000);
    }

    #[test]
    fn a_suggestion_sums_its_spans_and_counts_an_open_span_to_now() {
        let s = suggestion("", vec![span("09:00", Some("09:30")), span("12:00", None)]);
        let card = cards(&[], &[s], &[], &now()).remove(0);
        assert_eq!(card.duration_ms, 9_000_000);
        assert_eq!(card.duration, "2h 30m");
    }

    #[test]
    fn color_and_shade_come_from_the_project_with_that_id() {
        let projects = [project("p0", "red", 1), project("p1", "teal", 4)];
        let card = cards(
            &[recording("", vec![span("10:30", Some("11:30"))])],
            &[],
            &projects,
            &now(),
        )
        .remove(0);
        assert_eq!(card.color.as_deref(), Some("teal"));
        assert_eq!(card.shade, Some(4));
    }

    #[test]
    fn an_unlisted_project_has_no_color_or_shade() {
        let card = one(recording("", vec![span("10:30", Some("11:30"))]));
        assert_eq!((card.color, card.shade), (None, None));
    }

    #[test]
    fn running_follows_the_recording_flag_or_an_open_span() {
        let closed = || vec![span("10:30", Some("11:30"))];
        let mut flagged = recording("", closed());
        flagged.running = true;
        let cases = [
            (recording("", closed()), false),
            (flagged, true),
            (recording("", vec![span("12:00", None)]), true),
        ];
        for (r, expected) in cases {
            assert_eq!(one(r.clone()).running, expected, "{r:?}");
        }
    }

    #[test]
    fn a_suggestion_runs_only_with_an_open_span() {
        let closed = suggestion("", vec![span("09:00", Some("09:30"))]);
        let open = suggestion("", vec![span("12:00", None)]);
        assert!(!cards(&[], &[closed], &[], &now())[0].running);
        assert!(cards(&[], &[open], &[], &now())[0].running);
    }

    #[test]
    fn a_suggestion_names_who_suggested_it_and_a_blank_by_means_timetracker() {
        for (by, expected) in [
            ("Slack: Oscorp", "Suggested by Slack: Oscorp"),
            ("", "Suggested by TimeTracker"),
            ("  ", "Suggested by TimeTracker"),
        ] {
            let mut s = suggestion("", vec![span("09:00", Some("09:30"))]);
            s.by = by.into();
            let card = cards(&[], &[s], &[], &now()).remove(0);
            assert_eq!(card.suggested_by.as_deref(), Some(expected), "{by:?}");
        }
    }

    #[test]
    fn a_recording_is_not_suggested() {
        let card = one(recording("", vec![span("10:30", Some("11:30"))]));
        assert_eq!(card.suggested_by, None);
    }

    #[test]
    fn cards_are_ordered_by_first_span_start_across_recordings_and_suggestions() {
        let mut late = recording("late", vec![span("15:00", Some("16:00"))]);
        late.id = "late".into();
        let mut early = recording("early", vec![span("08:00", Some("09:00"))]);
        early.id = "early".into();
        let mut suggested = suggestion("mid", vec![span("12:00", Some("12:30"))]);
        suggested.id = "mid".into();
        let ids: Vec<_> = cards(&[late, early], &[suggested], &[], &now())
            .into_iter()
            .map(|card| card.id)
            .collect();
        assert_eq!(ids, ["early", "mid", "late"]);
    }

    #[test]
    fn the_order_uses_the_earliest_span_not_the_first_listed() {
        let mut a = recording(
            "",
            vec![span("13:00", Some("13:30")), span("08:00", Some("08:30"))],
        );
        a.id = "a".into();
        let mut b = recording("", vec![span("10:00", Some("10:30"))]);
        b.id = "b".into();
        let ids: Vec<_> = cards(&[b, a], &[], &[], &now())
            .into_iter()
            .map(|card| card.id)
            .collect();
        assert_eq!(ids, ["a", "b"]);
    }

    #[test]
    fn on_a_tie_the_recording_comes_before_the_suggestion() {
        let mut s = suggestion("", vec![span("10:00", Some("10:30"))]);
        s.id = "suggested".into();
        let mut r = recording("", vec![span("10:00", Some("10:30"))]);
        r.id = "recorded".into();
        let ids: Vec<_> = cards(&[r], &[s], &[], &now())
            .into_iter()
            .map(|card| card.id)
            .collect();
        assert_eq!(ids, ["recorded", "suggested"]);
    }

    #[test]
    fn no_recordings_and_no_suggestions_give_no_cards() {
        assert!(cards(&[], &[], &[], &now()).is_empty());
    }

    #[test]
    fn a_card_serializes_with_camel_case_names() {
        let mut r = recording("QRS-7061", vec![span("10:30", Some("11:30"))]);
        r.tag = Some("deep".into());
        let card = cards(&[r], &[], &[project("p1", "teal", 4)], &now()).remove(0);
        assert_eq!(
            serde_json::to_value(&card).unwrap(),
            serde_json::json!({
                "id": "r1",
                "title": "QRS-7061",
                "subtitle": "Apollo | Acme",
                "tag": "deep",
                "spans": "10:30–11:30",
                "spanCount": 1,
                "duration": "1h 00m",
                "durationMs": 3_600_000,
                "color": "teal",
                "shade": 4,
                "running": false,
                "suggestedBy": null
            })
        );
    }
}
