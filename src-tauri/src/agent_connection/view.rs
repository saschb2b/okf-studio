//! What each Studio window shows, and how an agent changes it.
//!
//! A webview reports its view whenever it changes. The report stays in memory and
//! only names things: a tool looks them up in the bundle that it reads itself.

use crate::bundle_grant::BundleGrantState;
use rmcp::schemars::{self, JsonSchema};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};
use tauri::{AppHandle, Emitter, EventTarget, Manager};

/// The event that asks a window to show something.
const SHOW_EVENT: &str = "agent-show";

/// The part of Studio that is in front of the user.
#[derive(Clone, Copy, Debug, Deserialize, Eq, JsonSchema, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
#[schemars(inline)]
pub enum Surface {
    Page,
    Graph,
    Overview,
    Validation,
    Lineage,
    Log,
    Diff,
}

/// What a webview reports about itself.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct View {
    pub bundle_root: Option<String>,
    /// The ID of the open concept, or `<folder>/index` for the home of a folder.
    pub selection: Option<String>,
    pub surface: Surface,
}

/// What an agent can ask Studio to show.
#[derive(Clone, Copy, Debug, Default, Deserialize, Eq, JsonSchema, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
#[schemars(inline)]
pub enum ShowView {
    #[default]
    Page,
    Graph,
    Validation,
}

/// A request to a window. The window ignores it when it has moved on to another
/// bundle.
#[derive(Clone, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ShowRequest {
    pub bundle_root: String,
    pub selection: Option<String>,
    pub view: ShowView,
}

/// A window and what it shows.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct WindowView {
    pub window: String,
    pub view: View,
}

/// What the tools need from the running app.
pub trait Studio: Send + Sync + 'static {
    /// The window that the user used last, if one is open.
    fn current(&self) -> Option<WindowView>;
    /// Check that Studio may read a bundle, and return its canonical root.
    fn authorize(&self, bundle_root: &str) -> Result<PathBuf, String>;
    fn show(&self, window: &str, request: ShowRequest) -> Result<(), String>;
}

impl Studio for AppHandle {
    fn current(&self) -> Option<WindowView> {
        self.state::<Views>().current()
    }

    fn authorize(&self, bundle_root: &str) -> Result<PathBuf, String> {
        self.state::<BundleGrantState>()
            .authorize_bundle(Path::new(bundle_root))
    }

    fn show(&self, window: &str, request: ShowRequest) -> Result<(), String> {
        self.emit_to(EventTarget::webview_window(window), SHOW_EVENT, request)
            .map_err(|error| format!("Studio could not show this: {error}"))
    }
}

/// The views of the open windows.
#[derive(Default)]
pub struct Views(Mutex<Windows>);

#[derive(Default)]
struct Windows {
    /// By window label. `main` sorts before the pop-out windows, `pop-…`.
    views: BTreeMap<String, View>,
    last_used: Option<String>,
}

impl Views {
    pub fn report(&self, window: &str, view: View) {
        self.lock().views.insert(window.to_owned(), view);
    }

    pub fn focused(&self, window: &str) {
        self.lock().last_used = Some(window.to_owned());
    }

    pub fn closed(&self, window: &str) {
        self.lock().views.remove(window);
    }

    fn current(&self) -> Option<WindowView> {
        let windows = self.lock();
        let last_used = windows
            .last_used
            .as_ref()
            .and_then(|window| windows.views.get_key_value(window));
        let (window, view) = last_used.or_else(|| windows.views.first_key_value())?;
        Some(WindowView {
            window: window.clone(),
            view: view.clone(),
        })
    }

    fn lock(&self) -> MutexGuard<'_, Windows> {
        self.0.lock().unwrap_or_else(|error| error.into_inner())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn page(id: &str) -> View {
        View {
            bundle_root: Some("/bundle".into()),
            selection: Some(id.into()),
            surface: Surface::Page,
        }
    }

    fn current(views: &Views) -> Option<String> {
        views.current().map(|current| current.window)
    }

    #[test]
    fn follows_the_window_that_the_user_used_last() {
        let views = Views::default();
        assert_eq!(current(&views), None);

        views.report("pop-1", page("notes"));
        views.report("main", page("orders"));
        assert_eq!(current(&views).as_deref(), Some("main"));

        views.focused("pop-1");
        assert_eq!(current(&views).as_deref(), Some("pop-1"));
        views.report("pop-1", page("refunds"));
        let shown = views.current().and_then(|current| current.view.selection);
        assert_eq!(shown.as_deref(), Some("refunds"));

        views.closed("pop-1");
        assert_eq!(current(&views).as_deref(), Some("main"));
    }

    #[test]
    fn a_window_counts_only_after_its_first_report() {
        let views = Views::default();
        views.report("main", page("orders"));
        views.focused("pop-1");
        assert_eq!(current(&views).as_deref(), Some("main"));
    }
}
