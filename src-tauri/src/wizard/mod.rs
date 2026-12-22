//! The wizard (docs/routines.md#the-wizard): makes a routine or journal group pending when it falls due,
//! and opens it by itself on the events that follow what the owner just did; never while away, never over
//! another overlay (it waits) and never twice a day for the same once-a-day trigger.

pub mod prompts;
mod work_clock;

use std::time::Duration;

use burrow_tauri::task::supervise;
use chrono::{Local, NaiveTime};
use serde_json::json;
use tauri::{AppHandle, Emitter, Listener, Manager};
use tokio::sync::broadcast::error::RecvError;

use prompts::{
    Moment, Prompt, Reason, Target, Waiting, first_to_open, only_reminds, pending_first, to_remind,
};
use work_clock::WorkClock;

use crate::bus::{Command, CommandBus, Flags, Host};
use crate::calls::{self, Announced, CallEvent};
use crate::error::AppResult;
use crate::events::{CONTEXT_CHANGED_EVENT, ROUTINES_CHANGED_EVENT, STATUS_CHANGED_EVENT};
use crate::lock::MutexExt;
use crate::state::AppState;
use crate::status::StatusChanged;
use crate::store::settings::{OpenEvent, Settings, Status};
use crate::vault::commands::blocking;
use crate::{focus, journal, presence, routines, status, window};

/// Done for today is picked in the overlay; what it opens waits until that has closed.
const AFTER_OVERLAY: Duration = Duration::from_millis(600);

#[derive(Default)]
pub struct Wizard {
    waiting: std::sync::Mutex<Waiting>,
    clock: std::sync::Mutex<WorkClock>,
    /// One opening at a time, so a tick and an event never open two things.
    opening: tokio::sync::Mutex<()>,
}

fn wizard(app: &AppHandle) -> &Wizard {
    app.state::<Wizard>().inner()
}

fn overlay_busy(app: &AppHandle) -> bool {
    window::panel::view(app).is_some()
}

/// The current context's routines first, then the journal groups; each in Settings order.
fn prompts(app: &AppHandle, settings: &Settings) -> Vec<Prompt> {
    let context = app.state::<AppState>().contexts.current(settings);
    let routines = routines::active_routines(&settings.routines, context)
        .into_iter()
        .map(|routine| Prompt {
            target: Target::Routine(routine.id.clone()),
            timing: routine.timing.clone(),
        });
    let journal = settings.journal.iter().map(|group| Prompt {
        target: Target::Journal(group.title.clone()),
        timing: group.timing.clone(),
    });
    routines.chain(journal).collect()
}

/// A routine with unticked items, a journal group with nothing written yet.
fn pending(app: &AppHandle, settings: &Settings, target: &Target) -> bool {
    let result = match target {
        Target::Routine(id) => {
            routines::today_view(app, settings, id).map(|view| view.has_open_steps())
        }
        Target::Journal(title) => {
            let today = app.state::<AppState>().notes.today();
            journal::read_day(app, settings, today).map(|(groups, _)| {
                groups
                    .iter()
                    .any(|group| &group.title == title && group.is_unwritten())
            })
        }
    };
    result.unwrap_or_else(|e| {
        log::warn!(
            "Couldn't tell whether a {} is still open ({:?})",
            target.kind(),
            e.kind()
        );
        false
    })
}

fn waits_for_focus(prompt: &Prompt) -> bool {
    prompt.timing.skip_when_focus_posted
}

/// A note that can't be read counts as unplanned, so nothing is skipped by mistake.
fn focus_posted(app: &AppHandle, settings: &Settings) -> bool {
    let today = app.state::<AppState>().notes.today();
    focus::read_day(app, settings, today).map_or_else(
        |e| {
            log::warn!("Couldn't read today's focus list ({:?})", e.kind());
            false
        },
        |list| !list.trim().is_empty(),
    )
}

/// A store that can't remember counts as fired, so a broken file never opens the same prompt every tick.
fn mark(app: &AppHandle, key: &str) -> bool {
    let state = app.state::<AppState>();
    state
        .fired
        .mark(key, state.notes.today())
        .unwrap_or_else(|e| {
            log::warn!("Couldn't remember that a prompt opened ({:?})", e.kind());
            false
        })
}

/// The targets `reason` concerns now: the one to open, or the ones it only makes pending.
#[derive(Default)]
struct Chosen {
    open: Option<Target>,
    remind: Vec<Target>,
}

async fn choose(app: &AppHandle, reason: Reason, moment: Moment) -> Chosen {
    let handle = app.clone();
    blocking(move || {
        let state = handle.state::<AppState>();
        let settings = state.settings.get();
        let mut prompts = prompts(&handle, &settings);
        if reason == Reason::Event(OpenEvent::Break) {
            let nudges = state.fired.nudges(state.notes.today());
            pending_first(&mut prompts, |target| nudges.is_pending(&target.key()));
        }
        let skips_once_planned: Vec<&Target> = prompts
            .iter()
            .filter(|prompt| waits_for_focus(prompt))
            .map(|prompt| &prompt.target)
            .collect();
        let planned = std::cell::OnceCell::new();
        let claim = |key: &str| mark(&handle, key);
        let open = |target: &Target| {
            let skipped = skips_once_planned.contains(&target)
                && *planned.get_or_init(|| focus_posted(&handle, &settings));
            !skipped && pending(&handle, &settings, target)
        };
        Ok(if only_reminds(reason) {
            Chosen {
                remind: to_remind(&prompts, reason, moment, claim, open),
                ..Chosen::default()
            }
        } else {
            Chosen {
                open: first_to_open(&prompts, reason, moment, claim, open),
                ..Chosen::default()
            }
        })
    })
    .await
    .unwrap_or_else(|e| {
        log::warn!("Choosing what the wizard opens failed ({:?})", e.kind());
        Chosen::default()
    })
}

/// Tells the surfaces that today's pending or skipped targets changed.
fn nudges_changed(app: &AppHandle) {
    if let Err(e) = app.emit(ROUTINES_CHANGED_EVENT, ()) {
        log::warn!("Couldn't announce the routines' change: {e}");
    }
    crate::tray::refresh(app);
}

/// `targets` stay pending until done or skipped today.
fn remind(app: &AppHandle, targets: &[Target]) {
    let state = app.state::<AppState>();
    let today = state.notes.today();
    let mut changed = false;
    for target in targets {
        match state.fired.mark_pending(&target.key(), today) {
            Ok(added) => changed |= added,
            Err(e) => log::warn!("Couldn't remember a pending target ({:?})", e.kind()),
        }
    }
    if changed {
        log::info!("{} routines or journal groups pending", targets.len());
        nudges_changed(app);
    }
}

async fn show(app: &AppHandle, target: Target) {
    log::info!("The wizard opens a {}", target.kind());
    // Closed before it is done, it stays pending.
    remind(app, std::slice::from_ref(&target));
    match target {
        Target::Routine(id) => {
            if let Err(e) = routines::open(app, &id).await {
                log::warn!("Couldn't open a routine ({:?})", e.kind());
            }
        }
        Target::Journal(group) => {
            window::panel::open(app, "journal", json!({ "group": group })).await;
        }
    }
}

pub async fn fire(app: &AppHandle, reason: Reason, moment: Moment) {
    let _one_at_a_time = wizard(app).opening.lock().await;
    if overlay_busy(app) && !only_reminds(reason) {
        return;
    }
    let chosen = choose(app, reason, moment).await;
    remind(app, &chosen.remind);
    if let Some(target) = chosen.open {
        show(app, target).await;
    }
}

/// Now, with the minutes worked while Working; a launch while Working starts the clock at the status's time.
fn moment(app: &AppHandle) -> Moment {
    let at = Local::now().naive_local();
    let today = status::today(app);
    let since = today
        .since
        .as_deref()
        .and_then(|since| NaiveTime::parse_from_str(since, "%H:%M").ok());
    let working = today.status == Some(Status::Working);
    let in_call = calls::active(app).is_some();
    let mut clock = wizard(app).clock.lock_unpoisoned();
    if working && let Some(since) = since {
        clock.started(at.date().and_time(since));
    }
    Moment {
        at,
        worked: clock.worked(at, in_call).filter(|_| working),
    }
}

/// Skips the pending targets that wait for the focus list once today's is written.
async fn skip_planned(app: &AppHandle) {
    let handle = app.clone();
    let skipped = blocking(move || {
        let state = handle.state::<AppState>();
        let settings = state.settings.get();
        let nudges = state.fired.nudges(state.notes.today());
        let waiting: Vec<Target> = prompts(&handle, &settings)
            .into_iter()
            .filter(|prompt| waits_for_focus(prompt) && nudges.is_pending(&prompt.target.key()))
            .map(|prompt| prompt.target)
            .collect();
        if waiting.is_empty() || !focus_posted(&handle, &settings) {
            return Ok(0);
        }
        for target in &waiting {
            skip(&handle, target)?;
        }
        Ok(waiting.len())
    })
    .await;
    match skipped {
        Ok(0) => {}
        Ok(count) => log::info!("{count} pending targets skipped: today's focus is written"),
        Err(e) => log::warn!("Couldn't skip the planned targets ({:?})", e.kind()),
    }
}

/// Tries the waiting events, then the due times and starting work. Runs on the scheduler's tick.
pub async fn tick(app: &AppHandle) {
    if !app.has_vault() {
        return;
    }
    loop {
        let next = {
            let away = presence::is_away(app);
            wizard(app)
                .waiting
                .lock_unpoisoned()
                .next(away, overlay_busy(app))
        };
        let Some(event) = next else { break };
        fire(app, Reason::Event(event), moment(app)).await;
    }
    skip_planned(app).await;
    if !presence::is_away(app) {
        let now = moment(app);
        fire(app, Reason::Due, now).await;
        fire(app, Reason::Event(OpenEvent::Start), now).await;
    }
}

/// `event` happened: it waits for the overlay that caused it to close, then gets its chance.
fn happened(app: &AppHandle, event: OpenEvent) {
    if !app.has_vault() {
        return;
    }
    wizard(app).waiting.lock_unpoisoned().push(event);
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(AFTER_OVERLAY).await;
        tick(&app).await;
    });
}

fn status_changed(app: &AppHandle, change: &StatusChanged) {
    if change.next == Status::Off {
        happened(app, OpenEvent::Off);
    }
}

/// Back at the Mac during a Break: a good moment to open what waits.
pub fn came_back(app: &AppHandle) {
    if status::today(app).status == Some(Status::Break) {
        happened(app, OpenEvent::Break);
    }
}

fn listen_status(app: &AppHandle) {
    let handle = app.clone();
    app.listen(
        STATUS_CHANGED_EVENT,
        move |event| match serde_json::from_str::<StatusChanged>(event.payload()) {
            Ok(change) => status_changed(&handle, &change),
            Err(e) => log::warn!("Couldn't read a status change: {e}"),
        },
    );
}

fn listen_context(app: &AppHandle) {
    let handle = app.clone();
    app.listen(CONTEXT_CHANGED_EVENT, move |_| {
        happened(&handle, OpenEvent::Context);
    });
}

fn watch_calls(app: &AppHandle) {
    let handle = app.clone();
    let mut next = calls::subscriptions(app);
    supervise("wizard calls", move || {
        let (handle, mut calls) = (handle.clone(), next());
        async move {
            loop {
                match calls
                    .recv()
                    .await
                    .map(|announced: Announced| announced.event)
                {
                    Ok(CallEvent::Started(_)) => happened(&handle, OpenEvent::MeetingStart),
                    Ok(CallEvent::Ended { .. }) => {
                        let ended = Local::now().naive_local();
                        wizard(&handle).clock.lock_unpoisoned().call_ended(ended);
                        happened(&handle, OpenEvent::MeetingEnd);
                    }
                    // A call moving to another app is still the same meeting.
                    Ok(CallEvent::Changed(_) | CallEvent::Switched { .. })
                    | Err(RecvError::Lagged(_)) => {
                        continue;
                    }
                    Err(RecvError::Closed) => break,
                }
            }
        }
    });
}

/// Skips `target` for the rest of today: it is no longer pending.
fn skip(app: &AppHandle, target: &Target) -> AppResult<()> {
    let state = app.state::<AppState>();
    state.fired.skip(&target.key(), state.notes.today())?;
    nudges_changed(app);
    Ok(())
}

pub fn register(bus: &mut CommandBus<AppHandle>) {
    bus.add_family(
        Command::new("routine:skip:", "Skip a routine today")
            .with(Flags::NEEDS_VAULT)
            .family("<routine>")
            .run(|app, id| crate::error::blocking(move || skip(&app, &Target::Routine(id)))),
    );
    bus.add_family(
        Command::new("journal:skip:", "Skip a journal group today")
            .with(Flags::NEEDS_VAULT)
            .family("<group>")
            .run(|app, group| crate::error::blocking(move || skip(&app, &Target::Journal(group)))),
    );
}

/// Follows the status, context and call changes that can open something.
pub fn install(app: &AppHandle) {
    listen_status(app);
    listen_context(app);
    watch_calls(app);
}
