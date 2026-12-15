//! The `ToolState` of the running app: each feature fills its part.

use tauri::{AppHandle, Manager};

use super::state::{
    ContextItem, GroupProgress, LinkItem, Progress, RoutineProgress, TodayNote, ToolState, Topic,
};
use crate::state::AppState;
use crate::store::settings::Settings;
use crate::vault::note::Note;
use crate::wizard::prompts::Target;
use crate::{
    activity, calls, jira, journal, links, music, projects, quick_notes, routines, search, status,
    timetracker,
};

/// Today's note, read once for every feature that shows something of it; none without a vault, before
/// the note exists or when it can't be read.
fn today_text(state: &AppState, settings: &Settings) -> Option<String> {
    settings.vault.path.as_ref()?;
    state
        .notes
        .read_note(settings, state.notes.today())
        .unwrap_or_else(|e| {
            log::warn!("Couldn't read today's note ({:?})", e.kind());
            None
        })
}

/// Reads today's note, so it blocks briefly: off the main thread wherever a caller can.
pub fn snapshot(app: &AppHandle) -> ToolState {
    let state = app.state::<AppState>();
    let settings = state.settings.get();
    let today = state.notes.state(&settings);
    let context = state.contexts.current(&settings);
    let context_id = context.map(|context| context.id.as_str());
    let offered = projects::current_projects(&settings.projects, context_id);
    let today_status = status::today(app);
    let call = calls::active(app);
    let day = state.notes.today();
    let note = today_text(&state, &settings);
    let lines = note
        .as_deref()
        .map(|text| Note::parse(text).lines)
        .unwrap_or_default();
    let journal_groups = journal::progress_in(&settings, note.as_deref());
    let (answered, total) = journal::overall(&journal_groups);
    let routines = routines::progress_in(app, &settings, &lines, day);
    let nudges = state.fired.nudges(day);
    let waiting = |target: Target, progress: &Progress| {
        progress.done < progress.total && nudges.is_pending(&target.key())
    };
    let note_topics = quick_notes::topics_in(&settings, &lines);
    let quick_access = links::current(app);
    let tracking = timetracker::tracking(app);
    let (tt, timer) = timetracker::tool_state(&tracking, &settings);
    let kept = activity::kept(app);
    let current_project =
        activity::current::current_project(&offered, tracking.timer.as_ref(), kept.as_ref());
    let current_activity = activity::current::current_view(timer.as_ref(), kept.as_ref());
    let link_items = |items: Vec<_>| items.into_iter().map(LinkItem::Link).collect();
    ToolState {
        has_vault: settings.vault.path.is_some(),
        today: TodayNote {
            exists: today.exists,
            creating: today.creating,
            waiting: today.waiting,
        },
        contexts: settings
            .contexts
            .iter()
            .map(|context| ContextItem {
                id: context.id.clone(),
                label: context.label.clone(),
                name: context.name.clone(),
            })
            .collect(),
        context: context_id.map(str::to_string),
        features: context
            .map(|context| context.features.clone())
            .unwrap_or_default(),
        status: today_status.status,
        status_since: today_status.since,
        projects: projects::project_groups(&offered, current_project.as_deref()),
        meeting_since: call
            .as_ref()
            .map(|call| call.since.format("%H:%M").to_string()),
        meeting_app: call.map(|call| call.app),
        meeting_detection: calls::detecting(&settings),
        journal: Progress {
            done: answered,
            total,
        },
        journal_groups: journal_groups
            .into_iter()
            .map(|group| {
                let progress = Progress {
                    done: group.answered,
                    total: group.total,
                };
                GroupProgress {
                    pending: waiting(Target::Journal(group.title.clone()), &progress),
                    title: group.title,
                    progress,
                }
            })
            .collect(),
        routines: routines
            .into_iter()
            .map(|routine| {
                let progress = Progress {
                    done: routine.done,
                    total: routine.total,
                };
                RoutineProgress {
                    pending: waiting(Target::Routine(routine.id.clone()), &progress),
                    id: routine.id,
                    name: routine.name,
                    progress,
                }
            })
            .collect(),
        search_scopes: search::scopes::resolve(&settings.search.scopes).names(),
        note_topics: note_topics
            .into_iter()
            .map(|topic| Topic {
                title: topic.title,
                level: topic.level,
            })
            .collect(),
        links_now: link_items(quick_access.now),
        links_more: link_items(quick_access.more),
        tickets: jira::today_tickets(app),
        music: music::tool_state(app),
        tt,
        timer,
        activity: current_activity,
        recent_activities: activity::tool_activities(app, &offered),
        check_in_minutes: context.map_or(0, |context| context.check_in_minutes),
        check_ins_paused: activity::paused_today(app),
    }
}
