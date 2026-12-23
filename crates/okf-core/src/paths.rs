//! The files of a bundle, and what a link or a path field leads to (OKF sections
//! 3.2 and 6).
//!
//! A reference is resolved from its text and from the list of files. Nothing here
//! opens the target, so a reference that leads out of the bundle is never read.

use crate::ignore::{self, IgnoreMatcher};
use regex::Regex;
use std::collections::{BTreeSet, HashSet};
use std::path::Path;
use std::sync::LazyLock;
use walkdir::WalkDir;

/// Filenames with a meaning of their own at every level. They are never concepts.
const RESERVED: [&str; 2] = ["index.md", "log.md"];

/// A URI scheme, or the start of a URL without one.
static URL: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^(?:[a-zA-Z][a-zA-Z0-9+.-]*:|//)").expect("valid URL pattern"));

/// A URL that names a host.
static HOST_URL: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"^(?:[a-zA-Z][a-zA-Z0-9+.-]*:)?//").expect("valid host URL pattern")
});

/// Every file and directory that belongs to a bundle, as paths relative to its
/// root.
///
/// Hidden entries, Studio's skipped directories and the paths that `.okfignore`
/// excludes do not belong to it. Symbolic links are not followed.
#[derive(Debug, Clone, Default)]
pub struct BundleFiles {
    files: BTreeSet<String>,
    directories: BTreeSet<String>,
}

impl BundleFiles {
    pub fn list(root: &Path) -> Self {
        let rules = IgnoreMatcher::load(root);
        let mut listed = Self::default();
        listed.directories.insert(String::new());
        for entry in WalkDir::new(root)
            .min_depth(1)
            .into_iter()
            .filter_entry(|entry| !ignore::is_skipped(&entry.file_name().to_string_lossy()))
            .filter_map(Result::ok)
        {
            let kind = entry.file_type();
            if rules.is_ignored(entry.path(), kind.is_dir()) {
                continue;
            }
            let path = relative(root, entry.path());
            if kind.is_dir() {
                listed.directories.insert(path);
            } else if kind.is_file() {
                listed.add_file(path);
            }
        }
        listed
    }

    /// A rule can bring back a file whose directory is excluded, so each file
    /// also adds the directories above it.
    fn add_file(&mut self, path: String) {
        let mut directory = parent(&path);
        while self.directories.insert(directory.to_string()) {
            directory = parent(directory);
        }
        self.files.insert(path);
    }

    /// Markdown files that are a concept when their frontmatter has a type.
    pub fn pages(&self) -> impl Iterator<Item = &str> {
        self.files
            .iter()
            .map(String::as_str)
            .filter(|path| is_page(path))
    }

    /// Every file with this name, at any level.
    pub fn named<'a>(&'a self, name: &'a str) -> impl Iterator<Item = &'a str> {
        self.files
            .iter()
            .map(String::as_str)
            .filter(move |path| file_name(path) == name)
    }

    /// Every directory, starting with `""` for the root.
    pub fn directories(&self) -> impl Iterator<Item = &str> {
        self.directories.iter().map(String::as_str)
    }

    pub fn has_file(&self, path: &str) -> bool {
        self.files.contains(path)
    }
}

/// Where a reference points, from its text alone.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Reference {
    /// An absolute URL. Its text is what the author wrote.
    Url,
    /// A path that leaves the bundle root.
    Outside,
    /// A fragment or a query without a path, which stays on the page.
    SamePage,
    /// A path relative to the bundle root. The root itself is `""`.
    Path(String),
}

/// Resolve a link target or a path field in the file `from`.
///
/// `from` is a path relative to the root. Only its directory matters, so a
/// concept ID works as well.
pub fn resolve(value: &str, from: &str) -> Reference {
    if is_url(value) {
        return Reference::Url;
    }
    let path = percent_decode(value.split(['#', '?']).next().unwrap_or_default());
    // `https%3A//` still starts a URL. Without a host, the encoded colon is part
    // of a file name.
    if HOST_URL.is_match(&path) {
        return Reference::Url;
    }
    if path.is_empty() {
        return Reference::SamePage;
    }
    let base = if path.starts_with('/') {
        ""
    } else {
        parent(from)
    };
    let mut segments = Vec::new();
    for segment in base.split('/').chain(path.split('/')) {
        match segment {
            "" | "." => {}
            ".." => {
                if segments.pop().is_none() {
                    return Reference::Outside;
                }
            }
            name => segments.push(name),
        }
    }
    Reference::Path(segments.join("/"))
}

pub fn is_url(value: &str) -> bool {
    URL.is_match(value)
}

/// What a reference leads to in one bundle.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Target {
    Url,
    Outside,
    SamePage,
    /// A concept, by its ID.
    Concept(String),
    /// A file that is not a concept: an asset, an index, a log or a plain page.
    File(String),
    Directory(String),
    Missing,
}

/// The files of one bundle, with the pages that are concepts.
#[derive(Debug, Clone, Default)]
pub struct BundlePaths {
    pub files: BundleFiles,
    concepts: HashSet<String>,
    from_root: bool,
}

impl BundlePaths {
    /// `okf_version` is what the bundle declares. Before 0.3 a path field was
    /// often written from the bundle root, so those bundles keep that reading.
    pub fn new(
        files: BundleFiles,
        concepts: impl IntoIterator<Item = String>,
        okf_version: Option<&str>,
    ) -> Self {
        Self {
            files,
            concepts: concepts.into_iter().collect(),
            from_root: is_before_v03(okf_version),
        }
    }

    pub fn link(&self, href: &str, from: &str) -> Target {
        self.target(resolve(href, from))
    }

    /// Resolve a path field. The second value says that the target was found only
    /// from the bundle root, which OKF 0.3 no longer allows.
    pub fn field(&self, value: &str, from: &str) -> (Target, bool) {
        let target = self.link(value, from);
        if target != Target::Missing || !self.from_root || value.starts_with('/') {
            return (target, false);
        }
        let target = self.link(value, "");
        let found = target != Target::Missing;
        (target, found)
    }

    fn target(&self, reference: Reference) -> Target {
        let path = match reference {
            Reference::Url => return Target::Url,
            Reference::Outside => return Target::Outside,
            Reference::SamePage => return Target::SamePage,
            Reference::Path(path) => path,
        };
        if let Some(id) = path.strip_suffix(".md") {
            if self.concepts.contains(id) {
                return Target::Concept(id.to_string());
            }
        }
        if self.files.files.contains(&path) {
            Target::File(path)
        } else if self.files.directories.contains(&path) {
            Target::Directory(path)
        } else {
            Target::Missing
        }
    }
}

/// A bundle without a readable version counts as an old one.
fn is_before_v03(version: Option<&str>) -> bool {
    let parsed = version.and_then(|version| {
        let (major, minor) = version.trim().split_once('.')?;
        Some((major.parse::<u32>().ok()?, minor.parse::<u32>().ok()?))
    });
    parsed.is_none_or(|version| version < (0, 3))
}

/// A path relative to the bundle root, with forward slashes on every system.
pub fn relative(root: &Path, path: &Path) -> String {
    path.strip_prefix(root)
        .unwrap_or(path)
        .to_string_lossy()
        .replace('\\', "/")
}

/// The directory of a path, `""` at the root.
pub fn parent(path: &str) -> &str {
    path.rsplit_once('/').map_or("", |(directory, _)| directory)
}

pub fn file_name(path: &str) -> &str {
    path.rsplit_once('/').map_or(path, |(_, name)| name)
}

/// Whether a file is a concept when its frontmatter has a type.
pub(crate) fn is_page(path: &str) -> bool {
    path.ends_with(".md") && !RESERVED.contains(&file_name(path))
}

/// Decode `%HH` sequences. A malformed sequence stays as it is written.
fn percent_decode(value: &str) -> String {
    let bytes = value.as_bytes();
    let hex = |at: usize| {
        bytes
            .get(at)
            .and_then(|byte| char::from(*byte).to_digit(16))
            .and_then(|digit| u8::try_from(digit).ok())
    };
    let mut decoded = Vec::with_capacity(bytes.len());
    let mut at = 0;
    while at < bytes.len() {
        match (bytes[at], hex(at + 1), hex(at + 2)) {
            (b'%', Some(high), Some(low)) => {
                decoded.push(high << 4 | low);
                at += 3;
            }
            (byte, ..) => {
                decoded.push(byte);
                at += 1;
            }
        }
    }
    String::from_utf8_lossy(&decoded).into_owned()
}

#[cfg(test)]
pub(crate) fn bundle_paths(files: &[&str], okf_version: Option<&str>) -> BundlePaths {
    let mut listed = BundleFiles::default();
    listed.directories.insert(String::new());
    for file in files {
        listed.add_file((*file).to_string());
    }
    let concepts: Vec<_> = listed
        .pages()
        .map(|page| page.trim_end_matches(".md").to_string())
        .collect();
    BundlePaths::new(listed, concepts, okf_version)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde::Deserialize;
    use std::fs;

    /// The frontend resolves the links of a rendered text by the same rules, and
    /// its tests read the same cases.
    const REFERENCES: &str = include_str!("../../../src/test/fixtures/path-references.json");

    #[derive(Deserialize)]
    struct Corpus {
        cases: Vec<Case>,
    }

    #[derive(Deserialize)]
    struct Case {
        value: String,
        from: String,
        kind: String,
        #[serde(default)]
        path: String,
    }

    #[test]
    fn tells_paths_addresses_and_ways_out_apart() {
        let corpus: Corpus = serde_json::from_str(REFERENCES).expect("valid cases");
        for Case {
            value,
            from,
            kind,
            path,
        } in corpus.cases
        {
            let expected = match kind.as_str() {
                "path" => Reference::Path(path),
                "url" => Reference::Url,
                "outside" => Reference::Outside,
                "same-page" => Reference::SamePage,
                other => panic!("{value} has the unknown kind {other}"),
            };
            for from in [from.clone(), format!("{from}.md")] {
                assert_eq!(resolve(&value, &from), expected, "{value} in {from}");
            }
        }
    }

    #[test]
    fn names_what_a_link_leads_to() {
        let bundle = bundle_paths(
            &[
                "tables/orders.md",
                "tables/index.md",
                "sql/revenue.sql",
                "log.md",
            ],
            Some("0.3"),
        );
        let link = |href| bundle.link(href, "tables/orders");
        assert_eq!(link("orders.md"), Target::Concept("tables/orders".into()));
        assert_eq!(link("index.md"), Target::File("tables/index.md".into()));
        assert_eq!(link("../log.md"), Target::File("log.md".into()));
        assert_eq!(
            link("/sql/revenue.sql"),
            Target::File("sql/revenue.sql".into())
        );
        assert_eq!(link("/sql/"), Target::Directory("sql".into()));
        assert_eq!(link("/"), Target::Directory(String::new()));
        assert_eq!(link("../../elsewhere.md"), Target::Outside);
        assert_eq!(link("gone.md"), Target::Missing);
        // Paths are case-sensitive, and the extension is part of the path.
        assert_eq!(link("Orders.md"), Target::Missing);
        assert_eq!(link("orders"), Target::Missing);
    }

    #[test]
    fn reads_a_bare_path_field_from_the_root_only_in_an_older_bundle() {
        let files = ["metrics/revenue.md", "sql/revenue.sql"];
        let sql = Target::File("sql/revenue.sql".into());
        for old in [None, Some("0.1"), Some("0.2"), Some("latest")] {
            let bundle = bundle_paths(&files, old);
            let field = |value| bundle.field(value, "metrics/revenue");
            assert_eq!(field("sql/revenue.sql"), (sql.clone(), true), "{old:?}");
            assert_eq!(field("../sql/revenue.sql"), (sql.clone(), false));
            assert_eq!(field("/sql/revenue.sql"), (sql.clone(), false));
            assert_eq!(field("sql/gone.sql"), (Target::Missing, false));
        }
        for current in ["0.3", "0.10", "1.0"] {
            let bundle = bundle_paths(&files, Some(current));
            assert_eq!(
                bundle.field("sql/revenue.sql", "metrics/revenue"),
                (Target::Missing, false),
                "{current}"
            );
        }
    }

    #[test]
    fn lists_what_belongs_to_the_bundle() {
        let root = std::env::temp_dir().join(format!("okf-paths-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        for file in [
            "index.md",
            "a.md",
            "Notes.MD",
            "sql/a.sql",
            "drafts/x.md",
            "drafts/keep.md",
            ".okf/b.md",
            ".hidden.md",
            "node_modules/readme.md",
        ] {
            let path = root.join(file);
            fs::create_dir_all(path.parent().expect("parent")).expect("directory");
            fs::write(path, "").expect("file");
        }
        fs::write(root.join(".okfignore"), "drafts/**\n!drafts/keep.md\n").expect("rules");

        let files = BundleFiles::list(&root);
        assert_eq!(
            files.pages().collect::<Vec<_>>(),
            ["a.md", "drafts/keep.md"]
        );
        assert_eq!(files.named("index.md").collect::<Vec<_>>(), ["index.md"]);
        assert_eq!(
            files.directories().collect::<Vec<_>>(),
            ["", "drafts", "sql"]
        );
        assert!(files.has_file("Notes.MD") && files.has_file("sql/a.sql"));
        assert!(!files.has_file("drafts/x.md") && !files.has_file(".okf/b.md"));
        fs::remove_dir_all(&root).expect("cleanup");
    }
}
