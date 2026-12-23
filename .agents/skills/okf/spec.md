# OKF v0.3 reference

A distillation of the Open Knowledge Format v0.3. The section numbers are those of the [specification](https://github.com/open-knowledge-format/open-knowledge-format/blob/main/SPEC.md), so a cross-check lands in the right place. MUST, SHOULD, and MAY carry their RFC 2119 force. Where the two disagree, the specification wins.

OKF represents knowledge as a **bundle**, a directory tree of Markdown files with YAML frontmatter. It has no schema registry, no central authority, and no required tools. If you can read a file you can read OKF, and if you can clone a repository you can ship it.

**If you know an earlier version**, start with [section 13](#13-changes-from-v02). Two rules changed what an existing value means: a path field without a leading `/` counts from the directory of its file, and a confirmation counts only while it is as recent as the content.

## 1. Motivation

Agents write and maintain a knowledge corpus continuously. A reader of such a corpus has five questions that Markdown alone does not answer, and each one has its fields:

| Question | Name | Fields |
| --- | --- | --- |
| What was this made from? | provenance | `sources` |
| Who wrote it, and who confirmed it? | trust | `generated`, `verified` |
| Is it still true? | freshness | `stale_after` |
| Is it the current version? | lifecycle | `status`, `superseded_by` |
| Was this number made the sanctioned way? | attestation | the type `Attested Computation` |

OKF standardizes this small set of conventions and leaves everything else to the producer. It does not define a taxonomy of types, prescribe storage or serving, replace schemas such as Avro or OpenAPI (it refers to them), or specify how the code of an executor or attester is packaged.

## 2. Terminology

`Bundle`
: A self-contained directory tree of knowledge documents. The unit of distribution.

`Bundle root`
: The top directory. Paths that start with `/` count from it. An `index.md` with frontmatter marks it when the bundle sits inside a larger repository.

`Concept`
: One Markdown document, one unit of knowledge. It describes an asset (a table, an API), an idea (a metric, a process), or something in between.

`Concept ID`
: The path of the file in the bundle without `.md`, for example `tables/orders`.

`Asset`
: A file whose name does not end in `.md`, such as an image or attester code. Not a concept.

`Path field`
: A frontmatter field whose value is a path or a URI (section 6.2).

`Actor`
: A string that says who or what did something (section 7).

`Trust tier`
: The level that a reader calculates from the current `verified` events (section 5.3).

`Extension key`
: A frontmatter key that OKF does not define (section 4.1).

`Producer`, `Consumer`
: Whoever writes a bundle, and whoever reads one: a person, an agent, a UI, an index, a program.

## 3. Bundle structure

```
bundle/
  index.md         optional: directory listing, and metadata of the bundle at the root
  log.md           optional: history of changes
  <concept>.md     a concept
  <asset>          optional: an image, code, or another file
  <directory>/     groups concepts, with its own index.md
```

The directories help people and agents to navigate. The relationships between concepts are links (section 6), which cross the directories freely. A bundle ships as a git repository (recommended), an archive, or a directory in a larger repository.

### 3.1 Reserved filenames

`index.md` (section 8) and `log.md` (section 9) have their meaning at every level. They are never concepts, whatever frontmatter they contain. OKF has no file for tags: a reader that wants a tag view scans the frontmatter.

### 3.2 Which files are concepts

1. A `.md` file that is not reserved and has frontmatter with a non-empty `type` is a concept.
2. A `.md` file without frontmatter, or without `type`, is not a concept. Readers skip it. It does not affect conformance, and a validator SHOULD warn about it. A bundle can therefore contain `README.md`, `AGENTS.md`, or `SKILL.md`.
3. Any other file is an asset. A link or a path field MAY lead to it, and a body MAY embed it as an image.
4. Files and directories whose names start with `.` are not part of the bundle.
5. Readers stay under the bundle root and do not follow symbolic links that leave it.

## 4. Concept documents

A concept is a UTF-8 file: a YAML frontmatter block, then a Markdown body. The syntax rules make sure that every tool reads the same values:

- The first line MUST be exactly `---`, and the block ends at the next line that is exactly `---`.
- The block MUST parse as a YAML 1.2 mapping with the core schema.
- Producers MUST NOT write a key twice, and SHOULD NOT use custom YAML tags.
- Producers SHOULD quote values that look like numbers or booleans, for example `okf_version: "0.3"`.
- A producer that edits a file SHOULD NOT re-serialize values that it did not change.

### 4.1 Frontmatter

| Field | Meaning |
| --- | --- |
| `type` | **Required**, the only field that always is. A short string for the kind of concept, such as `BigQuery Table`, `Metric`, or `Playbook`. There is no registry, and readers MUST accept a type that they do not know. |
| `title` | The display name. Without it, a reader MAY derive one from the filename. |
| `description` | One sentence about the concept. Index generators, search results, and previews use it. |
| `resource` | The URI of the asset that the concept describes. An abstract idea has none. |
| `tags` | A YAML list of short strings. |

Section 5 adds the provenance, trust, and lifecycle families, and section 10 the computation fields.

**Extensions.** Producers MAY add keys at any level, also inside a `sources` entry, `generated`, or `executor`. Readers MUST NOT reject a key that they do not know, and a producer that edits a file MUST keep it. Future versions will not define a key that starts with `x-`, so producers SHOULD name their own keys `x-<producer>-<name>`, for example `x-acme-owner`.

### 4.2 Body

The body is CommonMark with GitHub tables and `[^label]` footnotes. Producers SHOULD NOT depend on other extensions. No section is required. Three headings have a conventional meaning: `# Schema` (the columns or fields of an asset), `# Examples` (concrete usage), and `# Computation` (section 10.3).

To attribute one claim, use a footnote whose label is the `id` of a source (section 5.1). Do not write a list of citations in the body.

## 5. Provenance, trust, and lifecycle

Every family is optional. An absent family has a meaning too, because it is what tells an unverified concept from a verified one. Readers never reject a concept over it.

**Timestamps.** `generated.at`, `verified[].at`, `stale_after`, `sources[].last_modified`, `usage_window.from`, and `usage_window.to` have one of two forms from RFC 3339:

| Form | Example | Meaning |
| --- | --- | --- |
| Date-time with an offset | `"2026-06-30T14:00:00Z"` | That instant |
| Date only | `"2026-06-30"` | The start of that day in UTC |

A date-time without an offset is not valid. Producers SHOULD write the date-time form for `generated.at` and `verified[].at`, because readers compare the two. Readers accept quoted strings and native YAML timestamps.

### 5.1 `sources`

```yaml
sources:
  - id: ga4-schema
    resource: https://developers.google.com/analytics/bigquery/export-schema
    title: GA4 BigQuery Export schema
    author: "team:ga4-docs"
    usage_count: 5000
    last_modified: "2026-05-30T00:00:00Z"
usage_window: { from: "2026-06-01T00:00:00Z", to: "2026-06-30T00:00:00Z" }
```

| Key | Meaning |
| --- | --- |
| `resource` | **Required** in an entry. Something a reader can follow (a URL, or a path in the bundle), or a description of a scope that it cannot, such as `all queries in BigQuery project X`. |
| `id` | A stable key that footnotes refer to. SHOULD be present when the body cites the source. |
| `title` | A label for people. |
| `author` | Who made the source, as an actor. A signal of authority. |
| `usage_count` | How often `resource` was used during `usage_window`. A signal of life. Compare it by order of magnitude, not as a ranking across kinds of use. |
| `last_modified` | When the source itself last changed. Not the same as `generated.at`. |

`usage_window` stands beside `sources` and applies to every count. An entry MAY have its own. OKF stores these signals and no score, because a score is subjective, is not portable, and goes stale.

Links and path fields also express lineage: when a source is another concept of the bundle, a reader MAY follow the sources of that concept in turn.

**One claim, one source.** The label of the footnote is the join key:

```markdown
The `events_` table is sharded daily as `events_YYYYMMDD`.[^ga4-schema]

[^ga4-schema]: GA4 BigQuery Export schema
```

Readers match the label to an `id` and do not parse the text of the footnote. A key survives a reordered list, and a position would not.

### 5.2 `generated` and `verified`

```yaml
generated: { by: reference_agent/gemini-2.5-pro, at: "2026-06-20T22:53:05Z" }
verified:
  - { by: "human:ahormati", at: "2026-06-25T09:00:00Z" }
  - { by: "process:finance-nightly", at: "2026-06-26T02:00:00Z" }
```

- `generated.by`: **required** in `generated`. The actor that wrote the content.
- `generated.at`: the last *meaningful* change. Formatting, whitespace, and link repair do not move it.
- `verified`: a list of events. Each event needs both `by` and `at`, and readers ignore one that lacks either. One event MAY stand alone as a mapping without the list.

The two are separate because whoever wrote a concept is not necessarily whoever confirmed it.

### 5.3 Trust tiers

An event is **current** when its `at` is equal to or later than `generated.at`, or when `generated` is absent. Readers MUST calculate the tier only from current events:

| Current events | Tier |
| --- | --- |
| none | **unverified** |
| from non-`human:` actors only | **machine-confirmed** |
| at least one from `human:<id>` | **human-reviewed** |

When an agent rewrites a concept after a review, the reviewer did not read the new text, and the concept is unverified until somebody confirms it again. Earlier events stay in the file as history, and readers MAY show them as such. A tier is advice, not access control.

### 5.4 `status` and `superseded_by`

- `draft`: not reviewed, possibly incomplete.
- `stable`: ready to use. An absent `status` means this.
- `deprecated`: kept for links and history, not current.

Any other value is not `stable`. Readers that filter for current knowledge leave the concept out and SHOULD show the raw value.

`superseded_by` is one path to the concept that replaces this one. It has a meaning only with `status: deprecated`, and readers that look for current knowledge SHOULD follow it.

To retire a concept, keep the file and set `status: deprecated`, plus `superseded_by` when there is a replacement. To move or rename one, leave a short deprecated concept at the old path that points to the new one, so that links and stored references keep working.

### 5.5 `stale_after`

An absolute instant. A concept is stale when `now >= stale_after`. Stale means "check it again", not "false".

- Leave the key out when no review date is known. Do not invent one.
- A value that a reader cannot parse is never fresh.

## 6. Links and paths

Links in a body and path fields in the frontmatter resolve by the same rules:

1. A value with a URI scheme, such as `https:`, is an absolute URL.
2. A value that starts with `/` counts from the bundle root.
3. Any other value counts from the directory of the file that contains it.

Both forms inside the bundle are valid, and readers MUST resolve both. The specification recommends neither. A value that leads out of the bundle root is external, and readers MUST NOT read it from the local file system. Values are URI references: percent-encode a space (`my%20concept.md`). Paths are case-sensitive, and two of them SHOULD NOT differ only by case.

### 6.1 Links between concepts

A link from A to B asserts a directed relationship without a type. The text around it says which kind: joins with, depends on, replaces. Only `[text](target)` and reference-style links count. `[[wikilinks]]` do not.

A link refers to a concept when its target, without a `#fragment`, is a concept file. A link to an asset, a directory, or an `index.md` is valid but refers to no concept. Readers MUST accept a broken link. It can stand for knowledge that nobody has written yet.

### 6.2 Path fields

`resource`, `sources[].resource`, `superseded_by`, `computation`, `executor.resource`, and `attester.resource`. A `sources[].resource` that describes a scope is not a path.

In a bundle that declares version 0.2 or earlier, or no version, readers MAY try the bundle root when a value without a leading `/` does not resolve from its file.

### 6.3 `references/`

A conventional directory for copies of external material, run instructions, and code. The name has no other effect.

### 6.4 The bundle graph

The graph has two kinds of directed edges: a link from one concept to another, and a path field that leads to a concept.

## 7. Actors

`generated.by`, `verified[].by`, and `sources[].author` name an actor in one of two forms:

| Form | For | Example |
| --- | --- | --- |
| `<producer>/<version>` | an agent or a tool | `reference_agent/gemini-2.5-pro` |
| `human:<id>` | a person | `human:ahormati` |
| `team:<id>` | a group of people | `team:finance-fpa` |
| `process:<id>` | an automated process | `process:finance-nightly` |

Producers MAY use other schemes, and readers MUST accept them as non-human. Only `human:` gives the human-reviewed tier, so producers MUST use it for what a person wrote or confirmed. A `team:` that confirms gives machine-confirmed, because the name does not say who did the check.

## 8. Index files

An `index.md` MAY be in any directory. It lists the content, so that a reader can decide where to go without opening every file:

```markdown
# Tables

* [Orders](orders.md) - One row per completed customer order.
* [Archive](archive/) - Tables that nothing writes to anymore.
```

Entries SHOULD carry the `description` of the concept. Producers MAY generate the file, and readers MAY build one where it is missing. An index below the root has **no frontmatter**.

### 8.1 Bundle metadata

The `index.md` at the bundle root MAY have frontmatter, and SHOULD exist with an `okf_version`:

```yaml
okf_version: "0.3"
title: Acme retail analytics
description: Tables, metrics, and sanctioned computations for Acme retail. Use it for sales and margin questions.
license: CC-BY-4.0
```

- `description`: the scope of the bundle and when to use it. An agent with many bundles selects one by this sentence.
- `license`: an SPDX expression, or a path to a license file in the bundle.

Extension keys are allowed. A producer that regenerates the root index MUST keep this frontmatter.

## 9. Log files

A `log.md` MAY be at any level and records the history of that scope: entries grouped by date, newest date first, each date a `## YYYY-MM-DD` heading. The bold word at the start of an entry (`**Creation**`, `**Update**`, `**Deprecation**`) is a convention. A log has **no frontmatter**.

This skill also treats a log as append-only. That is its own practice, proposed upstream in [knowledge-catalog#188](https://github.com/GoogleCloudPlatform/knowledge-catalog/pull/188), and not a rule of the format. The `log` command in [commands.md](./commands.md) has the details.

## 10. Attested computations

A concept of the type `Attested Computation` says what a value means and holds the sanctioned way to compute it. A reader can then check that a run used that computation, and not a query that an agent wrote. OKF records the computation and the means to check it. It runs nothing.

### 10.1 A concept of its own

Each computation is one concept, and whatever needs the value links to it. The runtime gives the parameters their meaning, several concepts can use one computation, and each computation has its own confirmations and its own review date.

### 10.2 Contract fields

| Field | Meaning |
| --- | --- |
| `runtime` | **Required** for this type. How to run the computation, and so what the parameters mean: `bigquery`, `postgres`, `dbt`, `python`, `Looker`. |
| `parameters` | The holes that an agent may fill. Each entry needs `name` and `type`. `required` defaults to `false`. Common types: `string`, `integer`, `number`, `boolean`, `date`, `timestamp`. |
| `computation` | A path to a file with the computation, instead of a code block in the body. |
| `executor` | `resource` leads to run instructions or code. `receipt` lists the fields that a run must return as evidence, such as a job ID and the SQL that ran. |
| `attester` | `resource` leads to deterministic code, no LLM, that takes a receipt and returns a verdict. |

Readers MUST NOT show a value as attested when the concept has no `runtime` or no `attester`.

### 10.3 The computation

Give it in one of two ways, never both: **inline**, as exactly one fenced code block in the section with the heading `Computation`, or as a **file** in `computation`. A reader takes the file if the field is present. Otherwise it takes the first code block of the section, at any heading level. If there is neither, the concept is not attestable.

An agent MAY only supply values for the declared `parameters`. It MUST NOT write or edit the computation. The attester binds the computation again on its own and compares the result with what ran.

### 10.4 Concepts that use a computation

A metric or an overview stays readable prose and links to one computation for each figure.

### 10.5 How a reader uses one (informative)

1. **Discover** the concept by its type, or by a link.
2. **Load** the contract and the computation.
3. **Parameterize** with values for the declared parameters.
4. **Execute** through the executor, which returns a receipt.
5. **Attest.** The attester returns `ok` and an optional `reason`. It checks provenance (what ran is the computation bound with these values) and fidelity (the value on display matches the source of the receipt, read again).
6. **Gate.** Do not show a value whose attestation failed. Warn when the computation is stale.

None of this is stored in the bundle.

### 10.6 Verification and attestation

`verified` confirms that the *definition* matches the policy: per document, slow, in the bundle. Attestation confirms that one *run* made the value in the sanctioned way: per call, at runtime, not in the bundle. Each can hold without the other, so OKF needs both.

## 11. Conformance

### 11.1 Bundle

A bundle conforms to v0.3 when:

1. each frontmatter block in a `.md` file parses as a YAML mapping, and
2. each `index.md` and `log.md` follows sections 8 and 9.

A `.md` file without `type` does not break conformance. It is not a concept, so its content is invisible to readers.

### 11.2 Readers

Readers:

- MUST resolve both forms of links and path fields, and MUST NOT read outside the bundle root.
- MUST NOT treat `index.md` or `log.md` as concepts.
- MUST NOT reject a bundle over missing optional fields, unknown types, unknown keys, broken links, or missing indexes.
- MUST calculate trust tiers only from current events, and SHOULD calculate staleness only from `stale_after`.
- MUST NOT treat a `stale_after` that does not parse as fresh.
- MUST NOT show a value as attested without `runtime` and `attester`, and SHOULD show a failed attestation instead of dropping it.

Values of an unexpected shape:

1. Null, an empty string, and an empty list are the same as an absent key.
2. Where a field is a list (`tags`, `sources`, `verified`, `parameters`), one item counts as a list of one. A scalar `tags` is one tag, not split at commas.
3. Readers ignore an entry without its required key, and SHOULD warn.
4. A value outside a vocabulary is kept, and readers MAY warn.

The bundle stays conformant in all four cases.

## 12. Versioning

Versions are `<major>.<minor>`. Before 1.0, a minor version MAY break something, and its list of changes says what and how to fall back. From 1.0, only a major version can. A bundle declares its version in `okf_version` (section 8.1), and a reader that does not know the version SHOULD do its best and SHOULD NOT refuse.

### 12.1 Earlier versions

For a bundle that declares 0.2 or earlier, or no version, readers MAY resolve a bare path field from the bundle root (section 6.2) and use the v0.1 fallbacks below.

### 12.2 Deferred

Wire formats for receipts and verdicts, the interface and the sandbox of an attester, caches of attestations, templates for semantic layers, typed relationships, validity windows, and an event for a refuted claim. Do not invent these as if they were OKF. Extension keys are the place to try one.

## 13. Changes from v0.2

Two changes break something:

| v0.2 | v0.3 | Fallback |
| --- | --- | --- |
| The examples wrote path fields from the bundle root without a `/` | Such a path counts from the directory of its file. Write `/references/x.sql` for the root | Readers MAY try the root in a bundle that declares 0.2 or earlier |
| Every `verified` event counted for the tier | Only events that are as recent as `generated.at` count | None needed. A tier can only go down |

New and optional: `superseded_by`; `title`, `description`, and `license` for the bundle; and extension keys at every level with the reserved prefix `x-`.

Made precise:

- A `.md` file without `type` is not a concept, and no longer breaks conformance (3.2).
- YAML 1.2, exact `---` lines, no duplicate keys (4).
- A timestamp is a date-time with an offset, or a date that means the start of the day in UTC (5).
- An unknown `status` is not current (5.4). Stale means "check again" (5.5).
- The specification no longer recommends `/` links over relative ones (6).
- A path field that leads to a concept is an edge of the graph (6.4).
- `team:` is a defined actor scheme, and other schemes are allowed (7).
- `log.md` has no frontmatter (9).

### Changes from v0.1 to v0.2

| v0.1 | Since v0.2 | Fallback |
| --- | --- | --- |
| `timestamp` | `generated: { by, at }` | Readers MAY use `timestamp` when `generated` is absent |
| A `# Citations` section in the body | `sources` in the frontmatter, cited by footnotes | Readers MAY still parse the section |

The `migrate` command in [commands.md](./commands.md) has the steps for both.

## Reference implementations

The [repository of the specification](https://github.com/open-knowledge-format/open-knowledge-format) also has a producer agent that documents a BigQuery dataset, a viewer that renders a bundle as an HTML graph, two agent skills (`okf-generate`, `okf-consume`) with a validator in Python, and four sample bundles: GA4, Stack Overflow, Bitcoin, and Acme Retail. Acme Retail is the one to study for attested computations, source signals, and a deprecated metric.

OKF has moved twice. `GoogleCloudPlatform/knowledge-catalog` still holds the v0.2 text and the older discussions, and `GoogleCloudPlatform/open-knowledge-format` came between. Neither is the current specification.
