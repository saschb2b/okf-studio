//! A small bundle on disk, and a Studio that shows it.

use super::view::{ShowRequest, Studio, Surface, View, WindowView};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

const FILES: &[(&str, &str)] = &[
    (
        "index.md",
        "---\nokf_version: \"0.3\"\ntitle: Shop\ndescription: What the shop measures.\n---\n\n# Shop\n\n- [Metrics](metrics/) - What we report.\n",
    ),
    (
        "metrics/index.md",
        "# Metrics\n\n- [Revenue](revenue.md) - Money that came in.\n",
    ),
    (
        "metrics/revenue.md",
        "---\ntype: Metric\ntitle: Revenue\ngenerated: { by: human:ada, at: 2026-01-10T00:00:00Z }\nverified: { by: human:ben, at: 2026-01-11T00:00:00Z }\n---\n\nThe sum over [orders](/tables/orders.md).\n",
    ),
    (
        "reports/monthly.md",
        "---\ntype: Report\ntitle: Monthly report\n---\n\nShows [revenue](../metrics/revenue.md) and [costs](../metrics/costs.md).\n",
    ),
    (
        "reports/weekly.md",
        "---\ntype: Report\ntitle: Weekly report\nstatus: deprecated\nsuperseded_by: monthly.md\nstale_after: 2026-01-01T00:00:00Z\n---\n\nReplaced.\n",
    ),
    ("reports/notes.md", "# No frontmatter\n"),
    (
        "tables/orders.md",
        "---\ntype: Table\ntitle: Orders\n---\n\nOne row for each order.\n",
    ),
];

/// A directory that disappears with the test.
pub struct Directory(PathBuf);

impl Directory {
    pub fn new() -> Self {
        let name = format!("okf-studio-agents-{}", uuid::Uuid::new_v4());
        let path = std::env::temp_dir().join(name);
        fs::create_dir_all(&path).expect("create the directory");
        Self(dunce::canonicalize(path).expect("find the directory"))
    }

    pub fn with_bundle() -> Self {
        let directory = Self::new();
        for (file, text) in FILES {
            directory.write(file, text);
        }
        directory
    }

    pub fn write(&self, file: &str, text: &str) {
        let path = self.0.join(file);
        fs::create_dir_all(path.parent().expect("a parent")).expect("create the folder");
        fs::write(path, text).expect("write the file");
    }

    pub fn path(&self) -> &Path {
        &self.0
    }

    pub fn root(&self) -> String {
        self.0.to_str().expect("a UTF-8 path").to_owned()
    }
}

impl Drop for Directory {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

/// Stands in for the running app.
#[derive(Default)]
pub struct Desk {
    pub window: Mutex<Option<WindowView>>,
    pub granted: Option<String>,
    pub shown: Mutex<Vec<(String, ShowRequest)>>,
}

impl Desk {
    pub fn showing(root: &str, selection: Option<&str>) -> Self {
        Self {
            window: Mutex::new(Some(WindowView {
                window: "main".into(),
                view: View {
                    bundle_root: Some(root.into()),
                    selection: selection.map(Into::into),
                    surface: Surface::Page,
                },
            })),
            granted: Some(root.into()),
            shown: Mutex::default(),
        }
    }
}

impl Studio for Desk {
    fn current(&self) -> Option<WindowView> {
        self.window.lock().unwrap().clone()
    }

    fn authorize(&self, bundle_root: &str) -> Result<PathBuf, String> {
        match &self.granted {
            Some(granted) if granted == bundle_root => Ok(granted.into()),
            _ => Err("Bundle access is not granted.".into()),
        }
    }

    fn show(&self, window: &str, request: ShowRequest) -> Result<(), String> {
        self.shown.lock().unwrap().push((window.into(), request));
        Ok(())
    }
}
