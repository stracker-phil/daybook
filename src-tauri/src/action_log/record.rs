//! One action as a line of `Actions.log`: the trigger, where it went, its state, the text and an optional
//! detail, e.g. `Status changed: Working → Break · slackStatus done: Break (retried)`. Pure.

use super::model::{ActionState, ActionTarget, Line};

pub fn line(title: &str, line: &Line) -> String {
    let mut record = format!(
        "{title} · {} {}: {}",
        target_name(line.target),
        state_name(line.state),
        line.text
    );
    if let Some(detail) = line.detail.as_deref().filter(|detail| !detail.is_empty()) {
        record.push_str(&format!(" ({detail})"));
    }
    record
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
        let names: Vec<String> = [
            (ActionTarget::Obsidian, ActionState::Sending),
            (ActionTarget::SlackMessage, ActionState::Waiting),
            (ActionTarget::Timetracker, ActionState::Skipped),
            (ActionTarget::Daybook, ActionState::Done),
        ]
        .into_iter()
        .map(|(target, state)| {
            line(
                "T",
                &Line {
                    target,
                    text: "x".into(),
                    state,
                    detail: None,
                },
            )
        })
        .collect();
        assert_eq!(
            names,
            [
                "T · obsidian sending: x",
                "T · slackMessage waiting: x",
                "T · timetracker skipped: x",
                "T · daybook done: x",
            ]
        );
    }

    #[test]
    fn a_rename_names_both_titles() {
        assert_eq!(
            renamed("Context change", "Context: Work → Home"),
            "Context: Work → Home · renamed from Context change"
        );
    }
}
