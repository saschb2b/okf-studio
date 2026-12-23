//! OKF conformance and field checks.
//!
//! An error breaks a rule of spec 11.1, so the bundle does not conform. A warning
//! names a value that readers ignore or can misread. Neither stops Studio from
//! showing the bundle.
//!
//! The parser runs these checks while it holds a file, so each file is read once.
//! `scripts/okf-validate.mjs` applies the same rules on the command line.

use crate::frontmatter::{self, field, is_blank, written_field, ParsedFrontmatter, ProblemKind};
use crate::metadata::BundleMetadata;
use crate::model::{Concept, ConceptStatus, Issue, IssueCode};
use crate::paths::{BundlePaths, Target};
use crate::timestamp::{self, Timestamp};
use crate::{attest, links};
use regex::Regex;
use serde_json::Value;
use std::collections::HashSet;
use std::path::Path;
use std::sync::LazyLock;

/// `<producer>/<version>` or `<scheme>:<id>` (spec 7).
static ACTOR: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"^(?:[^\s/:]+/\S+|[A-Za-z][A-Za-z0-9+.-]*:\S+)$").expect("valid actor pattern")
});

/// One SPDX identifier, or several joined by an operator.
static SPDX: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"^[A-Za-z0-9.+-]+(?: (?:AND|OR|WITH) [A-Za-z0-9.+-]+)*$")
        .expect("valid SPDX pattern")
});

/// How many keys one message names.
const NAMED_KEYS: usize = 3;

/// Collects the issues of one file.
pub(crate) struct PageReport<'a> {
    path: &'a str,
    concept_id: Option<&'a str>,
    issues: &'a mut Vec<Issue>,
}

impl<'a> PageReport<'a> {
    pub fn new(path: &'a str, concept_id: Option<&'a str>, issues: &'a mut Vec<Issue>) -> Self {
        Self {
            path,
            concept_id,
            issues,
        }
    }

    fn add(&mut self, code: IssueCode, message: impl Into<String>) {
        self.issues.push(Issue {
            code,
            level: code.level(),
            path: self.path.to_owned(),
            concept_id: self.concept_id.map(str::to_owned),
            message: message.into(),
        });
    }

    pub fn unreadable(&mut self) {
        self.add(
            IssueCode::UnreadableFile,
            "This file cannot be read as UTF-8 text.",
        );
    }

    /// What is wrong with the block itself, whatever its keys mean.
    pub fn frontmatter(&mut self, fm: &ParsedFrontmatter, unclosed: bool) {
        if unclosed {
            self.add(
                IssueCode::InvalidFrontmatter,
                "The frontmatter block has no closing --- line.",
            );
        }
        let mut unquoted = Vec::new();
        for problem in &fm.problems {
            let line = problem.line;
            match &problem.kind {
                ProblemKind::Invalid(reason) => self.add(
                    IssueCode::InvalidFrontmatter,
                    format!("The frontmatter is not valid YAML (line {line}): {reason}."),
                ),
                ProblemKind::DuplicateKey(key) => self.add(
                    IssueCode::DuplicateKey,
                    format!(
                        "The frontmatter has the key '{key}' twice (line {line}). \
                         The last value is used."
                    ),
                ),
                ProblemKind::NeedsQuotes(key) => unquoted.push(key.as_str()),
            }
        }
        if !unquoted.is_empty() {
            self.add(
                IssueCode::NeedsQuotes,
                format!(
                    "Put quotes around the value of {}. Other tools read it as something \
                     other than text.",
                    enumerate(&unquoted)
                ),
            );
        }
    }

    pub fn not_a_concept(&mut self, has_frontmatter: bool) {
        let missing = if has_frontmatter {
            "type"
        } else {
            "frontmatter"
        };
        self.add(
            IssueCode::NotAConcept,
            format!(
                "This file has no {missing}, so it is not a concept and Studio does not show it."
            ),
        );
    }

    pub fn broken_link(&mut self, href: &str) {
        self.add(
            IssueCode::BrokenLink,
            format!("The link target is not in the bundle: {href}"),
        );
    }

    pub fn broken_path(&mut self, field: &str, value: &str) {
        self.add(
            IssueCode::BrokenPath,
            format!("{field} leads to a file that is not in the bundle: {value}"),
        );
    }

    /// An older bundle may write a path from the root without its leading slash.
    pub fn path_from_root(&mut self, field: &str, value: &str) {
        self.add(
            IssueCode::PathFromRoot,
            format!(
                "{field} resolves only from the bundle root, which OKF 0.3 no longer allows. \
                 Write /{value}"
            ),
        );
    }

    /// Check the values of a concept. The raw frontmatter still has the entries
    /// that the model leaves out.
    pub fn concept(&mut self, concept: &Concept, fm: &ParsedFrontmatter) {
        self.tags(fm);
        self.lifecycle(concept);
        self.trust(fm);
        self.sources(fm);
        self.footnotes(concept, fm);
        if concept.is_attested_computation() {
            self.computation(concept, fm);
        }
    }

    fn tags(&mut self, fm: &ParsedFrontmatter) {
        match fm.value("tags") {
            None | Some(Value::Array(_)) => {}
            Some(Value::String(tag)) => self.add(
                IssueCode::TagsNotAList,
                format!("Write tags as a list. Readers take '{tag}' as one tag."),
            ),
            Some(_) => self.add(IssueCode::TagsNotAList, "Write tags as a list of words."),
        }
    }

    fn lifecycle(&mut self, concept: &Concept) {
        if let ConceptStatus::Other(status) = &concept.status {
            self.add(
                IssueCode::UnknownStatus,
                format!(
                    "The status '{status}' is not draft, stable or deprecated, so readers do \
                     not treat the concept as current."
                ),
            );
        }
        if concept.superseded_by.is_some() && concept.status != ConceptStatus::Deprecated {
            self.add(
                IssueCode::ReplacementWithoutStatus,
                "superseded_by only applies when the status is deprecated.",
            );
        }
        if let (Some(written), None) = (&concept.stale_after, concept.stale_at) {
            self.add(
                IssueCode::InvalidTimestamp,
                format!(
                    "stale_after is '{written}', which is not a timestamp, so the concept \
                     always counts as out of date."
                ),
            );
        }
    }

    /// `generated` and `verified` are compared with each other, so a date without
    /// a time can put a verification before the change that it confirms.
    fn trust(&mut self, fm: &ParsedFrontmatter) {
        let mut dates = Vec::new();
        if let Some(value) = fm.value("generated") {
            let generated = value.as_object();
            match generated.and_then(|generated| field(generated, "by")) {
                Some(by) => self.actor("generated.by", by),
                None => self.add(
                    IssueCode::IncompleteAttribution,
                    "generated needs a by value, so nobody can tell who wrote the content.",
                ),
            }
            if let Some(at) = generated.and_then(|generated| written_field(generated, "at")) {
                self.timestamp("generated.at", &at);
                if timestamp::is_date(&at) {
                    dates.push("generated.at".to_owned());
                }
            }
        }
        for (i, event) in fm.entries("verified").into_iter().enumerate() {
            let event = event.as_object();
            let by = event.and_then(|event| field(event, "by"));
            let at = event.and_then(|event| written_field(event, "at"));
            let (Some(by), Some(at)) = (by, at) else {
                self.add(
                    IssueCode::IncompleteVerification,
                    format!("verified[{i}] needs both by and at, so readers ignore it."),
                );
                continue;
            };
            self.actor(&format!("verified[{i}].by"), by);
            self.timestamp(&format!("verified[{i}].at"), &at);
            if timestamp::is_date(&at) {
                dates.push(format!("verified[{i}].at"));
            }
        }
        if !dates.is_empty() {
            let dates: Vec<_> = dates.iter().map(String::as_str).collect();
            self.add(
                IssueCode::DateWithoutTime,
                format!(
                    "Write a time in {}. Readers compare generated.at with verified dates, and \
                     a date alone means the start of that day in UTC.",
                    enumerate(&dates)
                ),
            );
        }
    }

    fn sources(&mut self, fm: &ParsedFrontmatter) {
        let shared_window = fm.value("usage_window");
        if let Some(window) = shared_window {
            self.usage_window("usage_window", window);
        }
        let mut ids = HashSet::new();
        let mut uncounted = Vec::new();
        for (i, entry) in fm.entries("sources").into_iter().enumerate() {
            let name = format!("sources[{i}]");
            let Some(source) = entry
                .as_object()
                .filter(|source| field(source, "resource").is_some())
            else {
                self.add(
                    IssueCode::IncompleteSource,
                    format!("{name} needs a resource, so readers ignore it."),
                );
                continue;
            };
            if let Some(id) = field(source, "id") {
                if !ids.insert(id) {
                    self.add(
                        IssueCode::DuplicateSource,
                        format!("{name} repeats the id '{id}', and a footnote can mean only one."),
                    );
                }
            }
            if let Some(author) = field(source, "author") {
                self.actor(&format!("{name}.author"), author);
            }
            if let Some(changed) = written_field(source, "last_modified") {
                self.timestamp(&format!("{name}.last_modified"), &changed);
            }
            let window = source.get("usage_window").filter(|value| !is_blank(value));
            if let Some(window) = window {
                self.usage_window(&format!("{name}.usage_window"), window);
            } else if shared_window.is_none() && written_field(source, "usage_count").is_some() {
                uncounted.push(format!("{name}.usage_count"));
            }
        }
        if !uncounted.is_empty() {
            let uncounted: Vec<_> = uncounted.iter().map(String::as_str).collect();
            self.add(
                IssueCode::IncompleteUsageWindow,
                format!(
                    "Add a usage_window for {}, so a reader knows the period of the count.",
                    enumerate(&uncounted)
                ),
            );
        }
    }

    fn usage_window(&mut self, name: &str, value: &Value) {
        let window = value.as_object();
        let end = |key| window.and_then(|window| written_field(window, key));
        let (Some(from), Some(to)) = (end("from"), end("to")) else {
            self.add(
                IssueCode::IncompleteUsageWindow,
                format!("{name} needs both from and to."),
            );
            return;
        };
        self.timestamp(&format!("{name}.from"), &from);
        self.timestamp(&format!("{name}.to"), &to);
    }

    /// A concept without `sources` uses footnotes as plain Markdown, so there is
    /// nothing for a label to match.
    fn footnotes(&mut self, concept: &Concept, fm: &ParsedFrontmatter) {
        if fm.value("sources").is_none() {
            return;
        }
        for label in links::footnote_labels(&concept.body) {
            if concept.source_by_id(&label).is_none() {
                self.add(
                    IssueCode::UnknownFootnote,
                    format!(
                        "The footnote [^{label}] matches no source id, so its claim has no \
                         attribution."
                    ),
                );
            }
        }
    }

    fn computation(&mut self, concept: &Concept, fm: &ParsedFrontmatter) {
        if fm.scalar("runtime").is_none() {
            self.add(
                IssueCode::MissingRuntime,
                "An attested computation needs a runtime, which says how to run it.",
            );
        }
        let inline = attest::inline_computations(&concept.body).len();
        match (fm.scalar("computation").is_some(), inline) {
            (true, 0) | (false, 1) => {}
            (true, _) => self.add(
                IssueCode::AmbiguousComputation,
                "The computation field names a file, so readers ignore the code block in the \
                 Computation section.",
            ),
            (false, 0) => self.add(
                IssueCode::MissingComputation,
                "There is no computation. Name a file in the computation field, or put a code \
                 block in a section with the heading Computation.",
            ),
            (false, count) => self.add(
                IssueCode::AmbiguousComputation,
                format!(
                    "The Computation section has {count} code blocks. Readers use only the first."
                ),
            ),
        }
        for (i, parameter) in fm.entries("parameters").into_iter().enumerate() {
            let complete = parameter.as_object().is_some_and(|parameter| {
                field(parameter, "name").is_some() && field(parameter, "type").is_some()
            });
            if !complete {
                self.add(
                    IssueCode::IncompleteParameter,
                    format!("parameters[{i}] needs both name and type."),
                );
            }
        }
        if let Some(executor) = fm.value("executor") {
            let executor = executor.as_object();
            if executor.is_none_or(|executor| field(executor, "resource").is_none()) {
                self.add(
                    IssueCode::IncompleteExecutor,
                    "executor needs a resource that says how to run the computation.",
                );
            } else if !executor
                .and_then(|executor| executor.get("receipt"))
                .is_some_and(|receipt| receipt.is_array() && !is_blank(receipt))
            {
                self.add(
                    IssueCode::IncompleteExecutor,
                    "executor.receipt needs the list of fields that a run returns.",
                );
            }
        }
        if let Some(attester) = fm.value("attester") {
            if attester
                .as_object()
                .is_none_or(|attester| field(attester, "resource").is_none())
            {
                self.add(
                    IssueCode::IncompleteAttester,
                    "attester needs a resource with the code that checks a run.",
                );
            }
        }
    }

    fn actor(&mut self, name: &str, value: &str) {
        if !ACTOR.is_match(value) {
            self.add(
                IssueCode::UnknownActor,
                format!(
                    "{name} is '{value}', which is not an actor. Write <producer>/<version> or \
                     <scheme>:<id>, such as human:<id>."
                ),
            );
        }
    }

    fn timestamp(&mut self, name: &str, value: &str) {
        if Timestamp::parse(value).is_none() {
            self.add(
                IssueCode::InvalidTimestamp,
                format!(
                    "{name} is '{value}', which is not a timestamp. Write 2026-06-30T14:00:00Z, \
                     or 2026-06-30 for a day."
                ),
            );
        }
    }
}

/// Check the files that OKF reserves (spec 8 and 9), and return the files that
/// they link to.
pub(crate) fn check_reserved(
    root: &Path,
    metadata: &BundleMetadata,
    paths: &BundlePaths,
    issues: &mut Vec<Issue>,
) -> Vec<String> {
    let mut linked_files = Vec::new();
    if metadata.okf_version.is_none() {
        PageReport::new("index.md", None, issues).add(
            IssueCode::MissingVersion,
            "The bundle root has no index.md with an okf_version, so readers cannot tell which \
             rules apply.",
        );
    }
    for path in paths.files.named("index.md") {
        let mut report = PageReport::new(path, None, issues);
        match std::fs::read_to_string(root.join(path)) {
            Ok(text) => linked_files.extend(report.index(&text, metadata, paths)),
            Err(_) => report.unreadable(),
        }
    }
    for path in paths.files.named("log.md") {
        let mut report = PageReport::new(path, None, issues);
        match std::fs::read_to_string(root.join(path)) {
            Ok(text) => {
                report.log(&text);
                // A log keeps the links to pages that are gone, so a broken one
                // is not worth a finding.
                linked_files.extend(links::classify(&text, path, paths).files);
            }
            Err(_) => report.unreadable(),
        }
    }
    linked_files
}

impl PageReport<'_> {
    fn index(&mut self, text: &str, metadata: &BundleMetadata, paths: &BundlePaths) -> Vec<String> {
        let (block, body) = frontmatter::split(text);
        if self.path == "index.md" {
            let fm = block.map(frontmatter::parse).unwrap_or_default();
            self.frontmatter(&fm, frontmatter::is_unclosed(text));
            if let Some(license) = &metadata.license {
                if !SPDX.is_match(license) && paths.field(license, self.path).0 == Target::Missing {
                    self.add(
                        IssueCode::BrokenPath,
                        format!(
                            "license is neither an SPDX expression nor a file in the bundle: \
                             {license}"
                        ),
                    );
                }
            }
        } else if frontmatter::opens_block(text) {
            self.add(
                IssueCode::IndexFrontmatter,
                "Only the index.md in the bundle root can have frontmatter.",
            );
        }
        let links = links::classify(body, self.path, paths);
        for href in &links.broken {
            self.broken_link(href);
        }
        links.files
    }

    fn log(&mut self, text: &str) {
        if frontmatter::opens_block(text) {
            self.add(
                IssueCode::LogFrontmatter,
                "A log.md cannot have frontmatter.",
            );
        }
        let mut last: Option<&str> = None;
        let mut in_order = true;
        for heading in text.lines().filter_map(|line| line.strip_prefix("## ")) {
            let date = heading.trim();
            if !timestamp::is_date(date) {
                self.add(
                    IssueCode::LogHeading,
                    format!("The heading '{date}' is not a date in the form YYYY-MM-DD."),
                );
                continue;
            }
            if let Some(newer) = last.filter(|newer| in_order && date > *newer) {
                in_order = false;
                self.add(
                    IssueCode::LogOrder,
                    format!("A log starts with the newest date, but {date} comes after {newer}."),
                );
            }
            last = Some(date);
        }
    }
}

/// A value as its author wrote it, also when it is not text.
/// `a`, `a and b`, or `a, b, c and 4 more`.
fn enumerate(names: &[&str]) -> String {
    let (last, rest) = match names {
        [] => return String::new(),
        [only] => return (*only).to_owned(),
        [first @ .., last] if names.len() <= NAMED_KEYS => ((*last).to_owned(), first),
        _ => (
            format!("{} more", names.len() - NAMED_KEYS),
            &names[..NAMED_KEYS],
        ),
    };
    format!("{} and {last}", rest.join(", "))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::read_bundle;
    use std::fs;
    use std::path::PathBuf;
    use std::sync::atomic::{AtomicU32, Ordering};
    use IssueCode as Code;

    struct Fixture(PathBuf);

    impl Fixture {
        fn new() -> Self {
            static NEXT: AtomicU32 = AtomicU32::new(0);
            let root = std::env::temp_dir().join(format!(
                "okf-validate-{}-{}",
                std::process::id(),
                NEXT.fetch_add(1, Ordering::Relaxed)
            ));
            let _ = fs::remove_dir_all(&root);
            fs::create_dir_all(&root).expect("fixture root");
            Self(root).with("index.md", "---\nokf_version: \"0.3\"\n---\n")
        }

        fn with(self, path: &str, text: &str) -> Self {
            let path = self.0.join(path);
            fs::create_dir_all(path.parent().expect("parent")).expect("directory");
            fs::write(path, text).expect("file");
            self
        }

        /// The findings of one page with this frontmatter and body.
        fn page(self, frontmatter: &str, body: &str) -> Vec<(Code, String)> {
            self.with("page.md", &format!("---\n{frontmatter}\n---\n{body}"))
                .findings("page.md")
        }

        fn findings(&self, path: &str) -> Vec<(Code, String)> {
            read_bundle(&self.0)
                .issues
                .into_iter()
                .filter(|issue| issue.path == path)
                .map(|issue| (issue.code, issue.message))
                .collect()
        }
    }

    impl Drop for Fixture {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    fn codes(findings: &[(Code, String)]) -> Vec<Code> {
        findings.iter().map(|(code, _)| *code).collect()
    }

    /// The findings of a page whose type is `Note`.
    fn note(frontmatter: &str, body: &str) -> Vec<Code> {
        codes(&Fixture::new().page(&format!("type: Note\n{frontmatter}"), body))
    }

    #[test]
    fn accepts_every_field_in_the_form_the_spec_gives() {
        let findings = Fixture::new()
            .with("policies/revenue.md", "---\ntype: Policy\n---\n")
            .with("sql/check.py", "")
            .page(
                concat!(
                    "type: Attested Computation\n",
                    "title: Revenue\n",
                    "tags: [finance, revenue]\n",
                    "status: stable\n",
                    "stale_after: \"2126-12-31T00:00:00Z\"\n",
                    "resource: https://example.com/revenue\n",
                    "generated: { by: reference_agent/gemini-2.5-pro, at: \"2026-06-20T14:00:00Z\" }\n",
                    "verified: { by: \"human:ahormati\", at: \"2026-06-25T09:00:00+02:00\" }\n",
                    "sources:\n",
                    "  - { id: policy, resource: policies/revenue.md, author: \"team:finance\" }\n",
                    "  - { id: scope, resource: all queries in project X, usage_count: 12, last_modified: \"2026-06-18\" }\n",
                    "usage_window: { from: \"2026-06-01\", to: \"2026-06-30T00:00:00Z\" }\n",
                    "runtime: bigquery\n",
                    "parameters: [{ name: year, type: integer, required: true }]\n",
                    "executor: { resource: /policies/revenue.md, receipt: [job_id] }\n",
                    "attester: { resource: /sql/check.py }",
                ),
                "# Computation\n\n```sql\nSELECT 1\n```\n\nPer the policy.[^policy]\n\n[^policy]: Policy\n",
            );
        assert_eq!(findings, []);
    }

    #[test]
    fn tells_errors_from_warnings_by_conformance() {
        let bundle = read_bundle(
            &Fixture::new()
                .with("README.md", "# Read me\n")
                .with("no-type.md", "---\ntitle: X\n---\n")
                .with("invalid.md", "---\ntype: Note\ntitle: a: b\n---\n")
                .with("twice.md", "---\ntype: Note\ntype: Page\n---\n")
                .with("open.md", "---\ntype: Note\n\nBody\n")
                .with("sub/index.md", "---\ntitle: Sub\n---\n")
                .with("log.md", "---\nx: 1\n---\n## Yesterday\n* a\n")
                .0,
        );
        let found: Vec<_> = bundle
            .issues
            .iter()
            .map(|issue| (issue.path.as_str(), issue.code, issue.level))
            .collect();
        use crate::IssueLevel::{Error, Warning};
        assert_eq!(
            found,
            [
                ("README.md", Code::NotAConcept, Warning),
                ("invalid.md", Code::InvalidFrontmatter, Error),
                ("log.md", Code::LogFrontmatter, Error),
                ("log.md", Code::LogHeading, Error),
                ("no-type.md", Code::NotAConcept, Warning),
                ("open.md", Code::InvalidFrontmatter, Error),
                ("sub/index.md", Code::IndexFrontmatter, Error),
                ("twice.md", Code::DuplicateKey, Error),
            ]
        );
        // A page with a type stays a concept, whatever else is wrong with it.
        let concepts: Vec<_> = bundle.concepts.iter().map(|c| c.id.as_str()).collect();
        assert_eq!(concepts, ["invalid", "open", "twice"]);
        let ids: Vec<_> = bundle
            .issues
            .iter()
            .filter_map(|issue| issue.concept_id.as_deref())
            .collect();
        assert_eq!(ids, ["invalid", "open", "twice"]);
    }

    #[test]
    fn checks_lifecycle_values() {
        for status in ["draft", "stable", "deprecated", "experimental", "", "~"] {
            assert_eq!(note(&format!("status: {status}"), ""), [], "{status}");
        }
        assert_eq!(note("status: retired", ""), [Code::UnknownStatus]);
        assert_eq!(note("status: [draft]", ""), [Code::UnknownStatus]);
        for moment in ["2026-09-23", "\"2026-09-23T00:00:00Z\"", ""] {
            assert_eq!(note(&format!("stale_after: {moment}"), ""), [], "{moment}");
        }
        for wrong in ["90d", "2026-02-30", "2026-09-23T00:00:00", "[2026-09-23]"] {
            assert_eq!(
                note(&format!("stale_after: {wrong}"), ""),
                [Code::InvalidTimestamp],
                "{wrong}"
            );
        }
        assert_eq!(
            note("superseded_by: page.md", ""),
            [Code::ReplacementWithoutStatus]
        );
        assert_eq!(note("status: deprecated\nsuperseded_by: page.md", ""), []);
    }

    #[test]
    fn checks_who_wrote_and_confirmed_the_content() {
        for actor in [
            "okf/1.2",
            "human:sam",
            "team:docs",
            "https://ci.example.com/42",
        ] {
            assert_eq!(note(&format!("generated: {{ by: \"{actor}\" }}"), ""), []);
        }
        for actor in ["Sam", "human:", "okf/", "Sam Smith/1"] {
            assert_eq!(
                note(&format!("generated: {{ by: \"{actor}\" }}"), ""),
                [Code::UnknownActor],
                "{actor}"
            );
        }
        for incomplete in ["sam", "{ at: \"2026-01-01T00:00:00Z\" }", "{ by: ~ }"] {
            assert_eq!(
                note(&format!("generated: {incomplete}"), ""),
                [Code::IncompleteAttribution],
                "{incomplete}"
            );
        }
        let findings = Fixture::new().page(
            concat!(
                "type: Note\n",
                "generated: { by: okf/1, at: 2026-06-20 }\n",
                "verified:\n",
                "  - { by: human:sam }\n",
                "  - { by: human:sam, at: 2026-06-25 }\n",
                "  - { by: human:sam, at: yesterday }",
            ),
            "",
        );
        assert_eq!(
            findings,
            [
                (
                    Code::IncompleteVerification,
                    "verified[0] needs both by and at, so readers ignore it.".into()
                ),
                (
                    Code::InvalidTimestamp,
                    "verified[2].at is 'yesterday', which is not a timestamp. Write \
                     2026-06-30T14:00:00Z, or 2026-06-30 for a day."
                        .into()
                ),
                (
                    Code::DateWithoutTime,
                    "Write a time in generated.at and verified[1].at. Readers compare \
                     generated.at with verified dates, and a date alone means the start of that \
                     day in UTC."
                        .into()
                ),
            ]
        );
    }

    #[test]
    fn checks_sources_and_the_footnotes_that_cite_them() {
        assert_eq!(
            note(
                concat!(
                    "sources:\n",
                    "  - { id: a, resource: \"https://example.com\", usage_count: 3 }\n",
                    "  - { id: a, resource: \"https://example.com\", author: Sam }\n",
                    "  - { id: b, title: No resource }\n",
                    "  - { resource: \"https://example.com\", usage_window: { from: 2026-01-01 } }\n",
                    "  - { resource: \"https://example.com\", last_modified: May }",
                ),
                "One.[^a] Two.[^b] Three.[^c]\n\n[^c]: C\n",
            ),
            [
                Code::DuplicateSource,
                Code::UnknownActor,
                Code::IncompleteSource,
                Code::IncompleteUsageWindow,
                Code::InvalidTimestamp,
                Code::IncompleteUsageWindow,
                Code::UnknownFootnote,
                Code::UnknownFootnote,
            ]
        );
        // Without sources a footnote is only Markdown.
        assert_eq!(note("title: X", "One.[^a]\n\n[^a]: A note\n"), []);
    }

    #[test]
    fn checks_the_contract_of_a_computation() {
        let computation = |frontmatter: &str, body: &str| {
            codes(
                &Fixture::new()
                    .with("run.md", "---\ntype: Skill\n---\n")
                    .page(&format!("type: Attested Computation\n{frontmatter}"), body),
            )
        };
        let block = "## Computation\n\n```sql\nSELECT 1\n```\n";
        assert_eq!(computation("runtime: bigquery", block), []);
        assert_eq!(computation("runtime: ~", block), [Code::MissingRuntime]);
        assert_eq!(
            computation("runtime: dbt", "```sql\nSELECT 1\n```\n"),
            [Code::MissingComputation]
        );
        assert_eq!(computation("runtime: dbt\ncomputation: run.md", ""), []);
        assert_eq!(
            computation("runtime: dbt\ncomputation: run.md", block),
            [Code::AmbiguousComputation]
        );
        assert_eq!(
            computation("runtime: dbt", &format!("{block}\n```sql\nSELECT 2\n```\n")),
            [Code::AmbiguousComputation]
        );
        assert_eq!(
            computation(
                concat!(
                    "runtime: dbt\n",
                    "parameters: [{ name: year }, { type: integer }, year]\n",
                    "executor: { resource: run.md, receipt: job_id }\n",
                    "attester: run.md",
                ),
                block
            ),
            [
                Code::IncompleteParameter,
                Code::IncompleteParameter,
                Code::IncompleteParameter,
                Code::IncompleteExecutor,
                Code::IncompleteAttester,
            ]
        );
    }

    #[test]
    fn checks_what_paths_and_links_lead_to() {
        let page = "type: Note\nresource: gone.md\nstatus: deprecated\nsuperseded_by: sub/new.md";
        let body = "[gone](gone.md) [asset](sub/a.sql) [out](../../x.md)\n";
        let bundle = |version: &str| {
            Fixture::new()
                .with(
                    "index.md",
                    &format!("---\nokf_version: \"{version}\"\n---\n"),
                )
                .with("sub/new.md", "---\ntype: Note\n---\n")
                .with("sub/a.sql", "")
                .with("sub/page.md", &format!("---\n{page}\n---\n{body}"))
                .findings("sub/page.md")
        };
        assert_eq!(
            codes(&bundle("0.3")),
            [
                Code::BrokenLink,
                Code::BrokenLink,
                Code::BrokenPath,
                Code::BrokenPath
            ]
        );
        assert_eq!(
            bundle("0.2").pop(),
            Some((
                Code::PathFromRoot,
                "superseded_by resolves only from the bundle root, which OKF 0.3 no longer \
                 allows. Write /sub/new.md"
                    .into()
            ))
        );
    }

    #[test]
    fn asks_for_a_version_and_a_list_of_tags() {
        let loose = Fixture::new();
        fs::remove_file(loose.0.join("index.md")).expect("no index");
        assert_eq!(codes(&loose.findings("index.md")), [Code::MissingVersion]);
        for root in ["# Bundle\n", "---\ntitle: Bundle\n---\n"] {
            let findings = Fixture::new().with("index.md", root).findings("index.md");
            assert_eq!(codes(&findings), [Code::MissingVersion], "{root}");
        }
        assert_eq!(
            Fixture::new().page("type: Note\ntags: sales, orders", ""),
            [(
                Code::TagsNotAList,
                "Write tags as a list. Readers take 'sales, orders' as one tag.".into()
            )]
        );
    }

    #[test]
    fn checks_the_metadata_and_entries_of_an_index() {
        let root = |license: &str| {
            Fixture::new()
                .with("LICENSE.txt", "")
                .with(
                    "index.md",
                    &format!("---\nokf_version: 0.3\nlicense: {license}\n---\n* [A](a.md)\n"),
                )
                .findings("index.md")
        };
        for license in ["CC-BY-4.0", "MIT OR Apache-2.0", "./LICENSE.txt"] {
            assert_eq!(
                codes(&root(license)),
                [Code::NeedsQuotes, Code::BrokenLink],
                "{license}"
            );
        }
        assert_eq!(
            codes(&root("/legal/LICENSE")),
            [Code::NeedsQuotes, Code::BrokenPath, Code::BrokenLink]
        );
    }

    #[test]
    fn checks_the_dates_of_a_log() {
        let log = |text: &str| {
            Fixture::new()
                .with("sub/log.md", text)
                .findings("sub/log.md")
        };
        assert_eq!(
            log("# Log\n\n## 2026-06-02\n* b\n\n## 2026-06-01\n* a\n"),
            []
        );
        assert_eq!(
            log("## 2026-06-01\n## 2026-06-03\n## 2026-06-04\n## 2026-13-01\n"),
            [
                (
                    Code::LogOrder,
                    "A log starts with the newest date, but 2026-06-03 comes after 2026-06-01."
                        .into()
                ),
                (
                    Code::LogHeading,
                    "The heading '2026-13-01' is not a date in the form YYYY-MM-DD.".into()
                ),
            ]
        );
    }

    #[test]
    fn names_a_few_keys_and_counts_the_rest() {
        assert_eq!(enumerate(&["a"]), "a");
        assert_eq!(enumerate(&["a", "b"]), "a and b");
        assert_eq!(enumerate(&["a", "b", "c"]), "a, b and c");
        assert_eq!(enumerate(&["a", "b", "c", "d", "e"]), "a, b, c and 2 more");
    }
}
