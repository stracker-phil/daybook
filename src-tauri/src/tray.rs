//! The menu-bar item: its title and the menu from `menu::model`, changed item by item and rebuilt only when
//! its items or keys change (`menu::update`). Item ids are command ids, so clicks go through `menu::clicked`.

use std::sync::Mutex;
use std::sync::atomic::{AtomicU64, Ordering};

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
use crate::menu::update::{self, Changes, ItemChange};
use crate::shortcuts::{self, accelerator};
use crate::state::AppState;
use crate::tools::{self, ToolState};
use crate::{bus, rail};

const TRAY_ID: &str = "main";

/// A template image, 36 px for the menu bar's 18 pt icon height; macOS tints it for the menu bar's appearance.
const ICON: &[u8] = include_bytes!("../icons/tray/tray.png");

/// What the item shows now and the menu it shows it in; touched only on the main thread. A refresh takes the
/// next turn before it reads the state, and a state older than the shown one is dropped.
#[derive(Default)]
pub struct Shown {
    showing: Mutex<Option<Showing>>,
    turns: AtomicU64,
    applied: AtomicU64,
}

struct Showing {
    title: String,
    entries: Vec<MenuEntry>,
    menu: Menu<Wry>,
}

pub fn install(app: &AppHandle) -> tauri::Result<()> {
    TrayIconBuilder::with_id(TRAY_ID)
        .icon(Image::from_bytes(ICON)?)
        .icon_as_template(true)
        .tooltip(crate::APP_NAME)
        .menu(&Menu::new(app)?)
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
    let turn = app.state::<Shown>().turns.fetch_add(1, Ordering::Relaxed) + 1;
    let state = tools::snapshot(app);
    rail::state_changed(app, &state);
    let title = menu_bar_title(&state, Local::now().naive_local());
    let entries = entries(app, &state);
    // Menu calls from another thread wait for the main thread, so `Shown` is only locked there.
    crate::menu::refresh(app);
    on_main_thread(app, move |app| show(app, turn, title, entries));
}

/// Whether the menu-bar item's menu has a line that runs `id`; the app menu has the rest.
pub fn shows(app: &AppHandle, id: &str) -> bool {
    let shown = app.state::<Shown>();
    let shown = shown.showing.lock_unpoisoned();
    shown
        .as_ref()
        .is_some_and(|showing| showing.entries.iter().any(|entry| entry.runs(id)))
}

/// Puts back what the menu shows after macOS ticked a check item by itself on a click.
pub fn undo_native_tick(app: &AppHandle) {
    on_main_thread(app, |app| {
        let shown = app.state::<Shown>();
        let shown = shown.showing.lock_unpoisoned();
        match shown.as_ref() {
            Some(showing) => apply(&showing.menu, &update::checks(&showing.entries)),
            None => Ok(()),
        }
    });
}

fn on_main_thread(
    app: &AppHandle,
    change: impl FnOnce(&AppHandle) -> tauri::Result<()> + Send + 'static,
) {
    let handle = app.clone();
    let queued = app.run_on_main_thread(move || {
        if let Err(e) = change(&handle) {
            log::warn!("Couldn't update the menu bar item: {e}");
        }
    });
    if let Err(e) = queued {
        log::warn!("Couldn't update the menu bar item: {e}");
    }
}

fn show(app: &AppHandle, turn: u64, title: String, entries: Vec<MenuEntry>) -> tauri::Result<()> {
    let Some(tray) = app.tray_by_id(TRAY_ID) else {
        return Ok(());
    };
    let state = app.state::<Shown>();
    if turn < state.applied.load(Ordering::Relaxed) {
        return Ok(());
    }
    state.applied.store(turn, Ordering::Relaxed);
    let mut shown = state.showing.lock_unpoisoned();
    if let Some(showing) = shown.as_mut()
        && let Some(changes) = update::changes(&showing.entries, &entries)
    {
        apply(&showing.menu, &changes)?;
        showing.entries = entries;
        if showing.title != title {
            tray.set_title(Some(title.as_str()))?;
            showing.title = title;
        }
        return Ok(());
    }
    let menu = menu_of(app, &entries)?;
    tray.set_menu(Some(menu.clone()))?;
    tray.set_title(Some(title.as_str()))?;
    *shown = Some(Showing {
        title,
        entries,
        menu,
    });
    Ok(())
}

fn apply(menu: &Menu<Wry>, changes: &Changes) -> tauri::Result<()> {
    for (path, change) in changes {
        if let Some(item) = item_at(menu.items()?, path)? {
            set(&item, change)?;
        }
    }
    Ok(())
}

fn item_at(
    items: Vec<MenuItemKind<Wry>>,
    path: &[usize],
) -> tauri::Result<Option<MenuItemKind<Wry>>> {
    let Some((&index, rest)) = path.split_first() else {
        return Ok(None);
    };
    let Some(item) = items.into_iter().nth(index) else {
        return Ok(None);
    };
    if rest.is_empty() {
        return Ok(Some(item));
    }
    match item {
        MenuItemKind::Submenu(submenu) => item_at(submenu.items()?, rest),
        _ => Ok(None),
    }
}

fn set(item: &MenuItemKind<Wry>, change: &ItemChange) -> tauri::Result<()> {
    match (item, change) {
        (MenuItemKind::MenuItem(item), ItemChange::Text(text)) => item.set_text(text),
        (MenuItemKind::MenuItem(item), ItemChange::Enabled(on)) => item.set_enabled(*on),
        (MenuItemKind::Check(item), ItemChange::Text(text)) => item.set_text(text),
        (MenuItemKind::Check(item), ItemChange::Checked(on)) => item.set_checked(*on),
        (MenuItemKind::Submenu(submenu), ItemChange::Text(text)) => submenu.set_text(text),
        _ => Ok(()),
    }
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
