//! The usage log (catalog `usage-log`, ADR 0061) on Burrow's `usage`: one JSON line per thing the owner did,
//! in `<log dir>/usage/usage-YYYY-MM.jsonl`. Lines carry ids and kinds only; a command loses its family's
//! argument here (a context, link or routine id is the owner's word), Burrow cleans the rest.

pub use burrow_core::usage::{LaunchHow, UsageEvent, Via, WindowAction};
use burrow_core::usage::{UsageLog, UsageSource};
pub use burrow_tauri::usage::{close, record};
use tauri::{AppHandle, Manager, State};

use crate::bus;
use crate::error::{AppError, AppResult};

const SOURCE: UsageSource = UsageSource {
    app: "daybook",
    build: env!("CARGO_PKG_VERSION"),
};

/// Starts the log, recording while `enabled` (Settings → Privacy & Data).
pub fn manage(app: &AppHandle, enabled: bool) {
    burrow_tauri::usage::manage(app, SOURCE, enabled);
}

/// Starts or stops recording at once.
pub fn set_enabled(app: &AppHandle, on: bool) {
    if let Some(log) = app.try_state::<UsageLog>() {
        log.set_enabled(on);
    }
}

/// A window opening: `main`, `settings` or `quicknotes`.
pub fn record_window(app: &AppHandle, name: &str) {
    let name = name.to_string();
    record(
        app,
        UsageEvent::Window {
            name,
            action: WindowAction::Open,
        },
    );
}

/// A command the bus knows, by the name it runs under; an unknown one isn't recorded.
pub fn record_command(app: &AppHandle, id: &str, via: Via) {
    if let Some(id) = command_name(app, id) {
        record(app, UsageEvent::Command { id, via });
    }
}

fn command_name(app: &AppHandle, id: &str) -> Option<String> {
    command_id(&app.state::<bus::Commands>(), id)
}

/// The id a command is recorded by: the name the bus runs it under, without a family's argument; `None` for an
/// id the bus doesn't know.
pub fn command_id<H: bus::Host>(commands: &bus::CommandBus<H>, id: &str) -> Option<String> {
    commands
        .knows(id)
        .then(|| commands.command_name(id).trim_end_matches(':').to_string())
}

/// What the page saw the owner do: commands by key or button, views, overlays and error kinds.
#[tauri::command]
pub fn usage_record(app: AppHandle, log: State<'_, UsageLog>, event: UsageEvent) {
    let event = match event {
        UsageEvent::Command { id, via } => match command_name(&app, &id) {
            Some(id) => UsageEvent::Command { id, via },
            None => return,
        },
        event => event,
    };
    log.record_from_page(event);
}

/// Shows the usage folder in Finder.
pub fn show_folder(app: &AppHandle) -> AppResult<()> {
    use tauri_plugin_opener::OpenerExt;
    let log = app
        .try_state::<UsageLog>()
        .ok_or_else(|| AppError::NotFound("The usage log isn't running.".into()))?;
    let dir = log.dir();
    burrow_core::fs::create_private_dir(dir)?;
    app.opener()
        .open_path(dir.to_string_lossy(), None::<&str>)
        .map_err(|e| AppError::Io(e.to_string()))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::bus::{Command, CommandBus, Host};

    #[derive(Clone)]
    struct TestHost;

    impl Host for TestHost {
        fn has_vault(&self) -> bool {
            true
        }

        fn choose_vault(&self) {}

        fn report_failure(&self, _id: &str, _error: &AppError) {}
    }

    fn bus() -> CommandBus<TestHost> {
        let mut bus = CommandBus::default();
        bus.add(Command::new("status:working", "Working").run(|_: TestHost| async { Ok(()) }));
        bus.add_family(
            Command::new("mode:", "Switch")
                .family("<context>")
                .run(|_: TestHost, _| async { Ok(()) }),
        );
        bus.add_family(
            Command::new("notes:topic:", "Topic")
                .family("<n>:<title>")
                .run(|_: TestHost, _| async { Ok(()) }),
        );
        bus
    }

    #[test]
    fn a_command_is_recorded_by_its_name_without_the_familys_argument() {
        let bus = bus();

        for (id, expected) in [
            ("mode:work", Some("mode")),
            ("status:working", Some("status:working")),
            ("notes:topic:2:Some title", Some("notes:topic")),
            ("nope:nothing", None),
        ] {
            assert_eq!(command_id(&bus, id).as_deref(), expected, "{id}");
        }
    }
}
