//! The Files window: what a page of files, a release or a repository offers.
use crate::state::AppState;
use fdownly_core::folders::{FolderFile, FolderListing};
use std::path::PathBuf;
use tauri::State;
use uuid::Uuid;

#[tauri::command]
pub async fn is_folder_link(state: State<'_, AppState>, url: String) -> Result<bool, String> {
    state.with_core_async(|core| async move { Ok(core.is_folder_link(&url).await) }).await
}

/// `deep` looks into the folders below as well.
#[tauri::command]
pub async fn look_up_folder(state: State<'_, AppState>, url: String, deep: bool) -> Result<FolderListing, String> {
    state.with_core_async(|core| async move { core.look_up_folder(&url, deep).await }).await
}

/// Use a password for a file-sharing transfer, remembered if asked. Its
/// downloads that waited for it start again; returns how many.
#[tauri::command]
pub async fn set_share_password(state: State<'_, AppState>, url: String, password: String, remember: bool) -> Result<usize, String> {
    state.with_core_async(|core| async move { core.set_share_password(&url, &password, remember).await }).await
}

/// Transfers whose password is remembered (names and links only).
#[tauri::command]
pub async fn get_remembered_share_passwords(state: State<'_, AppState>) -> Result<Vec<fdownly_types::RememberedSharePassword>, String> {
    state.with_core_async(|core| async move { core.remembered_share_passwords().await }).await
}

/// Forget a transfer's password, remembered or given in this session.
#[tauri::command]
pub async fn forget_share_password(state: State<'_, AppState>, key: String) -> Result<(), String> {
    state.with_core_async(|core| async move { core.forget_share_password(&key).await }).await
}

#[tauri::command(rename_all = "snake_case")]
pub async fn add_folder(
    state: State<'_, AppState>,
    title: String,
    files: Vec<FolderFile>,
    destination: String,
    queue_id: String,
    start_later: bool,
) -> Result<usize, String> {
    let queue = Uuid::parse_str(&queue_id).map_err(|e| e.to_string())?;
    state
        .with_core_async(|core| async move {
            let added = core.add_folder(&title, &files, PathBuf::from(destination), queue, !start_later).await?;
            Ok(added.len())
        })
        .await
}
