//! Attested computations: resolving the contract, and checking a run against it
//! without executing anything (spec section 10).
//!
//! The problem the spec is solving is narrow and real. When a bundle backs a
//! *number*, an agent asked for that number can either run the sanctioned query
//! or write plausible SQL that looks like it. Both produce a figure, and prose
//! cannot tell them apart. So the computation is stored, a run must return a
//! shaped receipt, and a deterministic attester compares the two.
//!
//! What Studio does here, and what it deliberately does not:
//!
//! - **Resolves** the computation: the file that `computation` names, else the
//!   first fenced block in the section with the heading `Computation`.
//! - **Checks the receipt's shape** against the fields `executor.receipt`
//!   declares, because an attester cannot inspect evidence a run never returned.
//! - **Checks provenance**: the SQL that ran, canonicalized, against the stored
//!   computation. This is the check that catches agent-authored SQL, and it needs
//!   no database and no code execution — which is why it belongs here.
//! - **Does not execute** the executor or the attester. Running arbitrary code
//!   from a bundle is not something a reader should do, and the spec puts the
//!   executor outside the bundle for the same reason.
//! - **Does not check fidelity.** That requires re-reading the authoritative
//!   result by job id, which only the executor's runtime can do. Reported as
//!   unavailable rather than passed, because a check that cannot run has not
//!   succeeded.

use crate::asset;
use crate::model::{ComputationContract, Concept};
use crate::timestamp::Timestamp;
use pulldown_cmark::{CodeBlockKind, Event, HeadingLevel, Options, Parser, Tag, TagEnd};
use regex::Regex;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::path::Path;
use std::sync::LazyLock;

/// Where a computation's text came from.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", tag = "kind")]
pub enum ComputationSource {
    /// A fenced block in the body, in the section `Computation`.
    Inline { text: String },
    /// The file named by `computation:`.
    File { path: String, text: String },
}

impl ComputationSource {
    pub fn text(&self) -> &str {
        match self {
            Self::Inline { text } | Self::File { text, .. } => text,
        }
    }
}

/// Why a contract could not be read. Each of these is a bundle defect, so they
/// are reported rather than papered over with a default.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", tag = "reason", content = "detail")]
pub enum ContractError {
    /// The concept is not an Attested Computation.
    NotAComputation,
    /// `runtime` is required: it decides how everything else is interpreted.
    MissingRuntime,
    /// Neither an inline fence nor a `computation:` path.
    NoComputation,
    /// The path leaves the bundle, or leads to no file that can be shown.
    UnreadableComputation(String),
}

/// The verdict on one run. Provenance and fidelity are separate because they can
/// disagree: the sanctioned SQL can run and its result still be misreported.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Attestation {
    /// Fields `executor.receipt` declares that the receipt did not carry.
    pub missing_receipt_fields: Vec<String>,
    pub provenance: CheckOutcome,
    pub fidelity: CheckOutcome,
    /// True only when every check that could run passed and none was skipped.
    pub attested: bool,
    /// Set when the concept's definition is past `stale_after`. A stale
    /// definition can still attest cleanly, so this warns and does not fail.
    pub stale: bool,
}

/// The result of one check. `Unavailable` is deliberately not `Passed`: a check
/// that could not run has not succeeded, and collapsing the two is how a gate
/// silently stops gating.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", tag = "state", content = "detail")]
pub enum CheckOutcome {
    Passed,
    Failed(String),
    Unavailable(String),
}

impl CheckOutcome {
    pub fn passed(&self) -> bool {
        matches!(self, Self::Passed)
    }
}

/// A run's evidence, keyed by the field names `executor.receipt` declares.
pub type Receipt = BTreeMap<String, String>;

/// Read the contract's computation text.
pub fn resolve_computation(
    root: &Path,
    concept: &Concept,
) -> Result<(ComputationContract, ComputationSource), ContractError> {
    let contract = concept
        .computation
        .clone()
        .ok_or(ContractError::NotAComputation)?;
    if contract.runtime.is_empty() {
        return Err(ContractError::MissingRuntime);
    }

    let source = match &contract.computation {
        Some(path) => ComputationSource::File {
            path: path.clone(),
            text: asset::read_declared_computation(root, concept)
                .ok_or_else(|| ContractError::UnreadableComputation(path.clone()))?,
        },
        None => ComputationSource::Inline {
            text: inline_computations(&concept.body)
                .into_iter()
                .next()
                .ok_or(ContractError::NoComputation)?,
        },
    };
    Ok((contract, source))
}

/// The fenced blocks in the section with the heading `Computation`, at any level
/// (spec 10.3). The first one is the computation.
///
/// Scoped to that heading rather than taking the body's first fence: a concept
/// may well show an example query in its prose, and attesting against the wrong
/// block would be worse than finding none.
pub(crate) fn inline_computations(body: &str) -> Vec<String> {
    let mut section: Option<HeadingLevel> = None;
    let mut heading: Option<String> = None;
    let mut block: Option<String> = None;
    let mut blocks = Vec::new();
    for event in Parser::new_ext(body, Options::empty()) {
        match event {
            Event::Start(Tag::Heading { level, .. }) => {
                if section.is_some_and(|current| level <= current) {
                    // The next section with this name does not add to the first.
                    return blocks;
                }
                heading = Some(String::new());
            }
            Event::End(TagEnd::Heading(level)) => {
                let name = heading.take().unwrap_or_default();
                if section.is_none() && name.trim().eq_ignore_ascii_case("computation") {
                    section = Some(level);
                }
            }
            Event::Start(Tag::CodeBlock(CodeBlockKind::Fenced(_))) if section.is_some() => {
                block = Some(String::new());
            }
            Event::End(TagEnd::CodeBlock) => {
                if let Some(text) = block.take() {
                    blocks.push(text.strip_suffix('\n').unwrap_or(&text).to_owned());
                }
            }
            Event::Text(text) | Event::Code(text) => {
                if let Some(open) = block.as_mut().or(heading.as_mut()) {
                    open.push_str(&text);
                }
            }
            _ => {}
        }
    }
    blocks
}

/// Attest one run against the contract.
///
/// `now` is passed in for the same reason staleness takes it elsewhere: so the
/// verdict is a function of its inputs.
pub fn attest(
    contract: &ComputationContract,
    computation: &ComputationSource,
    concept: &Concept,
    receipt: &Receipt,
    now: Timestamp,
) -> Attestation {
    let declared = contract
        .executor
        .as_ref()
        .map(|executor| executor.receipt.clone())
        .unwrap_or_default();
    let missing_receipt_fields = declared
        .iter()
        .filter(|field| {
            receipt
                .get(field.as_str())
                .is_none_or(|value| value.trim().is_empty())
        })
        .cloned()
        .collect::<Vec<_>>();

    let provenance = provenance_check(computation.text(), contract, receipt);
    // Fidelity needs the authoritative result re-read by job id, which only the
    // runtime can do. Studio says so rather than implying the run was checked.
    let fidelity = CheckOutcome::Unavailable(
        "Fidelity is checked by the executor's runtime, by re-reading the result by job id."
            .to_string(),
    );

    Attestation {
        attested: missing_receipt_fields.is_empty() && provenance.passed() && fidelity.passed(),
        missing_receipt_fields,
        provenance,
        fidelity,
        stale: concept.is_stale(now),
    }
}

/// What Studio is able to say about a run.
///
/// `Attestation::attested` is the spec's full bar — provenance *and* fidelity —
/// and it is **always false here**, because fidelity means re-reading the
/// authoritative result by job id and only the executor's runtime can do that.
/// That is honest, and it is useless as a display signal: a perfect provenance
/// match would render exactly like a forged one, and a badge that never turns
/// green is a badge users stop reading.
///
/// So this states the claim a reader can actually act on, and keeps the part
/// Studio cannot check visible instead of folding it into a pass or a failure.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum AttestationVerdict {
    /// The contract could not be read: a defect in the bundle, not in the run.
    ContractUnreadable,
    /// A check Studio *can* run said no — the executed computation is not the
    /// sanctioned one, or declared receipt fields are missing. The reported
    /// number must not be trusted.
    Failed,
    /// Everything Studio can check passed. Fidelity is still outstanding, so
    /// this is deliberately not "attested" — it is the strongest claim
    /// available without the executor's runtime.
    ProvenanceEstablished,
}

/// One run's verdict, with the context a consumer needs to show it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AttestationReport {
    pub concept_id: String,
    pub concept_title: String,
    /// Absent when the contract could not be read.
    pub runtime: Option<String>,
    /// Where the sanctioned computation came from. The text is included: a
    /// reader judging a failed provenance check needs to see what *should* have
    /// run, and finding that out should not be a second errand.
    pub source: Option<ComputationSource>,
    /// Set when the contract itself is unusable. A defect in the bundle, not in
    /// the run, and reported as such rather than as a failed attestation —
    /// telling someone their run failed when the contract was never readable
    /// sends them to debug the wrong thing.
    pub contract_error: Option<ContractError>,
    /// Absent exactly when `contract_error` is set.
    pub attestation: Option<Attestation>,
    /// The claim a consumer should present. See [`AttestationVerdict`] for why
    /// this is not simply `attestation.attested`.
    pub verdict: AttestationVerdict,
}

impl AttestationReport {
    /// Whether this run cleared every check Studio can run. Never a claim of
    /// full attestation — that needs fidelity, and fidelity needs the runtime.
    pub fn provenance_established(&self) -> bool {
        matches!(self.verdict, AttestationVerdict::ProvenanceEstablished)
    }
}

/// Resolve the contract and attest one run against it.
///
/// `now` is supplied rather than read from a clock, so a verdict is a function of
/// its inputs and means the same thing when it is re-examined.
pub fn attest_run(
    root: &Path,
    concept: &Concept,
    receipt: &Receipt,
    now: Timestamp,
) -> AttestationReport {
    let mut report = AttestationReport {
        concept_id: concept.id.clone(),
        concept_title: concept.title.clone(),
        runtime: None,
        source: None,
        contract_error: None,
        attestation: None,
        verdict: AttestationVerdict::ContractUnreadable,
    };
    match resolve_computation(root, concept) {
        Ok((contract, source)) => {
            let attestation = attest(&contract, &source, concept, receipt, now);
            // Fidelity is excluded deliberately: it is `Unavailable` by
            // construction, so requiring it would make every verdict a failure
            // and tell a reader nothing. What is required is that no check
            // Studio *can* run said no.
            report.verdict = if attestation.missing_receipt_fields.is_empty()
                && attestation.provenance.passed()
            {
                AttestationVerdict::ProvenanceEstablished
            } else {
                AttestationVerdict::Failed
            };
            report.attestation = Some(attestation);
            report.runtime = Some(contract.runtime);
            report.source = Some(source);
        }
        Err(error) => report.contract_error = Some(error),
    }
    report
}

/// Compare what ran against what was stored.
///
/// The receipt field is whichever declared field holds the executed text; the
/// spec's example calls it `executed_sql`, and a non-SQL runtime will call it
/// something else, so any field whose name ends in `_sql` or is `executed` is
/// taken. Absent, the check is unavailable rather than passed.
fn provenance_check(
    stored: &str,
    contract: &ComputationContract,
    receipt: &Receipt,
) -> CheckOutcome {
    let Some((field, executed)) = receipt
        .iter()
        .find(|(key, _)| key.as_str() == "executed" || key.ends_with("_sql"))
    else {
        return CheckOutcome::Unavailable(
            "The receipt carries no executed-computation field to compare.".to_string(),
        );
    };
    if executed.trim().is_empty() {
        return CheckOutcome::Unavailable(format!("The receipt's {field} is empty."));
    }

    let stored_shape = canonicalize(stored);
    let executed_shape = canonicalize(executed);
    if stored_shape == executed_shape {
        return CheckOutcome::Passed;
    }
    // A bound parameter legitimately differs from its placeholder. Binding
    // semantics follow the runtime, which is why this looks for a value in each
    // hole rather than trying to bind the parameters itself.
    if matches_with_bound_values(&stored_shape, &executed_shape, contract) {
        return CheckOutcome::Passed;
    }
    CheckOutcome::Failed(format!(
        "The {field} does not match the stored computation. \
         An agent may supply parameter values and must not author the computation."
    ))
}

/// One bound value at the start of a canonical text: a literal, a bind marker, or
/// a call or a list of literals. A query or an expression is not a value, so
/// nothing that an agent wrote can pass as one.
static BOUND_VALUE: LazyLock<Regex> = LazyLock::new(|| {
    let number = r"[-+]?[0-9]+(?:\.[0-9]+)?(?:e[-+]?[0-9]+)?";
    let quoted = r#"'(?:[^']|'')*'|"(?:[^"]|"")*""#;
    let literal = format!("(?:{quoted}|{number}|null|true|false)");
    let list = format!("{literal}(?: ?, ?{literal})*");
    Regex::new(&format!(
        r"^(?:(?:[a-z_]+ )?(?:{quoted})|[a-z_]*[(\[] ?{list}(?: as [a-z0-9_]+)? ?[)\]]|{literal}|[@$:][a-z0-9_]+|\?)"
    ))
    .expect("valid value pattern")
});

/// Whether the executed text is the stored one with a value in place of every
/// placeholder, and the same value wherever a parameter occurs again.
fn matches_with_bound_values(stored: &str, executed: &str, contract: &ComputationContract) -> bool {
    let names: Vec<_> = contract
        .parameters
        .iter()
        .map(|parameter| regex::escape(&canonicalize(&parameter.name)))
        .collect();
    if names.is_empty() {
        return false;
    }
    let names = names.join("|");
    // The spellings of the runtimes: @year, :year, $year, ${year}, {year} and
    // {{ year }}.
    let Ok(placeholder) = Regex::new(&format!(
        r"[@$:](?<bare>{names})\b|\{{\{{ ?(?<double>{names}) ?\}}\}}|\$?\{{ ?(?<single>{names}) ?\}}"
    )) else {
        return false;
    };

    let mut values: BTreeMap<&str, &str> = BTreeMap::new();
    let mut rest = executed;
    let mut compared = 0;
    for found in placeholder.captures_iter(stored) {
        let (Some(whole), Some(name)) = (
            found.get(0),
            ["bare", "double", "single"]
                .iter()
                .find_map(|group| found.name(group)),
        ) else {
            continue;
        };
        // In `x::date` the colons cast a value to a type.
        if whole.as_str().starts_with(':') && stored[..whole.start()].ends_with(':') {
            continue;
        }
        let Some(after) = rest.strip_prefix(&stored[compared..whole.start()]) else {
            return false;
        };
        let Some(value) = BOUND_VALUE.find(after) else {
            return false;
        };
        let value = value.as_str();
        if *values.entry(name.as_str()).or_insert(value) != value {
            return false;
        }
        rest = &after[value.len()..];
        compared = whole.end();
    }
    !values.is_empty() && rest == &stored[compared..]
}

/// Reduce a computation to a comparable shape: no comments, no repeated
/// whitespace, case-folded.
///
/// Deliberately shallow. A real parser per runtime would compare more precisely,
/// but this has to be deterministic, dependency-free, and identical for every
/// runtime, and it already catches the case that matters — an agent writing its
/// own query rather than running the stored one. It compares text, so an
/// equivalent query that is written differently does not match.
pub fn canonicalize(computation: &str) -> String {
    let mut out = String::with_capacity(computation.len());
    for line in computation.lines() {
        let line = match line.find("--") {
            Some(at) => &line[..at],
            None => line,
        };
        for word in line.split_whitespace() {
            if !out.is_empty() {
                out.push(' ');
            }
            out.push_str(&word.to_ascii_lowercase());
        }
    }
    out
}
