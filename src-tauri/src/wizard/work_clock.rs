//! How long the owner has worked today since starting or since their last call ended, for the "after starting
//! work" trigger. Pure.

use chrono::NaiveDateTime;

#[derive(Default, Debug)]
pub struct WorkClock {
    since: Option<NaiveDateTime>,
}

impl WorkClock {
    fn started_on_day_of(&self, at: NaiveDateTime) -> bool {
        self.since.is_some_and(|since| since.date() == at.date())
    }

    /// Work started at `at`; a start already known for that day stays.
    pub fn started(&mut self, at: NaiveDateTime) {
        if !self.started_on_day_of(at) {
            self.since = Some(at);
        }
    }

    /// A call ended at `at`: the count starts over, so a day that opens with a meeting waits after it too.
    pub fn call_ended(&mut self, at: NaiveDateTime) {
        if let Some(since) = self.since.filter(|_| self.started_on_day_of(at)) {
            self.since = Some(since.max(at));
        }
    }

    /// Whole minutes since then; `None` in a call or before work started that day.
    pub fn worked(&self, now: NaiveDateTime, in_call: bool) -> Option<u32> {
        if in_call || !self.started_on_day_of(now) {
            return None;
        }
        let since = self.since?;
        u32::try_from((now - since).num_minutes()).ok()
    }
}

#[cfg(test)]
mod tests {
    use chrono::NaiveDate;

    use super::*;

    fn at(day: u32, hour: u32, minute: u32) -> NaiveDateTime {
        NaiveDate::from_ymd_opt(2026, 9, day)
            .unwrap()
            .and_hms_opt(hour, minute, 0)
            .unwrap()
    }

    fn started_at_nine() -> WorkClock {
        let mut clock = WorkClock::default();
        clock.started(at(28, 9, 0));
        clock
    }

    #[test]
    fn nothing_is_worked_before_work_started() {
        assert_eq!(WorkClock::default().worked(at(28, 10, 0), false), None);
    }

    #[test]
    fn the_minutes_count_from_the_start() {
        let clock = started_at_nine();
        for (now, expected) in [(at(28, 9, 0), 0), (at(28, 9, 29), 29), (at(28, 10, 30), 90)] {
            assert_eq!(clock.worked(now, false), Some(expected), "{now}");
        }
    }

    #[test]
    fn a_second_start_the_same_day_keeps_the_first() {
        let mut clock = started_at_nine();
        clock.started(at(28, 11, 0));

        assert_eq!(clock.worked(at(28, 11, 30), false), Some(150));
    }

    #[test]
    fn a_start_on_a_new_day_replaces_yesterdays() {
        let mut clock = started_at_nine();
        clock.started(at(29, 8, 0));

        assert_eq!(clock.worked(at(29, 8, 20), false), Some(20));
    }

    #[test]
    fn a_call_ending_restarts_the_count_from_its_end() {
        let mut clock = started_at_nine();
        clock.call_ended(at(28, 10, 0));

        assert_eq!(clock.worked(at(28, 10, 10), false), Some(10));
    }

    #[test]
    fn a_call_ending_before_any_start_today_changes_nothing() {
        let mut clock = WorkClock::default();
        clock.call_ended(at(28, 10, 0));
        assert_eq!(clock.worked(at(28, 10, 10), false), None);

        let mut clock = started_at_nine();
        clock.call_ended(at(29, 8, 0));
        assert_eq!(clock.worked(at(29, 8, 10), false), None);
    }

    #[test]
    fn nothing_is_worked_during_a_call() {
        let clock = started_at_nine();

        assert_eq!(clock.worked(at(28, 10, 0), true), None);
    }

    #[test]
    fn the_next_day_without_a_new_start_counts_nothing() {
        let clock = started_at_nine();

        assert_eq!(clock.worked(at(29, 9, 30), false), None);
    }
}
