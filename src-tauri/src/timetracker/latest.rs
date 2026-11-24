//! The timers used lately, suggested ones included: TimeTracker keeps a timer another app starts as a
//! suggestion until the owner approves it, and `timer recent` lists only recordings. Without them, the
//! newest timer would be an older approved one.

use chrono::{Days, NaiveDate};

use super::client::{self, TimeTracker};
use super::day::records::Suggestion;
use super::reply::RecentTimer;
use crate::error::AppResult;

/// The source of Daybook's own records (calls, logged time); the timers it starts come as `cli`.
const DAYBOOK_SOURCE: &str = "Daybook";

fn suggested_timer(suggestion: &Suggestion) -> Option<RecentTimer> {
    if suggestion.kind != "stored" || suggestion.by == DAYBOOK_SOURCE {
        return None;
    }
    Some(RecentTimer {
        project_id: suggestion.project_id.clone()?,
        project: suggestion.project.clone().unwrap_or_default(),
        tag: suggestion.tag.clone(),
        note: suggestion.note.clone(),
        last_used_at: suggestion.spans.iter().map(|span| span.start).max()?,
    })
}

/// The recorded and the suggested timers, newest first, one per project, note and tag; at most `limit`.
pub fn merge(
    recorded: Vec<RecentTimer>,
    suggested: &[Suggestion],
    limit: usize,
) -> Vec<RecentTimer> {
    let mut timers: Vec<RecentTimer> = suggested.iter().filter_map(suggested_timer).collect();
    timers.extend(recorded);
    timers.sort_by_key(|timer| std::cmp::Reverse(timer.last_used_at));
    let mut latest: Vec<RecentTimer> = Vec::new();
    for timer in timers {
        let seen = latest.iter().any(|kept| {
            kept.project_id == timer.project_id && kept.note == timer.note && kept.tag == timer.tag
        });
        if !seen {
            latest.push(timer);
        }
    }
    latest.truncate(limit);
    latest
}

/// `timer recent` with yesterday's and today's suggested timers; at most `limit`, newest first.
pub fn recent(tt: &dyn TimeTracker, limit: u8, today: NaiveDate) -> AppResult<Vec<RecentTimer>> {
    let recorded = client::recent(tt, limit)?;
    let mut suggested = client::suggestions(tt, today)?;
    if let Some(yesterday) = today.checked_sub_days(Days::new(1)) {
        suggested.extend(client::suggestions(tt, yesterday)?);
    }
    Ok(merge(recorded, &suggested, usize::from(limit)))
}

#[cfg(test)]
mod tests {
    use std::sync::Mutex;

    use super::super::client::{RawReply, RunFailure, Watch};
    use super::super::day::records::Span;
    use super::*;

    fn recorded(project_id: &str, note: &str, tag: Option<&str>, last_used_at: i64) -> RecentTimer {
        RecentTimer {
            project_id: project_id.into(),
            project: format!("Project {project_id}"),
            tag: tag.map(String::from),
            note: note.into(),
            last_used_at,
        }
    }

    fn span(start: i64, end: Option<i64>) -> Span {
        Span {
            start,
            end,
            start_iso: String::new(),
            end_iso: None,
        }
    }

    fn stored(
        project_id: Option<&str>,
        note: &str,
        tag: Option<&str>,
        spans: Vec<Span>,
    ) -> Suggestion {
        Suggestion {
            id: format!("s-{note}"),
            kind: "stored".into(),
            by: "cli".into(),
            spans,
            project_id: project_id.map(String::from),
            project: project_id.map(|id| format!("Project {id}")),
            client: None,
            tag: tag.map(String::from),
            note: note.into(),
        }
    }

    fn notes(timers: &[RecentTimer]) -> Vec<&str> {
        timers.iter().map(|timer| timer.note.as_str()).collect()
    }

    #[test]
    fn a_suggested_timer_shows_up_ahead_of_older_recorded_ones() {
        let recent = vec![recorded("p1", "old work", None, 1_000)];
        let suggestions = [stored(
            Some("p2"),
            "after the break",
            None,
            vec![span(5_000, None)],
        )];
        let merged = merge(recent, &suggestions, 8);
        assert_eq!(
            merged,
            vec![
                recorded("p2", "after the break", None, 5_000),
                recorded("p1", "old work", None, 1_000),
            ]
        );
        assert_eq!(merged[0].project, "Project p2");
    }

    #[test]
    fn a_finished_suggested_timer_counts_by_the_start_of_its_newest_span() {
        let suggestions = [stored(
            Some("p2"),
            "split day",
            None,
            vec![
                span(2_000, Some(2_500)),
                span(4_000, Some(4_500)),
                span(3_000, Some(3_500)),
            ],
        )];
        let merged = merge(vec![recorded("p1", "x", None, 3_900)], &suggestions, 8);
        assert_eq!(notes(&merged), ["split day", "x"]);
        assert_eq!(merged[0].last_used_at, 4_000);
    }

    #[test]
    fn recorded_and_suggested_timers_are_ordered_newest_first_together() {
        let recent = vec![
            recorded("p1", "recorded new", None, 9_000),
            recorded("p1", "recorded old", None, 1_000),
        ];
        let suggestions = [
            stored(
                Some("p2"),
                "suggested mid",
                None,
                vec![span(5_000, Some(6_000))],
            ),
            stored(
                Some("p2"),
                "suggested newest",
                None,
                vec![span(10_000, None)],
            ),
        ];
        let merged = merge(recent, &suggestions, 8);
        assert_eq!(
            notes(&merged),
            [
                "suggested newest",
                "recorded new",
                "suggested mid",
                "recorded old"
            ]
        );
    }

    #[test]
    fn duplicates_of_project_note_and_tag_keep_only_the_newest() {
        let recent = vec![recorded("p1", "review", Some("Dev"), 1_000)];
        let suggestions = [
            stored(Some("p1"), "review", Some("Dev"), vec![span(7_000, None)]),
            stored(
                Some("p1"),
                "review",
                Some("Dev"),
                vec![span(3_000, Some(4_000))],
            ),
        ];
        assert_eq!(
            merge(recent, &suggestions, 8),
            vec![recorded("p1", "review", Some("Dev"), 7_000)]
        );
    }

    #[test]
    fn a_newer_recording_wins_over_an_older_duplicate_suggestion() {
        let recent = vec![recorded("p1", "review", None, 8_000)];
        let suggestions = [stored(
            Some("p1"),
            "review",
            None,
            vec![span(2_000, Some(3_000))],
        )];
        assert_eq!(
            merge(recent, &suggestions, 8),
            vec![recorded("p1", "review", None, 8_000)]
        );
    }

    #[test]
    fn a_different_tag_a_different_note_or_a_different_project_is_a_separate_entry() {
        let suggestions = [
            stored(Some("p1"), "review", Some("Dev"), vec![span(4_000, None)]),
            stored(Some("p1"), "review", Some("Admin"), vec![span(3_000, None)]),
            stored(Some("p1"), "review", None, vec![span(2_000, None)]),
            stored(Some("p1"), "other", Some("Dev"), vec![span(1_500, None)]),
            stored(Some("p2"), "review", Some("Dev"), vec![span(1_000, None)]),
        ];
        let merged = merge(vec![], &suggestions, 8);
        let keys: Vec<(&str, &str, Option<&str>)> = merged
            .iter()
            .map(|timer| {
                (
                    timer.project_id.as_str(),
                    timer.note.as_str(),
                    timer.tag.as_deref(),
                )
            })
            .collect();
        assert_eq!(
            keys,
            [
                ("p1", "review", Some("Dev")),
                ("p1", "review", Some("Admin")),
                ("p1", "review", None),
                ("p1", "other", Some("Dev")),
                ("p2", "review", Some("Dev")),
            ]
        );
    }

    #[test]
    fn suggestions_that_are_no_timers_are_left_out() {
        let mut rule = stored(Some("p1"), "rule", None, vec![span(9_000, Some(9_500))]);
        rule.kind = "rule".into();
        let mut unknown_kind = stored(Some("p1"), "unknown kind", None, vec![span(9_000, None)]);
        unknown_kind.kind = String::new();
        let mut call = stored(Some("p1"), "call", None, vec![span(9_000, Some(9_500))]);
        call.by = "Daybook".into();
        let suggestions = [
            rule,
            unknown_kind,
            call,
            stored(None, "no project", None, vec![span(9_000, Some(9_500))]),
            stored(Some("p1"), "no spans", None, vec![]),
            stored(Some("p1"), "kept", None, vec![span(2_000, None)]),
        ];
        assert_eq!(
            merge(vec![], &suggestions, 8),
            vec![recorded("p1", "kept", None, 2_000)]
        );
    }

    #[test]
    fn at_most_the_limit_of_the_newest_timers_are_kept() {
        let recent = vec![
            recorded("p1", "a", None, 4_000),
            recorded("p1", "b", None, 2_000),
        ];
        let suggestions = [
            stored(Some("p2"), "c", None, vec![span(3_000, None)]),
            stored(Some("p2"), "d", None, vec![span(1_000, None)]),
        ];
        assert_eq!(
            notes(&merge(recent.clone(), &suggestions, 3)),
            ["a", "c", "b"]
        );
        assert_eq!(notes(&merge(recent, &suggestions, 0)), Vec::<&str>::new());
    }

    struct Fake {
        calls: Mutex<Vec<Vec<String>>>,
    }

    impl TimeTracker for Fake {
        fn run(&self, args: &[&str]) -> Result<RawReply, RunFailure> {
            self.calls
                .lock()
                .unwrap()
                .push(args.iter().map(|arg| arg.to_string()).collect());
            let stdout = match args {
                ["timer", "recent", ..] => {
                    r#"[{"projectId":"p1","project":"Apollo","tag":null,"note":"yesterday's recording","lastUsedAt":1000}]"#
                }
                ["suggestions", "2026-10-23", ..] => {
                    r#"[{"id":"s1","kind":"stored","by":"cli","projectId":"p2","project":"Zephyr","client":null,"tag":null,"note":"today's timer","spans":[{"start":3000,"end":null,"startIso":"2026-10-23T10:00:00+02:00","endIso":null}]}]"#
                }
                ["suggestions", "2026-10-22", ..] => {
                    r#"[{"id":"s2","kind":"stored","by":"cli","projectId":"p3","project":"Orion","client":null,"tag":"Dev","note":"late yesterday","spans":[{"start":2000,"end":2500,"startIso":"2026-10-22T23:00:00+02:00","endIso":"2026-10-22T23:30:00+02:00"}]}]"#
                }
                _ => "[]",
            };
            Ok(RawReply {
                code: Some(0),
                stdout: stdout.into(),
                stderr: String::new(),
            })
        }

        fn watch(&self) -> Result<Box<dyn Watch>, RunFailure> {
            Err(RunFailure::Missing)
        }
    }

    #[test]
    fn recent_merges_the_recent_timers_with_todays_and_yesterdays_suggestions() {
        let tt = Fake {
            calls: Mutex::new(Vec::new()),
        };
        let today = NaiveDate::from_ymd_opt(2026, 10, 23).unwrap();
        let timers = recent(&tt, 8, today).unwrap();
        assert_eq!(
            timers,
            vec![
                recorded("p2", "today's timer", None, 3_000).with_project("Zephyr"),
                recorded("p3", "late yesterday", Some("Dev"), 2_000).with_project("Orion"),
                recorded("p1", "yesterday's recording", None, 1_000).with_project("Apollo"),
            ]
        );
        assert_eq!(
            tt.calls.lock().unwrap().clone(),
            vec![
                vec!["timer", "recent", "--limit", "8", "--json"],
                vec!["suggestions", "2026-10-23", "--json"],
                vec!["suggestions", "2026-10-22", "--json"],
            ]
        );
    }

    #[test]
    fn recent_keeps_to_the_limit() {
        let tt = Fake {
            calls: Mutex::new(Vec::new()),
        };
        let today = NaiveDate::from_ymd_opt(2026, 10, 23).unwrap();
        let timers = recent(&tt, 2, today).unwrap();
        assert_eq!(notes(&timers), ["today's timer", "late yesterday"]);
    }

    impl RecentTimer {
        fn with_project(mut self, project: &str) -> Self {
            self.project = project.into();
            self
        }
    }
}
