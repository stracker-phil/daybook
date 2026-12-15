//! What a `daybook://` link may do (ADR 0056, links-navigate-and-prefill): show Daybook, open a page or a
//! form, and nothing more on its own. A status or Slack link asks in the Daybook window first; a command
//! runs only when it navigates. The CLI and the HTTP API keep running every action.

use std::collections::HashMap;
use std::sync::Mutex;

use serde::Serialize;
use serde_json::json;
use tauri::{AppHandle, Emitter, Manager};
use ts_rs::TS;

use super::{Action, AutomationError, Outcome, Params, Request};
use crate::bus::{self, Flags, Host};
use crate::error::{AppError, AppResult};
use crate::lock::MutexExt;
use crate::store::settings::{Presence, Status};
use crate::usage::Via;
use crate::window;

pub const LINK_QUESTION_EVENT: &str = "link_question";

/// A link's change, waiting for the owner's answer in the Daybook window.
#[derive(Serialize, Clone, Debug, PartialEq, TS)]
#[ts(export, export_to = "src/api/types.gen.ts")]
#[serde(rename_all = "camelCase")]
pub struct LinkQuestion {
    pub id: String,
    pub title: String,
    pub text: String,
    /// The confirm button's label.
    pub action: String,
}

#[derive(Debug, PartialEq)]
pub enum LinkPlan {
    Run,
    Ask {
        title: String,
        text: String,
        action: String,
    },
    Refuse(AutomationError),
}

/// `navigates(id)`: the command's flag, `None` for an unknown command (which then fails as unknown).
pub fn plan(request: &Request, navigates: impl Fn(&str) -> Option<bool>) -> LinkPlan {
    match request {
        Request::State | Request::Show => LinkPlan::Run,
        Request::Command { id } => match navigates(id) {
            Some(false) => LinkPlan::Refuse(AutomationError::new(
                403,
                format!("“{id}” changes something, so a link can't run it."),
            )),
            _ => LinkPlan::Run,
        },
        Request::Status { status, note } => LinkPlan::Ask {
            title: "Set your status?".into(),
            text: format!(
                "A link asks to set your status to {}.",
                with_note(*status, note)
            ),
            action: "Set Status".into(),
        },
        Request::SlackLike { status, note } => LinkPlan::Ask {
            title: "Set your Slack status?".into(),
            text: format!(
                "A link asks to set your Slack status as for {}.",
                with_note(*status, note)
            ),
            action: "Set Slack Status".into(),
        },
        Request::SlackCustom {
            emoji,
            text,
            presence,
        } => LinkPlan::Ask {
            title: "Set your Slack status?".into(),
            text: slack_text(emoji, text, *presence),
            action: "Set Slack Status".into(),
        },
    }
}

fn with_note(status: Status, note: &str) -> String {
    match note {
        "" => status.name().to_string(),
        note => format!("{} (“{note}”)", status.name()),
    }
}

fn slack_text(emoji: &str, text: &str, presence: Presence) -> String {
    let shown = [emoji, text]
        .into_iter()
        .filter(|part| !part.is_empty())
        .collect::<Vec<_>>()
        .join(" ");
    let away = if presence == Presence::Away {
        " and show you as away"
    } else {
        ""
    };
    if shown.is_empty() {
        format!("A link asks to clear your Slack status{away}.")
    } else {
        format!("A link asks to set your Slack status to “{shown}”{away}.")
    }
}

/// Link requests waiting for an answer, by question id.
#[derive(Default)]
pub struct LinkQuestions(Mutex<HashMap<String, (&'static str, Params)>>);

impl LinkQuestions {
    fn ask(&self, action: &'static str, params: &Params) -> String {
        let id = uuid::Uuid::new_v4().to_string();
        self.0
            .lock_unpoisoned()
            .insert(id.clone(), (action, params.clone()));
        id
    }

    /// The request, once: a second answer finds nothing.
    fn take(&self, id: &str) -> Option<(&'static str, Params)> {
        self.0.lock_unpoisoned().remove(id)
    }
}

/// Runs a link's action as its plan says; a question shows the Daybook window and answers `asked`.
pub async fn run_from_link(
    app: &AppHandle,
    action: &str,
    params: &Params,
) -> Result<Outcome, AutomationError> {
    let parsed = Action::parse(action)?;
    let request = Request::read(parsed, params)?;
    let plan = {
        let commands = app.state::<bus::Commands>();
        plan(&request, |id| {
            commands.info(id).map(|info| Flags::of(info).navigates)
        })
    };
    match plan {
        LinkPlan::Run => super::run(app, action, params, Via::Link).await,
        LinkPlan::Refuse(error) => Err(error),
        LinkPlan::Ask {
            title,
            text,
            action: button,
        } => {
            if parsed.needs_vault() && !app.has_vault() {
                return Err(AutomationError::no_vault());
            }
            let id = app.state::<LinkQuestions>().ask(parsed.name(), params);
            window::show_main(app);
            let question = LinkQuestion {
                id,
                title,
                text,
                action: button,
            };
            if let Err(e) = app.emit_to(window::MAIN, LINK_QUESTION_EVENT, question) {
                log::warn!("Couldn't ask about a link: {e}");
            }
            let mut outcome = Outcome::new();
            outcome.insert("result".into(), json!("asked"));
            Ok(outcome)
        }
    }
}

/// The owner's answer to a link's question: a confirmed request runs, a declined one is dropped.
#[tauri::command]
pub async fn link_answer(app: AppHandle, id: String, confirmed: bool) -> AppResult<()> {
    let Some((action, params)) = app.state::<LinkQuestions>().take(&id) else {
        return Err(AppError::NotFound(
            "That link's question was already answered.".into(),
        ));
    };
    if !confirmed {
        return Ok(());
    }
    super::run(&app, action, &params, Via::Link)
        .await
        .map(|_| ())
        .map_err(|e| AppError::InvalidInput(e.message))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn command(id: &str) -> Request {
        Request::Command { id: id.into() }
    }

    fn ask(title: &str, text: &str, action: &str) -> LinkPlan {
        LinkPlan::Ask {
            title: title.into(),
            text: text.into(),
            action: action.into(),
        }
    }

    fn slack_custom(emoji: &str, text: &str, presence: Presence) -> Request {
        Request::SlackCustom {
            emoji: emoji.into(),
            text: text.into(),
            presence,
        }
    }

    #[test]
    fn showing_the_state_or_the_window_runs_without_asking() {
        for request in [Request::State, Request::Show] {
            assert_eq!(plan(&request, |_| None), LinkPlan::Run, "{request:?}");
        }
    }

    #[test]
    fn a_navigating_command_runs() {
        assert_eq!(
            plan(&command("app:settings"), |_| Some(true)),
            LinkPlan::Run
        );
    }

    #[test]
    fn an_unknown_command_runs_so_it_fails_as_unknown_elsewhere() {
        assert_eq!(plan(&command("nope:nothing"), |_| None), LinkPlan::Run);
    }

    #[test]
    fn a_command_that_changes_something_is_refused_with_403() {
        assert_eq!(
            plan(&command("status:toggle"), |_| Some(false)),
            LinkPlan::Refuse(AutomationError::new(
                403,
                "“status:toggle” changes something, so a link can't run it."
            ))
        );
    }

    #[test]
    fn the_command_flag_is_looked_up_by_the_requested_id() {
        let navigates = |id: &str| match id {
            "app:settings" => Some(true),
            "status:toggle" => Some(false),
            _ => None,
        };

        assert_eq!(plan(&command("app:settings"), navigates), LinkPlan::Run);
        assert!(matches!(
            plan(&command("status:toggle"), navigates),
            LinkPlan::Refuse(_)
        ));
        assert_eq!(plan(&command("other:thing"), navigates), LinkPlan::Run);
    }

    #[test]
    fn a_status_link_asks_with_the_status_name() {
        for (status, name) in [
            (Status::Working, "Working"),
            (Status::Break, "Break"),
            (Status::Off, "Off"),
        ] {
            let request = Request::Status {
                status,
                note: String::new(),
            };
            assert_eq!(
                plan(&request, |_| None),
                ask(
                    "Set your status?",
                    &format!("A link asks to set your status to {name}."),
                    "Set Status"
                ),
                "{name}"
            );
        }
    }

    #[test]
    fn a_status_link_with_a_note_quotes_the_note() {
        let request = Request::Status {
            status: Status::Break,
            note: "Lunch with Sam".into(),
        };

        assert_eq!(
            plan(&request, |_| None),
            ask(
                "Set your status?",
                "A link asks to set your status to Break (“Lunch with Sam”).",
                "Set Status"
            )
        );
    }

    #[test]
    fn a_slack_like_link_asks_to_set_slack_as_for_the_status() {
        let request = Request::SlackLike {
            status: Status::Working,
            note: String::new(),
        };

        assert_eq!(
            plan(&request, |_| None),
            ask(
                "Set your Slack status?",
                "A link asks to set your Slack status as for Working.",
                "Set Slack Status"
            )
        );
    }

    #[test]
    fn a_slack_like_link_with_a_note_quotes_the_note() {
        let request = Request::SlackLike {
            status: Status::Off,
            note: "Back at nine".into(),
        };

        assert_eq!(
            plan(&request, |_| None),
            ask(
                "Set your Slack status?",
                "A link asks to set your Slack status as for Off (“Back at nine”).",
                "Set Slack Status"
            )
        );
    }

    #[test]
    fn a_custom_slack_link_shows_the_emoji_and_text() {
        for (emoji, text, shown) in [
            (":coffee:", "Coffee break", ":coffee: Coffee break"),
            (":coffee:", "", ":coffee:"),
            ("", "Coffee break", "Coffee break"),
        ] {
            assert_eq!(
                plan(&slack_custom(emoji, text, Presence::Auto), |_| None),
                ask(
                    "Set your Slack status?",
                    &format!("A link asks to set your Slack status to “{shown}”."),
                    "Set Slack Status"
                ),
                "{emoji} {text}"
            );
        }
    }

    #[test]
    fn a_custom_slack_link_with_empty_emoji_and_text_asks_to_clear_the_status() {
        assert_eq!(
            plan(&slack_custom("", "", Presence::Keep), |_| None),
            ask(
                "Set your Slack status?",
                "A link asks to clear your Slack status.",
                "Set Slack Status"
            )
        );
    }

    #[test]
    fn a_custom_slack_link_that_sets_away_says_so() {
        for (emoji, text, expected) in [
            (
                ":palm_tree:",
                "On holiday",
                "A link asks to set your Slack status to “:palm_tree: On holiday” and show you as away.",
            ),
            (
                "",
                "",
                "A link asks to clear your Slack status and show you as away.",
            ),
        ] {
            assert_eq!(
                plan(&slack_custom(emoji, text, Presence::Away), |_| None),
                ask("Set your Slack status?", expected, "Set Slack Status"),
                "{emoji} {text}"
            );
        }
    }

    #[test]
    fn auto_and_keep_presence_are_not_mentioned() {
        for presence in [Presence::Auto, Presence::Keep] {
            let LinkPlan::Ask { text, .. } =
                plan(&slack_custom(":coffee:", "Break", presence), |_| None)
            else {
                panic!("expected a question for {presence:?}");
            };
            assert_eq!(
                text, "A link asks to set your Slack status to “:coffee: Break”.",
                "{presence:?}"
            );
        }
    }
}
