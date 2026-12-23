//! Provenance, trust, lifecycle and the computation contract, read from real
//! files (spec sections 5, 6.2 and 10).
//!
//! These go through `read_bundle` rather than calling the field helpers, because
//! the risk is not the shape of a `Source`. It is whether a nested list reaches
//! it at all, and whether the two v0.1 fallbacks fire when the field is absent.

use okf_core::model::{Bundle, Concept, ConceptStatus, TrustTier};
use okf_core::read_bundle;
use okf_core::timestamp::Timestamp;
use std::fs;
use std::path::{Path, PathBuf};

struct Fixture(PathBuf);

impl Fixture {
    fn new(name: &str) -> Self {
        let root = std::env::temp_dir().join(format!("okf-fields-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(&root).expect("create scratch bundle");
        Self(root).with("index.md", "---\nokf_version: \"0.3\"\n---\n# Bundle\n")
    }

    fn with(self, rel: &str, text: &str) -> Self {
        let path = self.0.join(rel);
        fs::create_dir_all(path.parent().expect("parent")).expect("create parent");
        fs::write(path, text).expect("write file");
        self
    }

    fn read(&self) -> Bundle {
        read_bundle(&self.0)
    }
}

impl Drop for Fixture {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

fn concept<'a>(bundle: &'a Bundle, id: &str) -> &'a Concept {
    bundle
        .concepts
        .iter()
        .find(|concept| concept.id == id)
        .unwrap_or_else(|| panic!("no concept {id}"))
}

fn at(text: &str) -> Timestamp {
    Timestamp::parse(text).expect("timestamp")
}

#[test]
fn reads_sources_with_their_credibility_signals() {
    let bundle = Fixture::new("sources")
        .with(
            "tables/orders.md",
            r#"---
type: Table
title: Orders
sources:
  - id: ga4-schema
    resource: https://example.com/ga4
    title: GA4 BigQuery Export schema
    author: team:ga4-docs
    usage_count: 5000
    usage_window: { from: 2026-05-01, to: 2026-05-31 }
    last_modified: 2026-05-30
  - resource: all queries in BigQuery project X
usage_window: { from: 2026-06-01, to: 2026-06-30 }
---

The `events_` table is sharded daily.[^ga4-schema]

[^ga4-schema]: GA4 BigQuery Export schema
"#,
        )
        .read();
    let orders = concept(&bundle, "tables/orders");
    assert_eq!(orders.sources.len(), 2);

    let first = &orders.sources[0];
    assert_eq!(first.id.as_deref(), Some("ga4-schema"));
    assert_eq!(first.author.as_deref(), Some("team:ga4-docs"));
    assert_eq!(first.usage_count, Some(5000));
    assert_eq!(first.last_modified.as_deref(), Some("2026-05-30"));
    // A source can count over a period of its own.
    let own = first.usage_window.as_ref().expect("window of the source");
    assert_eq!(own.from.as_deref(), Some("2026-05-01"));

    // A scope descriptor is a legitimate resource even though nothing can follow it.
    assert_eq!(
        orders.sources[1].resource,
        "all queries in BigQuery project X"
    );
    assert_eq!(orders.sources[1].usage_window, None);

    let window = orders.usage_window.as_ref().expect("usage window");
    assert_eq!(window.from.as_deref(), Some("2026-06-01"));
    assert_eq!(window.to.as_deref(), Some("2026-06-30"));

    // The footnote label is a join key into sources, not prose to parse.
    assert_eq!(
        orders
            .source_by_id("ga4-schema")
            .map(|source| source.resource.as_str()),
        Some("https://example.com/ga4")
    );
    assert!(orders.source_by_id("absent").is_none());
    assert_eq!(bundle.issues, []);
}

#[test]
fn derives_trust_tiers_from_who_confirmed_it() {
    let table = |fields: &str| format!("---\ntype: Table\n{fields}\n---\n");
    let bundle = Fixture::new("trust")
        .with(
            "unverified.md",
            &table("generated: { by: agent/1, at: 2026-06-20T22:53:05Z }"),
        )
        .with(
            "machine.md",
            &table("verified:\n  - { by: process:finance-nightly, at: 2026-06-26T02:00:00Z }"),
        )
        .with(
            "human.md",
            &table(concat!(
                "verified:\n",
                "  - { by: process:finance-nightly, at: 2026-06-26T02:00:00Z }\n",
                "  - { by: human:ahormati, at: 2026-06-25T09:00:00Z }",
            )),
        )
        // One event without the list is a list with one event.
        .with(
            "bare.md",
            &table("verified: { by: human:ahormati, at: 2026-06-25T09:00:00Z }"),
        )
        .read();
    let tier = |id: &str| concept(&bundle, id).trust_tier();

    assert_eq!(tier("unverified"), TrustTier::Unverified);
    assert_eq!(tier("machine"), TrustTier::MachineConfirmed);
    assert_eq!(tier("human"), TrustTier::HumanReviewed);
    assert_eq!(tier("bare"), TrustTier::HumanReviewed);

    // Ordering is what lets a consumer prefer the more trusted of two concepts.
    assert!(TrustTier::HumanReviewed > TrustTier::MachineConfirmed);
    assert!(TrustTier::MachineConfirmed > TrustTier::Unverified);
}

#[test]
fn ignores_a_verification_from_before_the_last_change() {
    let table = |generated: &str, verified: &str| {
        format!("---\ntype: Table\ngenerated: {{ by: agent/1, at: {generated} }}\nverified:\n{verified}---\n")
    };
    let human = "  - { by: human:sam, at: 2026-06-25T09:00:00Z }\n";
    let bundle = Fixture::new("current")
        .with("before.md", &table("2026-06-25T09:00:01Z", human))
        .with("equal.md", &table("2026-06-25T09:00:00Z", human))
        // 10:30 at +02:00 is before 09:00 UTC, although the text sorts after it.
        .with("offset.md", &table("2026-06-25T10:30:00+02:00", human))
        // A newer check by a program does not renew the older one by a person.
        .with(
            "renewed.md",
            &table(
                "2026-07-01T00:00:00Z",
                &format!("{human}  - {{ by: process:nightly, at: 2026-07-02T02:00:00Z }}\n"),
            ),
        )
        .with(
            "unreadable.md",
            &table(
                "2026-06-20T00:00:00Z",
                "  - { by: human:sam, at: last week }\n",
            ),
        )
        // A change date that nobody can read does not show that the event is new.
        .with("unreadable-change.md", &table("last week", human))
        .with("unreadable-list.md", &table("[2026-06-20]", human))
        // Without a change date, nothing says that the event is outdated.
        .with(
            "undated.md",
            &format!("---\ntype: Table\nverified:\n{human}---\n"),
        )
        .read();
    let tier = |id: &str| concept(&bundle, id).trust_tier();

    assert_eq!(tier("before"), TrustTier::Unverified);
    assert_eq!(tier("equal"), TrustTier::HumanReviewed);
    assert_eq!(tier("offset"), TrustTier::HumanReviewed);
    assert_eq!(tier("renewed"), TrustTier::MachineConfirmed);
    assert_eq!(tier("unreadable"), TrustTier::Unverified);
    assert_eq!(tier("unreadable-change"), TrustTier::Unverified);
    assert_eq!(tier("unreadable-list"), TrustTier::Unverified);
    assert_eq!(tier("undated"), TrustTier::HumanReviewed);

    // The outdated event stays in the model, marked as such.
    let renewed: Vec<_> = concept(&bundle, "renewed")
        .verified
        .iter()
        .map(|event| (event.by.as_str(), event.current))
        .collect();
    assert_eq!(renewed, [("human:sam", false), ("process:nightly", true)]);
}

#[test]
fn falls_back_to_v01_timestamp_and_citations() {
    let bundle = Fixture::new("v01")
        // A v0.1 concept: `timestamp` instead of `generated`, and provenance in a
        // `# Citations` body section instead of `sources`.
        .with(
            "legacy.md",
            r#"---
type: Table
title: Legacy
timestamp: 2026-01-15T10:00:00Z
---

Body.

# Citations

- [Revenue recognition policy](https://wiki.example/finance)
- internal interview, 2026-01-10

# Notes

- not a citation
"#,
        )
        .with(
            "modern.md",
            r#"---
type: Table
title: Modern
timestamp: 2026-01-15T10:00:00Z
generated: { by: reference_agent/gemini-2.5-pro, at: 2026-06-20T22:53:05Z }
sources:
  - resource: https://example.com/authoritative
---

# Citations

- this legacy list must be ignored when sources is present
"#,
        )
        .read();

    let legacy = concept(&bundle, "legacy");
    assert_eq!(legacy.changed_at.as_deref(), Some("2026-01-15T10:00:00Z"));
    assert_eq!(legacy.sources.len(), 2);
    assert_eq!(legacy.sources[0].resource, "https://wiki.example/finance");
    assert_eq!(
        legacy.sources[0].title.as_deref(),
        Some("Revenue recognition policy")
    );
    // A citation that is not a link keeps its text as the resource rather than
    // being dropped: it is still a scope descriptor a human can follow.
    assert_eq!(legacy.sources[1].resource, "internal interview, 2026-01-10");

    // generated.at wins over the legacy timestamp, and declared sources win over
    // the legacy list.
    let modern = concept(&bundle, "modern");
    assert_eq!(modern.changed_at.as_deref(), Some("2026-06-20T22:53:05Z"));
    assert_eq!(modern.sources.len(), 1);
    assert_eq!(
        modern.sources[0].resource,
        "https://example.com/authoritative"
    );
}

#[test]
fn reads_lifecycle_and_compares_staleness_with_a_moment() {
    let table = |fields: &str| format!("---\ntype: Table\n{fields}\n---\n");
    let bundle = Fixture::new("lifecycle")
        .with("draft.md", &table("status: draft"))
        .with("deprecated.md", &table("status: deprecated"))
        .with("day.md", &table("stale_after: 2026-09-23"))
        .with(
            "moment.md",
            &table("stale_after: 2026-09-23T10:00:00-05:00"),
        )
        .with("unreadable.md", &table("stale_after: 90d"))
        .with("absent.md", &table("title: Absent"))
        .with("unknown.md", &table("status: retired"))
        .read();
    let status = |id: &str| concept(&bundle, id).status.clone();
    assert_eq!(status("draft"), ConceptStatus::Draft);
    assert_eq!(status("deprecated"), ConceptStatus::Deprecated);
    assert_eq!(status("absent"), ConceptStatus::Stable);
    assert_eq!(status("unknown"), ConceptStatus::Other("retired".into()));

    // A day starts at midnight in UTC, and the moment itself is already stale.
    let day = concept(&bundle, "day");
    assert!(!day.is_stale(at("2026-09-22T23:59:59Z")));
    assert!(day.is_stale(at("2026-09-23")));
    let moment = concept(&bundle, "moment");
    assert!(!moment.is_stale(at("2026-09-23T14:59:59Z")));
    assert!(moment.is_stale(at("2026-09-23T15:00:00Z")));
    assert_eq!(moment.stale_at, Some(1_790_175_600_000));

    // A date that nobody can read promises nothing.
    let unreadable = concept(&bundle, "unreadable");
    assert!(unreadable.is_stale(at("2026-01-01")));
    assert_eq!(unreadable.stale_after.as_deref(), Some("90d"));
    assert_eq!(unreadable.stale_at, None);
    assert!(!concept(&bundle, "absent").is_stale(at("2099-01-01")));

    // "Still meant to be used" folds both signals together.
    assert!(day.is_current(at("2026-09-22")));
    assert!(!day.is_current(at("2026-09-23")));
    assert!(!concept(&bundle, "deprecated").is_current(at("2026-01-01")));
    assert!(!concept(&bundle, "unknown").is_current(at("2026-01-01")));
}

#[test]
fn resolves_path_fields_as_edges_of_the_graph() {
    let bundle = Fixture::new("paths")
        .with(
            "metrics/old.md",
            concat!(
                "---\ntype: Metric\nstatus: deprecated\nsuperseded_by: new.md\n",
                "resource: ../sql/old.sql\n",
                "sources:\n",
                "  - resource: /policies/margin.md\n",
                "  - resource: https://example.com\n",
                "---\n",
                "See [the query](../sql/old.sql), [the queries](../sql/) and [the policy](/policies/margin.md).\n",
            ),
        )
        .with("metrics/new.md", "---\ntype: Metric\n---\n")
        .with("policies/margin.md", "---\ntype: Policy\n---\n")
        .with("sql/old.sql", "SELECT 1\n")
        .read();
    assert_eq!(bundle.issues, []);

    let old = concept(&bundle, "metrics/old");
    let fields: Vec<_> = old
        .path_fields
        .iter()
        .map(|entry| {
            (
                entry.field.as_str(),
                entry.path.as_str(),
                entry.concept_id.as_deref(),
            )
        })
        .collect();
    assert_eq!(
        fields,
        [
            ("resource", "sql/old.sql", None),
            ("superseded_by", "metrics/new.md", Some("metrics/new")),
            (
                "sources[0].resource",
                "policies/margin.md",
                Some("policies/margin")
            ),
        ]
    );
    // The body comes first, and a concept that both name is one edge.
    assert_eq!(old.links, ["policies/margin", "metrics/new"]);
    assert_eq!(concept(&bundle, "metrics/new").cited_by, ["metrics/old"]);
}

#[test]
fn lists_the_files_that_any_text_links_to() {
    let bundle = Fixture::new("linked-files")
        .with(
            "metrics/revenue.md",
            concat!(
                "---\ntype: Metric\n---\n",
                "[The query](../sql/revenue.sql), [the queries](../sql/), [again](/sql/revenue.sql), ",
                "[cost](cost.md), [gone](../sql/gone.sql) and [out](../../secret.txt).\n",
            ),
        )
        .with("metrics/cost.md", "---\ntype: Metric\n---\n")
        .with("metrics/index.md", "* [Checker](../checks/run.py) - by hand\n")
        .with("log.md", "# Log\n\n## 2026-06-30\n\n* Added [the notes](notes.txt).\n")
        .with("sql/revenue.sql", "SELECT 1\n")
        .with("checks/run.py", "")
        .with("notes.txt", "")
        .with("unused.txt", "")
        .read();
    assert_eq!(
        bundle.linked_files,
        ["checks/run.py", "notes.txt", "sql", "sql/revenue.sql"]
    );
}

#[test]
fn keeps_what_a_field_cannot_hold() {
    let bundle = Fixture::new("leftovers")
        .with(
            "a.md",
            concat!(
                "---\ntype: Table\nstatus: deprecated\nsuperseded_by: [b, c]\n",
                "runtime: bigquery\nowner: data\n---\n",
            ),
        )
        .read();
    let a = concept(&bundle, "a");
    assert_eq!(a.superseded_by, None);
    // A `runtime` is only part of a contract on an attested computation.
    assert_eq!(a.computation, None);
    assert_eq!(
        serde_json::to_value(&a.extra).expect("json"),
        serde_json::json!({
            "owner": "data",
            "runtime": "bigquery",
            "superseded_by": ["b", "c"],
        })
    );
}

#[test]
fn reads_an_attested_computation_contract() {
    let bundle = Fixture::new("attested")
        .with(
            "computations/revenue.md",
            r#"---
type: Attested Computation
title: Revenue for fiscal year
description: Recognized revenue for a fiscal year.
status: stable
runtime: bigquery
parameters:
  - { name: year, type: integer, required: true }
  - { name: region, type: string }
computation: lib/revenue.sql
executor:
  resource: /skills/run-on-bq.md
  receipt: [job_id, executed_sql, result]
attester:
  resource: /attesters/revenue.py
verified: { by: human:ahormati, at: 2026-06-25T09:00:00Z }
stale_after: 2026-09-23
---
"#,
        )
        .with("computations/lib/revenue.sql", "SELECT 1\n")
        .with("skills/run-on-bq.md", "---\ntype: Skill\n---\n")
        .with("attesters/revenue.py", "")
        .read();
    assert_eq!(bundle.issues, []);

    let revenue = concept(&bundle, "computations/revenue");
    assert!(revenue.is_attested_computation());
    let contract = revenue.computation.as_ref().expect("contract");
    assert_eq!(contract.runtime, "bigquery");
    assert_eq!(contract.computation.as_deref(), Some("lib/revenue.sql"));

    assert_eq!(contract.parameters.len(), 2);
    assert_eq!(contract.parameters[0].name, "year");
    assert_eq!(
        contract.parameters[0].parameter_type.as_deref(),
        Some("integer")
    );
    assert!(contract.parameters[0].required);
    // Absent `required` means optional: treating it as required would refuse
    // runs the contract permits.
    assert!(!contract.parameters[1].required);

    let executor = contract.executor.as_ref().expect("executor");
    assert_eq!(executor.receipt, ["job_id", "executed_sql", "result"]);
    let resolved = |field: &str| revenue.path_field(field).map(|entry| entry.path.as_str());
    assert_eq!(
        resolved("computation"),
        Some("computations/lib/revenue.sql")
    );
    assert_eq!(resolved("executor.resource"), Some("skills/run-on-bq.md"));
    assert_eq!(resolved("attester.resource"), Some("attesters/revenue.py"));
    assert_eq!(revenue.links, ["skills/run-on-bq"]);
}

#[test]
fn reads_the_metadata_of_the_bundle() {
    let bundle = Fixture::new("metadata")
        .with(
            "index.md",
            concat!(
                "---\nokf_version: \"0.3\"\ntitle: Acme retail\n",
                "description: Revenue and margin.\nlicense: Apache-2.0\nowner: data\n---\n",
                "# Another heading\n",
            ),
        )
        .read();
    assert_eq!(bundle.name, "Acme retail");
    assert_eq!(bundle.description.as_deref(), Some("Revenue and margin."));
    assert_eq!(bundle.license.as_deref(), Some("Apache-2.0"));
    assert_eq!(bundle.extra.keys().collect::<Vec<_>>(), ["owner"]);
    assert!(Path::new(&bundle.root).is_absolute());
}
