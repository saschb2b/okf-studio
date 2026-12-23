//! Bundle detection — walk a folder and decide which directories are bundle roots.
//!
//! Implements `docs/architecture/bundle-detection.md`:
//!   - A directory whose `index.md` frontmatter declares `okf_version` is a
//!     CONFIDENT root.
//!   - Otherwise a directory that (recursively) contains ≥1 concept with a
//!     non-empty `type` is a CANDIDATE root. A typed concept belongs to the
//!     nearest enclosing directory that has its own `index.md` (the top of a
//!     contiguous `index.md` chain) — so a plain *container* folder that merely
//!     holds several `index.md`-bearing bundle directories yields one candidate
//!     PER bundle, not a single merged root. Loose concepts with no `index.md`
//!     anywhere fall back to the scanned folder as one candidate.
//!   - A `.okf` directory is a bundle of its own. Hidden paths are not part of
//!     the bundle around them, so no outer root contains it.
//!   - Overlaps resolve outermost-wins: a confident root absorbs nested
//!     candidates/indexes; the outermost qualifying root is kept and the list
//!     is de-duplicated.
//!
//! The walk is depth-bounded, skips ignored/hidden directories, and is
//! cycle-safe on symlinks (it does not follow them).

use crate::frontmatter;
use crate::ignore::{self, IgnoreMatcher, BUNDLE_DIRECTORY};
use crate::metadata::{self, BundleMetadata};
use crate::model::{BundleRoot, Confidence};
use crate::paths::{self, BundleFiles};
use std::collections::BTreeSet;
use std::ffi::OsStr;
use std::path::{Path, PathBuf};
use walkdir::WalkDir;

/// Scan `folder` for OKF bundle roots, descending at most `max_depth` levels
/// (clamped to a sane range).
pub fn scan(folder: &Path, max_depth: usize) -> Vec<BundleRoot> {
    discover(folder, max_depth)
        .into_iter()
        .map(|(path, conf)| build_root(folder, &path, conf))
        .collect()
}

/// A single result opens immediately. Its counts and types come from the
/// reader, while a choice between roots needs summaries before selection.
pub fn scan_for_opening(folder: &Path, max_depth: usize) -> Vec<BundleRoot> {
    let roots = discover(folder, max_depth);
    if let [(path, confidence)] = roots.as_slice() {
        return vec![descriptor(folder, path, *confidence)];
    }
    roots
        .into_iter()
        .map(|(path, conf)| build_root(folder, &path, conf))
        .collect()
}

fn discover(folder: &Path, max_depth: usize) -> Vec<(PathBuf, Confidence)> {
    let rules = IgnoreMatcher::load(folder);
    let mut confident_dirs: Vec<PathBuf> = Vec::new();
    let mut typed_concept_dirs = BTreeSet::new();

    let mut walk = WalkDir::new(folder)
        .max_depth(max_depth.clamp(1, 64))
        .follow_links(false)
        .into_iter();
    while let Some(entry) = walk.next() {
        let Ok(entry) = entry else { continue };
        let path = entry.path();
        let is_dir = entry.file_type().is_dir();
        let name = entry.file_name().to_string_lossy();
        if entry.depth() > 0 && name != BUNDLE_DIRECTORY && ignore::is_skipped(&name) {
            if is_dir {
                walk.skip_current_dir();
            }
            continue;
        }
        if entry.depth() > 0 && rules.is_ignored(path, is_dir) {
            continue;
        }
        if is_dir {
            if metadata::declared_version(path).is_some() {
                // Outermost roots absorb all descendants. Reading them here
                // would parse the same files again before opening the bundle.
                confident_dirs.push(path.to_path_buf());
                walk.skip_current_dir();
            }
        } else if entry.file_type().is_file() {
            let Some(parent) = path.parent() else {
                continue;
            };
            if paths::is_page(&name)
                && !typed_concept_dirs.contains(parent)
                && concept_type(path).is_some()
            {
                typed_concept_dirs.insert(parent.to_path_buf());
            }
        }
    }

    let mut kept: Vec<_> = confident_dirs
        .iter()
        .cloned()
        .map(|path| (path, Confidence::Confident))
        .collect();

    // A candidate that wraps a confident root is just a container folder, and
    // the confident inner root is the real bundle. The walk never enters a
    // confident root, so no candidate comes from inside one.
    for dir in candidate_roots(folder, &typed_concept_dirs) {
        if !confident_dirs.iter().any(|root| root.starts_with(&dir)) {
            kept.push((dir, Confidence::Candidate));
        }
    }

    // Final outermost-wins de-dup across whatever survived (e.g. nested
    // candidate trees), preferring the outermost path.
    kept.sort_by_key(|p| p.0.components().count());
    let mut roots: Vec<(PathBuf, Confidence)> = Vec::new();
    for (path, conf) in kept {
        if !roots.iter().any(|(outer, _)| contains(outer, &path)) {
            roots.push((path, conf));
        }
    }

    roots
}

/// Whether the bundle at `outer` reads the files of `inner`.
fn contains(outer: &Path, inner: &Path) -> bool {
    inner
        .strip_prefix(outer)
        .is_ok_and(|between| !between.iter().any(is_bundle_directory))
}

fn is_bundle_directory(name: &OsStr) -> bool {
    name == BUNDLE_DIRECTORY
}

/// The candidate bundle roots implied by the typed-concept directories: each
/// concept maps to its enclosing bundle root (see `bundle_root_for`), and the
/// distinct roots are returned. This splits a container of several
/// `index.md`-bearing bundles into one candidate each, instead of merging them.
fn candidate_roots(folder: &Path, typed_concept_dirs: &BTreeSet<PathBuf>) -> Vec<PathBuf> {
    let mut roots: Vec<PathBuf> = typed_concept_dirs
        .iter()
        .map(|dir| bundle_root_for(dir, folder))
        .collect();
    roots.sort();
    roots.dedup();
    roots
}

/// The bundle root that owns a typed concept living in `concept_dir`: the
/// nearest ancestor (inclusive, within `folder`) that has its own `index.md`
/// and whose parent does NOT — i.e. the top of a contiguous `index.md` chain, a
/// bundle boundary. When no ancestor carries an `index.md`, the concept is a
/// loose file and its root is the scanned `folder` itself. A `.okf` directory is
/// always a boundary.
fn bundle_root_for(concept_dir: &Path, folder: &Path) -> PathBuf {
    let mut cur = concept_dir;
    loop {
        if cur.file_name().is_some_and(is_bundle_directory) {
            return cur.to_path_buf();
        }
        if has_index_md(cur) {
            // A boundary is a directory whose parent (within the scanned folder)
            // has no index.md — nothing above it in the same chain to absorb it.
            let parent_has_index = cur != folder
                && cur
                    .parent()
                    .filter(|p| p.starts_with(folder))
                    .is_some_and(has_index_md);
            if !parent_has_index {
                return cur.to_path_buf();
            }
        }
        if cur == folder {
            break;
        }
        match cur.parent() {
            Some(p) if p.starts_with(folder) => cur = p,
            _ => break,
        }
    }
    folder.to_path_buf()
}

/// True if `dir` has its own `index.md` file (a bundle-root marker).
fn has_index_md(dir: &Path) -> bool {
    dir.join("index.md").is_file()
}

/// The type of a concept file, or `None` when the file is not a concept.
fn concept_type(path: &Path) -> Option<String> {
    let text = std::fs::read_to_string(path).ok()?;
    let block = frontmatter::split(&text).0?;
    frontmatter::parse(block).scalar("type").map(str::to_owned)
}

/// Assemble a [`BundleRoot`] descriptor for a detected root directory.
fn build_root(folder: &Path, root: &Path, confidence: Confidence) -> BundleRoot {
    let mut summary = descriptor(folder, root, confidence);
    let mut types = BTreeSet::new();
    for page in BundleFiles::list(root).pages() {
        if let Some(kind) = concept_type(&root.join(page)) {
            summary.concept_count += 1;
            types.insert(kind);
        }
    }
    summary.types = types.into_iter().collect();
    summary
}

fn descriptor(folder: &Path, root: &Path, confidence: Confidence) -> BundleRoot {
    let metadata = BundleMetadata::read(root);
    BundleRoot {
        root: root.display().to_string(),
        name: metadata.name,
        rel_path: rel_path(folder, root),
        okf_version: metadata.okf_version,
        confidence,
        concept_count: 0,
        types: Vec::new(),
    }
}

/// Path of `root` relative to the scanned `folder` ("." when they are equal).
fn rel_path(folder: &Path, root: &Path) -> String {
    let path = paths::relative(folder, root);
    if path.is_empty() {
        ".".to_string()
    } else {
        path
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    /// Scan a folder with these files. A page without text of its own is a concept.
    fn scan_files(name: &str, files: &[(&str, &str)]) -> Vec<(String, u32)> {
        let folder = std::env::temp_dir().join(format!("okf-detect-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&folder);
        for (path, text) in files {
            let path = folder.join(path);
            fs::create_dir_all(path.parent().expect("parent")).expect("directory");
            let text = if text.is_empty() {
                "---\ntype: Note\n---\n"
            } else {
                text
            };
            fs::write(path, text).expect("file");
        }
        let mut roots: Vec<_> = scan(&folder, 8)
            .into_iter()
            .map(|root| (root.rel_path, root.concept_count))
            .collect();
        roots.sort();
        fs::remove_dir_all(&folder).expect("cleanup");
        roots
    }

    #[test]
    fn a_hidden_bundle_is_separate_from_the_project_around_it() {
        for (name, files) in [
            (
                "loose",
                &[("a.md", ""), (".okf/b.md", ""), (".okf/sub/c.md", "")][..],
            ),
            (
                "indexed",
                &[
                    ("index.md", "# Site\n"),
                    ("a.md", ""),
                    (".okf/index.md", "# Hidden\n"),
                    (".okf/b.md", ""),
                    (".okf/sub/c.md", ""),
                ],
            ),
        ] {
            assert_eq!(
                scan_files(name, files),
                [(".".to_string(), 1), (".okf".to_string(), 2)],
                "{name}"
            );
        }
    }

    #[test]
    fn counts_only_the_pages_that_are_concepts() {
        assert_eq!(
            scan_files(
                "count",
                &[
                    ("index.md", "---\nokf_version: \"0.3\"\n---\n"),
                    ("a.md", ""),
                    ("README.md", "# Read me\n"),
                    ("Notes.MD", ""),
                    (".github/x.md", ""),
                    ("node_modules/y.md", ""),
                ]
            ),
            [(".".to_string(), 1)]
        );
    }
}
