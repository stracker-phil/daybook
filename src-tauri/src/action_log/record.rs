//! One action as a line of `Actions.log`: the trigger, where it went, its state, the text and an optional
//! detail, e.g. `Status changed: Working → Break · slackStatus done: Break (retried)`. Pure.

use super::model::{ActionState, ActionTarget, Line};

pub fn line(title: &str, line: &Line) -> String {
    let detail = line
        .detail
        .as_deref()
        .filter(|detail| !detail.is_empty())
        .map(|detail| format!(" ({detail})"))
        .unwrap_or_default();
    format!(
        "{title} · {} {}: {}{detail}",
        target_name(line.target),
        state_name(line.state),
        line.text
    )
}

pub fn renamed(from: &str, to: &str) -> String {
    format!("{to} · renamed from {from}")
}

fn target_name(target: ActionTarget) -> &'static str {
    match target {
        ActionTarget::Obsidian => "obsidian",
        ActionTarget::SlackStatus => "slackStatus",
        ActionTarget::SlackMessage => "slackMessage",
        ActionTarget::Timetracker => "timetracker",
        ActionTarget::Daybook => "daybook",
    }
}

fn state_name(state: ActionState) -> &'static str {
    match state {
        ActionState::Sending => "sending",
        ActionState::Done => "done",
        ActionState::Waiting => "waiting",
        ActionState::Skipped => "skipped",
        ActionState::Failed => "failed",
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn slack(state: ActionState, detail: Option<&str>) -> Line {
        Line {
            target: ActionTarget::SlackStatus,
            text: "Break".into(),
            state,
            detail: detail.map(str::to_string),
        }
    }

    #[test]
    fn a_line_names_its_trigger_target_state_and_text() {
        assert_eq!(
            line(
                "Status changed: Working → Break",
                &slack(ActionState::Done, None)
            ),
            "Status changed: Working → Break · slackStatus done: Break"
        );
    }

    #[test]
    fn a_detail_follows_in_parentheses_and_an_empty_one_is_left_out() {
        assert_eq!(
            line("Status", &slack(ActionState::Failed, Some("Not connected"))),
            "Status · slackStatus failed: Break (Not connected)"
        );
        assert_eq!(
            line("Status", &slack(ActionState::Done, Some(""))),
            "Status · slackStatus done: Break"
        );
    }

    #[test]
    fn every_target_and_state_has_its_name() {
        let record = |target, state| {
            line(
                "T",
                &Line {
                    target,
                    text: "x".into(),
                    state,
                    detail: None,
                },
            )
        };
        for (target, expected) in [
            (ActionTarget::Obsidian, "T · obsidian done: x"),
            (ActionTarget::SlackStatus, "T · slackStatus done: x"),
            (ActionTarget::SlackMessage, "T · slackMessage done: x"),
            (ActionTarget::Timetracker, "T · timetracker done: x"),
            (ActionTarget::Daybook, "T · daybook done: x"),
        ] {
            assert_eq!(record(target, ActionState::Done), expected, "{target:?}");
        }
        for (state, expected) in [
            (ActionState::Sending, "T · obsidian sending: x"),
            (ActionState::Done, "T · obsidian done: x"),
            (ActionState::Waiting, "T · obsidian waiting: x"),
            (ActionState::Skipped, "T · obsidian skipped: x"),
            (ActionState::Failed, "T · obsidian failed: x"),
        ] {
            assert_eq!(record(ActionTarget::Obsidian, state), expected, "{state:?}");
        }
    }

    #[test]
    fn a_rename_names_both_titles() {
        assert_eq!(
            renamed("Context change", "Context: Work → Home"),
            "Context: Work → Home · renamed from Context change"
        );
    }
}
