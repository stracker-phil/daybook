//! Dates and times as Daybook shows them, formatted by macOS (`NSDateFormatter`) for the Mac's language and
//! region, its 24-hour setting included (ADR 0050). Each form is a template the formatter adapts to the
//! locale.

use std::path::Path;
use std::sync::{Mutex, OnceLock};
use std::time::Duration;

use chrono::{Datelike, NaiveDate, NaiveDateTime, NaiveTime};
use objc2_foundation::{NSDate, NSDateFormatter, NSLocale, NSString, NSTimeZone};

use crate::lock::MutexExt;
use crate::process;

const READ_TIMEOUT: Duration = Duration::from_secs(3);

/// A locale to format in: the Mac's own, or one named by its identifier (`de_AT`, `en_US@rg=atzzzz`).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct DateLocale {
    /// `None` is the Mac's current locale, which follows changes in System Settings.
    id: Option<&'static str>,
}

impl DateLocale {
    /// A locale by identifier, as macOS writes it: `de_AT`, `en-GB`, `en_US@rg=atzzzz`.
    pub fn parse(tag: &str) -> Self {
        Self {
            id: Some(intern(&tag.trim().replace('-', "_"))),
        }
    }

    /// "Dienstag", "Tuesday".
    pub fn weekday(&self, day: NaiveDate) -> String {
        self.format(midnight(day), "EEEE")
    }

    /// The month on its own: "Jänner", "October".
    pub fn month(&self, day: NaiveDate) -> String {
        self.format(midnight(day), "LLLL")
    }

    /// "27. Oktober 2026", "27 October 2026", "October 27, 2026".
    pub fn long_date(&self, day: NaiveDate) -> String {
        self.format(midnight(day), "yMMMMd")
    }

    /// Another day's title: "Dienstag, 27. Oktober", "Tuesday, October 27".
    pub fn day_title(&self, day: NaiveDate) -> String {
        self.format(midnight(day), "EEEEMMMMd")
    }

    /// "27. Okt.", "27 Oct", "Oct 27"; with the year when it isn't `today`'s.
    pub fn short_date(&self, date: NaiveDate, today: NaiveDate) -> String {
        self.format(midnight(date), &with_year_if_other(date, today, "MMMd"))
    }

    /// `short_date` with the short weekday: "Di., 27. Okt.", "Tue, Oct 27".
    pub fn short_day(&self, date: NaiveDate, today: NaiveDate) -> String {
        self.format(midnight(date), &with_year_if_other(date, today, "EEEMMMd"))
    }

    /// Hours and minutes in the locale's clock: "18:39", "6:39 PM".
    pub fn time(&self, time: NaiveTime) -> String {
        // Any day: the template has no date fields.
        self.format(NaiveDate::default().and_time(time), "jm")
    }

    /// `time` for a stored `HH:MM`; the text as it is when it isn't one.
    pub fn clock(&self, hh_mm: &str) -> String {
        NaiveTime::parse_from_str(hh_mm, "%H:%M")
            .map_or_else(|_| hh_mm.to_string(), |at| self.time(at))
    }

    /// The wall-clock `at` (no time zone applies) in the form `template` adapts to the locale.
    fn format(&self, at: NaiveDateTime, template: &str) -> String {
        let formatter = NSDateFormatter::new();
        let locale = match self.id {
            Some(id) => NSLocale::localeWithLocaleIdentifier(&NSString::from_str(id)),
            None => NSLocale::autoupdatingCurrentLocale(),
        };
        formatter.setLocale(Some(&locale));
        formatter.setTimeZone(Some(&NSTimeZone::timeZoneForSecondsFromGMT(0)));
        formatter.setLocalizedDateFormatFromTemplate(&NSString::from_str(template));
        let seconds = at.and_utc().timestamp() as f64;
        formatter
            .stringFromDate(&NSDate::dateWithTimeIntervalSince1970(seconds))
            .to_string()
    }
}

/// `template` with the year in front when `date` is in another year than `today`.
fn with_year_if_other(date: NaiveDate, today: NaiveDate, template: &'static str) -> String {
    if date.year() == today.year() {
        template.to_owned()
    } else {
        format!("y{template}")
    }
}

fn midnight(day: NaiveDate) -> NaiveDateTime {
    day.and_time(NaiveTime::MIN)
}

/// A `'static` copy of `id`, kept once per distinct identifier, so `DateLocale` stays `Copy`.
fn intern(id: &str) -> &'static str {
    static IDS: Mutex<Vec<&'static str>> = Mutex::new(Vec::new());
    let mut ids = IDS.lock_unpoisoned();
    if let Some(&known) = ids.iter().find(|&&known| known == id) {
        return known;
    }
    let leaked: &'static str = Box::leak(id.to_owned().into_boxed_str());
    ids.push(leaked);
    leaked
}

/// The Mac's locale. Tests see British English (24-hour), so their text doesn't depend on the machine.
pub fn system() -> DateLocale {
    if cfg!(any(test, feature = "test-util")) {
        DateLocale::parse("en_GB")
    } else {
        DateLocale { id: None }
    }
}

/// `AppleLocale` as macOS stores it (`de_AT`, `en_US@rg=atzzzz`), read once, for the region it names.
/// Blocking the first time.
pub fn apple_locale() -> Option<&'static str> {
    static TAG: OnceLock<Option<String>> = OnceLock::new();
    TAG.get_or_init(read_apple_locale).as_deref()
}

fn read_apple_locale() -> Option<String> {
    let args = ["read", "-g", "AppleLocale"].map(String::from);
    let output = process::run(Path::new("/usr/bin/defaults"), &args, READ_TIMEOUT).ok()?;
    let tag = output.stdout.trim();
    (output.success && !tag.is_empty()).then(|| tag.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn day(year: i32, month: u32, day: u32) -> NaiveDate {
        NaiveDate::from_ymd_opt(year, month, day).unwrap()
    }

    fn today() -> NaiveDate {
        day(2026, 10, 27)
    }

    fn at(hour: u32, minute: u32) -> NaiveTime {
        NaiveTime::from_hms_opt(hour, minute, 0).unwrap()
    }

    #[test]
    fn times_follow_the_clock_of_the_locale() {
        for (tag, expected) in [
            ("en_US", "6:39\u{202f}PM"),
            ("de_AT", "18:39"),
            ("en_GB", "18:39"),
        ] {
            assert_eq!(DateLocale::parse(tag).time(at(18, 39)), expected, "{tag}");
        }
    }

    #[test]
    fn a_stored_clock_time_is_shown_in_the_locales_clock() {
        assert_eq!(DateLocale::parse("en_US").clock("09:05"), "9:05\u{202f}AM");
        assert_eq!(DateLocale::parse("de_AT").clock("09:05"), "09:05");
    }

    #[test]
    fn text_that_is_not_a_clock_time_stays_as_it_is() {
        assert_eq!(DateLocale::parse("en_US").clock("soon"), "soon");
    }

    #[test]
    fn weekdays_and_months_are_named_in_the_language_and_region() {
        let january = day(2026, 1, 15);
        for (tag, weekday, month) in [
            ("de_AT", "Dienstag", "Jänner"),
            ("de_DE", "Dienstag", "Januar"),
            ("en_US", "Tuesday", "January"),
        ] {
            let locale = DateLocale::parse(tag);
            assert_eq!(locale.weekday(today()), weekday, "{tag}");
            assert_eq!(locale.month(january), month, "{tag}");
        }
    }

    #[test]
    fn long_dates_and_day_titles_follow_the_locale() {
        for (tag, long, title) in [
            ("de_AT", "27. Oktober 2026", "Dienstag, 27. Oktober"),
            ("en_US", "October 27, 2026", "Tuesday, October 27"),
        ] {
            let locale = DateLocale::parse(tag);
            assert_eq!(locale.long_date(today()), long, "{tag}");
            assert_eq!(locale.day_title(today()), title, "{tag}");
        }
    }

    #[test]
    fn short_dates_leave_out_the_year_of_today() {
        for (tag, expected) in [
            ("de_AT", "27. Okt."),
            ("en_US", "Oct 27"),
            ("en_GB", "27 Oct"),
        ] {
            assert_eq!(
                DateLocale::parse(tag).short_date(today(), today()),
                expected,
                "{tag}"
            );
        }
    }

    #[test]
    fn short_dates_and_days_add_the_year_when_it_is_not_this_year() {
        let new_years_eve = day(2025, 12, 31);
        for (tag, date) in [("de_AT", "31. Dez. 2025"), ("en_US", "Dec 31, 2025")] {
            let locale = DateLocale::parse(tag);
            assert_eq!(locale.short_date(new_years_eve, today()), date, "{tag}");
            assert!(
                locale.short_day(new_years_eve, today()).contains("2025"),
                "{tag}"
            );
        }
        assert!(
            !DateLocale::parse("en_US")
                .short_day(today(), today())
                .contains("2026")
        );
    }

    #[test]
    fn short_days_name_the_short_weekday() {
        assert_eq!(
            DateLocale::parse("en_US").short_day(today(), today()),
            "Tue, Oct 27"
        );
        assert!(
            DateLocale::parse("de_AT")
                .short_day(today(), today())
                .starts_with("Di")
        );
    }

    #[test]
    fn a_region_override_as_macos_writes_it_sets_the_order_and_clock() {
        let locale = DateLocale::parse("en_US@rg=atzzzz");
        assert_eq!(locale.long_date(today()), "27. October 2026");
        assert_eq!(locale.time(at(18, 39)), "18:39");
    }

    #[test]
    fn tags_with_a_dash_or_spaces_name_the_same_locale() {
        assert_eq!(DateLocale::parse(" en-GB "), DateLocale::parse("en_GB"));
    }

    #[test]
    fn tests_see_a_24_hour_british_locale() {
        assert_eq!(system(), DateLocale::parse("en_GB"));
        assert_eq!(system().time(at(18, 39)), "18:39");
    }
}
