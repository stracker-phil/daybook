//! The app's own commands; features add theirs with their own `register`.

use burrow_core::bus::standard;
use serde_json::Value;
use tauri::{AppHandle, Manager};

use super::{ArgChoice, Command, CommandBus, Flags};
use crate::error::AppResult;
use crate::state::AppState;
use crate::{commands, help, vault, window};

type Bus = CommandBus<AppHandle>;

async fn open_panel(app: AppHandle, view: &str) -> AppResult<()> {
    window::panel::open(&app, view, Value::Null).await;
    Ok(())
}

/// The pages, then the former pages that open a group of one ("Calendar (Connections)").
fn settings_pages(_: &AppHandle) -> Vec<ArgChoice> {
    let choice = |id: &str, title: String| ArgChoice {
        title: Some(title),
        ..ArgChoice::new(id)
    };
    let pages = window::settings::PAGES
        .iter()
        .map(|(id, title)| choice(id, title.to_string()));
    let sections = window::settings::SECTIONS.iter().map(|(id, page, title)| {
        let page = window::settings::page_title(page).unwrap_or(page);
        choice(id, format!("{title} ({page})"))
    });
    pages.chain(sections).collect()
}

fn creating_today(app: &AppHandle) -> bool {
    let state = app.state::<AppState>();
    state.notes.state(&state.settings.get()).creating
}

pub fn register(bus: &mut Bus) {
    bus.add(
        Command::new(standard::SETTINGS, "Settings…")
            .with(Flags::NAVIGATES)
            .help("Open Settings")
            .run_now(|app: &AppHandle| window::open_settings(app, None)),
    );
    bus.add_family(
        Command::new("settings:", "Open a Settings page")
            .with(Flags::NAVIGATES)
            .family("<page>")
            .choices(settings_pages)
            .run(|app, page| async move { window::settings::open_page(&app, &page) }),
    );
    // The prototype's spelling, kept for Stage scripts.
    bus.add_family(
        Command::new("settings:open:", "Open a Settings page")
            .with(Flags::NAVIGATES)
            .hidden()
            .family("<page>")
            .choices(settings_pages)
            .run(|app, page| async move { window::settings::open_page(&app, &page) }),
    );
    bus.add(
        Command::new(standard::QUIT, "Quit Daybook")
            .quits()
            .run_now(|app: &AppHandle| app.exit(0)),
    );
    bus.add(
        Command::new(standard::DATA, "Show Data Folder")
            .with(Flags::NAVIGATES)
            .help("Show Daybook's settings and state files in Finder")
            .run(|app| async move { commands::show_data_folder(app).await }),
    );
    bus.add(
        Command::new(standard::LOGS, "Open Log Folder")
            .with(Flags::NAVIGATES)
            .run(|app| async move { commands::open_log_folder(app).await }),
    );
    bus.add(
        Command::new(standard::USAGE_LOG, "Show Usage Log")
            .with(Flags::NAVIGATES)
            .run(|app| async move { crate::usage::show_folder(app).await }),
    );
    bus.add(
        Command::new("app:readme", "README")
            .with(Flags::NAVIGATES)
            .help("Open the README")
            .run(|app| async move { help::open_readme(app) }),
    );
    bus.add(
        Command::new(standard::WINDOW_CLOSE, "Close Window")
            .help("Close the focused window")
            .hidden()
            .run_now(window::close_focused),
    );
    bus.add(
        Command::new("hub:open", "Open Daybook")
            .help("Open the Daybook window")
            .run_now(window::show_main),
    );
    bus.add(
        Command::new("hub:toggle", "Show or Hide Daybook")
            .help("Show or hide the Daybook window")
            .run_now(window::toggle_main),
    );
    bus.add(
        Command::new("view:toggleInspector", "Show or Hide the Inspector")
            .help("Show or hide the Daybook window's right column")
            .run_now(window::toggle_inspector),
    );
    bus.add(
        Command::new("palette:open", "Command Palette…")
            .with(Flags::NAVIGATES)
            .help("Open the command palette; again closes it")
            .run(|app| open_panel(app, "palette")),
    );
    bus.add(
        Command::new("daily:open", "Open Today's Note")
            .help("Open today's note in Obsidian")
            .with(Flags::NEEDS_VAULT)
            .run(|app| async move { vault::commands::open_day(&app, None, None).await }),
    );
    bus.add(
        Command::new("daily:create", "Create Today's Note")
            .help("Create today's note")
            .with(Flags::NEEDS_VAULT)
            .enabled_when(|app| !creating_today(app))
            .run(|app| async move { vault::commands::create_today(&app).await.map(|_| ()) }),
    );
    #[cfg(debug_assertions)]
    for (id, title, view) in [
        ("sample:open", "Sample Overlay", "sample"),
        ("sample:sticky", "Sample Overlay (Sticky)", "sample-sticky"),
    ] {
        bus.add(Command::new(id, title).run(move |app| open_panel(app, view)));
    }
}

/// Conventional ids (the Stage protocol's) for commands that exist under Daybook's own names; hidden.
const ALIASES: [(&str, &str); 4] = [
    ("app:showWindow", "hub:open"),
    ("app:toggleWindow", "hub:toggle"),
    ("view:palette", "palette:open"),
    ("view:search", "search:open"),
];

/// Runs after every feature registered, so each alias finds its target.
pub fn register_aliases(bus: &mut Bus) {
    for (alias, target) in ALIASES {
        let Some(info) = bus.info(target) else {
            continue;
        };
        let (title, help) = (info.title, *info.help());
        bus.add(Command::new(alias, title).help(help).hidden().run(
            move |app: AppHandle| async move {
                let commands = app.state::<super::Commands>();
                commands.run_or_err(app.clone(), target).await
            },
        ));
    }
}
