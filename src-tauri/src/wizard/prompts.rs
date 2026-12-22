//! When a routine or journal group becomes pending or opens by itself (their `Timing`), and which. Pure.

use chrono::NaiveDateTime;

use crate::clock::is_within_window;
use crate::store::settings::{OpenEvent, Timing};

const EVERY_DAY: &[u8] = &[];

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Target {
    Routine(String),
    Journal(String),
}

/// Why something might open now: its due time, or an event.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Reason {
    Due,
    Event(OpenEvent),
}

/// When a trigger is weighed: the time, and the minutes worked since starting or since the last call
/// (`None` while not working or in a call).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Moment {
    pub at: NaiveDateTime,
    pub worked: Option<u32>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Prompt {
    pub target: Target,
    pub timing: Timing,
}

const REASONS: [(Reason, &str); 7] = [
    (Reason::Due, "due"),
    (Reason::Event(OpenEvent::Start), "start"),
    (Reason::Event(OpenEvent::Context), "context"),
    (Reason::Event(OpenEvent::MeetingStart), "meeting-start"),
    (Reason::Event(OpenEvent::MeetingEnd), "meeting-end"),
    (Reason::Event(OpenEvent::Break), "break"),
    (Reason::Event(OpenEvent::Off), "off"),
];

impl Reason {
    pub fn name(self) -> &'static str {
        REASONS
            .iter()
            .find(|(reason, _)| *reason == self)
            .map_or("due", |(_, name)| name)
    }

    pub fn from_name(name: &str) -> Option<Self> {
        REASONS
            .iter()
            .find(|(_, known)| *known == name)
            .map(|(reason, _)| *reason)
    }
}

impl Target {
    /// The target without its id or title, for the log.
    pub fn kind(&self) -> &'static str {
        match self {
            Target::Routine(_) => "routine",
            Target::Journal(_) => "journal group",
        }
    }

    /// The key it is pending or skipped under in `routines.json`, e.g. `routine:morning`.
    pub fn key(&self) -> String {
        match self {
            Target::Routine(id) => format!("routine:{id}"),
            Target::Journal(group) => format!("journal:{group}"),
        }
    }
}

/// The key a once-a-day trigger is remembered under in `routines.json`, e.g. `routine:morning@due`; the
/// prototype wrote the same keys.
pub fn fired_key(target: &Target, reason: Reason) -> String {
    format!("{}@{}", target.key(), reason.name())
}

/// Whether `reason` concerns `timing` at `moment`: a due time while its window is open (also after the Mac
/// slept through its start), or an event it lists; starting work once its minutes are worked.
pub fn applies(timing: &Timing, reason: Reason, moment: Moment) -> bool {
    match reason {
        Reason::Due => timing
            .due
            .as_ref()
            .is_some_and(|due| is_within_window(EVERY_DAY, &due.from, &due.to, moment.at)),
        Reason::Event(event) => {
            timing.open_on.contains(&event) && worked_long_enough(timing, event, moment)
        }
    }
}

/// Starting work waits for its minutes; the other events apply at once.
fn worked_long_enough(timing: &Timing, event: OpenEvent, moment: Moment) -> bool {
    event != OpenEvent::Start
        || moment
            .worked
            .is_some_and(|worked| worked >= timing.start_minutes)
}

/// The due time, starting work and a context switch only make a target pending: they come while the
/// owner is busy with something else. The other events follow what the owner just did, so they open it.
pub fn only_reminds(reason: Reason) -> bool {
    matches!(
        reason,
        Reason::Due | Reason::Event(OpenEvent::Start | OpenEvent::Context)
    )
}

pub fn fires_once_per_day(reason: Reason) -> bool {
    matches!(
        reason,
        Reason::Due | Reason::Event(OpenEvent::Start | OpenEvent::Context)
    )
}

/// The prompts `reason` triggers now that still have something open, in order. A once-a-day trigger is
/// claimed (`mark`) before the `open` check, so it counts as fired even when nothing was open.
fn triggered<'a>(
    prompts: &'a [Prompt],
    reason: Reason,
    moment: Moment,
    mut mark: impl FnMut(&str) -> bool + 'a,
    mut open: impl FnMut(&Target) -> bool + 'a,
) -> impl Iterator<Item = Target> + 'a {
    prompts
        .iter()
        .filter(move |prompt| applies(&prompt.timing, reason, moment))
        .filter(move |prompt| {
            !fires_once_per_day(reason) || mark(&fired_key(&prompt.target, reason))
        })
        .filter(move |prompt| open(&prompt.target))
        .map(|prompt| prompt.target.clone())
}

/// The first prompt that opens for `reason` and still has something to do; the others wait for their next
/// chance. None for a reason that `only_reminds`.
pub fn first_to_open(
    prompts: &[Prompt],
    reason: Reason,
    moment: Moment,
    mark: impl FnMut(&str) -> bool,
    open: impl FnMut(&Target) -> bool,
) -> Option<Target> {
    if only_reminds(reason) {
        return None;
    }
    triggered(prompts, reason, moment, mark, open).next()
}

/// Every prompt that `reason` makes pending now and that still has something to do; none for a reason
/// that opens.
pub fn to_remind(
    prompts: &[Prompt],
    reason: Reason,
    moment: Moment,
    mark: impl FnMut(&str) -> bool,
    open: impl FnMut(&Target) -> bool,
) -> Vec<Target> {
    if !only_reminds(reason) {
        return Vec::new();
    }
    triggered(prompts, reason, moment, mark, open).collect()
}

/// Moves what already waits for the owner ahead of the others; each part keeps its order.
pub fn pending_first(prompts: &mut [Prompt], is_pending: impl Fn(&Target) -> bool) {
    prompts.sort_by_key(|prompt| !is_pending(&prompt.target));
}

/// The events that came in while the wizard couldn't open anything yet.
#[derive(Default, Debug)]
pub struct Waiting {
    events: Vec<OpenEvent>,
}

impl Waiting {
    pub fn push(&mut self, event: OpenEvent) {
        if !self.events.contains(&event) {
            self.events.push(event);
        }
    }

    /// The next event to try: none while away (they are dropped: nothing opens for what happened while
    /// away) or while the overlay shows something else (they wait).
    pub fn next(&mut self, away: bool, busy: bool) -> Option<OpenEvent> {
        if away {
            self.events.clear();
        }
        if away || busy || self.events.is_empty() {
            return None;
        }
        Some(self.events.remove(0))
    }
}

#[cfg(test)]
mod tests {
    use std::collections::HashSet;

    use chrono::NaiveDate;

    use super::*;

    fn worked_at(hour: u32, minute: u32, worked: Option<u32>) -> Moment {
        Moment {
            at: NaiveDate::from_ymd_opt(2026, 9, 28)
                .unwrap()
                .and_hms_opt(hour, minute, 0)
                .unwrap(),
            worked,
        }
    }

    fn at(hour: u32, minute: u32) -> Moment {
        worked_at(hour, minute, None)
    }

    fn starting_after(minutes: u32) -> Timing {
        Timing {
            start_minutes: minutes,
            ..on_events(vec![OpenEvent::Start])
        }
    }

    fn on_events(open_on: Vec<OpenEvent>) -> Timing {
        Timing {
            open_on,
            ..Timing::default()
        }
    }

    fn routine(id: &str, timing: Timing) -> Prompt {
        Prompt {
            target: Target::Routine(id.into()),
            timing,
        }
    }

    fn journal(group: &str, timing: Timing) -> Prompt {
        Prompt {
            target: Target::Journal(group.into()),
            timing,
        }
    }

    fn open(
        prompts: &[Prompt],
        reason: Reason,
        moment: Moment,
        fired: &mut HashSet<String>,
        pending: bool,
    ) -> Option<Target> {
        first_to_open(
            prompts,
            reason,
            moment,
            |key| fired.insert(key.to_string()),
            |_| pending,
        )
    }

    #[test]
    fn a_due_window_opens_inside_it_and_not_before_or_at_its_end() {
        let morning = Timing::new("09:45", "13:00", vec![]);
        for (now, expected) in [
            (at(9, 44), false),
            (at(9, 45), true),
            (at(11, 0), true),
            (at(13, 0), false),
        ] {
            assert_eq!(applies(&morning, Reason::Due, now), expected, "{now:?}");
        }
    }

    #[test]
    fn a_due_time_without_an_end_stays_open_until_the_end_of_the_day() {
        let evening = Timing::new("18:00", "", vec![]);
        assert!(applies(&evening, Reason::Due, at(23, 30)));
    }

    #[test]
    fn nothing_is_due_without_a_due_time() {
        let no_due = Timing {
            due: None,
            ..Timing::default()
        };
        assert!(!applies(&no_due, Reason::Due, at(10, 0)));
    }

    #[test]
    fn events_apply_only_to_what_lists_them() {
        let evening = on_events(vec![OpenEvent::Off]);
        assert!(applies(&evening, Reason::Event(OpenEvent::Off), at(18, 0)));
        assert!(!applies(
            &evening,
            Reason::Event(OpenEvent::Start),
            worked_at(9, 0, Some(60))
        ));
    }

    #[test]
    fn starting_work_applies_only_once_its_minutes_are_worked() {
        let timing = starting_after(30);
        let start = Reason::Event(OpenEvent::Start);
        for (worked, expected) in [
            (None, false),
            (Some(0), false),
            (Some(29), false),
            (Some(30), true),
            (Some(90), true),
        ] {
            assert_eq!(
                applies(&timing, start, worked_at(10, 0, worked)),
                expected,
                "{worked:?}"
            );
        }
    }

    #[test]
    fn a_start_after_zero_minutes_applies_at_once_while_working() {
        let timing = starting_after(0);
        let start = Reason::Event(OpenEvent::Start);
        assert!(applies(&timing, start, worked_at(9, 0, Some(0))));
        assert!(!applies(&timing, start, worked_at(9, 0, None)));
    }

    #[test]
    fn other_events_and_the_due_time_ignore_the_minutes_worked() {
        let timing = Timing {
            open_on: vec![OpenEvent::Context, OpenEvent::Off],
            ..Timing::new("09:00", "13:00", vec![])
        };
        for reason in [
            Reason::Due,
            Reason::Event(OpenEvent::Context),
            Reason::Event(OpenEvent::Off),
        ] {
            assert!(
                applies(&timing, reason, worked_at(10, 0, None)),
                "{reason:?}"
            );
            assert!(
                applies(&timing, reason, worked_at(10, 0, Some(0))),
                "{reason:?}"
            );
        }
    }

    #[test]
    fn each_timing_waits_for_its_own_start_minutes() {
        let prompts = [
            routine("early", starting_after(10)),
            routine("later", starting_after(30)),
        ];
        let mut fired = HashSet::new();

        assert_eq!(
            remind(
                &prompts,
                Reason::Event(OpenEvent::Start),
                worked_at(10, 0, Some(15)),
                &mut fired,
                true
            ),
            [Target::Routine("early".into())]
        );
        assert_eq!(fired, HashSet::from(["routine:early@start".to_string()]));
    }

    #[test]
    fn only_the_due_time_start_and_context_remind() {
        for (reason, expected) in [
            (Reason::Due, true),
            (Reason::Event(OpenEvent::Start), true),
            (Reason::Event(OpenEvent::Context), true),
            (Reason::Event(OpenEvent::MeetingStart), false),
            (Reason::Event(OpenEvent::MeetingEnd), false),
            (Reason::Event(OpenEvent::Break), false),
            (Reason::Event(OpenEvent::Off), false),
        ] {
            assert_eq!(only_reminds(reason), expected, "{reason:?}");
        }
    }

    #[test]
    fn a_target_is_pending_under_its_kind_and_id() {
        assert_eq!(Target::Routine("morning".into()).key(), "routine:morning");
        assert_eq!(Target::Journal("Dusk".into()).key(), "journal:Dusk");
    }

    #[test]
    fn only_the_due_time_start_and_context_open_once_a_day() {
        for (reason, expected) in [
            (Reason::Due, true),
            (Reason::Event(OpenEvent::Start), true),
            (Reason::Event(OpenEvent::Context), true),
            (Reason::Event(OpenEvent::MeetingStart), false),
            (Reason::Event(OpenEvent::MeetingEnd), false),
            (Reason::Event(OpenEvent::Break), false),
            (Reason::Event(OpenEvent::Off), false),
        ] {
            assert_eq!(fires_once_per_day(reason), expected, "{reason:?}");
        }
    }

    #[test]
    fn fired_keys_follow_the_prototype_spelling() {
        for (target, reason, expected) in [
            (
                Target::Routine("morning".into()),
                Reason::Due,
                "routine:morning@due",
            ),
            (
                Target::Journal("Dusk".into()),
                Reason::Event(OpenEvent::Off),
                "journal:Dusk@off",
            ),
            (
                Target::Routine("standup".into()),
                Reason::Event(OpenEvent::MeetingEnd),
                "routine:standup@meeting-end",
            ),
            (
                Target::Routine("x".into()),
                Reason::Event(OpenEvent::MeetingStart),
                "routine:x@meeting-start",
            ),
            (
                Target::Routine("x".into()),
                Reason::Event(OpenEvent::Break),
                "routine:x@break",
            ),
        ] {
            assert_eq!(fired_key(&target, reason), expected);
        }
    }

    #[test]
    fn a_reason_name_round_trips_for_every_reason() {
        for (reason, name) in REASONS {
            assert_eq!(reason.name(), name);
            assert_eq!(Reason::from_name(name), Some(reason), "{name}");
        }
        assert_eq!(
            Reason::from_name("break"),
            Some(Reason::Event(OpenEvent::Break))
        );
    }

    #[test]
    fn pending_prompts_move_ahead_and_each_part_keeps_its_order() {
        let mut prompts = ["a", "b", "c", "d"].map(|id| routine(id, Timing::default()));
        pending_first(
            &mut prompts,
            |target| matches!(target, Target::Routine(id) if id == "b" || id == "d"),
        );
        let ids: Vec<String> = prompts.iter().map(|p| p.target.key()).collect();
        assert_eq!(ids, ["routine:b", "routine:d", "routine:a", "routine:c"]);
    }

    #[test]
    fn nothing_moves_when_nothing_is_pending() {
        let mut prompts = ["a", "b", "c"].map(|id| routine(id, Timing::default()));
        let before = prompts.clone();
        pending_first(&mut prompts, |_| false);
        assert_eq!(prompts, before);
    }

    #[test]
    fn back_from_a_break_opens_the_pending_routine_that_lists_it() {
        let mut prompts = [
            routine("first", on_events(vec![OpenEvent::Break])),
            routine("second", on_events(vec![OpenEvent::Break])),
            routine("unlisted", on_events(vec![OpenEvent::Off])),
        ];
        let is_pending = |target: &Target| *target == Target::Routine("second".into());
        pending_first(&mut prompts, is_pending);
        let mut fired = HashSet::new();

        let opened = first_to_open(
            &prompts,
            Reason::Event(OpenEvent::Break),
            at(11, 0),
            |key| fired.insert(key.to_string()),
            is_pending,
        );

        assert_eq!(opened, Some(Target::Routine("second".into())));
    }

    #[test]
    fn back_from_a_break_ignores_prompts_that_do_not_list_it() {
        let prompts = [routine("late", on_events(vec![OpenEvent::Off]))];
        let mut fired = HashSet::new();

        assert_eq!(
            open(
                &prompts,
                Reason::Event(OpenEvent::Break),
                at(11, 0),
                &mut fired,
                true
            ),
            None
        );
    }

    #[test]
    fn back_from_a_break_opens_every_time_and_remembers_nothing() {
        let prompts = [routine("stretch", on_events(vec![OpenEvent::Break]))];
        let mut fired = HashSet::new();

        for _ in 0..2 {
            assert_eq!(
                open(
                    &prompts,
                    Reason::Event(OpenEvent::Break),
                    at(11, 0),
                    &mut fired,
                    true
                ),
                Some(Target::Routine("stretch".into()))
            );
        }
        assert!(fired.is_empty());
    }

    fn remind(
        prompts: &[Prompt],
        reason: Reason,
        moment: Moment,
        fired: &mut HashSet<String>,
        pending: bool,
    ) -> Vec<Target> {
        to_remind(
            prompts,
            reason,
            moment,
            |key| fired.insert(key.to_string()),
            |_| pending,
        )
    }

    #[test]
    fn a_due_routine_is_reminded_once_per_day() {
        let prompts = [routine("morning", Timing::new("09:45", "13:00", vec![]))];
        let mut fired = HashSet::new();

        assert_eq!(
            remind(&prompts, Reason::Due, at(11, 0), &mut fired, true),
            [Target::Routine("morning".into())]
        );
        assert_eq!(
            remind(&prompts, Reason::Due, at(11, 5), &mut fired, true),
            Vec::<Target>::new()
        );
        assert_eq!(fired, HashSet::from(["routine:morning@due".to_string()]));
    }

    #[test]
    fn start_and_context_remind_what_lists_them_once_per_day() {
        let prompts = [journal(
            "Dusk",
            on_events(vec![OpenEvent::Start, OpenEvent::Context]),
        )];
        for event in [OpenEvent::Start, OpenEvent::Context] {
            let mut fired = HashSet::new();
            assert_eq!(
                remind(
                    &prompts,
                    Reason::Event(event),
                    worked_at(9, 0, Some(30)),
                    &mut fired,
                    true
                ),
                [Target::Journal("Dusk".into())],
                "{event:?}"
            );
            assert_eq!(
                remind(
                    &prompts,
                    Reason::Event(event),
                    worked_at(9, 5, Some(35)),
                    &mut fired,
                    true
                ),
                Vec::<Target>::new(),
                "{event:?}"
            );
        }
    }

    #[test]
    fn every_triggered_prompt_is_reminded_in_order() {
        let prompts = [
            routine("morning", Timing::new("09:00", "13:00", vec![])),
            routine("late", Timing::new("18:00", "", vec![])),
            journal("Dusk", Timing::new("09:00", "13:00", vec![])),
        ];
        let mut fired = HashSet::new();

        assert_eq!(
            remind(&prompts, Reason::Due, at(10, 0), &mut fired, true),
            [
                Target::Routine("morning".into()),
                Target::Journal("Dusk".into())
            ]
        );
        assert_eq!(
            fired,
            HashSet::from([
                "routine:morning@due".to_string(),
                "journal:Dusk@due".to_string()
            ])
        );
    }

    #[test]
    fn a_prompt_that_reminded_already_is_left_out() {
        let prompts = [
            routine("morning", Timing::new("09:00", "13:00", vec![])),
            journal("Dusk", Timing::new("09:00", "13:00", vec![])),
        ];
        let mut fired = HashSet::from(["routine:morning@due".to_string()]);

        assert_eq!(
            remind(&prompts, Reason::Due, at(10, 0), &mut fired, true),
            [Target::Journal("Dusk".into())]
        );
    }

    #[test]
    fn a_prompt_with_nothing_open_counts_as_reminded_for_the_day() {
        let prompts = [routine("morning", Timing::new("09:45", "13:00", vec![]))];
        let mut fired = HashSet::new();

        assert_eq!(
            remind(&prompts, Reason::Due, at(10, 0), &mut fired, false),
            Vec::<Target>::new()
        );
        assert!(fired.contains("routine:morning@due"));
        assert_eq!(
            remind(&prompts, Reason::Due, at(10, 30), &mut fired, true),
            Vec::<Target>::new()
        );
    }

    #[test]
    fn nothing_is_reminded_for_a_reason_that_opens() {
        let prompts = [journal("Dusk", on_events(vec![OpenEvent::Off]))];
        let mut fired = HashSet::new();

        assert_eq!(
            remind(
                &prompts,
                Reason::Event(OpenEvent::Off),
                at(18, 0),
                &mut fired,
                true
            ),
            Vec::<Target>::new()
        );
        assert!(fired.is_empty());
    }

    #[test]
    fn nothing_opens_for_a_reason_that_only_reminds() {
        let prompts = [
            routine(
                "morning",
                Timing::new("09:45", "13:00", vec![OpenEvent::Start]),
            ),
            journal("Dusk", on_events(vec![OpenEvent::Context])),
        ];
        for reason in [
            Reason::Due,
            Reason::Event(OpenEvent::Start),
            Reason::Event(OpenEvent::Context),
        ] {
            let mut fired = HashSet::new();
            assert_eq!(
                open(&prompts, reason, at(11, 0), &mut fired, true),
                None,
                "{reason:?}"
            );
            assert!(fired.is_empty(), "{reason:?}");
        }
    }

    #[test]
    fn events_that_repeat_open_every_time_and_remember_nothing() {
        let prompts = [journal(
            "Dusk",
            on_events(vec![OpenEvent::Off, OpenEvent::MeetingEnd]),
        )];
        for event in [OpenEvent::Off, OpenEvent::MeetingEnd] {
            let mut fired = HashSet::new();
            for _ in 0..2 {
                assert_eq!(
                    open(&prompts, Reason::Event(event), at(18, 0), &mut fired, true),
                    Some(Target::Journal("Dusk".into())),
                    "{event:?}"
                );
            }
            assert!(fired.is_empty(), "{event:?}");
        }
    }

    #[test]
    fn prompts_that_do_not_list_the_event_are_not_opened() {
        let prompts = [
            routine("late", on_events(vec![OpenEvent::Off])),
            routine("morning", on_events(vec![OpenEvent::MeetingEnd])),
        ];
        let mut fired = HashSet::new();

        assert_eq!(
            open(
                &prompts,
                Reason::Event(OpenEvent::MeetingEnd),
                at(11, 0),
                &mut fired,
                true
            ),
            Some(Target::Routine("morning".into()))
        );
    }

    #[test]
    fn the_next_listing_prompt_opens_when_the_first_has_nothing_open() {
        let prompts = [
            routine("morning", on_events(vec![OpenEvent::Off])),
            journal("Dusk", on_events(vec![OpenEvent::Off])),
        ];

        let opened = first_to_open(
            &prompts,
            Reason::Event(OpenEvent::Off),
            at(18, 0),
            |_| true,
            |target| matches!(target, Target::Journal(_)),
        );

        assert_eq!(opened, Some(Target::Journal("Dusk".into())));
    }

    #[test]
    fn the_first_listing_prompt_in_order_wins() {
        let prompts = [
            routine("morning", on_events(vec![OpenEvent::MeetingStart])),
            journal("Dusk", on_events(vec![OpenEvent::MeetingStart])),
        ];
        let mut fired = HashSet::new();

        assert_eq!(
            open(
                &prompts,
                Reason::Event(OpenEvent::MeetingStart),
                at(10, 0),
                &mut fired,
                true
            ),
            Some(Target::Routine("morning".into()))
        );
    }

    #[test]
    fn nothing_opens_when_nothing_is_open() {
        let prompts = [journal("Dusk", on_events(vec![OpenEvent::Off]))];
        let mut fired = HashSet::new();

        assert_eq!(
            open(
                &prompts,
                Reason::Event(OpenEvent::Off),
                at(18, 0),
                &mut fired,
                false
            ),
            None
        );
    }

    #[test]
    fn waiting_events_come_out_in_order() {
        let mut waiting = Waiting::default();
        waiting.push(OpenEvent::Start);
        waiting.push(OpenEvent::Context);

        assert_eq!(waiting.next(false, false), Some(OpenEvent::Start));
        assert_eq!(waiting.next(false, false), Some(OpenEvent::Context));
        assert_eq!(waiting.next(false, false), None);
    }

    #[test]
    fn pushing_the_same_event_twice_keeps_one() {
        let mut waiting = Waiting::default();
        waiting.push(OpenEvent::Start);
        waiting.push(OpenEvent::Start);

        assert_eq!(waiting.next(false, false), Some(OpenEvent::Start));
        assert_eq!(waiting.next(false, false), None);
    }

    #[test]
    fn waiting_events_are_kept_while_busy() {
        let mut waiting = Waiting::default();
        waiting.push(OpenEvent::Start);

        assert_eq!(waiting.next(false, true), None);
        assert_eq!(waiting.next(false, false), Some(OpenEvent::Start));
    }

    #[test]
    fn waiting_events_are_dropped_while_away() {
        let mut waiting = Waiting::default();
        waiting.push(OpenEvent::Start);

        assert_eq!(waiting.next(true, false), None);
        assert_eq!(waiting.next(false, false), None);
    }
}
