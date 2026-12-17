//! The menu-bar item: its title, and the menu from `menu::model` on Burrow's `MenuBar::tray`, which changes
//! it item by item and rebuilds it only when its items or keys change. Item ids are command ids, so clicks go
//! through `menu::clicked`.

use std::sync::Mutex;
use std::sync::atomic::{AtomicU64, Ordering};

use burrow_tauri::menu::{KeyOverrides, MenuBar, plan};
use chrono::Local;
use tauri::image::Image;
use tauri::menu::{
    CheckMenuItemBuilder, IsMenuItem, Menu, MenuItemBuilder, MenuItemKind, PredefinedMenuItem,
    SubmenuBuilder,
};
use tauri::tray::TrayIconBuilder;
use tauri::{AppHandle, Manager, Wry};

use crate::lock::MutexExt;
use crate::menu::model::{MenuEntry, MenuInput, build_menu, menu_bar_title, prune};
use crate::menu::tray_spec::tray_spec;
use crate::shortcuts::{self, accelerator};
use crate::state::AppState;
use crate::tools::{self, ToolState};
use crate::{bus, rail};

const TRAY_ID: &str = "main";

/// A template image, 36 px for the menu bar's 18 pt icon height; macOS tints it for the menu bar's appearance.
const ICON: &[u8] = include_bytes!("../icons/tray/tray.png");

/// The menu, and the title and entries the item shows, touched only on the main thread. A refresh takes the
/// next turn before it reads the state, and a state older than the shown one is dropped.
pub struct Shown {
    bar: MenuBar,
    showing: Mutex<Showing>,
    turns: AtomicU64,
    applied: AtomicU64,
}

impl Default for Shown {
    fn default() -> Self {
        Self {
            bar: MenuBar::tray(TRAY_ID),
            showing: Mutex::default(),
            turns: AtomicU64::default(),
            applied: AtomicU64::default(),
        }
    }
}

#[derive(Default)]
struct Showing {
    title: Option<String>,
    entries: Vec<MenuEntry>,
}

pub fn install(app: &AppHandle) -> tauri::Result<()> {
    TrayIconBuilder::with_id(TRAY_ID)
        .icon(Image::from_bytes(ICON)?)
        .icon_as_template(true)
        .tooltip(crate::APP_NAME)
        .build(app)?;
    refresh(app);
    Ok(())
}

fn entries(app: &AppHandle, state: &ToolState) -> Vec<MenuEntry> {
    let settings = app.state::<AppState>().settings.get();
    let hotkeys = shortcuts::shown(app);
    let menu = build_menu(&MenuInput {
        state,
        hotkeys: &hotkeys,
        tools: &settings.tools,
    });
    let commands = app.state::<bus::Commands>();
    prune(menu, &commands.available(app))
}

/// Brings the title and menu up to the current state; the rail and the app menu follow the same state.
pub fn refresh(app: &AppHandle) {
    let shown = app.state::<Shown>();
    let menu_turn = shown.bar.begin();
    let turn = shown.turns.fetch_add(1, Ordering::Relaxed) + 1;
    let state = tools::snapshot(app);
    rail::state_changed(app, &state);
    let title = menu_bar_title(&state, Local::now().naive_local());
    let entries = entries(app, &state);
    let commands = app.state::<bus::Commands>();
    let menu = plan(
        &[tray_spec(&entries)],
        &commands.available(app),
        &KeyOverrides::new(),
    );
    shown.bar.show(app, menu_turn, menu);
    crate::menu::refresh(app);
    let handle = app.clone();
    let queued = app.run_on_main_thread(move || {
        if let Err(e) = show(&handle, turn, title, entries) {
            log::warn!("Couldn't update the menu bar item: {e}");
        }
    });
    if let Err(e) = queued {
        log::warn!("Couldn't update the menu bar item: {e}");
    }
}

/// Whether the menu-bar item's menu has a line that runs `id`; the app menu has the rest.
pub fn shows(app: &AppHandle, id: &str) -> bool {
    let shown = app.state::<Shown>();
    let showing = shown.showing.lock_unpoisoned();
    showing.entries.iter().any(|entry| entry.runs(id))
}

/// Puts back what the menu shows after macOS ticked a check item by itself on a click.
pub fn clicked(app: &AppHandle, id: &str) {
    app.state::<Shown>().bar.clicked(app, id);
}

/// Main thread only.
fn show(app: &AppHandle, turn: u64, title: String, entries: Vec<MenuEntry>) -> tauri::Result<()> {
    let Some(tray) = app.tray_by_id(TRAY_ID) else {
        return Ok(());
    };
    let shown = app.state::<Shown>();
    if turn < shown.applied.load(Ordering::Relaxed) {
        return Ok(());
    }
    shown.applied.store(turn, Ordering::Relaxed);
    let mut showing = shown.showing.lock_unpoisoned();
    showing.entries = entries;
    if showing.title.as_deref() != Some(title.as_str()) {
        tray.set_title(Some(title.as_str()))?;
        showing.title = Some(title);
    }
    Ok(())
}

fn menu_of(app: &AppHandle, entries: &[MenuEntry]) -> tauri::Result<Menu<Wry>> {
    let items = entries
        .iter()
        .map(|entry| build_entry(app, entry))
        .collect::<tauri::Result<Vec<_>>>()?;
    let refs: Vec<&dyn IsMenuItem<Wry>> = items.iter().map(|item| item as _).collect();
    Menu::with_items(app, &refs)
}

/// The menu-bar menu as it is now, e.g. for the rail's right-click.
pub fn context_menu(app: &AppHandle) -> tauri::Result<Menu<Wry>> {
    let state = tools::snapshot(app);
    menu_of(app, &entries(app, &state))
}

fn build_entry(app: &AppHandle, entry: &MenuEntry) -> tauri::Result<MenuItemKind<Wry>> {
    Ok(match entry {
        MenuEntry::Separator => MenuItemKind::Predefined(PredefinedMenuItem::separator(app)?),
        MenuEntry::Info(label) => {
            MenuItemKind::MenuItem(MenuItemBuilder::new(label).enabled(false).build(app)?)
        }
        MenuEntry::Command {
            label,
            command,
            shortcut,
            enabled,
        } => {
            let mut builder = MenuItemBuilder::with_id(command, label).enabled(*enabled);
            // Shown only: the global shortcut, not the menu, runs it.
            if let Some(accel) = shortcut.as_deref().and_then(accelerator) {
                builder = builder.accelerator(accel);
            }
            MenuItemKind::MenuItem(builder.build(app)?)
        }
        MenuEntry::Radio {
            label,
            command,
            checked,
        }
        | MenuEntry::Checkbox {
            label,
            command,
            checked,
        } => MenuItemKind::Check(
            CheckMenuItemBuilder::with_id(command, label)
                .checked(*checked)
                .build(app)?,
        ),
        MenuEntry::Submenu { label, items } => {
            let mut builder = SubmenuBuilder::new(app, label);
            for item in items {
                builder = builder.item(&build_entry(app, item)?);
            }
            MenuItemKind::Submenu(builder.build()?)
        }
    })
}
