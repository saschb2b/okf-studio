//! Export a bounded JSON compatibility report to a user-selected file.

use std::fs;
use std::path::PathBuf;
use tauri::AppHandle;
use tauri_plugin_dialog::DialogExt;

const MAX_DIAGNOSTIC_BYTES: usize = 2 * 1024 * 1024;

pub async fn export_diagnostics(
    app: &AppHandle,
    suggested_name: String,
    payload: String,
) -> Result<Option<String>, String> {
    validate_diagnostic_export(&suggested_name, &payload)?;
    let (sender, receiver) = tokio::sync::oneshot::channel();
    app.dialog()
        .file()
        .add_filter("JSON", &["json"])
        .set_file_name(suggested_name)
        .save_file(move |selected| {
            let _ = sender.send(selected);
        });
    let Some(selected) = receiver
        .await
        .map_err(|_| "The diagnostic save dialog closed unexpectedly.".to_string())?
    else {
        return Ok(None);
    };
    let mut path = selected.into_path().map_err(|_| {
        "The selected diagnostic path is not available on this platform.".to_string()
    })?;
    ensure_json_extension(&mut path);
    let returned_name = path
        .file_name()
        .and_then(|name| name.to_str())
        .ok_or_else(|| "The selected diagnostic filename is not valid Unicode.".to_string())?
        .to_string();
    tauri::async_runtime::spawn_blocking(move || {
        fs::write(path, payload).map_err(|_| "Studio could not save the diagnostic.".to_string())
    })
    .await
    .map_err(|error| format!("The diagnostic export task failed: {error}"))??;
    Ok(Some(returned_name))
}

fn validate_diagnostic_export(suggested_name: &str, payload: &str) -> Result<(), String> {
    if suggested_name.is_empty()
        || suggested_name.chars().count() > 128
        || !suggested_name.ends_with(".json")
        || !suggested_name.chars().all(|character| {
            character.is_ascii_alphanumeric() || matches!(character, ' ' | '-' | '_' | '.')
        })
    {
        return Err("The suggested diagnostic filename must be a JSON basename.".to_string());
    }
    if payload.is_empty() || payload.len() > MAX_DIAGNOSTIC_BYTES || payload.contains('\0') {
        return Err("The diagnostic is empty or exceeds the 2 MiB limit.".to_string());
    }
    serde_json::from_str::<serde_json::Value>(payload)
        .map_err(|_| "The diagnostic must be valid JSON.".to_string())?;
    Ok(())
}

fn ensure_json_extension(path: &mut PathBuf) {
    if !path
        .extension()
        .is_some_and(|extension| extension.eq_ignore_ascii_case("json"))
    {
        path.set_extension("json");
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn diagnostic_exports_reject_paths_invalid_json_and_oversized_payloads() {
        assert!(validate_diagnostic_export("../receipt.json", "{}").is_err());
        assert!(validate_diagnostic_export("receipt.md", "{}").is_err());
        assert!(validate_diagnostic_export("receipt.json", "not-json").is_err());
        assert!(validate_diagnostic_export(
            "receipt.json",
            &format!("\"{}\"", "x".repeat(MAX_DIAGNOSTIC_BYTES))
        )
        .is_err());
    }
}
