//! Window management for FDownly
//!
//! Handles creation and management of windows for browser integration

use tauri::{AppHandle, Emitter, Manager};

#[derive(Default)]
pub struct WindowManager;

impl WindowManager {
    pub fn new() -> Self {
        Self
    }

    /// Show the main window and trigger the add download dialog
    /// This focuses the existing main window instead of creating a popup
    pub fn show_add_download_popup(
        &self,
        app_handle: &AppHandle,
        url: Option<String>,
    ) -> Result<(), String> {
        // Get the main window (first window)
        if let Some(window) = app_handle.get_webview_window("main") {
            // Show and focus the main window
            window.show().map_err(|e| e.to_string())?;
            window.unminimize().map_err(|e| e.to_string())?;
            window.set_focus().map_err(|e| e.to_string())?;

            // Emit event to show the new download dialog with the URL
            window.emit("show-new-download-dialog", url).map_err(|e| e.to_string())?;
            
            return Ok(());
        }

        // Fallback: try any webview window
        let windows = app_handle.webview_windows();
        if let Some((_, window)) = windows.into_iter().next() {
            window.show().map_err(|e| e.to_string())?;
            window.unminimize().map_err(|e| e.to_string())?;
            window.set_focus().map_err(|e| e.to_string())?;
            window.emit("show-new-download-dialog", url).map_err(|e| e.to_string())?;
            return Ok(());
        }

        Err("No windows available".to_string())
    }
}
