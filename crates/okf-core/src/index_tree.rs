//! `index.md` parsing and synthesis for progressive-disclosure navigation.
//!
//! For every directory in the bundle we emit one [`IndexNode`]. If the directory
//! has an `index.md`, parse it into a title (`# H1`) and headed sections of
//! `* [Title](href) - description` bullets; otherwise synthesize a listing of
//! that directory's own concepts (marked `synthesized: true`).
//!
//! An entry leads to a concept, to a directory or to a file, by the same rules as
//! a link in a page. A link to the `index.md` of a directory leads to the
//! directory, since an index is never a concept.

use crate::frontmatter;
use crate::metadata::{self, BundleMetadata};
use crate::model::{Concept, EntryKind, IndexEntry, IndexNode, IndexSection};
use crate::paths::{self, BundlePaths, Reference, Target};
use regex::Regex;
use std::path::Path;
use std::sync::OnceLock;

/// What an entry leads to: its kind and its target.
type Lead = (EntryKind, String);

/// Build the index-tree for a bundle, one node per directory, sorted by `dir`.
pub fn build(
    root: &Path,
    metadata: &BundleMetadata,
    concepts: &[Concept],
    paths: &BundlePaths,
) -> Vec<IndexNode> {
    paths
        .files
        .directories()
        .map(|dir| {
            let index = index_path(dir);
            let text = paths
                .files
                .has_file(&index)
                .then(|| std::fs::read_to_string(root.join(&index)).ok())
                .flatten();
            let title = metadata.title.as_deref().filter(|_| dir.is_empty());
            match text {
                Some(text) => {
                    parse_index(dir, title, &text, |href| match paths.link(href, &index) {
                        Target::Missing => lead_by_shape(href, &index),
                        target => lead(target),
                    })
                }
                None => synthesize(dir, title, concepts),
            }
        })
        .collect()
}

/// The root index before the rest of the bundle is read. Its entries are sorted
/// by the form of their paths.
pub fn preview(root: &Path, metadata: &BundleMetadata) -> Option<IndexNode> {
    let text = metadata::read_index(root)?;
    Some(parse_index("", metadata.title.as_deref(), &text, |href| {
        lead_by_shape(href, "index.md")
    }))
}

fn index_path(dir: &str) -> String {
    if dir.is_empty() {
        "index.md".to_string()
    } else {
        format!("{dir}/index.md")
    }
}

fn lead(target: Target) -> Option<Lead> {
    match target {
        Target::Concept(id) => Some((EntryKind::Concept, id)),
        Target::Directory(dir) => Some((EntryKind::Directory, dir)),
        Target::File(path) => Some(match directory_of_index(&path) {
            Some(dir) => (EntryKind::Directory, dir),
            None => (EntryKind::File, path),
        }),
        Target::Missing | Target::Url | Target::Outside | Target::SamePage => None,
    }
}

/// An entry can name a page that nobody has written yet. It stays in the list as
/// the kind of thing that its path describes.
fn lead_by_shape(href: &str, from: &str) -> Option<Lead> {
    let Reference::Path(path) = paths::resolve(href, from) else {
        return None;
    };
    Some(if let Some(dir) = directory_of_index(&path) {
        (EntryKind::Directory, dir)
    } else if let Some(id) = path.strip_suffix(".md") {
        (EntryKind::Concept, id.to_string())
    } else if paths::file_name(&path).contains('.') {
        (EntryKind::File, path)
    } else {
        (EntryKind::Directory, path)
    })
}

fn directory_of_index(path: &str) -> Option<String> {
    (paths::file_name(path) == "index.md").then(|| paths::parent(path).to_string())
}

/// Parse the body of an `index.md` into a node. `title` is the one that the
/// bundle declares, and `lead` says what an entry leads to.
fn parse_index(
    dir: &str,
    title: Option<&str>,
    text: &str,
    lead: impl Fn(&str) -> Option<Lead>,
) -> IndexNode {
    let (_, body) = frontmatter::split(text);
    let heading = first_heading(body);

    let mut sections: Vec<IndexSection> = Vec::new();
    let mut current: Option<IndexSection> = None;
    // The implicit "lead" section for bullets before any `# Heading`.
    let mut had_heading = false;

    for raw in body.lines() {
        let line = raw.trim_end_matches('\r');
        let trimmed = line.trim_start();

        if let Some(heading) = trimmed.strip_prefix("# ") {
            had_heading = true;
            if let Some(prev) = current.take() {
                if !prev.entries.is_empty() {
                    sections.push(prev);
                }
            }
            current = Some(IndexSection {
                heading: heading.trim().to_string(),
                entries: Vec::new(),
            });
            continue;
        }

        if let Some(entry) = parse_bullet(trimmed, &lead) {
            // Bullets before any heading form an unnamed lead section.
            if current.is_none() && !had_heading {
                current = Some(IndexSection {
                    heading: String::new(),
                    entries: Vec::new(),
                });
            }
            if let Some(section) = current.as_mut() {
                section.entries.push(entry);
            }
        }
    }

    if let Some(last) = current.take() {
        if !last.entries.is_empty() {
            sections.push(last);
        }
    }

    // With a declared title the first heading is only a repeat when it says the
    // same. Otherwise it opens the first section.
    let repeats_title = title.is_none_or(|title| heading.as_deref() == Some(title));
    IndexNode {
        dir: dir.to_string(),
        title: title
            .map(str::to_owned)
            .or(heading)
            .unwrap_or_else(|| dir_title(dir)),
        intro: extract_intro(body, repeats_title, &lead),
        synthesized: false,
        sections,
    }
}

/// The folder-home prose for an `index.md` body: the narrative an author writes
/// around the navigation lists. Drops the leading `# H1` when it repeats the
/// title, every link-bullet line (those *are* the tree/graph, so re-showing them
/// is noise), and any heading orphaned by that removal (no prose of its own
/// left). Blank runs collapse; leading/trailing blanks trim. Empty when nothing
/// but lists remains.
fn extract_intro(body: &str, repeats_title: bool, lead: &impl Fn(&str) -> Option<Lead>) -> String {
    // Pass 1: keep non-bullet lines, dropping only the first `# H1` (the title).
    let mut kept: Vec<&str> = Vec::new();
    let mut dropped_title = !repeats_title;
    for raw in body.lines() {
        let line = raw.trim_end_matches('\r');
        let trimmed = line.trim_start();
        if !dropped_title && trimmed.starts_with("# ") {
            dropped_title = true;
            continue;
        }
        if parse_bullet(trimmed, lead).is_some() {
            continue;
        }
        kept.push(line);
    }

    // Pass 2: drop ATX headings with no prose before the next heading or EOF.
    let mut out: Vec<&str> = Vec::new();
    let mut i = 0;
    while i < kept.len() {
        if is_atx_heading(kept[i].trim_start()) {
            let has_prose = kept[i + 1..]
                .iter()
                .take_while(|l| !is_atx_heading(l.trim_start()))
                .any(|l| !l.trim().is_empty());
            if has_prose {
                out.push(kept[i]);
            }
        } else {
            out.push(kept[i]);
        }
        i += 1;
    }

    // Collapse blank runs and trim the ends.
    let mut result: Vec<&str> = Vec::new();
    for line in out {
        let blank = line.trim().is_empty();
        if blank
            && result
                .last()
                .map(|l: &&str| l.trim().is_empty())
                .unwrap_or(true)
        {
            continue; // no leading blanks, no double blanks
        }
        result.push(line);
    }
    while result.last().map(|l| l.trim().is_empty()).unwrap_or(false) {
        result.pop();
    }
    result.join("\n")
}

/// A markdown ATX heading line: 1–6 `#` then a space (`# `, `## `, …).
fn is_atx_heading(trimmed: &str) -> bool {
    let hashes = trimmed.bytes().take_while(|&b| b == b'#').count();
    (1..=6).contains(&hashes) && trimmed.as_bytes().get(hashes) == Some(&b' ')
}

/// `* [Title](href) - description` / `- [Title](href)`, description optional.
fn bullet_re() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(r"^[*\-]\s+\[([^\]]*)\]\(([^)\s]+)\)(?:\s*[-–—]\s*(.*))?$").unwrap()
    })
}

/// Parse one bullet line into an [`IndexEntry`], or `None` if it is not a link to
/// something in the bundle.
fn parse_bullet(line: &str, lead: impl Fn(&str) -> Option<Lead>) -> Option<IndexEntry> {
    let caps = bullet_re().captures(line)?;
    let text = |group| {
        caps.get(group)
            .map(|found| found.as_str().trim().to_string())
            .unwrap_or_default()
    };
    let (kind, target) = lead(caps.get(2)?.as_str())?;
    Some(IndexEntry {
        title: text(1),
        target,
        description: text(3),
        kind,
    })
}

/// Synthesize a node listing a directory's own (immediate) concepts.
fn synthesize(dir: &str, title: Option<&str>, concepts: &[Concept]) -> IndexNode {
    let mut entries: Vec<IndexEntry> = concepts
        .iter()
        .filter(|c| paths::parent(&c.id) == dir)
        .map(|c| IndexEntry {
            title: c.title.clone(),
            target: c.id.clone(),
            description: c.description.clone(),
            kind: EntryKind::Concept,
        })
        .collect();
    entries.sort_by(|a, b| a.title.cmp(&b.title));

    let sections = if entries.is_empty() {
        Vec::new()
    } else {
        vec![IndexSection {
            heading: String::new(),
            entries,
        }]
    };

    IndexNode {
        dir: dir.to_string(),
        title: title.map_or_else(|| dir_title(dir), str::to_owned),
        intro: String::new(),
        synthesized: true,
        sections,
    }
}

/// A human title for a directory ("" → "Bundle Root").
fn dir_title(dir: &str) -> String {
    if dir.is_empty() {
        "Bundle Root".to_string()
    } else {
        paths::file_name(dir).to_string()
    }
}

/// First `# H1` heading in `text`.
pub(crate) fn first_heading(text: &str) -> Option<String> {
    for line in text.lines() {
        let trimmed = line.trim_start();
        if let Some(rest) = trimmed.strip_prefix("# ") {
            return Some(rest.trim().to_string());
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::paths::bundle_paths;

    /// Parse the index of `dir` on its own, with entries sorted by their form.
    fn parse(dir: &str, text: &str) -> IndexNode {
        let index = index_path(dir);
        parse_index(dir, None, text, |href| lead_by_shape(href, &index))
    }

    fn entries(node: &IndexNode) -> Vec<(EntryKind, &str)> {
        node.sections
            .iter()
            .flat_map(|section| &section.entries)
            .map(|entry| (entry.kind, entry.target.as_str()))
            .collect()
    }

    #[test]
    fn parses_sections_and_entries() {
        let text = "# Architecture\n\nIntro prose.\n\n* [Tech Stack](tech-stack.md) - Tauri and why.\n* [Data Model](data-model.md)\n";
        let node = parse("architecture", text);
        assert_eq!(node.title, "Architecture");
        assert!(!node.synthesized);
        // One lead section with two entries.
        let all: Vec<_> = node.sections.iter().flat_map(|s| &s.entries).collect();
        assert_eq!(all.len(), 2);
        assert_eq!(all[0].title, "Tech Stack");
        assert_eq!(all[0].target, "architecture/tech-stack");
        assert_eq!(all[0].description, "Tauri and why.");
        assert_eq!(all[1].description, ""); // missing description tolerated
                                            // The lead prose is retained; the title H1 and the link-bullets are not.
        assert_eq!(node.intro, "Intro prose.");
    }

    #[test]
    fn intro_drops_title_bullets_and_orphaned_headings() {
        // A root-index shape: title, lead prose, then heading-only sections whose
        // bullets are the tree. The intro keeps only the narrative.
        let text = "# Bundle\n\nWhat this is.\nSecond line.\n\n# Product\n\n* [Overview](product/overview.md) - the pitch.\n\n# Subdirectories\n\n* [Product](product/) - vision.\n";
        assert_eq!(parse("", text).intro, "What this is.\nSecond line.");
    }

    #[test]
    fn intro_keeps_prose_under_a_heading() {
        // A heading that still has prose after its bullets are stripped survives.
        let text = "# Top\n\nLead.\n\n# Notes\n\nWhy these live together.\n\n* [A](a.md)\n";
        assert_eq!(
            parse("d", text).intro,
            "Lead.\n\n# Notes\n\nWhy these live together."
        );
    }

    #[test]
    fn intro_empty_for_bare_list() {
        assert_eq!(parse("d", "# Top\n\n* [A](a.md)\n* [B](b.md)\n").intro, "");
    }

    #[test]
    fn a_declared_title_leaves_other_headings_in_the_intro() {
        let text = "---\ntitle: Acme\n---\n# Scope\n\nWhat this covers.\n";
        let root = |title| parse_index("", Some(title), text, |_| None);
        assert_eq!(root("Acme").title, "Acme");
        assert_eq!(root("Acme").intro, "# Scope\n\nWhat this covers.");
        assert_eq!(root("Scope").intro, "What this covers.");
    }

    #[test]
    fn synthesized_node_has_no_intro() {
        let node = synthesize("features", None, &[]);
        assert!(node.synthesized);
        assert_eq!((node.title.as_str(), node.intro.as_str()), ("features", ""));
    }

    #[test]
    fn sorts_entries_by_the_form_of_their_paths() {
        let text = concat!(
            "* [Folder](react/) - by its path\n",
            "* [Folder](react/index.md) - by its index\n",
            "* [Page](something-index.md)\n",
            "- [Anchor](/a/b.md#sec) - note\n",
            "* [Script](run.py)\n",
            "* [Web](https://example.com/a.md)\n",
            "* [Outside](../../a.md)\n",
            "* [Top](/)\n",
        );
        assert_eq!(
            entries(&parse("reference", text)),
            [
                (EntryKind::Directory, "reference/react"),
                (EntryKind::Directory, "reference/react"),
                (EntryKind::Concept, "reference/something-index"),
                (EntryKind::Concept, "a/b"),
                (EntryKind::File, "reference/run.py"),
                (EntryKind::Directory, ""),
            ]
        );
    }

    #[test]
    fn sorts_entries_by_what_the_bundle_has() {
        let root = std::env::temp_dir().join(format!("okf-index-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(root.join("sql")).expect("fixture");
        std::fs::write(
            root.join("index.md"),
            "* [Page](a.md)\n* [Folder](sql)\n* [Makefile](Makefile)\n* [Later](later.md)\n",
        )
        .expect("index");
        let paths = bundle_paths(&["index.md", "a.md", "sql/a.sql", "Makefile"], None);
        let metadata = BundleMetadata::read(&root);
        let nodes = build(&root, &metadata, &[], &paths);
        assert_eq!(
            entries(&nodes[0]),
            [
                (EntryKind::Concept, "a"),
                (EntryKind::Directory, "sql"),
                (EntryKind::File, "Makefile"),
                (EntryKind::Concept, "later"),
            ]
        );
        assert_eq!((nodes[1].dir.as_str(), nodes[1].synthesized), ("sql", true));
        std::fs::remove_dir_all(&root).expect("cleanup");
    }
}
