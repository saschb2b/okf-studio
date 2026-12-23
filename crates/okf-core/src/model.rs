//! The data model shared across the IPC boundary, serialized to camelCase JSON
//! for the React + TypeScript frontend. Mirrors `docs/architecture/data-model.md`.

use crate::timestamp::Timestamp;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

/// A detected bundle root, as listed by the Bundle Browser before a full parse.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BundleRoot {
    /// Absolute path of the bundle root.
    pub root: String,
    /// Display name. See [`Bundle::name`].
    pub name: String,
    /// Path relative to the chosen folder (for display).
    pub rel_path: String,
    pub okf_version: Option<String>,
    pub confidence: Confidence,
    pub concept_count: u32,
    /// Distinct `type` values present, sorted.
    pub types: Vec<String>,
}

/// A fully parsed bundle: concepts, navigation, log, and validation results.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Bundle {
    pub root: String,
    /// The `title` of the root `index.md`, else its first heading, else the name
    /// of the directory.
    pub name: String,
    /// What the bundle covers and when to use it (spec 8.1).
    #[serde(default)]
    pub description: Option<String>,
    /// An SPDX expression, or a path to a license file in the bundle (spec 8.1).
    #[serde(default)]
    pub license: Option<String>,
    pub okf_version: Option<String>,
    /// The ODSF profile version a design-system bundle's root `index.md` declares
    /// (`odsf_version`), if any. A property of the data, surfaced read-only.
    pub odsf_version: Option<String>,
    /// Producer-defined root `index.md` frontmatter after promoted bundle
    /// keys are removed. Nested values are preserved without interpretation.
    #[serde(default)]
    pub extra: BTreeMap<String, serde_json::Value>,
    pub concepts: Vec<Concept>,
    pub indexes: Vec<IndexNode>,
    pub log: Vec<LogEntry>,
    /// Paths of the files and directories that a concept, an index or a log links
    /// to and that are not concepts, sorted. They tell a link to a file apart from
    /// a broken one.
    #[serde(default)]
    pub linked_files: Vec<String>,
    pub issues: Vec<Issue>,
    pub confidence: Confidence,
}

// --- Provenance, trust and lifecycle (spec section 5) ------------------------
//
// These fields let a reader decide whether to believe a concept and whether it
// still holds. Two v0.1 forms are still read: `timestamp` when `generated.at` is
// absent, and a `# Citations` section when `sources` is absent.

/// Where a claim came from, and how credible that origin is (spec 5.1).
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Source {
    /// REQUIRED within an entry. A followable artifact, or a scope descriptor
    /// like "all queries in BigQuery project X" that a consumer cannot follow.
    pub resource: String,
    /// The join key a body footnote label matches, when the body cites this.
    pub id: Option<String>,
    pub title: Option<String>,
    /// Authority: who or what produced the source, in the actor convention.
    pub author: Option<String>,
    /// Adoption and liveness, over the usage window.
    pub usage_count: Option<u64>,
    /// The period of this `usage_count`. It replaces the concept's own window.
    #[serde(default)]
    pub usage_window: Option<UsageWindow>,
    /// Recency of the *source*, distinct from when the concept was written.
    pub last_modified: Option<String>,
}

/// The `{ from, to }` period of a `usage_count`.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UsageWindow {
    pub from: Option<String>,
    pub to: Option<String>,
}

/// Who wrote the content, and when it last changed in a meaningful way (spec
/// 5.2). The actor convention (spec 7) is `<producer>/<version>` for a tool and
/// `<scheme>:<id>` for anyone else, such as `human:ahormati`.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Attribution {
    pub by: String,
    pub at: Option<String>,
}

/// One event in which someone confirmed the content (spec 5.2).
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Verification {
    pub by: String,
    pub at: String,
    /// Whether the event is as new as the content it confirms (spec 5.3). A
    /// verification from before the last change says nothing about the text a
    /// reader now sees.
    pub current: bool,
}

impl Verification {
    /// Whether a person confirmed it. Only the `human:` scheme says so.
    pub fn is_human(&self) -> bool {
        self.by.starts_with("human:")
    }
}

/// Lifecycle (spec 5.4). Absent means `Stable`.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(from = "String", into = "String")]
pub enum ConceptStatus {
    /// Not yet reviewed, possibly incomplete.
    Draft,
    #[default]
    Stable,
    /// Shipped and usable, but it may still change. ODSF adds this value to the
    /// ones OKF defines, because a design system has components that are neither
    /// drafts nor stable.
    Experimental,
    /// Kept for links and history, no longer current.
    Deprecated,
    /// A value that OKF does not define, as the author wrote it. It is not
    /// `Stable`, so nothing that filters to current knowledge may include it.
    Other(String),
}

impl ConceptStatus {
    pub fn as_str(&self) -> &str {
        match self {
            Self::Draft => "draft",
            Self::Stable => "stable",
            Self::Experimental => "experimental",
            Self::Deprecated => "deprecated",
            Self::Other(value) => value,
        }
    }

    /// Whether the content is meant to be used now.
    pub fn is_current(&self) -> bool {
        matches!(self, Self::Draft | Self::Stable | Self::Experimental)
    }
}

impl From<&str> for ConceptStatus {
    fn from(value: &str) -> Self {
        match value.trim() {
            "" | "stable" => Self::Stable,
            "draft" => Self::Draft,
            "experimental" => Self::Experimental,
            "deprecated" => Self::Deprecated,
            other => Self::Other(other.to_string()),
        }
    }
}

impl From<String> for ConceptStatus {
    fn from(value: String) -> Self {
        Self::from(value.as_str())
    }
}

impl From<ConceptStatus> for String {
    fn from(status: ConceptStatus) -> Self {
        status.as_str().to_string()
    }
}

/// A frontmatter value that leads to something inside the bundle (spec 6.2).
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PathField {
    /// The key, such as `superseded_by`, `executor.resource` or
    /// `sources[0].resource`.
    pub field: String,
    /// What the value resolves to, relative to the bundle root.
    pub path: String,
    /// Present when the target is a concept. The field is then an edge of the
    /// bundle graph (spec 6.4).
    pub concept_id: Option<String>,
}

/// How much a consumer should believe a concept, derived from `verified`
/// (spec 5.3). Lowest to highest.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum TrustTier {
    /// No current verification.
    Unverified,
    /// Current verifications, none of them by a person.
    MachineConfirmed,
    /// A person confirmed the content as it is now.
    HumanReviewed,
}

impl TrustTier {
    /// Matching how this serializes, for callers that carry the tier as text.
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Unverified => "unverified",
            Self::MachineConfirmed => "machine-confirmed",
            Self::HumanReviewed => "human-reviewed",
        }
    }
}

/// One typed, named hole in a computation (spec 10.2).
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ComputationParameter {
    pub name: String,
    #[serde(rename = "type")]
    pub parameter_type: Option<String>,
    pub required: bool,
}

/// Run instructions, and the evidence shape a run must return (spec 10.2).
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ComputationExecutor {
    pub resource: Option<String>,
    /// The fields a run must return for the attester to inspect, for example a
    /// BigQuery job id, the executed SQL, and the result.
    pub receipt: Vec<String>,
}

/// The deterministic check over a receipt. Code, never an LLM (spec 10.2).
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ComputationAttester {
    pub resource: Option<String>,
}

/// The contract of a `type: Attested Computation` concept (spec 10).
///
/// It exists so a consumer can verify that a reported number came from the
/// blessed computation rather than from an agent writing plausible SQL. The
/// hard constraint lives with the consumer, not here: an agent may supply
/// values for `parameters` and must not author or edit the computation.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ComputationContract {
    /// REQUIRED. How to run it, and therefore how the executor and attester
    /// read it and what `parameters` mean: `bigquery`, `dbt`, `python`, …
    pub runtime: String,
    pub parameters: Vec<ComputationParameter>,
    /// Path to the computation, used instead of an inline body fence.
    pub computation: Option<String>,
    pub executor: Option<ComputationExecutor>,
    pub attester: Option<ComputationAttester>,
}

/// The concept type that carries a [`ComputationContract`].
pub const ATTESTED_COMPUTATION_TYPE: &str = "Attested Computation";

/// One unit of knowledge: a `.md` file with a `type` (spec 3.2).
///
/// `Default` is derived so a fixture can name the fields it cares about and
/// spread the rest.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Concept {
    /// Path minus `.md`, relative to root, e.g. `tables/orders`.
    pub id: String,
    /// Required by OKF. Without one the file is not a concept.
    #[serde(rename = "type")]
    pub concept_type: String,
    pub title: String,
    pub description: String,
    pub tags: Vec<String>,
    /// v0.1's field for when the content was written. [`Concept::changed_at`]
    /// already falls back to it.
    pub timestamp: Option<String>,
    /// When the content last changed in a meaningful way: `generated.at`, else
    /// v0.1's `timestamp`. The text is as written and may not parse.
    #[serde(default)]
    pub changed_at: Option<String>,
    pub resource: Option<String>,
    /// Provenance (spec 5.1). Empty when the concept declares none.
    pub sources: Vec<Source>,
    /// Frames every `usage_count` in `sources`.
    pub usage_window: Option<UsageWindow>,
    /// Who wrote it (spec 5.2).
    pub generated: Option<Attribution>,
    /// Who confirmed it, whether or not the event is still current.
    pub verified: Vec<Verification>,
    /// Lifecycle (spec 5.4).
    pub status: ConceptStatus,
    /// The concept that replaces a deprecated one, as written. The path field of
    /// the same name says where it leads.
    #[serde(default)]
    pub superseded_by: Option<String>,
    /// When the content must be checked again (spec 5.5), as written.
    pub stale_after: Option<String>,
    /// `stale_after` in milliseconds since 1970. Absent when the text is not a
    /// timestamp, and then the concept counts as stale.
    #[serde(default)]
    pub stale_at: Option<i64>,
    /// Present on a `type: Attested Computation` concept (spec 10).
    pub computation: Option<ComputationContract>,
    /// Any other frontmatter keys, preserved (the OKF extension contract).
    pub extra: BTreeMap<String, serde_json::Value>,
    /// Raw markdown body (rendered in the frontend).
    pub body: String,
    /// Concepts this one leads to, from the links in its body and then from its
    /// path fields (spec 6.4).
    pub links: Vec<String>,
    /// Links to an absolute URL, as written.
    pub external_links: Vec<String>,
    /// Links to something that is not in the bundle, as written.
    pub broken_links: Vec<String>,
    /// Frontmatter values that lead to something in the bundle.
    #[serde(default)]
    pub path_fields: Vec<PathField>,
    /// Reverse of links (backlinks).
    pub cited_by: Vec<String>,
    /// links.len() + cited_by.len(), for node sizing.
    pub degree: u32,
}

impl Concept {
    /// How much to believe this, from the verifications that are still current
    /// (spec 5.3). A bundle records who confirmed a concept; it cannot declare
    /// the tier itself.
    pub fn trust_tier(&self) -> TrustTier {
        let mut current = self.verified.iter().filter(|event| event.current);
        if current.clone().any(Verification::is_human) {
            TrustTier::HumanReviewed
        } else if current.next().is_some() {
            TrustTier::MachineConfirmed
        } else {
            TrustTier::Unverified
        }
    }

    /// Whether the content must be checked again at `now` (spec 5.5). A
    /// `stale_after` that does not parse is never fresh.
    pub fn is_stale(&self, now: Timestamp) -> bool {
        self.stale_after
            .as_deref()
            .is_some_and(|text| Timestamp::parse(text).is_none_or(|moment| now >= moment))
    }

    /// Whether this concept is still meant to be used: not retired, and not past
    /// the date on which someone must check it again.
    pub fn is_current(&self, now: Timestamp) -> bool {
        self.status.is_current() && !self.is_stale(now)
    }

    /// What a frontmatter value leads to, by its key.
    pub fn path_field(&self, field: &str) -> Option<&PathField> {
        self.path_fields.iter().find(|entry| entry.field == field)
    }

    /// The source whose `id` a body footnote label refers to.
    ///
    /// Attribution resolves by matching the label to an entry's `id`, not by
    /// parsing the footnote text, so it survives an agent reordering the list.
    pub fn source_by_id(&self, id: &str) -> Option<&Source> {
        self.sources
            .iter()
            .find(|source| source.id.as_deref() == Some(id))
    }

    /// Whether this concept carries a computation contract.
    pub fn is_attested_computation(&self) -> bool {
        self.concept_type.trim() == ATTESTED_COMPUTATION_TYPE
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Confidence {
    Confident,
    Candidate,
}

/// Parsed (or synthesized) index.md, one per directory, mirroring the tree.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IndexNode {
    /// Directory path relative to root ("" = bundle root).
    pub dir: String,
    pub title: String,
    /// The directory's authored `index.md` prose — the body with its `# H1`
    /// title and the navigation link-bullets (which are the tree) stripped, so
    /// the folder-home view can render the orientation text without re-showing
    /// the lists. Empty for a synthesized index or a bare list with no prose.
    pub intro: String,
    /// True if no index.md existed and the core built one.
    pub synthesized: bool,
    pub sections: Vec<IndexSection>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct IndexSection {
    pub heading: String,
    pub entries: Vec<IndexEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IndexEntry {
    pub title: String,
    /// Concept ID, or the path of a directory or file.
    pub target: String,
    pub description: String,
    pub kind: EntryKind,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum EntryKind {
    Concept,
    Directory,
    /// A file that is not a concept, such as a script or a query.
    File,
}

/// One date-grouped block of a parsed log.md, in file order (newest first).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LogEntry {
    /// The "## " heading verbatim, even if not ISO YYYY-MM-DD.
    pub date: String,
    /// The bullet lines under that date, as raw markdown.
    pub entries: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Issue {
    pub code: IssueCode,
    pub level: IssueLevel,
    /// The file, relative to the bundle root.
    pub path: String,
    /// Present when the file is a concept.
    pub concept_id: Option<String>,
    pub message: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum IssueLevel {
    /// The bundle does not conform to OKF.
    Error,
    /// A value that readers ignore or can misread.
    Warning,
}

/// The rule behind an [`Issue`]. The names are stable, so a filter or an agent
/// can match on them while the wording of a message changes.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum IssueCode {
    InvalidFrontmatter,
    DuplicateKey,
    IndexFrontmatter,
    LogFrontmatter,
    LogHeading,
    UnreadableFile,
    NotAConcept,
    MissingVersion,
    NeedsQuotes,
    TagsNotAList,
    BrokenLink,
    BrokenPath,
    PathFromRoot,
    InvalidTimestamp,
    DateWithoutTime,
    UnknownActor,
    IncompleteAttribution,
    IncompleteVerification,
    IncompleteSource,
    DuplicateSource,
    IncompleteUsageWindow,
    UnknownFootnote,
    UnknownStatus,
    ReplacementWithoutStatus,
    MissingRuntime,
    MissingComputation,
    AmbiguousComputation,
    IncompleteParameter,
    IncompleteExecutor,
    IncompleteAttester,
    LogOrder,
}

impl IssueCode {
    /// Only the rules of spec 11.1 decide whether a bundle conforms.
    pub fn level(self) -> IssueLevel {
        match self {
            Self::InvalidFrontmatter
            | Self::DuplicateKey
            | Self::IndexFrontmatter
            | Self::LogFrontmatter
            | Self::LogHeading => IssueLevel::Error,
            _ => IssueLevel::Warning,
        }
    }
}
