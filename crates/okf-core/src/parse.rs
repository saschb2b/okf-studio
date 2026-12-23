//! OKF parsing — turn a bundle root into the data model.
//!
//! Implements the pipeline from `docs/architecture/okf-parsing.md`: list the
//! files, read each page that has a `type` as a concept, resolve its links and
//! path fields against that list, then assemble a [`Bundle`]. Nothing here fails
//! on bad input. What a reader ignores or can misread becomes an issue.

use crate::frontmatter::{self, field, written_field, ParsedFrontmatter, KNOWN_KEYS};
use crate::links;
use crate::metadata::BundleMetadata;
use crate::model::{
    Attribution, Bundle, ComputationAttester, ComputationContract, ComputationExecutor,
    ComputationParameter, Concept, ConceptStatus, Confidence, IndexNode, IndexSection, Issue,
    PathField, Source, UsageWindow, Verification, ATTESTED_COMPUTATION_TYPE,
};
use crate::paths::{BundleFiles, BundlePaths, Target};
use crate::timestamp::Timestamp;
use crate::validate::PageReport;
use crate::{graph, index_tree, logfile, validate};
use serde_json::Value;
use std::collections::{BTreeMap, BTreeSet};
use std::path::Path;

/// Updates for one open request. Link targets become authoritative only in the final bundle.
#[derive(Debug, serde::Serialize)]
#[serde(tag = "phase", rename_all = "camelCase")]
pub enum BundleProgress {
    Index { index: IndexNode },
    Reading { done: usize, total: usize },
    Linking { done: usize, total: usize },
    Finishing,
}

/// Parse a detected bundle root into a full [`Bundle`].
pub fn read_bundle(root: &Path) -> Bundle {
    read_bundle_with_progress(root, |_| {})
}

pub fn read_bundle_with_progress(root: &Path, mut report: impl FnMut(BundleProgress)) -> Bundle {
    let metadata = BundleMetadata::read(root);
    if let Some(index) = index_tree::preview(root, &metadata) {
        report(BundleProgress::Index {
            index: shorten(index),
        });
    }

    let files = BundleFiles::list(root);
    let mut issues = Vec::new();
    let mut pages = read_pages(root, &files, &mut issues, &mut report);
    pages.sort_by(|a, b| a.concept.id.cmp(&b.concept.id));

    let paths = BundlePaths::new(
        files,
        pages.iter().map(|page| page.concept.id.clone()),
        metadata.okf_version.as_deref(),
    );
    let total = pages.len();
    report(BundleProgress::Linking { done: 0, total });
    let mut concepts = Vec::with_capacity(total);
    let mut linked_files = BTreeSet::new();
    for (i, page) in pages.into_iter().enumerate() {
        concepts.push(page.link(&paths, &mut linked_files, &mut issues));
        if checkpoint(i + 1, total) {
            report(BundleProgress::Linking { done: i + 1, total });
        }
    }

    report(BundleProgress::Finishing);
    graph::link_graph(&mut concepts);
    let indexes = index_tree::build(root, &metadata, &concepts, &paths);
    let log = logfile::parse_log(root);
    linked_files.extend(validate::check_reserved(
        root,
        &metadata,
        &paths,
        &mut issues,
    ));
    issues.sort_by(|a: &Issue, b| a.path.cmp(&b.path));

    Bundle {
        root: root.display().to_string(),
        name: metadata.name,
        description: metadata.description,
        license: metadata.license,
        confidence: if metadata.okf_version.is_some() {
            Confidence::Confident
        } else {
            Confidence::Candidate
        },
        okf_version: metadata.okf_version,
        odsf_version: metadata.odsf_version,
        extra: metadata.extra,
        concepts,
        indexes,
        log,
        linked_files: linked_files.into_iter().collect(),
        issues,
    }
}

/// A generated index can have a row for every file. The preview has a limit, so
/// it never renders thousands of buttons ahead of the reader.
fn shorten(mut index: IndexNode) -> IndexNode {
    index.intro = index.intro.chars().take(4096).collect();
    let mut remaining = 24;
    index.sections.retain_mut(|IndexSection { entries, .. }| {
        let room = remaining > 0;
        entries.truncate(remaining);
        remaining -= entries.len();
        room
    });
    index
}

fn checkpoint(done: usize, total: usize) -> bool {
    done == total || done.is_multiple_of(total.div_ceil(48).max(32))
}

fn read_pages(
    root: &Path,
    files: &BundleFiles,
    issues: &mut Vec<Issue>,
    report: &mut impl FnMut(BundleProgress),
) -> Vec<Page> {
    let total = files.pages().count();
    let mut pages = Vec::with_capacity(total);
    report(BundleProgress::Reading { done: 0, total });
    for (i, path) in files.pages().enumerate() {
        pages.extend(Page::read(root, path, issues));
        if checkpoint(i + 1, total) {
            report(BundleProgress::Reading { done: i + 1, total });
        }
    }
    pages
}

/// A concept whose references are not resolved yet, because that needs the whole
/// bundle.
struct Page {
    concept: Concept,
    /// Frontmatter values that can be a path, by their key.
    path_values: Vec<(String, String)>,
}

impl Page {
    /// Read one Markdown file. A file without a `type` is not a concept (spec
    /// 3.2) and yields only an issue.
    fn read(root: &Path, path: &str, issues: &mut Vec<Issue>) -> Option<Self> {
        let Ok(text) = std::fs::read_to_string(root.join(path)) else {
            PageReport::new(path, None, issues).unreadable();
            return None;
        };
        let (block, body) = frontmatter::split(&text);
        let fm = block.map(frontmatter::parse).unwrap_or_default();
        let concept_type = fm.scalar("type");
        let id = path.strip_suffix(".md").unwrap_or(path);
        let mut report = PageReport::new(path, concept_type.map(|_| id), issues);
        report.frontmatter(&fm, frontmatter::is_unclosed(&text));
        let Some(concept_type) = concept_type else {
            report.not_a_concept(block.is_some());
            return None;
        };

        let concept = concept(id, concept_type, &fm, body);
        report.concept(&concept, &fm);
        let path_values = path_values(&concept, fm.value("sources").is_some());
        let mut extra = without_a_field(&concept, &fm);
        extra.extend(fm.extra);
        Some(Self {
            concept: Concept { extra, ..concept },
            path_values,
        })
    }

    /// Resolve the links and path fields. Both are edges of the bundle graph when
    /// they lead to a concept (spec 6.4).
    fn link(
        self,
        paths: &BundlePaths,
        linked_files: &mut BTreeSet<String>,
        issues: &mut Vec<Issue>,
    ) -> Concept {
        let mut concept = self.concept;
        let id = concept.id.clone();
        let path = format!("{id}.md");
        let mut report = PageReport::new(&path, Some(&id), issues);

        let links = links::classify(&concept.body, &id, paths);
        for href in &links.broken {
            report.broken_link(href);
        }
        concept.links = links.concepts;
        concept.external_links = links.external;
        concept.broken_links = links.broken;
        linked_files.extend(links.files);

        for (field, value) in self.path_values {
            let (target, from_root) = paths.field(&value, &id);
            let (path, concept_id) = match target {
                Target::Concept(id) => (format!("{id}.md"), Some(id)),
                Target::File(path) | Target::Directory(path) => (path, None),
                Target::Missing => {
                    report.broken_path(&field, &value);
                    continue;
                }
                Target::Url | Target::Outside | Target::SamePage => continue,
            };
            if from_root {
                report.path_from_root(&field, &value);
            }
            if let Some(target) = &concept_id {
                if *target != id && !concept.links.contains(target) {
                    concept.links.push(target.clone());
                }
            }
            concept.path_fields.push(PathField {
                field,
                path,
                concept_id,
            });
        }
        concept
    }
}

fn concept(id: &str, concept_type: &str, fm: &ParsedFrontmatter, body: &str) -> Concept {
    let owned = |key| fm.scalar(key).map(str::to_owned);
    let changed_at = fm
        .value("generated")
        .and_then(Value::as_object)
        .and_then(|generated| written_field(generated, "at"))
        .or_else(|| owned("timestamp"));
    let verified = fm
        .entries("verified")
        .into_iter()
        .filter_map(|event| verification(event, changed_at.as_deref()))
        .collect();
    let stale_after = fm.value("stale_after").map(frontmatter::written);

    Concept {
        id: id.to_owned(),
        concept_type: concept_type.to_owned(),
        title: owned("title").unwrap_or_else(|| humanize(id)),
        description: owned("description").unwrap_or_default(),
        tags: fm.list("tags"),
        timestamp: owned("timestamp"),
        changed_at,
        resource: owned("resource"),
        sources: sources(fm, body),
        usage_window: fm.value("usage_window").and_then(usage_window),
        generated: fm.value("generated").and_then(attribution),
        verified,
        status: fm
            .value("status")
            .map_or_else(ConceptStatus::default, |value| {
                frontmatter::written(value).into()
            }),
        superseded_by: owned("superseded_by"),
        stale_at: stale_after
            .as_deref()
            .and_then(Timestamp::parse)
            .map(Timestamp::epoch_millis),
        stale_after,
        computation: (concept_type == ATTESTED_COMPUTATION_TYPE).then(|| computation_contract(fm)),
        body: body.to_owned(),
        ..Concept::default()
    }
}

/// OKF keys that have no field on this concept: a text key with a list or a
/// mapping in it, and a computation contract on another type. They are shown with
/// the producer keys, so nothing that a page declares disappears.
fn without_a_field(concept: &Concept, fm: &ParsedFrontmatter) -> BTreeMap<String, Value> {
    let is_contract = concept.computation.is_some();
    KNOWN_KEYS
        .into_iter()
        .filter(|key| match *key {
            "title" | "description" | "resource" | "timestamp" | "superseded_by" => {
                fm.scalar(key).is_none()
            }
            "runtime" | "computation" => !is_contract || fm.scalar(key).is_none(),
            "parameters" | "executor" | "attester" => !is_contract,
            _ => false,
        })
        .filter_map(|key| Some((key.to_owned(), fm.value(key)?.clone())))
        .collect()
}

/// `generated` without its `by` names nobody, so it is ignored.
fn attribution(value: &Value) -> Option<Attribution> {
    let map = value.as_object()?;
    Some(Attribution {
        by: field(map, "by")?.to_owned(),
        at: field(map, "at").map(str::to_owned),
    })
}

/// One `verified` event. It counts only while it is at least as new as the last
/// change of the content (spec 5.3). A date that does not parse cannot show that.
fn verification(value: &Value, changed_at: Option<&str>) -> Option<Verification> {
    let map = value.as_object()?;
    let at = field(map, "at")?;
    let is_current = Timestamp::parse(at).is_some_and(|at| {
        changed_at
            .is_none_or(|changed| Timestamp::parse(changed).is_some_and(|changed| at >= changed))
    });
    Some(Verification {
        by: field(map, "by")?.to_owned(),
        at: at.to_owned(),
        current: is_current,
    })
}

/// The values that spec 6.2 resolves as paths. `declared` says that the sources
/// come from the frontmatter and not from a list in the body.
fn path_values(concept: &Concept, declared: bool) -> Vec<(String, String)> {
    let contract = concept.computation.as_ref();
    let single = [
        ("resource", concept.resource.as_ref()),
        ("superseded_by", concept.superseded_by.as_ref()),
        (
            "computation",
            contract.and_then(|contract| contract.computation.as_ref()),
        ),
        (
            "executor.resource",
            contract
                .and_then(|contract| contract.executor.as_ref())
                .and_then(|executor| executor.resource.as_ref()),
        ),
        (
            "attester.resource",
            contract
                .and_then(|contract| contract.attester.as_ref())
                .and_then(|attester| attester.resource.as_ref()),
        ),
    ];
    let sources = if declared { &concept.sources[..] } else { &[] };
    single
        .into_iter()
        .filter_map(|(field, value)| Some((field.to_string(), value?.clone())))
        .chain(
            sources
                .iter()
                .enumerate()
                // A resource with a space in it describes a scope, such as "all
                // queries in project X".
                .filter(|(_, source)| !source.resource.contains(char::is_whitespace))
                .map(|(i, source)| (format!("sources[{i}].resource"), source.resource.clone())),
        )
        .collect()
}

/// The concept's provenance: `sources`, else the `# Citations` list that v0.1
/// kept in the body.
fn sources(fm: &ParsedFrontmatter, body: &str) -> Vec<Source> {
    let declared: Vec<_> = fm
        .entries("sources")
        .into_iter()
        .filter_map(source_entry)
        .collect();
    if declared.is_empty() {
        legacy_citations(body)
    } else {
        declared
    }
}

/// One `sources` entry. An entry without the required `resource` is ignored.
fn source_entry(value: &Value) -> Option<Source> {
    let map = value.as_object()?;
    let owned = |key| field(map, key).map(str::to_owned);
    Some(Source {
        resource: owned("resource")?,
        id: owned("id"),
        title: owned("title"),
        author: owned("author"),
        usage_count: field(map, "usage_count").and_then(|count| count.parse().ok()),
        usage_window: map.get("usage_window").and_then(usage_window),
        last_modified: owned("last_modified"),
    })
}

fn usage_window(value: &Value) -> Option<UsageWindow> {
    let map = value.as_object()?;
    let window = UsageWindow {
        from: field(map, "from").map(str::to_owned),
        to: field(map, "to").map(str::to_owned),
    };
    (window != UsageWindow::default()).then_some(window)
}

/// A v0.1 `# Citations` section, read as sources.
///
/// The section is a bulleted list, so each item becomes a source whose
/// `resource` is the link target when the item is a markdown link and the item
/// text otherwise — a v0.1 citation carries no credibility signals, and
/// inventing them would be worse than leaving them absent.
fn legacy_citations(body: &str) -> Vec<Source> {
    let mut sources = Vec::new();
    let mut inside = false;
    for line in body.lines() {
        let trimmed = line.trim();
        if let Some(heading) = trimmed.strip_prefix('#') {
            let heading = heading.trim_start_matches('#').trim();
            // Any following heading closes the section, including a deeper one:
            // a citation list does not have subsections.
            inside = heading.eq_ignore_ascii_case("citations");
            continue;
        }
        if !inside {
            continue;
        }
        let Some(item) = trimmed
            .strip_prefix("- ")
            .or_else(|| trimmed.strip_prefix("* "))
        else {
            continue;
        };
        let item = item.trim();
        if item.is_empty() {
            continue;
        }
        let (title, resource) = match markdown_link(item) {
            Some((text, href)) => (Some(text.to_string()), href.to_string()),
            None => (None, item.to_string()),
        };
        sources.push(Source {
            resource,
            title,
            ..Source::default()
        });
    }
    sources
}

/// `[text](href)` split, when a list item is a single markdown link.
fn markdown_link(item: &str) -> Option<(&str, &str)> {
    let rest = item.strip_prefix('[')?;
    let (text, rest) = rest.split_once("](")?;
    let href = rest.strip_suffix(')')?;
    (!href.trim().is_empty()).then_some((text.trim(), href.trim()))
}

/// The contract of a `type: Attested Computation` concept.
///
/// `runtime` and `parameters` are ordinary producer keys on any other type, so
/// only this type has a contract.
fn computation_contract(fm: &ParsedFrontmatter) -> ComputationContract {
    ComputationContract {
        runtime: fm.scalar("runtime").unwrap_or_default().to_owned(),
        parameters: fm
            .entries("parameters")
            .into_iter()
            .filter_map(computation_parameter)
            .collect(),
        computation: fm.scalar("computation").map(str::to_owned),
        executor: fm
            .value("executor")
            .and_then(Value::as_object)
            .map(|executor| ComputationExecutor {
                resource: field(executor, "resource").map(str::to_owned),
                receipt: match executor.get("receipt") {
                    Some(Value::Array(items)) => items
                        .iter()
                        .filter_map(frontmatter::text)
                        .map(str::to_owned)
                        .collect(),
                    Some(single) => frontmatter::text(single)
                        .map(str::to_owned)
                        .into_iter()
                        .collect(),
                    None => Vec::new(),
                },
            }),
        attester: fm
            .value("attester")
            .and_then(Value::as_object)
            .map(|attester| ComputationAttester {
                resource: field(attester, "resource").map(str::to_owned),
            }),
    }
}

/// A parameter without a type is kept, because its name still marks a hole in the
/// computation.
fn computation_parameter(value: &Value) -> Option<ComputationParameter> {
    let map = value.as_object()?;
    Some(ComputationParameter {
        name: field(map, "name")?.to_owned(),
        parameter_type: field(map, "type").map(str::to_owned),
        required: field(map, "required").is_some_and(|flag| flag.eq_ignore_ascii_case("true")),
    })
}

/// Humanize an id or filename into a fallback title: take the last path
/// segment, replace `-`/`_` with spaces, and title-case each word.
fn humanize(id: &str) -> String {
    let last = id.rsplit('/').next().unwrap_or(id);
    let cleaned = last.replace(['-', '_'], " ");
    cleaned
        .split_whitespace()
        .map(|w| {
            let mut chars = w.chars();
            match chars.next() {
                Some(first) => first.to_uppercase().collect::<String>() + chars.as_str(),
                None => String::new(),
            }
        })
        .collect::<Vec<_>>()
        .join(" ")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn humanizes_fallback_title() {
        assert_eq!(humanize("features/graph-view"), "Graph View");
        assert_eq!(humanize("okf_spec_summary"), "Okf Spec Summary");
    }
}
