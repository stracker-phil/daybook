//! The repair rules of `Settings::from_json`: the prototype's normalizer tests ported key by key, and
//! the rules each group of the settings keeps.

use super::*;
use serde_json::json;

fn load(raw: Value) -> Settings {
    Settings::from_json(&raw)
}

fn rail(raw: Value) -> Rail {
    load(json!({ "rail": raw })).rail
}

fn tool_ids(settings: &Settings) -> Vec<ToolId> {
    settings.tools.iter().map(|tool| tool.id).collect()
}

fn default_tool_ids() -> Vec<ToolId> {
    default_tools().iter().map(|tool| tool.id).collect()
}

mod calls;
mod config_normalize_port;
mod daily_note;
mod hotkeys;
mod ids;
mod journal;
mod links;
mod rail_port;
mod reminders;
mod routine_days;
mod status;
mod tools;
mod values;
mod whole_settings;
