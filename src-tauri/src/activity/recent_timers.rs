//! TimeTracker's recent timers, kept for a short while: the activity overlay asks for fresh ones, the menu
//! takes what is kept and has stale ones fetched in the background.

use std::sync::Mutex;
use std::sync::atomic::AtomicBool;
use std::time::Duration;

use chrono::Local;
use tauri::AppHandle;

use super::{activity, recent};
use crate::clock::WallInstant;
use crate::lock::{ClearOnDrop, MutexExt};
use crate::store::settings::Project;
use crate::timetracker::reply::RecentTimer;
use crate::timetracker::{self, TtState, latest};
use crate::tools::RecentActivity;
use crate::tray;

/// Recent timers this young aren't asked for again when the overlay opens.
const FRESH: Duration = Duration::from_secs(4);
/// The menu's recent timers are asked for again after this long; a change in TimeTracker drops them
/// sooner.
const STALE: Duration = Duration::from_secs(60);

struct Fetched {
    at: WallInstant,
    timers: Vec<RecentTimer>,
}

#[derive(Default)]
pub(super) struct RecentTimers {
    fetched: Mutex<Option<Fetched>>,
    fetching: AtomicBool,
}

/// The recent timers are asked for again next time.
pub fn forget_recent(app: &AppHandle) {
    *activity(app).recent.fetched.lock_unpoisoned() = None;
}

fn fresh_recent(app: &AppHandle) -> Option<Vec<RecentTimer>> {
    activity(app)
        .recent
        .fetched
        .lock_unpoisoned()
        .as_ref()
        .filter(|fetched| fetched.at.elapsed() < FRESH)
        .map(|fetched| fetched.timers.clone())
}

/// Asks TimeTracker for its recent timers and keeps them; `true` when they changed.
async fn fetch_recent(app: &AppHandle) -> bool {
    let today = Local::now().date_naive();
    let timers = timetracker::blocking(app, move |tool| latest::recent(tool, recent::LIMIT, today))
        .await
        .unwrap_or_else(|e| {
            log::warn!("Couldn't list TimeTracker's recent timers: {:?}", e.kind());
            Vec::new()
        });
    let mut cached = activity(app).recent.fetched.lock_unpoisoned();
    let changed = cached
        .as_ref()
        .is_none_or(|fetched| fetched.timers != timers);
    *cached = Some(Fetched {
        at: WallInstant::now(),
        timers,
    });
    changed
}

fn timetracker_available(app: &AppHandle) -> bool {
    timetracker::tracking(app).tt == TtState::Available
}

/// The recent timers, asked for again when older than `FRESH`; none while TimeTracker isn't running.
pub(super) async fn recent_timers(app: &AppHandle) -> Vec<RecentTimer> {
    if !timetracker_available(app) {
        return Vec::new();
    }
    if let Some(timers) = fresh_recent(app) {
        return timers;
    }
    fetch_recent(app).await;
    fresh_recent(app).unwrap_or_default()
}

/// The tools' recent activities from the timers listed last; missing or stale ones are asked for
/// again in the background and the menu follows.
pub fn tool_activities(app: &AppHandle, offered: &[&Project]) -> Vec<RecentActivity> {
    if !timetracker_available(app) {
        return Vec::new();
    }
    let (timers, stale) = match activity(app).recent.fetched.lock_unpoisoned().as_ref() {
        Some(fetched) => (fetched.timers.clone(), fetched.at.elapsed() >= STALE),
        None => (Vec::new(), true),
    };
    if stale {
        refresh_in_background(app);
    }
    recent::recent_activities(&timers, offered)
}

/// One fetch at a time; the menu is rebuilt when the timers changed.
fn refresh_in_background(app: &AppHandle) {
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let changed = {
            let Some(_fetching) = ClearOnDrop::try_begin(&activity(&app).recent.fetching) else {
                return;
            };
            fetch_recent(&app).await
        };
        if changed {
            tray::refresh(&app);
        }
    });
}
