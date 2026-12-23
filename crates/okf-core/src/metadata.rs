//! What a bundle says about itself in the frontmatter of its root `index.md`
//! (OKF section 8.1).

use crate::frontmatter::{self, ParsedFrontmatter};
use crate::index_tree;
use serde_json::Value;
use std::collections::BTreeMap;
use std::path::Path;

/// Root keys with a field of their own. Every other key is a producer's.
const KNOWN_KEYS: [&str; 5] = [
    "okf_version",
    "odsf_version",
    "title",
    "description",
    "license",
];

#[derive(Debug, Clone, Default)]
pub struct BundleMetadata {
    pub name: String,
    /// The authored `title`. Without one, `name` comes from the first heading or
    /// the directory.
    pub title: Option<String>,
    pub description: Option<String>,
    pub license: Option<String>,
    pub okf_version: Option<String>,
    /// The ODSF profile version of a design-system bundle.
    pub odsf_version: Option<String>,
    pub extra: BTreeMap<String, Value>,
}

impl BundleMetadata {
    pub fn read(root: &Path) -> Self {
        let text = read_index(root).unwrap_or_default();
        let (block, body) = frontmatter::split(&text);
        let fm = block.map(frontmatter::parse).unwrap_or_default();
        let owned = |key| fm.scalar(key).map(str::to_owned);
        let title = owned("title");
        Self {
            name: title
                .clone()
                .or_else(|| index_tree::first_heading(body))
                .unwrap_or_else(|| directory_name(root)),
            title,
            description: owned("description"),
            license: owned("license"),
            okf_version: owned("okf_version"),
            odsf_version: owned("odsf_version"),
            extra: producer_keys(&fm),
        }
    }
}

/// The root `index.md`. A symbolic link could lead out of the bundle, so it is
/// not followed.
pub fn read_index(root: &Path) -> Option<String> {
    let path = root.join("index.md");
    let is_file = path.symlink_metadata().ok()?.is_file();
    is_file.then(|| std::fs::read_to_string(path).ok())?
}

/// The version that a directory declares, if it is the root of a bundle.
pub fn declared_version(directory: &Path) -> Option<String> {
    let text = read_index(directory)?;
    let block = frontmatter::split(&text).0?;
    frontmatter::parse(block)
        .scalar("okf_version")
        .map(str::to_owned)
}

fn producer_keys(fm: &ParsedFrontmatter) -> BTreeMap<String, Value> {
    let mut values = fm.all_values();
    values.retain(|key, _| !KNOWN_KEYS.contains(&key.as_str()));
    values
}

fn directory_name(root: &Path) -> String {
    root.file_name()
        .map(|name| name.to_string_lossy().into_owned())
        .unwrap_or_default()
}
