//! Tauri layer: thin command/event wrappers over `okf-core`. The frontend never
//! touches the filesystem; it calls these commands and listens for events.

mod agent_connection;
mod bundle_create;
mod bundle_grant;
mod bundle_interop;
mod bundle_projection;
mod diagnostics;
mod external_entry;
#[path = "git/repository.rs"]
mod git_repository;
#[path = "git/watch.rs"]
mod git_watch;
mod remote;
#[cfg(desktop)]
mod updater;
mod watch;

use agent_connection::AgentConnection;
use okf_core::{Bundle, BundleRoot};
use std::path::Path;
use tauri::{AppHandle, Manager, State, WebviewWindow, WindowEvent};
use tauri_plugin_dialog::DialogExt;
use watch::WatchState;

fn authorized_git_scope(
    grants: &bundle_grant::BundleGrantState,
    bundle_root: &str,
) -> Result<git_repository::RepositoryScope, String> {
    let (bundle, folders) = grants.authorize_bundle_with_folders(Path::new(bundle_root))?;
    git_repository::discover(&bundle, &folders)?
        .ok_or_else(|| "The active bundle is not inside a Git repository.".to_string())
}

#[tauri::command]
async fn git_repository_snapshot(
    grants: State<'_, bundle_grant::BundleGrantState>,
    bundle_root: String,
) -> Result<git_repository::GitRepositorySnapshot, String> {
    let (bundle, folders) = grants.authorize_bundle_with_folders(Path::new(&bundle_root))?;
    tauri::async_runtime::spawn_blocking(move || git_repository::snapshot(&bundle, &folders))
        .await
        .map_err(|_| "The Git status task stopped unexpectedly.".to_string())?
}

#[tauri::command]
async fn git_repository_history(
    grants: State<'_, bundle_grant::BundleGrantState>,
    bundle_root: String,
    skip: usize,
    limit: usize,
) -> Result<git_repository::GitHistoryPage, String> {
    let scope = authorized_git_scope(&grants, &bundle_root)?;
    tauri::async_runtime::spawn_blocking(move || scope.history(skip, limit))
        .await
        .map_err(|_| "The Git history task stopped unexpectedly.".to_string())?
}

#[tauri::command]
async fn git_repository_diff(
    grants: State<'_, bundle_grant::BundleGrantState>,
    bundle_root: String,
    path: Option<String>,
    staged: bool,
    commit: Option<String>,
) -> Result<git_repository::GitDiff, String> {
    let scope = authorized_git_scope(&grants, &bundle_root)?;
    tauri::async_runtime::spawn_blocking(move || {
        scope.diff(path.as_deref(), staged, commit.as_deref())
    })
    .await
    .map_err(|_| "The Git diff task stopped unexpectedly.".to_string())?
}

#[tauri::command]
async fn git_stage_paths(
    grants: State<'_, bundle_grant::BundleGrantState>,
    bundle_root: String,
    paths: Vec<String>,
) -> Result<git_repository::GitRepositorySnapshot, String> {
    let scope = authorized_git_scope(&grants, &bundle_root)?;
    tauri::async_runtime::spawn_blocking(move || {
        scope.stage(&paths)?;
        scope.snapshot()
    })
    .await
    .map_err(|_| "The Git stage task stopped unexpectedly.".to_string())?
}

#[tauri::command]
async fn git_unstage_paths(
    grants: State<'_, bundle_grant::BundleGrantState>,
    bundle_root: String,
    paths: Vec<String>,
) -> Result<git_repository::GitRepositorySnapshot, String> {
    let scope = authorized_git_scope(&grants, &bundle_root)?;
    tauri::async_runtime::spawn_blocking(move || {
        scope.unstage(&paths)?;
        scope.snapshot()
    })
    .await
    .map_err(|_| "The Git unstage task stopped unexpectedly.".to_string())?
}

#[tauri::command]
async fn git_stage_all(
    grants: State<'_, bundle_grant::BundleGrantState>,
    bundle_root: String,
) -> Result<git_repository::GitRepositorySnapshot, String> {
    let scope = authorized_git_scope(&grants, &bundle_root)?;
    tauri::async_runtime::spawn_blocking(move || {
        scope.stage_all()?;
        scope.snapshot()
    })
    .await
    .map_err(|_| "The Git stage task stopped unexpectedly.".to_string())?
}

#[tauri::command]
async fn git_unstage_all(
    grants: State<'_, bundle_grant::BundleGrantState>,
    bundle_root: String,
) -> Result<git_repository::GitRepositorySnapshot, String> {
    let scope = authorized_git_scope(&grants, &bundle_root)?;
    tauri::async_runtime::spawn_blocking(move || {
        scope.unstage_all()?;
        scope.snapshot()
    })
    .await
    .map_err(|_| "The Git unstage task stopped unexpectedly.".to_string())?
}

#[tauri::command]
async fn git_commit(
    grants: State<'_, bundle_grant::BundleGrantState>,
    bundle_root: String,
    message: String,
    include_tracked: bool,
) -> Result<git_repository::GitRepositorySnapshot, String> {
    let scope = authorized_git_scope(&grants, &bundle_root)?;
    tauri::async_runtime::spawn_blocking(move || {
        scope.commit(&message, include_tracked)?;
        scope.snapshot()
    })
    .await
    .map_err(|_| "The Git commit task stopped unexpectedly.".to_string())?
}

#[tauri::command]
async fn git_undo_commit(
    grants: State<'_, bundle_grant::BundleGrantState>,
    bundle_root: String,
    expected_head: String,
) -> Result<git_repository::GitRepositorySnapshot, String> {
    let scope = authorized_git_scope(&grants, &bundle_root)?;
    tauri::async_runtime::spawn_blocking(move || {
        scope.undo_commit(&expected_head)?;
        scope.snapshot()
    })
    .await
    .map_err(|_| "The Git recovery task stopped unexpectedly.".to_string())?
}

#[tauri::command]
async fn git_remote_operation(
    grants: State<'_, bundle_grant::BundleGrantState>,
    bundle_root: String,
    operation: git_repository::GitRemoteOperation,
) -> Result<git_repository::GitRepositorySnapshot, String> {
    let scope = authorized_git_scope(&grants, &bundle_root)?;
    tauri::async_runtime::spawn_blocking(move || {
        scope.remote(operation)?;
        scope.snapshot()
    })
    .await
    .map_err(|_| "The Git remote task stopped unexpectedly.".to_string())?
}

#[tauri::command]
fn git_start_watch(
    app: AppHandle,
    watch: State<'_, git_watch::GitWatchState>,
    grants: State<'_, bundle_grant::BundleGrantState>,
    bundle_root: String,
) -> Result<(), String> {
    let scope = authorized_git_scope(&grants, &bundle_root)?;
    let (repository_root, metadata_roots) = scope.watch_roots();
    git_watch::start(
        app,
        watch.inner(),
        bundle_root,
        repository_root,
        metadata_roots,
    )
}

#[tauri::command]
fn git_stop_watch(watch: State<'_, git_watch::GitWatchState>) {
    git_watch::stop(watch.inner());
}

#[tauri::command]
async fn okf_projection_plan(
    grants: State<'_, bundle_grant::BundleGrantState>,
    bundle_root: String,
    input: okf_core::projection::ProjectionInput,
) -> Result<okf_core::projection::ProjectionPlan, String> {
    let root = grants.authorize_bundle(Path::new(&bundle_root))?;
    tauri::async_runtime::spawn_blocking(move || {
        let bundle = okf_core::read_bundle(&root);
        okf_core::projection::plan(&root, &bundle, &input)
    })
    .await
    .map_err(|_| "The recipient projection plan stopped unexpectedly.".to_string())?
}

#[tauri::command]
async fn okf_interop_report(
    grants: State<'_, bundle_grant::BundleGrantState>,
    bundle_root: String,
) -> Result<okf_core::interop::InteropReport, String> {
    let root = grants.authorize_bundle(Path::new(&bundle_root))?;
    tauri::async_runtime::spawn_blocking(move || {
        let bundle = okf_core::read_bundle(&root);
        Ok(okf_core::interop::analyze(&root, &bundle))
    })
    .await
    .map_err(|_| "The interoperability analysis stopped unexpectedly.".to_string())?
}

#[tauri::command]
async fn export_semantic_web(
    app: AppHandle,
    grants: State<'_, bundle_grant::BundleGrantState>,
    bundle_root: String,
) -> Result<Option<String>, String> {
    let root = grants.authorize_bundle(Path::new(&bundle_root))?;
    bundle_interop::export_semantic_web(&app, root).await
}

#[tauri::command]
async fn import_semantic_web(
    app: AppHandle,
) -> Result<Option<okf_core::interop::SemanticImportPreview>, String> {
    bundle_interop::import_semantic_web(&app).await
}

#[tauri::command]
async fn export_okf_sidecar(
    app: AppHandle,
    grants: State<'_, bundle_grant::BundleGrantState>,
    bundle_root: String,
    concept_id: String,
    path: String,
) -> Result<Option<String>, String> {
    let root = grants.authorize_bundle(Path::new(&bundle_root))?;
    bundle_interop::export_sidecar(&app, root, concept_id, path).await
}

#[tauri::command]
async fn export_okf_projection(
    app: AppHandle,
    grants: State<'_, bundle_grant::BundleGrantState>,
    bundle_root: String,
    input: bundle_projection::ProjectionExportInput,
) -> Result<Option<bundle_projection::ProjectionExportResult>, String> {
    let root = grants.authorize_bundle(Path::new(&bundle_root))?;
    let Some(selected) = app
        .dialog()
        .file()
        .set_title("Choose where to create the recipient projection")
        .blocking_pick_folder()
    else {
        return Ok(None);
    };
    let parent = selected.into_path().map_err(|_| {
        "The selected projection destination is not available on this platform.".to_string()
    })?;
    let result = tauri::async_runtime::spawn_blocking(move || {
        bundle_projection::export(&root, &parent, &input)
    })
    .await
    .map_err(|_| "The recipient projection export stopped unexpectedly.".to_string())??;
    if matches!(
        result.status,
        bundle_projection::ProjectionExportStatus::Exported
    ) {
        grants.grant(
            Path::new(&result.destination),
            bundle_grant::BundleGrantKind::LocalFolder,
        )?;
    }
    Ok(Some(result))
}

#[tauri::command]
fn pending_external_entries(
    state: State<'_, external_entry::ExternalEntryState>,
) -> Result<Vec<external_entry::ExternalEntryPreview>, String> {
    external_entry::pending(&state)
}

#[tauri::command]
async fn accept_external_entry(
    app: AppHandle,
    state: State<'_, external_entry::ExternalEntryState>,
    grants: State<'_, bundle_grant::BundleGrantState>,
    request_id: String,
) -> Result<Option<external_entry::ExternalEntryPreview>, String> {
    external_entry::accept(app, &state, &grants, &request_id).await
}

#[tauri::command]
fn dismiss_external_entry(
    state: State<'_, external_entry::ExternalEntryState>,
    request_id: String,
) -> Result<bool, String> {
    external_entry::dismiss(&state, &request_id)
}

#[tauri::command]
async fn pick_bundle_folder(
    app: AppHandle,
    grants: State<'_, bundle_grant::BundleGrantState>,
) -> Result<Option<String>, String> {
    let Some(selected) = app
        .dialog()
        .file()
        .set_title("Open a folder of OKF bundles")
        .blocking_pick_folder()
    else {
        return Ok(None);
    };
    let folder = selected
        .into_path()
        .map_err(|_| "The selected bundle folder is not available on this platform.".to_string())?;
    grants
        .grant(&folder, bundle_grant::BundleGrantKind::LocalFolder)
        .map(Some)
}

#[tauri::command]
async fn pick_git_repository_folder(
    app: AppHandle,
    grants: State<'_, bundle_grant::BundleGrantState>,
    bundle_root: String,
) -> Result<Option<String>, String> {
    let bundle = grants.authorize_bundle(Path::new(&bundle_root))?;
    let repository_root =
        tauri::async_runtime::spawn_blocking(move || git_repository::enclosing_root(&bundle))
            .await
            .map_err(|_| "Git repository discovery stopped unexpectedly.".to_string())??
            .ok_or_else(|| "The active bundle is not inside a Git repository.".to_string())?;

    let Some(selected) = app
        .dialog()
        .file()
        .set_title("Allow Git for this repository")
        .set_directory(&repository_root)
        .blocking_pick_folder()
    else {
        return Ok(None);
    };
    let selected = selected
        .into_path()
        .map_err(|_| "The selected repository folder is not available.".to_string())?;
    let selected = dunce::canonicalize(selected)
        .map_err(|_| "The selected repository folder is no longer available.".to_string())?;
    if selected != repository_root {
        return Err("Choose the enclosing Git repository folder shown by Studio.".to_string());
    }
    grants
        .grant(&repository_root, bundle_grant::BundleGrantKind::LocalFolder)
        .map(Some)
}

/// Static bundle creation: the user picks a parent folder in the
/// OS dialog, the generator writes a small conformant bundle there (see
/// bundle_create.rs), and the result is granted like any picked folder so the
/// frontend can open it. Returns None when the picker is cancelled.
#[tauri::command]
async fn create_bundle(
    app: AppHandle,
    grants: State<'_, bundle_grant::BundleGrantState>,
    input: bundle_create::CreateBundleInput,
) -> Result<Option<String>, String> {
    let Some(selected) = app
        .dialog()
        .file()
        .set_title("Choose where to create the new bundle")
        .blocking_pick_folder()
    else {
        return Ok(None);
    };
    let parent = selected.into_path().map_err(|_| {
        "The selected destination folder is not available on this platform.".to_string()
    })?;
    let created = bundle_create::create_bundle(&parent, &input)?;
    grants
        .grant(&created, bundle_grant::BundleGrantKind::LocalFolder)
        .map(Some)
}

#[tauri::command]
fn revoke_bundle_grant(
    grants: State<'_, bundle_grant::BundleGrantState>,
    folder: String,
) -> Result<bool, String> {
    grants.revoke(&folder)
}

#[tauri::command]
async fn scan_bundles(
    app: AppHandle,
    folder: String,
    max_depth: usize,
) -> Result<Vec<BundleRoot>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let grants = app.state::<bundle_grant::BundleGrantState>();
        let folder = grants.authorize_folder(Path::new(&folder))?;
        let roots = okf_core::detect::scan_for_opening(&folder, max_depth);
        grants.register_bundle_roots(
            &folder,
            roots.iter().map(|root| Path::new(&root.root).to_path_buf()),
        )?;
        Ok(roots)
    })
    .await
    .map_err(|_| "The folder scan stopped unexpectedly.".to_string())?
}

#[tauri::command]
async fn read_bundle(
    webview: tauri::Webview,
    root: String,
    progress: Option<tauri::ipc::JavaScriptChannelId>,
) -> Result<Bundle, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let grants = webview.state::<bundle_grant::BundleGrantState>();
        let root = grants.authorize_bundle(Path::new(&root))?;
        let progress = progress.map(|id| id.channel_on(webview));
        Ok(okf_core::parse::read_bundle_with_progress(
            &root,
            |update| {
                if let Some(channel) = &progress {
                    let _ = channel.send(update);
                }
            },
        ))
    })
    .await
    .map_err(|_| "The bundle reader stopped unexpectedly.".to_string())?
}

#[tauri::command]
fn okf_ignore_report(
    grants: State<'_, bundle_grant::BundleGrantState>,
    bundle_root: String,
) -> Result<okf_core::ignore::IgnoreReport, String> {
    let root = grants.authorize_bundle(Path::new(&bundle_root))?;
    Ok(okf_core::ignore::analyze(&root))
}

#[tauri::command]
async fn okf_compatibility_report(
    grants: State<'_, bundle_grant::BundleGrantState>,
    bundle_root: String,
) -> Result<okf_core::compatibility::CompatibilityReport, String> {
    let root = grants.authorize_bundle(Path::new(&bundle_root))?;
    tauri::async_runtime::spawn_blocking(move || {
        okf_core::compatibility::analyze(&okf_core::read_bundle(&root))
    })
    .await
    .map_err(|_| "Studio could not build the compatibility report.".to_string())
}

#[tauri::command]
async fn okf_profile_report(
    grants: State<'_, bundle_grant::BundleGrantState>,
    bundle_root: String,
) -> Result<okf_core::profile::ProfileReport, String> {
    let root = grants.authorize_bundle(Path::new(&bundle_root))?;
    tauri::async_runtime::spawn_blocking(move || {
        let bundle = okf_core::read_bundle(&root);
        okf_core::profile::analyze(&root, &bundle)
    })
    .await
    .map_err(|_| "Studio could not resolve the bundle's advisory profiles.".to_string())
}

#[tauri::command]
async fn export_compatibility_diagnostic(
    app: AppHandle,
    suggested_name: String,
    payload: String,
) -> Result<Option<String>, String> {
    diagnostics::export_diagnostics(&app, suggested_name, payload).await
}

/// Fetch a remote bundle (a GitHub repo tarball or a direct archive URL) into a
/// local cache directory and return that directory's path, which the frontend
/// then opens like any picked folder. It runs only on an explicit user action.
/// Blocking I/O runs off the UI thread.
/// See `remote.rs` and docs/architecture/ipc-and-security.md.
#[tauri::command]
async fn fetch_remote_bundle(
    app: AppHandle,
    grants: State<'_, bundle_grant::BundleGrantState>,
    source: remote::RemoteSource,
    token: Option<String>,
) -> Result<String, String> {
    let folder = tauri::async_runtime::spawn_blocking(move || remote::fetch(&app, source, token))
        .await
        .map_err(|e| format!("Fetch task failed: {e}"))??;
    grants.grant(
        Path::new(&folder),
        bundle_grant::BundleGrantKind::RemoteCache,
    )
}

/// Read one companion asset's text (an ODSF `*.example.html` or a `styles/*.css`
/// it links) for the design-system renderer. `rel` is a bundle-relative path;
/// the core guards against escaping the bundle root and only serves text assets.
/// Returns `null` to the frontend when the asset is absent or not permitted.
#[tauri::command]
fn read_asset(
    grants: State<'_, bundle_grant::BundleGrantState>,
    root: String,
    rel: String,
) -> Result<Option<String>, String> {
    let root = grants.authorize_bundle(Path::new(&root))?;
    Ok(okf_core::read_asset(&root, &rel))
}

/// Read the computation an Attested Computation concept declares, for display.
///
/// The webview passes a **concept id, never a path**. The path comes from that
/// concept's own `computation` field, read back out of the bundle here. That is
/// the authorization: a computation may be `.sql`, `.py`, anything its runtime
/// takes, so the extension allowlist that guards `read_asset` cannot express
/// what is permitted — and widening that door would have granted a great deal
/// more, since it takes a caller-supplied path.
///
/// `None` covers every miss: unknown concept, no declared computation, an
/// inline one, absent file, oversized, or a path escaping the bundle root.
///
/// Studio does not execute what it returns.
#[tauri::command]
async fn read_declared_computation(
    grants: State<'_, bundle_grant::BundleGrantState>,
    bundle_root: String,
    concept_id: String,
) -> Result<Option<String>, String> {
    let authorized_root = grants.authorize_bundle(Path::new(&bundle_root))?;
    tauri::async_runtime::spawn_blocking(move || {
        let bundle = okf_core::read_bundle(&authorized_root);
        let concept = bundle
            .concepts
            .iter()
            .find(|concept| concept.id == concept_id)?;
        okf_core::read_declared_computation(&authorized_root, concept)
    })
    .await
    .map_err(|_| "Studio could not read the declared computation.".to_string())
}

/// The largest receipt Studio will attest. A run's evidence is a handful of
/// fields; anything past this is not a receipt, and parsing it would be work
/// done on behalf of whatever sent it.
const MAX_RECEIPT_FIELDS: usize = 64;
const MAX_RECEIPT_VALUE_CHARS: usize = 256 * 1024;

/// Attest one run of an Attested Computation against the bundle's contract.
///
/// The webview supplies a concept id and a receipt, never a path or a
/// computation: what the run is checked *against* is read from the bundle here,
/// which is the only arrangement where the check means anything. A caller that
/// could supply both sides could always make them agree.
///
/// Studio does not execute the executor or the attester. It compares what a run
/// reports it did against what the bundle sanctioned, and reports fidelity as
/// unavailable because only the runtime can re-read a result by job id.
#[tauri::command]
async fn attest_computation_run(
    grants: State<'_, bundle_grant::BundleGrantState>,
    bundle_root: String,
    concept_id: String,
    receipt: std::collections::BTreeMap<String, String>,
) -> Result<okf_core::attest::AttestationReport, String> {
    let authorized_root = grants.authorize_bundle(Path::new(&bundle_root))?;
    if receipt.len() > MAX_RECEIPT_FIELDS {
        return Err("That receipt declares more fields than a run's evidence has.".to_string());
    }
    if receipt
        .values()
        .any(|value| value.len() > MAX_RECEIPT_VALUE_CHARS)
    {
        return Err("A receipt field is too large to attest.".to_string());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let bundle = okf_core::read_bundle(&authorized_root);
        let concept = bundle
            .concepts
            .iter()
            .find(|concept| concept.id == concept_id)
            .ok_or_else(|| "That concept is not in this bundle.".to_string())?;
        Ok(okf_core::attest::attest_run(
            &authorized_root,
            concept,
            &receipt,
            okf_core::timestamp::Timestamp::now(),
        ))
    })
    .await
    .map_err(|_| "Studio could not complete the attestation.".to_string())?
}

/// Read a local bundle image as a `data:` URL so the reader can render it inline
/// without a network fetch (the offline stance). Returns `null` when the image
/// is absent, not an image type, or escapes the bundle root.
#[tauri::command]
fn read_asset_data_url(
    grants: State<'_, bundle_grant::BundleGrantState>,
    root: String,
    rel: String,
) -> Result<Option<String>, String> {
    let root = grants.authorize_bundle(Path::new(&root))?;
    Ok(okf_core::read_asset_data_url(&root, &rel))
}

/// Begin watching `folder` recursively for filesystem changes, emitting a
/// debounced `bundle-changed` event on each burst. Replaces any active watch.
#[tauri::command]
fn start_watch(
    app: AppHandle,
    state: State<'_, WatchState>,
    grants: State<'_, bundle_grant::BundleGrantState>,
    folder: String,
) -> Result<(), String> {
    let folder = grants
        .authorize_bundle(Path::new(&folder))?
        .to_string_lossy()
        .into_owned();
    watch::start(app, state.inner(), folder);
    Ok(())
}

/// Stop the active watch, if any.
#[tauri::command]
fn stop_watch(state: State<'_, WatchState>) {
    watch::stop(state.inner());
}

#[tauri::command]
async fn agent_connection(
    connection: State<'_, AgentConnection>,
) -> Result<agent_connection::Status, String> {
    Ok(connection.status().await)
}

/// Turn the agent connection on or off, or move it to another port.
#[tauri::command]
async fn set_agent_connection(
    connection: State<'_, AgentConnection>,
    enabled: Option<bool>,
    port: Option<u16>,
) -> Result<agent_connection::Status, String> {
    connection.set(enabled, port).await
}

#[tauri::command]
async fn renew_agent_token(
    connection: State<'_, AgentConnection>,
) -> Result<agent_connection::Status, String> {
    connection.renew_token().await
}

/// Remember what a window shows, for the agent connection.
#[tauri::command]
fn report_view(
    window: WebviewWindow,
    views: State<'_, agent_connection::Views>,
    view: agent_connection::View,
) {
    views.report(window.label(), view);
}

/// Diagnostic sink: print a frontend message to the host terminal. The webview
/// console is invisible in `tauri dev` output, so crash forensics (uncaught
/// errors, heap samples) route through here.
const MAX_FRONTEND_LOG_CHARS: usize = 16 * 1024;
const FRONTEND_LOG_TRUNCATION_MARKER: &str = " … [truncated]";

fn bounded_frontend_diagnostic(message: &str) -> String {
    let mut diagnostic = String::new();
    let mut separated = false;
    let mut characters = message.trim().chars();
    for character in characters.by_ref().take(MAX_FRONTEND_LOG_CHARS) {
        if character.is_whitespace() {
            if !separated && !diagnostic.is_empty() {
                diagnostic.push(' ');
                separated = true;
            }
            continue;
        }
        if character.is_control() {
            continue;
        }
        diagnostic.push(character);
        separated = false;
    }
    if characters.next().is_some() {
        let available =
            MAX_FRONTEND_LOG_CHARS.saturating_sub(FRONTEND_LOG_TRUNCATION_MARKER.chars().count());
        diagnostic = diagnostic.chars().take(available).collect();
        diagnostic.push_str(FRONTEND_LOG_TRUNCATION_MARKER);
    }
    if diagnostic.is_empty() {
        "(empty diagnostic)".to_string()
    } else {
        diagnostic
    }
}

#[tauri::command]
fn frontend_log(message: String) {
    eprintln!("[frontend] {}", bounded_frontend_diagnostic(&message));
}

// Native-feel reinforcement: browser page-zoom hotkeys are disabled per window.
// The `main` window is declared in tauri.conf.json, so we set
// `"zoomHotkeysEnabled": false` there (the config maps to the same webview
// attribute as the `WebviewWindowBuilder::zoom_hotkeys_enabled(false)` builder
// method — there is no runtime setter on a live window in Tauri 2). On Windows
// this disables WebView2's zoom control; on macOS/Linux it ensures Tauri's
// ctrl/cmd +/- zoom polyfill is never injected. The cross-platform floor — and
// the only guard on Linux/WebKitGTK — is the JS handler in src/native.ts, which
// also remaps the keys/gesture to the reader text-size setting.

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();

    // Single-instance must be the first plugin. On Windows/Linux the deep-link
    // plugin forwards registered URLs through it; ordinary CLI entry points
    // use the same parser and preview queue.
    #[cfg(desktop)]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
        let args = argv
            .into_iter()
            .skip(1)
            .map(std::ffi::OsString::from)
            .collect();
        if let Err(error) = external_entry::queue_cli(app, args) {
            eprintln!("[external-entry] {error}");
        }
    }));

    let builder = builder
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_store::Builder::new().build())
        .plugin(tauri_plugin_opener::init());

    #[cfg(desktop)]
    let builder = builder
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_filter(|label| label == "main")
                // Windows are created hidden (`visible: false` in
                // tauri.conf.json) and revealed by the frontend after its
                // first commit; restoring VISIBLE here would flash the
                // transparent, undecorated shell before the webview paints.
                .with_state_flags(
                    tauri_plugin_window_state::StateFlags::all()
                        - tauri_plugin_window_state::StateFlags::VISIBLE,
                )
                .build(),
        )
        .manage(updater::Updates::default())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init());

    builder
        .setup(|app| {
            app.manage(external_entry::ExternalEntryState::default());
            app.manage(
                bundle_grant::BundleGrantState::load(app.handle()).map_err(|error| {
                    std::io::Error::other(format!("could not load bundle grants: {error}"))
                })?,
            );
            app.manage(WatchState::default());
            app.manage(git_watch::GitWatchState::default());
            app.manage(agent_connection::Views::default());
            app.manage(AgentConnection::load(app.handle()).map_err(std::io::Error::other)?);
            {
                let handle = app.handle().clone();
                tauri::async_runtime::spawn(async move {
                    handle.state::<AgentConnection>().start().await;
                });
            }

            // Deep links and CLI requests only enter the bounded preview queue.
            // Filesystem confirmation and activation are separate commands.
            {
                use tauri_plugin_deep_link::DeepLinkExt;
                if let Some(urls) = app.deep_link().get_current()? {
                    for url in urls {
                        if let Err(error) =
                            external_entry::queue_deep_link(app.handle(), url.as_str())
                        {
                            eprintln!("[external-entry] {error}");
                        }
                    }
                }
                let handle = app.handle().clone();
                app.deep_link().on_open_url(move |event| {
                    for url in event.urls() {
                        if let Err(error) = external_entry::queue_deep_link(&handle, url.as_str()) {
                            eprintln!("[external-entry] {error}");
                        }
                    }
                });
                let cli_args = std::env::args_os().skip(1).collect();
                if let Err(error) = external_entry::queue_cli(app.handle(), cli_args) {
                    eprintln!("[external-entry] {error}");
                }
            }

            // A broken script must still leave a window the user can close.
            {
                let handle = app.handle().clone();
                std::thread::spawn(move || {
                    std::thread::sleep(std::time::Duration::from_secs(10));
                    if let Some(window) = handle.get_webview_window("main") {
                        if !window.is_visible().unwrap_or(true) {
                            let _ = window.show();
                        }
                    }
                });
            }

            // Linux/WebKitGTK: trackpad pinch is applied as a *native* webview
            // zoom that never reaches JS as a preventable event — unlike WebView2
            // (ctrl+wheel) and WKWebView (gesture events), which src/native.ts
            // already blocks. WebKitGTK drives it from a GtkGestureZoom it stashes
            // on the web view under the private qdata key "wk-view-zoom-gesture";
            // destroying that gesture's signal handlers disables pinch-zoom at the
            // source. (Desktop app — nothing relies on that touch gesture.) We also
            // pin the zoom level to 1.0 as a belt-and-suspenders for any other path.
            // Page-zoom of the whole app isn't a native desktop behavior; reader
            // text-size and graph zoom are the real affordances (docs/ux/settings.md).
            // No-op on Windows/macOS. Ref: tauri-apps/wry#544, tauri#3843.
            #[cfg(target_os = "linux")]
            if let Some(win) = app.get_webview_window("main") {
                let _ = win.with_webview(|webview| {
                    use gtk::glib::gobject_ffi;
                    use gtk::glib::prelude::ObjectExt;
                    use webkit2gtk::WebViewExt;
                    let wv = webview.inner();
                    // SAFETY: reading WebKitGTK's own qdata pointer for the zoom
                    // gesture and destroying its handlers on the GTK main thread.
                    unsafe {
                        if let Some(gesture) = wv.data::<gtk::GestureZoom>("wk-view-zoom-gesture") {
                            gobject_ffi::g_signal_handlers_destroy(gesture.as_ptr().cast());
                        }
                    }
                    wv.set_zoom_level(1.0);
                    wv.connect_zoom_level_notify(|wv| {
                        if (wv.zoom_level() - 1.0).abs() > f64::EPSILON {
                            wv.set_zoom_level(1.0);
                        }
                    });
                });
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            let Some(views) = window.try_state::<agent_connection::Views>() else {
                return;
            };
            match event {
                WindowEvent::Focused(true) => views.focused(window.label()),
                WindowEvent::Destroyed => views.closed(window.label()),
                _ => {}
            }
        })
        .invoke_handler(tauri::generate_handler![
            pick_bundle_folder,
            pick_git_repository_folder,
            create_bundle,
            revoke_bundle_grant,
            scan_bundles,
            read_bundle,
            okf_ignore_report,
            okf_compatibility_report,
            okf_profile_report,
            okf_interop_report,
            okf_projection_plan,
            export_okf_projection,
            export_semantic_web,
            import_semantic_web,
            export_okf_sidecar,
            git_repository_snapshot,
            git_repository_history,
            git_repository_diff,
            git_stage_paths,
            git_unstage_paths,
            git_stage_all,
            git_unstage_all,
            git_commit,
            git_undo_commit,
            git_remote_operation,
            git_start_watch,
            git_stop_watch,
            pending_external_entries,
            accept_external_entry,
            dismiss_external_entry,
            export_compatibility_diagnostic,
            fetch_remote_bundle,
            read_asset,
            read_asset_data_url,
            read_declared_computation,
            attest_computation_run,
            start_watch,
            stop_watch,
            agent_connection,
            set_agent_connection,
            renew_agent_token,
            report_view,
            updater::check_for_update,
            updater::install_update,
            frontend_log
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(test)]
mod tests {
    use super::{
        bounded_frontend_diagnostic, FRONTEND_LOG_TRUNCATION_MARKER, MAX_FRONTEND_LOG_CHARS,
    };

    #[test]
    fn frontend_diagnostics_are_single_line_control_free_and_bounded() {
        assert_eq!(
            bounded_frontend_diagnostic(" first\u{1b}[31m\r\nsecond\tline\u{2028}three\0 "),
            "first[31m second line three"
        );
        assert_eq!(bounded_frontend_diagnostic("\r\n\t"), "(empty diagnostic)");

        let oversized = "é".repeat(MAX_FRONTEND_LOG_CHARS + 1);
        let bounded = bounded_frontend_diagnostic(&oversized);
        assert!(bounded.ends_with(FRONTEND_LOG_TRUNCATION_MARKER));
        assert_eq!(bounded.chars().count(), MAX_FRONTEND_LOG_CHARS);
        assert_eq!(
            bounded.matches('é').count(),
            MAX_FRONTEND_LOG_CHARS - FRONTEND_LOG_TRUNCATION_MARKER.chars().count()
        );
    }
}
