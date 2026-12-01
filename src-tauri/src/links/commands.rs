//! The `links` overlay's Tauri commands: its lists and the edits of the links.

use std::sync::mpsc;

use serde::Serialize;
use serde_json::Value;
use tauri::{AppHandle, Manager, State};
use ts_rs::TS;

use super::rules::link_title;
use super::{LinksView, edit, placed, refresh, target, view};
use crate::error::{AppError, AppResult};
use crate::state::AppState;
use crate::store::settings::{QuickLink, Settings};
use crate::vault::commands::blocking;
use crate::vault::obsidian::is_url;
use crate::vault::{self, obsidian};

/// What a typed link target means.
#[derive(Serialize, Clone, Debug, PartialEq, TS)]
#[ts(export, export_to = "src/api/types.gen.ts")]
#[serde(rename_all = "camelCase")]
pub struct LinkCheck {
    /// The target as it would be saved; `None` with the reason in `problem`.
    pub target: Option<String>,
    pub problem: Option<String>,
    /// The title a link without one gets.
    pub title: String,
    /// A web or Obsidian URL, not a vault path.
    pub url: bool,
    /// The position of a link that already has this target.
    pub existing: Option<u32>,
}

/// The lists after an edit, and the position of the link it was about.
#[derive(Serialize, Clone, Debug, PartialEq, TS)]
#[ts(export, export_to = "src/api/types.gen.ts")]
pub struct LinkEdit {
    pub view: LinksView,
    pub index: Option<u32>,
}

/// `text` as a target, checked against the vault in `settings`. Blocking.
fn normalized(settings: &Settings, text: &str) -> AppResult<String> {
    let root = vault::vault(settings).ok();
    target::normalized(text, |path| {
        root.as_ref().is_some_and(|root| {
            root.join(path).exists()
                || obsidian::vault_file(root, path).is_some_and(|file| file.exists())
        })
    })
}

/// The page's link with its target as it is stored.
async fn checked(app: &AppHandle, raw: Value) -> AppResult<QuickLink> {
    let text = raw["target"].as_str().unwrap_or_default().to_string();
    let settings = app.state::<AppState>().settings.get();
    let target = blocking(move || normalized(&settings, &text)).await?;
    let link = QuickLink::read(&raw);
    link.map(|link| QuickLink { target, ..link })
        .ok_or_else(unreadable)
}

fn unreadable() -> AppError {
    AppError::InvalidInput("Not a link.".into())
}

fn known(raw: &Value) -> AppResult<QuickLink> {
    QuickLink::read(raw).ok_or_else(unreadable)
}

/// Changes the link list under the settings' lock; a refused edit leaves it as it is.
async fn change(
    app: &AppHandle,
    edit: impl FnOnce(&mut Vec<QuickLink>) -> AppResult<Option<usize>> + Send + 'static,
) -> AppResult<LinkEdit> {
    let state = app.state::<AppState>();
    let (sender, receiver) = mpsc::channel();
    let saved = crate::commands::change_settings(app, &state, move |settings| {
        let _ = sender.send(edit(&mut settings.links));
    })
    .await?;
    let index = receiver.recv().map_err(|e| AppError::Io(e.to_string()))??;
    Ok(LinkEdit {
        view: view(app, &saved),
        index: index.map(|index| index as u32),
    })
}

#[tauri::command]
pub async fn links_view(app: AppHandle) -> LinksView {
    refresh(&app).await;
    let settings = app.state::<AppState>().settings.get();
    view(&app, &settings)
}

#[tauri::command]
pub async fn links_check(state: State<'_, AppState>, text: String) -> AppResult<LinkCheck> {
    let settings = state.settings.get();
    blocking(move || {
        let checked = normalized(&settings, &text);
        let target = checked.as_ref().ok();
        Ok(LinkCheck {
            title: target.map(|target| link_title(target)).unwrap_or_default(),
            url: target.is_some_and(|target| is_url(target)),
            existing: target
                .and_then(|target| target::existing(&settings.links, target))
                .map(|index| index as u32),
            problem: checked.as_ref().err().map(|e| match e.field() {
                Some(field) => field.message.to_string(),
                None => e.to_string(),
            }),
            target: checked.ok(),
        })
    })
    .await
}

#[tauri::command]
pub async fn links_add(app: AppHandle, link: Value) -> AppResult<LinkEdit> {
    let link = checked(&app, link).await?;
    change(&app, move |links| Ok(Some(edit::add(links, link)))).await
}

#[tauri::command]
pub async fn links_replace(
    app: AppHandle,
    index: usize,
    original: Value,
    link: Value,
) -> AppResult<LinkEdit> {
    let original = known(&original)?;
    let link = checked(&app, link).await?;
    change(&app, move |links| {
        edit::replace(links, index, &original, link).map(Some)
    })
    .await
}

#[tauri::command]
pub async fn links_remove(app: AppHandle, index: usize, original: Value) -> AppResult<LinkEdit> {
    let original = known(&original)?;
    change(&app, move |links| {
        edit::remove(links, index, &original).map(|()| None)
    })
    .await
}

/// Undoes a removal.
#[tauri::command]
pub async fn links_restore(app: AppHandle, index: usize, link: Value) -> AppResult<LinkEdit> {
    let link = known(&link)?;
    change(&app, move |links| {
        Ok(Some(edit::restore(links, index, link)))
    })
    .await
}

/// Moves a link past its neighbor in the list that shows it (`step` ±1); at the list's end it stays.
#[tauri::command]
pub async fn links_move(
    app: AppHandle,
    index: usize,
    original: Value,
    step: i32,
) -> AppResult<LinkEdit> {
    let original = known(&original)?;
    let settings = app.state::<AppState>().settings.get();
    let to = placed(&app, &settings)
        .neighbor(index, step.signum() as isize)
        .unwrap_or(index);
    change(&app, move |links| {
        edit::shift(links, index, &original, to).map(Some)
    })
    .await
}
