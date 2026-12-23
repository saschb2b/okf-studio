//! Static bundle generation. A form's inputs become
//! a small, conformant OKF bundle on disk: a root `index.md` with the bundle
//! metadata, a dated `log.md`, the user's first concept, and (optionally)
//! a starter guide concept cross-linked with it so the graph starts connected.
//! The tree is written atomically (temp dir + rename, never over an existing
//! folder) and self-checked with `okf-core` before it is handed back. See
//! docs/features/create-bundle.md.

use crate::bundle_projection::markdown_link_label;
use serde::Deserialize;
use std::io::Write;
use std::path::{Path, PathBuf};

fn validate_bundle_directory_name(requested: &str) -> Result<String, String> {
    if requested.is_empty()
        || requested.trim() != requested
        || requested.chars().count() > 128
        || requested == "."
        || requested == ".."
        || requested.ends_with('.')
        || requested.chars().any(|character| {
            character.is_control()
                || matches!(
                    character,
                    '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*'
                )
        })
    {
        return Err(
            "Use a folder name of 1 to 128 characters without path separators, control characters, surrounding spaces, or reserved punctuation."
                .to_string(),
        );
    }
    let device_stem = requested
        .split('.')
        .next()
        .unwrap_or_default()
        .to_ascii_uppercase();
    let numbered_device = device_stem
        .strip_prefix("COM")
        .or_else(|| device_stem.strip_prefix("LPT"))
        .is_some_and(|suffix| matches!(suffix.as_bytes(), [b'1'..=b'9']));
    if matches!(device_stem.as_str(), "CON" | "PRN" | "AUX" | "NUL") || numbered_device {
        return Err(
            "Choose a folder name that is portable across Windows, macOS, and Linux.".to_string(),
        );
    }
    Ok(requested.to_string())
}

/// The version of the format that the starter files follow.
const OKF_VERSION: &str = "0.3";
/// Who wrote the starter text, in the actor form of OKF.
const AUTHOR: &str = concat!("okf-studio/", env!("CARGO_PKG_VERSION"));
const MAX_TITLE_CHARS: usize = 120;
const MAX_DESCRIPTION_CHARS: usize = 400;
const MAX_TYPE_CHARS: usize = 64;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateBundleInput {
    pub folder_name: String,
    pub title: String,
    pub description: String,
    pub first_concept_title: String,
    pub first_concept_type: String,
    pub include_guide: bool,
}

/// One generated file: bundle-relative path plus its full content.
struct GeneratedFile {
    path: String,
    content: String,
}

/// Create the bundle folder under `parent` and return its path.
pub fn create_bundle(parent: &Path, input: &CreateBundleInput) -> Result<PathBuf, String> {
    let folder_name = validate_bundle_directory_name(&input.folder_name)?;
    let parent = parent
        .canonicalize()
        .map_err(|_| "The selected destination folder could not be resolved.".to_string())?;
    if !parent.is_dir() {
        return Err("Choose an existing destination folder.".to_string());
    }
    let destination = parent.join(&folder_name);
    if destination.symlink_metadata().is_ok() {
        return Err(format!(
            "A folder named {folder_name} already exists there. Choose another name or parent folder."
        ));
    }

    let files = generate_files(input)?;

    // Write into a temp sibling, then rename into place: the destination
    // either appears complete or not at all.
    let temporary = parent.join(format!(
        ".{folder_name}.okf-studio-{}.tmp",
        uuid::Uuid::new_v4()
    ));
    std::fs::create_dir(&temporary)
        .map_err(|_| "Studio could not prepare the new bundle directory.".to_string())?;
    let written = (|| -> Result<(), String> {
        for file in &files {
            let target = temporary.join(&file.path);
            if let Some(dir) = target.parent() {
                std::fs::create_dir_all(dir)
                    .map_err(|_| "Studio could not prepare a bundle subdirectory.".to_string())?;
            }
            let mut output = std::fs::OpenOptions::new()
                .write(true)
                .create_new(true)
                .open(&target)
                .map_err(|_| "Studio could not create a bundle file.".to_string())?;
            output
                .write_all(file.content.as_bytes())
                .and_then(|()| output.sync_all())
                .map_err(|_| "Studio could not write a bundle file.".to_string())?;
        }
        Ok(())
    })();
    if let Err(error) = written {
        let _ = std::fs::remove_dir_all(&temporary);
        return Err(error);
    }

    // Self-check with the same core the app reads bundles with: the generator
    // must never hand over a non-conformant tree.
    let bundle = okf_core::read_bundle(&temporary);
    let errors = bundle
        .issues
        .iter()
        .filter(|issue| issue.level == okf_core::IssueLevel::Error)
        .count();
    if bundle.concepts.is_empty() || errors > 0 {
        let _ = std::fs::remove_dir_all(&temporary);
        return Err("The generated bundle failed its conformance self-check.".to_string());
    }

    if let Err(error) = std::fs::rename(&temporary, &destination) {
        let _ = std::fs::remove_dir_all(&temporary);
        return Err(format!(
            "Studio could not move the new bundle into place: {error}"
        ));
    }
    Ok(destination)
}

fn generate_files(input: &CreateBundleInput) -> Result<Vec<GeneratedFile>, String> {
    let title = bounded_line(&input.title, MAX_TITLE_CHARS);
    if title.is_empty() {
        return Err("Give the bundle a title.".to_string());
    }
    let description = bounded_line(&input.description, MAX_DESCRIPTION_CHARS);
    let concept_title = {
        let bounded = bounded_line(&input.first_concept_title, MAX_TITLE_CHARS);
        if bounded.is_empty() {
            "Welcome".to_string()
        } else {
            bounded
        }
    };
    let concept_type = {
        let bounded = bounded_line(&input.first_concept_type, MAX_TYPE_CHARS);
        if bounded.is_empty() {
            "Note".to_string()
        } else {
            bounded
        }
    };
    let slug = slugify(&concept_title);
    let now = iso_timestamp()?;
    let today = &now[..10];

    let concept_label = markdown_link_label(&concept_title);
    let concept_type = yaml_string(&concept_type);
    let concept_title = yaml_string(&concept_title);
    let generated = format!("generated: {{ by: \"{AUTHOR}\", at: \"{now}\" }}");

    let mut metadata = format!(
        "okf_version: \"{OKF_VERSION}\"\ntitle: {}\n",
        yaml_string(&title)
    );
    let intro = if description.is_empty() {
        "A new OKF bundle, created with OKF Studio."
    } else {
        metadata.push_str(&format!("description: {}\n", yaml_string(&description)));
        &description
    };
    let mut index = format!(
        "\
---
{metadata}---

# {title}

{intro}

# Concepts

* [{concept_label}](concepts/{slug}.md) - The starting point of this bundle.
"
    );
    let mut concept = format!(
        "\
---
type: {concept_type}
title: {concept_title}
description: The starting point of this bundle.
{generated}
---

# Notes

Start writing here: replace this section with the knowledge this concept holds.
Give each fact its sharpest form - a table for field-by-field facts, a list for
an enumeration, plain prose for meaning and reasoning.
"
    );
    let mut log = format!(
        "\
# Log

## {today}

* **Creation**: Created \"{title}\" with OKF Studio's new-bundle starter: this log, a root index, and [{concept_label}](concepts/{slug}.md)"
    );

    let mut files = Vec::new();
    if input.include_guide {
        index.push_str(
            "
# Guide

* [Working in this bundle](guide/working-in-this-bundle.md) - How to add concepts, link them, and keep this bundle conformant.
",
        );
        concept.push_str(
            "
New to OKF? [Working in this bundle](../guide/working-in-this-bundle.md) explains
how to add concepts and keep the bundle conformant.
",
        );
        log.push_str(" plus the working guide");
        files.push(GeneratedFile {
            path: "guide/working-in-this-bundle.md".to_string(),
            content: format!(
                "\
---
type: Guide
title: Working in this bundle
description: How to add concepts, link them, and keep this bundle conformant.
{generated}
---

This bundle follows the Open Knowledge Format (OKF) {OKF_VERSION}: a folder of
Markdown files with YAML frontmatter. A file is a concept when its frontmatter
has a `type`. No other key is required.

# Growing the bundle

- **Add a concept**: create a `.md` file. Its path is its identity. Start it with
  frontmatter that has a `type`, a `title` and a `description`, and write the
  knowledge below.
- **Say who wrote it**: `generated` holds the author and the time of the last
  change. Write yourself as `human:` and a name, so readers can tell your text
  from generated text.
- **Link concepts**: a Markdown link to another concept file, like
  [{concept_label}](../concepts/{slug}.md), is an edge of the graph. Say in the
  text how the two relate.
- **Keep the index current**: list new concepts in `index.md` so a reader can
  start at the root.
- **Log changes**: add a dated entry to `log.md`, with the newest date first.
- **One fact, one place**: link to a concept instead of repeating it.

# Reserved files

`index.md` and `log.md` hold navigation and history. They are never concepts, and
only the `index.md` in the root has frontmatter.
"
            ),
        });
    }
    log.push_str(".\n");

    for (path, content) in [
        ("index.md".to_string(), index),
        ("log.md".to_string(), log),
        (format!("concepts/{slug}.md"), concept),
    ] {
        files.push(GeneratedFile { path, content });
    }
    Ok(files)
}

/// One display line: control characters stripped, whitespace collapsed,
/// trimmed, bounded to `max_chars`.
fn bounded_line(value: &str, max_chars: usize) -> String {
    let mut line = String::new();
    let mut separated = true;
    for character in value.chars() {
        if character.is_control() || character.is_whitespace() {
            if !separated {
                line.push(' ');
                separated = true;
            }
            continue;
        }
        line.push(character);
        separated = false;
    }
    line.chars()
        .take(max_chars)
        .collect::<String>()
        .trim_end()
        .to_string()
}

/// Quote a value for YAML, where a JSON string is a double-quoted scalar.
fn yaml_string(value: &str) -> String {
    serde_json::Value::from(value).to_string()
}

/// Lowercase alphanumeric slug with single dashes; falls back to "concept".
fn slugify(title: &str) -> String {
    let mut slug = String::new();
    let mut dashed = true;
    for character in title.chars() {
        if character.is_ascii_alphanumeric() {
            slug.push(character.to_ascii_lowercase());
            dashed = false;
        } else if !dashed {
            slug.push('-');
            dashed = true;
        }
    }
    let slug = slug.trim_matches('-').to_string();
    if slug.is_empty() {
        "concept".to_string()
    } else {
        slug
    }
}

fn iso_timestamp() -> Result<String, String> {
    let format = time::format_description::parse_borrowed::<3>(
        "[year]-[month]-[day]T[hour]:[minute]:[second]Z",
    )
    .map_err(|_| "Studio could not prepare the creation timestamp.".to_string())?;
    time::OffsetDateTime::now_utc()
        .format(&format)
        .map_err(|_| "Studio could not format the creation timestamp.".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn input() -> CreateBundleInput {
        CreateBundleInput {
            folder_name: "team-knowledge".to_string(),
            title: "Team Knowledge".to_string(),
            description: "What the team knows, as connected concepts.".to_string(),
            first_concept_title: "Welcome".to_string(),
            first_concept_type: "Note".to_string(),
            include_guide: true,
        }
    }

    fn temp_parent() -> PathBuf {
        let parent = std::env::temp_dir().join(format!("okf-create-test-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir(&parent).expect("create temp parent");
        parent
    }

    #[test]
    fn folder_names_must_be_portable_single_components() {
        for name in [
            "..",
            "nested/folder",
            "CON.txt",
            "aux",
            "LPT9",
            "name.",
            " name",
        ] {
            assert!(validate_bundle_directory_name(name).is_err(), "{name}");
        }
        assert_eq!(
            validate_bundle_directory_name("team-knowledge").unwrap(),
            "team-knowledge"
        );
    }

    #[test]
    fn creates_a_conformant_connected_bundle() {
        let parent = temp_parent();
        let created = create_bundle(&parent, &input()).expect("bundle created");

        let bundle = okf_core::read_bundle(&created);
        assert_eq!(bundle.concepts.len(), 2);
        assert_eq!(bundle.issues, []);
        assert_eq!(bundle.okf_version.as_deref(), Some(OKF_VERSION));
        assert_eq!(bundle.name, "Team Knowledge");
        assert_eq!(
            bundle.description.as_deref(),
            Some("What the team knows, as connected concepts.")
        );
        // The guide links the first concept and the concept links back, so
        // the starter graph is connected (no orphan warning on day one).
        let guide = bundle
            .concepts
            .iter()
            .find(|concept| concept.id == "guide/working-in-this-bundle")
            .expect("guide concept");
        assert!(guide.links.iter().any(|link| link == "concepts/welcome"));
        let welcome = bundle
            .concepts
            .iter()
            .find(|concept| concept.id == "concepts/welcome")
            .expect("welcome concept");
        assert!(welcome
            .links
            .iter()
            .any(|link| link == "guide/working-in-this-bundle"));
        assert_eq!(welcome.concept_type, "Note");
        let author = welcome.generated.as_ref().expect("author");
        assert_eq!(author.by, AUTHOR);
        assert!(author.at.as_deref().is_some_and(|at| at.ends_with('Z')));

        let log = std::fs::read_to_string(created.join("log.md")).expect("log");
        assert!(log.starts_with("# Log\n\n## 2"));
        let _ = std::fs::remove_dir_all(&parent);
    }

    #[test]
    fn skips_the_guide_when_not_requested() {
        let parent = temp_parent();
        let created = create_bundle(
            &parent,
            &CreateBundleInput {
                include_guide: false,
                ..input()
            },
        )
        .expect("bundle created");
        let bundle = okf_core::read_bundle(&created);
        assert_eq!(bundle.concepts.len(), 1);
        assert_eq!(bundle.issues, []);
        assert!(!created.join("guide").exists());
        let _ = std::fs::remove_dir_all(&parent);
    }

    #[test]
    fn refuses_an_existing_destination_and_leaves_no_residue() {
        let parent = temp_parent();
        std::fs::create_dir(parent.join("team-knowledge")).expect("collide");
        let error = create_bundle(&parent, &input()).expect_err("collision refused");
        assert!(error.contains("already exists"));
        let leftovers = std::fs::read_dir(&parent)
            .expect("read parent")
            .filter_map(Result::ok)
            .filter(|entry| entry.file_name().to_string_lossy().contains(".tmp"))
            .count();
        assert_eq!(leftovers, 0);
        let _ = std::fs::remove_dir_all(&parent);
    }

    #[test]
    fn sanitizes_titles_and_slugs() {
        let parent = temp_parent();
        let created = create_bundle(
            &parent,
            &CreateBundleInput {
                title: "Sam's \"plans\" [2027]: draft".to_string(),
                description: "Notes: C:\\plans #1".to_string(),
                first_concept_title: "  Ship it: \"Q3\" plan!  ".to_string(),
                first_concept_type: String::new(),
                ..input()
            },
        )
        .expect("bundle created");
        let bundle = okf_core::read_bundle(&created);
        assert_eq!(bundle.issues, []);
        assert_eq!(bundle.name, "Sam's \"plans\" [2027]: draft");
        assert_eq!(bundle.description.as_deref(), Some("Notes: C:\\plans #1"));
        let concept = bundle
            .concepts
            .iter()
            .find(|concept| concept.id == "concepts/ship-it-q3-plan")
            .expect("slugged concept");
        assert_eq!(concept.title, "Ship it: \"Q3\" plan!");
        assert_eq!(concept.concept_type, "Note");
        let _ = std::fs::remove_dir_all(&parent);
    }
}
