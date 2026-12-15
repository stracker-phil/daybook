//! The day's state of the routines and journal groups in `routines.json`: the triggers that already fired,
//! the targets pending until done and the ones skipped; a new day starts with none.

use std::path::Path;

use chrono::NaiveDate;
use serde::{Deserialize, Serialize};

use crate::clock::iso_day;
use crate::error::AppResult;
use crate::store::json_store::JsonStore;

pub const FILE_NAME: &str = "routines.json";

#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
#[serde(default)]
struct FiredDay {
    /// `YYYY-MM-DD`
    date: String,
    fired: Vec<String>,
    pending: Vec<String>,
    skipped: Vec<String>,
}

/// Today's pending and skipped targets (`routine:<id>`, `journal:<group>`).
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Nudges {
    pub pending: Vec<String>,
    pub skipped: Vec<String>,
}

impl Nudges {
    /// Pending and not skipped.
    pub fn is_pending(&self, key: &str) -> bool {
        self.pending.iter().any(|pending| pending == key) && !self.is_skipped(key)
    }

    pub fn is_skipped(&self, key: &str) -> bool {
        self.skipped.iter().any(|skipped| skipped == key)
    }
}

pub struct Fired {
    store: JsonStore<FiredDay>,
}

/// Adds `key` to `list` once; `false` when it was there.
fn add(list: &mut Vec<String>, key: &str) -> bool {
    if list.iter().any(|known| known == key) {
        return false;
    }
    list.push(key.to_string());
    true
}

impl Fired {
    pub fn open(config_dir: &Path) -> Self {
        Self {
            store: JsonStore::open(config_dir.join(FILE_NAME)),
        }
    }

    /// Changes `day`'s state; another day's is dropped first.
    fn update<T>(&self, day: NaiveDate, change: impl FnOnce(&mut FiredDay) -> T) -> AppResult<T> {
        let date = iso_day(day);
        Ok(self.store.update(|current| {
            if current.date != date {
                *current = FiredDay {
                    date,
                    ..FiredDay::default()
                };
            }
            change(current)
        })?)
    }

    /// `day`'s state; empty for another day's file.
    fn read<T: Default>(&self, day: NaiveDate, look: impl FnOnce(&FiredDay) -> T) -> T {
        let date = iso_day(day);
        self.store.read(|current| {
            if current.date == date {
                look(current)
            } else {
                T::default()
            }
        })
    }

    /// Remembers `key` as fired on `day`; `false` when it already fired that day.
    pub fn mark(&self, key: &str, day: NaiveDate) -> AppResult<bool> {
        self.update(day, |current| add(&mut current.fired, key))
    }

    /// `target` is pending on `day` until done or skipped; `false` when it already was.
    pub fn mark_pending(&self, target: &str, day: NaiveDate) -> AppResult<bool> {
        self.update(day, |current| add(&mut current.pending, target))
    }

    /// `target` is skipped for the rest of `day`.
    pub fn skip(&self, target: &str, day: NaiveDate) -> AppResult<()> {
        self.update(day, |current| {
            add(&mut current.skipped, target);
        })
    }

    pub fn nudges(&self, day: NaiveDate) -> Nudges {
        self.read(day, |current| Nudges {
            pending: current.pending.clone(),
            skipped: current.skipped.clone(),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_support::temp_config_dir;

    fn day(text: &str) -> NaiveDate {
        text.parse().unwrap()
    }

    #[test]
    fn a_key_fires_once_per_day() {
        let dir = temp_config_dir();
        let fired = Fired::open(dir.path());
        let monday = day("2026-10-26");

        assert!(fired.mark("routine:morning@due", monday).unwrap());
        assert!(!fired.mark("routine:morning@due", monday).unwrap());
        assert!(fired.mark("routine:evening@due", monday).unwrap());
    }

    #[test]
    fn a_new_day_starts_with_nothing_fired() {
        let dir = temp_config_dir();
        let fired = Fired::open(dir.path());
        fired.mark("k", day("2026-10-26")).unwrap();

        assert!(fired.mark("k", day("2026-10-27")).unwrap());
        assert!(!fired.mark("k", day("2026-10-27")).unwrap());
    }

    #[test]
    fn marks_survive_reopening_the_store() {
        let dir = temp_config_dir();
        Fired::open(dir.path())
            .mark("k", day("2026-10-26"))
            .unwrap();

        assert!(
            !Fired::open(dir.path())
                .mark("k", day("2026-10-26"))
                .unwrap()
        );
    }

    #[test]
    fn a_target_becomes_pending_once_per_day() {
        let dir = temp_config_dir();
        let fired = Fired::open(dir.path());
        let monday = day("2026-10-26");

        assert!(fired.mark_pending("routine:morning", monday).unwrap());
        assert!(!fired.mark_pending("routine:morning", monday).unwrap());
        assert!(fired.mark_pending("journal:Dusk", monday).unwrap());
        assert_eq!(
            fired.nudges(monday),
            Nudges {
                pending: vec!["routine:morning".into(), "journal:Dusk".into()],
                skipped: vec![],
            }
        );
    }

    #[test]
    fn a_skipped_target_is_no_longer_pending() {
        let dir = temp_config_dir();
        let fired = Fired::open(dir.path());
        let monday = day("2026-10-26");
        fired.mark_pending("routine:morning", monday).unwrap();
        fired.mark_pending("journal:Dusk", monday).unwrap();
        fired.skip("routine:morning", monday).unwrap();
        fired.skip("routine:morning", monday).unwrap();

        let nudges = fired.nudges(monday);

        assert!(nudges.is_skipped("routine:morning"));
        assert!(!nudges.is_pending("routine:morning"));
        assert!(nudges.is_pending("journal:Dusk"));
        assert!(!nudges.is_skipped("journal:Dusk"));
        assert_eq!(nudges.skipped, ["routine:morning"]);
    }

    #[test]
    fn a_new_day_starts_with_nothing_pending_or_skipped() {
        let dir = temp_config_dir();
        let fired = Fired::open(dir.path());
        fired
            .mark_pending("routine:morning", day("2026-10-26"))
            .unwrap();
        fired.skip("journal:Dusk", day("2026-10-26")).unwrap();

        assert_eq!(fired.nudges(day("2026-10-27")), Nudges::default());
        assert!(
            fired
                .mark_pending("routine:morning", day("2026-10-27"))
                .unwrap()
        );
        assert!(!fired.nudges(day("2026-10-27")).is_skipped("journal:Dusk"));
    }

    #[test]
    fn nudges_survive_reopening_the_store() {
        let dir = temp_config_dir();
        let monday = day("2026-10-26");
        let fired = Fired::open(dir.path());
        fired.mark_pending("routine:morning", monday).unwrap();
        fired.skip("journal:Dusk", monday).unwrap();

        assert_eq!(
            Fired::open(dir.path()).nudges(monday),
            Nudges {
                pending: vec!["routine:morning".into()],
                skipped: vec!["journal:Dusk".into()],
            }
        );
    }

    #[test]
    fn a_file_without_the_nudge_lists_still_reads() {
        let dir = temp_config_dir();
        std::fs::write(
            dir.path().join(FILE_NAME),
            r#"{"date":"2026-10-26","fired":["routine:morning@due"]}"#,
        )
        .unwrap();
        let fired = Fired::open(dir.path());

        assert_eq!(fired.nudges(day("2026-10-26")), Nudges::default());
        assert!(
            fired
                .mark_pending("routine:morning", day("2026-10-26"))
                .unwrap()
        );
        assert!(
            !fired
                .mark("routine:morning@due", day("2026-10-26"))
                .unwrap()
        );
    }

    #[test]
    fn the_file_written_by_the_prototype_import_is_read() {
        let dir = temp_config_dir();
        std::fs::write(
            dir.path().join(FILE_NAME),
            r#"{"date":"2026-10-26","fired":["routine:morning@due"]}"#,
        )
        .unwrap();
        let fired = Fired::open(dir.path());

        assert!(
            !fired
                .mark("routine:morning@due", day("2026-10-26"))
                .unwrap()
        );
    }
}
