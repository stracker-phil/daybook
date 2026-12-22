//! The Tauri app: managed state, plugins, window and menu events, setup and the run loop.

use std::io;
use std::os::unix::net::UnixListener;
use std::path::{Path, PathBuf};
use std::time::Duration;

use burrow_core::instance::InstanceLock;
use tauri::webview::PageLoadEvent;
use tauri::{AppHandle, Manager, RunEvent, WindowEvent};

use crate::cli::LogLevel;
use crate::handlers::handlers;
use crate::ipc::{IpcMessage, TIMEOUT};
use crate::launch::{self, LaunchEvent};
use crate::state::AppState;
use crate::store::import::Import;
use crate::usage::{self, LaunchHow, UsageEvent};
use crate::{
    action_log, activity, bus, calendar, calls, commands, contexts, deep_link, focus, http_api,
    jira, journal, launcher, links, menu, music, notify, presence, quick_notes, rail, remote,
    routines, scheduler, search, shortcuts, slack, stage, status, status_rules, timetracker, tray,
    vault, window, wizard,
};

const EXIT_RESTORE: Duration = Duration::from_secs(3);

/// The instance lock stays held until the app ends, so no second app binds the socket.
pub fn start(
    config_dir: PathBuf,
    socket: &Path,
    instance_lock: InstanceLock,
    initial: IpcMessage,
    log_level: LogLevel,
    hidden: bool,
) {
    // Bound before the app is built, so a client connecting meanwhile waits instead of finding no
    // instance; logged once the logger runs.
    let listener = burrow_core::ipc::bind(socket, &instance_lock);
    tauri::Builder::default()
        .manage(remote::Bridge::default())
        .manage(window::panel::Panel::default())
        .manage(calls::Calls::default())
        .manage(wizard::Wizard::default())
        .manage(presence::Presence::default())
        .manage(slack::Slack::default())
        .manage(music::Music::default())
        .manage(timetracker::TimeTrackerService::default())
        .manage(activity::Activity::default())
        .manage(rail::RailState::default())
        .manage(commands_bus())
        .manage(burrow_tauri::menu::MenuBar::new())
        .manage(tray::Shown::default())
        .manage(deep_link::PendingLinks::default())
        .manage(crate::automation::link::LinkQuestions::default())
        .manage(http_api::HttpApi::default())
        .manage(shortcuts::Refused::default())
        .plugin(burrow_tauri::log::plugin_with(
            burrow_tauri::log::log_builder_routing(action_log::TARGET, action_log::FILE_NAME),
            log_level.into(),
        ))
        // Opening the stores can log (a broken file moved aside), so it waits for the log.
        .plugin(burrow_tauri::log::after_logging(move |app| {
            let state = open_state(&config_dir);
            let record_usage = state.settings.get().record_usage;
            app.manage(state);
            usage::manage(app, record_usage);
            Ok(())
        }))
        .plugin(tauri_plugin_opener::init())
        .plugin(burrow_tauri::navigation::guard())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_deep_link::init())
        .plugin(burrow_tauri::hotkeys::plugin())
        .plugin(tauri_plugin_notification::init())
        .plugin(crate::autostart::plugin())
        .on_page_load(|webview, payload| {
            if payload.event() == PageLoadEvent::Started && webview.label() == window::MAIN {
                launch::hold(webview.app_handle());
            }
        })
        .on_menu_event(|app, event| menu::clicked(app, event.id().as_ref()))
        .on_window_event(|window, event| {
            let app = window.app_handle();
            if app
                .state::<burrow_tauri::menu::MenuBar>()
                .wake_keys_on(event)
            {
                shortcuts::keys_changed(app);
            }
            if let WindowEvent::CloseRequested { api, .. } = event
                && window::close_requested(app, window.label())
            {
                api.prevent_close();
            }
        })
        .setup(move |app| {
            log::info!("Daybook {} started", env!("CARGO_PKG_VERSION"));
            let how = launch_how(&initial, hidden);
            usage::record(app.handle(), UsageEvent::Launch { how });
            // A menu-bar app before any window exists: macOS keeps a panel built while the app was a
            // regular one off full-screen Spaces. `window::show_main` brings the Dock icon back.
            app.set_activation_policy(tauri::ActivationPolicy::Accessory);
            let state = app.state::<AppState>();
            menu::refresh(app.handle());
            if let Some(event) = LaunchEvent::from_message(initial) {
                launch::send(app.handle(), event);
            }
            action_log::install(app.handle());
            commands::apply_settings(app.handle(), None, &state.settings.get());
            vault::commands::install(app.handle());
            search::start(app.handle());
            tray::install(app.handle())?;
            shortcuts::apply(app.handle());
            calendar::install(app.handle());
            presence::install(app.handle());
            scheduler::start(app.handle());
            wizard::install(app.handle());
            status::start(app.handle());
            slack::install(app.handle());
            music::install(app.handle());
            timetracker::install(app.handle());
            activity::install(app.handle());
            // After every follower subscribed, so none misses the first check's call.
            calls::start(app.handle());
            status_rules::start(app.handle());
            notify::install(app.handle());
            notify::check_at_launch(app.handle());
            window::panel::build(app.handle())?;
            window::presentation::install(app.handle());
            rail::install(app.handle());
            #[cfg(debug_assertions)]
            apply_dev_frame(app);
            serve_ipc(app.handle(), listener);
            deep_link::listen(app.handle());
            stage::install(app.handle());
            http_api::install(app.handle());
            // The window starts invisible (tauri.conf.json), so a hidden start never flashes it.
            if hidden {
                window::hide_main(app.handle());
            } else {
                window::show_main(app.handle());
            }
            Ok(())
        })
        .invoke_handler(handlers())
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app, event| match event {
            RunEvent::ExitRequested {
                code: None, api, ..
            } => api.prevent_exit(),
            RunEvent::Reopen { .. } => window::show_main(app),
            RunEvent::Exit => {
                if let Err(e) = app.state::<AppState>().ui_state.flush() {
                    log::warn!("Could not save the window layout on quit: {:?}", e.kind());
                }
                usage::record(app, UsageEvent::Quit);
                usage::close(app);
                stage::unpublish(app);
                timetracker::stop(app);
                restore_after_call(app);
                crate::process::stop_all();
            }
            _ => {}
        });
}

/// Quitting during a call puts back the Slack status and the music volume the call replaced, within
/// `EXIT_RESTORE`; what doesn't make it is restored at the next start.
fn restore_after_call(app: &AppHandle) {
    // The timeout is made inside the runtime: built on the main thread it finds no timer and panics.
    let finished = tauri::async_runtime::block_on(async {
        let restore = async {
            tokio::join!(slack::restore_on_exit(app), music::restore_on_exit(app));
        };
        tokio::time::timeout(EXIT_RESTORE, restore).await
    });
    if finished.is_err() {
        log::warn!("Restoring Slack and the music after the call took too long");
    }
}

fn commands_bus() -> bus::Commands {
    let mut commands = bus::Commands::default();
    bus::register(&mut commands);
    contexts::register(&mut commands);
    status::register(&mut commands);
    calls::register(&mut commands);
    focus::register(&mut commands);
    journal::register(&mut commands);
    quick_notes::register(&mut commands);
    routines::register(&mut commands);
    wizard::register(&mut commands);
    search::register(&mut commands);
    links::register(&mut commands);
    jira::register(&mut commands);
    launcher::register(&mut commands);
    music::register(&mut commands);
    timetracker::register(&mut commands);
    activity::register(&mut commands);
    rail::register(&mut commands);
    notify::register(&mut commands);
    bus::register_aliases(&mut commands);
    commands
}

/// The debug build starts on the demo seed and never sees the owner's data, the prototype's included
/// (ADR 0033); the release build imports the prototype's settings once.
fn prepare_data(config_dir: &Path) -> Option<Import> {
    // `demo` exists in debug builds only; the import stays compiled in both, so neither build warns.
    #[cfg(debug_assertions)]
    crate::demo::seed_first_run(config_dir, &crate::home());
    if cfg!(debug_assertions) {
        None
    } else {
        crate::store::import::prototype_dir()
            .and_then(|prototype| crate::store::import::run(&prototype, config_dir))
    }
}

/// Fills the data folder on a first launch, opens the stores and tells the page what an import brought.
/// A launch at login starts hidden; a CLI word that isn't a launch started the app for itself.
fn launch_how(initial: &IpcMessage, hidden: bool) -> LaunchHow {
    match initial {
        IpcMessage::Activate { .. } if hidden => LaunchHow::Login,
        IpcMessage::Activate { .. } => LaunchHow::Dock,
        _ => LaunchHow::Cli,
    }
}

fn open_state(config_dir: &Path) -> AppState {
    let import = prepare_data(config_dir);
    let state = AppState::open(config_dir);
    match import {
        Some(Import::Imported(report)) => {
            log::info!("{}", report.log_text());
            let message = report.notice();
            launch::hold_for_page(&state.launches, LaunchEvent::Notice { message });
        }
        Some(Import::Failed(e)) => log::warn!("Importing the prototype's settings failed: {e}"),
        None => {}
    }
    state
}

#[cfg(debug_assertions)]
fn apply_dev_frame(app: &tauri::App) {
    use burrow_tauri::dev;
    let (Some(frame), Some(window)) = (
        dev::window_frame(crate::dev::PREFIX),
        app.get_webview_window(crate::window::MAIN),
    ) else {
        return;
    };
    dev::place(&window, frame);
}

/// Without the socket the app still runs, only without single-instance handoff.
fn serve_ipc(app: &AppHandle, listener: io::Result<UnixListener>) {
    match listener {
        Ok(listener) => {
            let handler = remote::Remote(app.clone());
            tauri::async_runtime::spawn(burrow_core::ipc::serve(listener, handler, TIMEOUT));
        }
        Err(e) => log::warn!("Cannot listen on the socket ({:?})", e.kind()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::bus::Flags;

    fn flags_of(commands: &bus::Commands, id: &str) -> Flags {
        Flags::of(
            commands
                .info(id)
                .unwrap_or_else(|| panic!("{id} is registered")),
        )
    }

    #[test]
    fn every_command_and_family_is_registered_once() {
        let commands = commands_bus();
        let mut ids: Vec<&str> = commands.infos().map(|(id, _)| id).collect();
        let count = ids.len();

        ids.sort_unstable();
        ids.dedup();

        assert_eq!(ids.len(), count);
    }

    #[test]
    fn the_commands_a_link_may_run_navigate() {
        let commands = commands_bus();

        for id in [
            "app:settings",
            "settings:",
            "app:data",
            "app:logs",
            "app:readme",
            "palette:open",
            "activity:switch",
            "context:switch",
            "focus:open",
            "jira:open",
            "journal:open",
            "journal:open:",
            "links:open",
            "links:new",
            "music:open",
            "notes:quick",
            "projects:open",
            "search:open",
            "search:scope:",
            "timetracker:show",
        ] {
            assert!(flags_of(&commands, id).navigates, "{id}");
        }
    }

    #[test]
    fn nothing_that_writes_or_quits_navigates() {
        let commands = commands_bus();

        for id in [
            "app:quit",
            "daily:create",
            "status:working",
            "status:break",
            "status:off",
            "status:toggle",
            "mode:",
            "notes:topic:",
            "routine:",
            "routine:skip:",
            "journal:skip:",
            "rail:toggle",
            "music:pause",
            "checkin:pause",
            "timer:stop",
            "notifications:fix",
        ] {
            assert!(!flags_of(&commands, id).navigates, "{id}");
        }
    }
}
