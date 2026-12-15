//! The active context (`context.json`): which one is current, switching by hand and by work hours,
//! and the context overlay's data.

mod schedule;
mod undo;

pub use schedule::{AutoSwitch, scheduled};
use undo::{LastSwitch, UNDO};

use std::path::Path;
use std::sync::Mutex;

use chrono::{DateTime, Local, NaiveDateTime, SecondsFormat, Utc};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager};
use ts_rs::TS;

use crate::bus::{ArgChoice, Command, CommandBus, Flags};
use crate::error::{AppError, AppResult};
use crate::events::CONTEXT_CHANGED_EVENT;
use crate::lock::MutexExt;
use crate::state::AppState;
use crate::status::{self, OfferOff};
use crate::store::json_store::JsonStore;
use crate::store::settings::{Context, ContextColor, Project, Settings};
use crate::{action_log, notify, projects, tray, window};

pub const FILE_NAME: &str = "context.json";

/// "🐈 Personal": the context's label (an emoji) before its name.
pub fn context_title(label: &str, name: &str) -> String {
    [label.trim(), name]
        .into_iter()
        .filter(|part| !part.is_empty())
        .collect::<Vec<_>>()
        .join(" ")
}

impl Context {
    /// "💼 Nexo": the label, then the name (`context_title`).
    pub fn title(&self) -> String {
        context_title(&self.label, &self.name)
    }
}

/// What `context.json` holds; the contexts themselves are in the settings.
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct Active {
    pub id: Option<String>,
    /// When it was set, RFC 3339.
    pub set_at: Option<String>,
}

pub struct Contexts {
    store: JsonStore<Active>,
    auto: Mutex<AutoSwitch>,
    undo: Mutex<Option<LastSwitch>>,
}

/// The stored context, else the first; `None` without contexts.
pub fn current<'a>(contexts: &'a [Context], active: &Active) -> Option<&'a Context> {
    contexts
        .iter()
        .find(|context| active.id.as_deref() == Some(context.id.as_str()))
        .or_else(|| contexts.first())
}

fn local_time(stamp: &str) -> Option<NaiveDateTime> {
    DateTime::parse_from_rfc3339(stamp)
        .ok()
        .map(|time| time.with_timezone(&Local).naive_local())
}

impl Contexts {
    pub fn open(config_dir: &Path) -> Self {
        Self {
            store: JsonStore::open(config_dir.join(FILE_NAME)),
            auto: Mutex::default(),
            undo: Mutex::default(),
        }
    }

    pub fn active(&self) -> Active {
        self.store.read(Active::clone)
    }

    pub fn current<'a>(&self, settings: &'a Settings) -> Option<&'a Context> {
        current(&settings.contexts, &self.active())
    }

    /// The projects that count in the current context (`projects::current_projects`).
    pub fn current_projects<'a>(&self, settings: &'a Settings) -> Vec<&'a Project> {
        let context = self.current(settings).map(|context| context.id.as_str());
        projects::current_projects(&settings.projects, context)
    }

    fn set(&self, id: &str) -> AppResult<()> {
        let set_at = Utc::now().to_rfc3339_opts(SecondsFormat::Millis, true);
        Ok(self.store.update(|active| {
            *active = Active {
                id: Some(id.to_string()),
                set_at: Some(set_at),
            }
        })?)
    }

    /// The context whose work hours just started, if it isn't current yet.
    fn due(&self, settings: &Settings, now: NaiveDateTime) -> Option<String> {
        let active = self.active();
        let current = current(&settings.contexts, &active).map(|context| context.id.as_str());
        let set_at = active.set_at.as_deref().and_then(local_time);
        self.auto
            .lock_unpoisoned()
            .check(&settings.contexts, current, set_at, now)
    }
}

/// The payload of `context_changed`.
#[derive(Serialize, Clone, Debug, PartialEq, TS)]
#[ts(export, export_to = "src/api/types.gen.ts")]
#[serde(rename_all = "camelCase")]
pub struct ContextChanged {
    pub id: String,
}

/// A context as the switcher shows it.
#[derive(Serialize, Clone, Debug, PartialEq, TS)]
#[ts(export, export_to = "src/api/types.gen.ts")]
#[serde(rename_all = "camelCase")]
pub struct ContextItem {
    pub id: String,
    /// `🐈 Personal`
    pub title: String,
    pub color: ContextColor,
}

#[derive(Serialize, Clone, Debug, PartialEq, TS)]
#[ts(export, export_to = "src/api/types.gen.ts")]
#[serde(rename_all = "camelCase")]
pub struct ContextState {
    pub contexts: Vec<ContextItem>,
    pub current: Option<String>,
}

pub fn describe(settings: &Settings, active: &Active) -> ContextState {
    ContextState {
        contexts: settings
            .contexts
            .iter()
            .map(|context| ContextItem {
                id: context.id.clone(),
                title: context.title(),
                color: context.color,
            })
            .collect(),
        current: current(&settings.contexts, active).map(|context| context.id.clone()),
    }
}

#[tauri::command]
pub fn context_state(state: tauri::State<'_, AppState>) -> ContextState {
    describe(&state.settings.get(), &state.contexts.active())
}

/// Makes `id` current; `Ok(None)` when it already is, else the contexts it switched from and to.
fn switch(app: &AppHandle, id: &str) -> AppResult<Option<(Option<Context>, Context)>> {
    let state = app.state::<AppState>();
    let settings = state.settings.get();
    let next = settings
        .contexts
        .iter()
        .find(|context| context.id == id)
        .ok_or_else(|| AppError::NotFound(format!("No context “{id}”.")))?;
    let previous = state.contexts.current(&settings).cloned();
    if previous.as_ref().is_some_and(|previous| previous.id == id) {
        return Ok(None);
    }
    state.contexts.set(id)?;
    log::info!("Context changed to {id}");
    if let Err(e) = app.emit(CONTEXT_CHANGED_EVENT, ContextChanged { id: id.to_string() }) {
        log::warn!("Couldn't announce the context change: {e}");
    }
    tray::refresh(app);
    crate::rail::settings_changed(app, &settings);
    Ok(Some((previous, next.clone())))
}

/// The action log's title of a switch: "Context changed by schedule: 🐈 Personal → 💼 Nexo".
pub fn change_title(previous: Option<&Context>, next: &Context, by_schedule: bool) -> String {
    let from = previous.map_or_else(|| "none".to_string(), Context::title);
    let how = if by_schedule { " by schedule" } else { "" };
    format!("Context changed{how}: {from} → {}", next.title())
}

/// Names the switch in the action log and keeps its event.
fn record_switch(
    trigger: &action_log::Trigger,
    previous: Option<&Context>,
    next: &Context,
    by_schedule: bool,
) {
    trigger.rename(&change_title(previous, next, by_schedule));
    trigger.keep();
}

/// Whether the switch leaves the status behind while Working.
fn offers_off(app: &AppHandle, previous: Option<&Context>, next: &Context) -> bool {
    status::offers_off(previous, next, status::today(app).status)
}

/// A switch from the switcher, the menu or a shortcut. Leaving the status behind while Working asks
/// whether to go Off; otherwise the switcher closes.
async fn switch_by_hand(app: AppHandle, id: String) -> AppResult<()> {
    let trigger = action_log::begin("Context change");
    trigger
        .clone()
        .scope(switch_and_offer(app, id, trigger))
        .await
}

async fn switch_and_offer(
    app: AppHandle,
    id: String,
    trigger: action_log::Trigger,
) -> AppResult<()> {
    let switched = switch(&app, &id)?;
    if let Some((previous, next)) = &switched {
        record_switch(&trigger, previous.as_ref(), next, false);
    }
    match switched {
        Some((previous, next)) if offers_off(&app, previous.as_ref(), &next) => {
            let offer = OfferOff { to: next.title() };
            window::panel::open(&app, "offer-off", serde_json::to_value(offer)?).await;
        }
        _ if window::panel::view(&app).as_deref() == Some("context") => {
            window::panel::close(&app, false);
        }
        _ => {}
    }
    Ok(())
}

/// Switches to the context whose work hours just started and says so; runs on the scheduler's tick.
pub fn apply_schedule(app: &AppHandle) {
    let state = app.state::<AppState>();
    let settings = state.settings.get();
    let Some(id) = state.contexts.due(&settings, Local::now().naive_local()) else {
        return;
    };
    let switched = action_log::traced_sync("Context change", |trigger| {
        let switched = switch(app, &id);
        if let Ok(Some((previous, next))) = &switched {
            record_switch(trigger, previous.as_ref(), next, true);
        }
        switched
    });
    match switched {
        Ok(Some((previous, next))) => {
            *state.contexts.undo.lock_unpoisoned() = previous.as_ref().map(|previous| LastSwitch {
                to: next.id.clone(),
                from: previous.id.clone(),
            });
            notify_switch(app, previous.as_ref(), &next);
        }
        Ok(None) => {}
        Err(e) => log::warn!(
            "Couldn't switch the context by its work hours: {:?}",
            e.kind()
        ),
    }
}

/// Says a switch by work hours happened, with Undo and, while still Working, Set to Off.
fn notify_switch(app: &AppHandle, previous: Option<&Context>, next: &Context) {
    let title = format!("Switched to {}", next.name);
    let mut buttons = vec![(UNDO, "Undo")];
    let body = if offers_off(app, previous, next) {
        buttons.push(("status:off", "Set to Off"));
        "You’re still set to Working.".to_string()
    } else {
        previous.map_or(String::new(), |previous| format!("Was {}.", previous.name))
    };
    notify::show_with_actions(app, &title, &body, &buttons);
}

pub fn register(bus: &mut CommandBus<AppHandle>) {
    undo::register(bus);
    bus.add(
        Command::new("context:switch", "Switch Context…")
            .with(Flags::NAVIGATES.needs_vault())
            .help("Switch Context…: the switcher")
            .run(|app| async move {
                window::panel::open(&app, "context", serde_json::Value::Null).await;
                Ok(())
            }),
    );
    bus.add_family(
        Command::new("mode:", "Switch to a context")
            .with(Flags::NEEDS_VAULT)
            .family("<context>")
            .choices(|app: &AppHandle| {
                app.state::<AppState>()
                    .settings
                    .get()
                    .contexts
                    .iter()
                    .map(|context| ArgChoice {
                        word: context.id.clone(),
                        title: Some(context.title()),
                        argument: context.id.clone(),
                    })
                    .collect()
            })
            .run(switch_by_hand),
    );
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_support::temp_config_dir;
    use serde_json::json;

    fn contexts() -> Vec<Context> {
        Context::read_all(&[
            json!({ "name": "Personal", "id": "personal", "label": "🐈", "color": "teal" }),
            json!({ "name": "Work", "id": "work", "label": "  " }),
        ])
    }

    fn settings() -> Settings {
        let mut settings = Settings::default();
        settings.contexts = contexts();
        settings
    }

    fn active(id: Option<&str>) -> Active {
        Active {
            id: id.map(String::from),
            set_at: None,
        }
    }

    #[test]
    fn the_title_puts_the_label_before_the_name() {
        assert_eq!(context_title("🐈", "Personal"), "🐈 Personal");
        assert_eq!(context_title(" [W] ", "Work"), "[W] Work");
    }

    #[test]
    fn an_empty_or_blank_label_is_left_out_of_the_title() {
        for label in ["", "   "] {
            assert_eq!(context_title(label, "Work"), "Work", "{label:?}");
        }
    }

    #[test]
    fn the_current_context_is_the_stored_one() {
        let contexts = contexts();
        let found = current(&contexts, &active(Some("work")));
        assert_eq!(found.map(|c| c.id.as_str()), Some("work"));
    }

    #[test]
    fn without_a_stored_or_known_id_the_first_context_is_current() {
        let contexts = contexts();
        for stored in [None, Some("gone")] {
            let found = current(&contexts, &active(stored));
            assert_eq!(found.map(|c| c.id.as_str()), Some("personal"), "{stored:?}");
        }
    }

    #[test]
    fn without_contexts_there_is_no_current_one() {
        assert_eq!(current(&[], &active(Some("work"))), None);
    }

    #[test]
    fn a_change_title_names_both_contexts() {
        let contexts = contexts();
        assert_eq!(
            change_title(Some(&contexts[0]), &contexts[1], false),
            "Context changed: 🐈 Personal → Work"
        );
    }

    #[test]
    fn a_change_title_says_how_the_switch_happened() {
        let contexts = contexts();
        assert_eq!(
            change_title(Some(&contexts[1]), &contexts[0], true),
            "Context changed by schedule: Work → 🐈 Personal"
        );
    }

    #[test]
    fn a_change_title_without_a_previous_context_says_none() {
        let contexts = contexts();
        assert_eq!(
            change_title(None, &contexts[0], false),
            "Context changed: none → 🐈 Personal"
        );
    }

    #[test]
    fn the_state_lists_titles_colours_and_the_current_id() {
        assert_eq!(
            describe(&settings(), &active(Some("work"))),
            ContextState {
                contexts: vec![
                    ContextItem {
                        id: "personal".into(),
                        title: "🐈 Personal".into(),
                        color: ContextColor::Teal,
                    },
                    ContextItem {
                        id: "work".into(),
                        title: "Work".into(),
                        color: ContextColor::Purple,
                    },
                ],
                current: Some("work".into()),
            }
        );
    }

    #[test]
    fn the_state_without_contexts_has_no_current_one() {
        let mut settings = settings();
        settings.contexts.clear();
        assert_eq!(
            describe(&settings, &Active::default()),
            ContextState {
                contexts: vec![],
                current: None
            }
        );
    }

    #[test]
    fn the_imported_file_shape_is_read() {
        let parsed: Active =
            serde_json::from_str(r#"{"id":"work","setAt":"2026-10-19T09:39:15.688Z"}"#).unwrap();
        assert_eq!(
            parsed,
            Active {
                id: Some("work".into()),
                set_at: Some("2026-10-19T09:39:15.688Z".into()),
            }
        );
    }

    #[test]
    fn missing_fields_in_the_file_are_empty() {
        let parsed: Active = serde_json::from_str("{}").unwrap();
        assert_eq!(parsed, Active::default());
        let only_id: Active = serde_json::from_str(r#"{"id":"work"}"#).unwrap();
        assert_eq!(only_id, active(Some("work")));
    }

    #[test]
    fn opening_reads_the_stored_context_from_the_file() {
        let dir = temp_config_dir();
        std::fs::write(
            dir.path().join(FILE_NAME),
            r#"{"id":"work","setAt":"2026-10-19T09:39:15.688Z"}"#,
        )
        .unwrap();
        let store = Contexts::open(dir.path());
        let settings = settings();
        assert_eq!(store.active().id.as_deref(), Some("work"));
        assert_eq!(
            store.current(&settings).map(|c| c.id.as_str()),
            Some("work")
        );
    }

    #[test]
    fn without_a_file_the_first_context_is_current() {
        let dir = temp_config_dir();
        let store = Contexts::open(dir.path());
        let settings = settings();
        assert_eq!(store.active(), Active::default());
        assert_eq!(
            store.current(&settings).map(|c| c.id.as_str()),
            Some("personal")
        );
    }
}
