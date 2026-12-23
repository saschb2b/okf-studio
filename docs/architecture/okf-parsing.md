---
type: Reference
title: OKF Parsing
description: How a bundle root is turned into concepts, resolved links, backlinks, and an index tree.
tags: [architecture, parsing, links]
generated: { by: claude/opus-5.6, at: 2026-12-23T05:06:00Z }
---

# Pipeline

The [Rust core](tech-stack.md) reads the selected [bundle root](bundle-detection.md) by the rules of [OKF 0.3](../reference/okf-spec-summary.md). It can send an [early index preview](performance.md) before building the full [data model](data-model.md).

1. **List the files.** Names that start with a dot, build directories and the paths in [`.okfignore`](../features/ignore-rules.md) do not belong to the bundle. A later rule can bring back a file in an excluded directory. Every link is resolved against this list, and the parser opens nothing outside it.
2. **Split frontmatter and body.** The block sits between two lines that are exactly `---`, and a YAML 1.2 parser reads it. A block that is not valid YAML still yields the keys that can be recognized, so the page stays readable. The [validator](../features/validation.md) reports what is wrong with it.
3. **Keep the concepts.** A `.md` file with a `type` is a concept, except for the reserved `index.md` and `log.md`. Its ID is its path without `.md`, so `tables/orders.md` becomes `tables/orders`. A file without a `type` is reported and not shown.
4. **Promote the known keys.** The keys that OKF defines for a concept become typed fields. The root `index.md` has its own set: `okf_version`, `title`, `description`, `license`, and `odsf_version` of the design-system profile. Every other key goes to `extra`, even when the other set knows its name.
5. **Resolve links and path fields.** A CommonMark parser finds the links in every form that Markdown allows, so link-shaped text inside code is not a link. A path field is a frontmatter value that names something in the bundle, such as `superseded_by`. Both follow the same steps:
   - A value with a scheme, or one that starts with `//`, is a URL and leaves the bundle.
   - The fragment and the query are cut off, and percent-encoding is decoded. Malformed percent sequences stay as they are.
   - A value that starts with `/` starts at the bundle root. Any other value starts at the directory of its file.
   - The result is compared with the file list, including upper and lower case. It leads to a concept, to another file or directory, or to nothing. Only the last one is broken.
   - A path that leaves the bundle root is not followed.
   - In a bundle that declares OKF 0.2 or earlier, or no version, a path field that finds nothing is tried again from the bundle root.
6. **Build the graph.** A link or a path field that leads to a concept is a directed edge. The inverted edges tell each concept who [cites it](../features/concept-reader.md). A broken link stays on the page and creates no edge.
7. **Read the indexes.** Each `index.md` becomes sections and entries for the [navigation](../features/navigation.md) sidebar. An entry leads to a concept, a directory or a file, and a link to the `index.md` of a directory leads to the directory. A directory without an `index.md` gets a generated one.
8. **Read the log.** A `log.md` in the bundle root becomes dated entries for the [log view](../features/log-view.md).

# Compatibility report

After parsing, the same pure core can derive a bounded compatibility report without changing the bundle. Each finding carries a stable rule ID, parser/link/index/extension category, exact file, level, and basis. OKF conformance errors and warnings retain their validator meaning. Portability advice, such as replacing a resolved bundle-absolute link with a relative target, remains advisory. Preserved root and concept producer fields are informational and include no repair.

Portability findings can name both an authored destination and a suggested relative link. The [compatibility report](../features/compatibility-clinic.md) leaves the source file unchanged.

# Attested computations

A concept with the type `Attested Computation` exists for one purpose. A consumer can verify that a reported number came from the approved computation, not from an agent writing plausible SQL. Studio does the part of that it can do honestly, and reports the rest as unavailable rather than as passed.

It **resolves** the computation: the file that `computation` names, else the first code block in the section with the heading `Computation`. It does not take the first code block of the page, because a concept may show an example query in its prose. When a concept has both a file and a block, the file counts and [validation](../features/validation.md) reports it.

It **checks the receipt's shape** against the fields `executor.receipt` declares, because an attester cannot inspect evidence a run never returned.

It **checks provenance**: the executed text against the stored computation, canonicalized to ignore comments, repeated whitespace and case. This is the check that catches agent-authored SQL. It needs no database and no code execution, which is why it belongs in a reader.

A parameter in the stored text may hold one value in the executed text: a literal, a bind marker, or a call or list of literals. The same parameter must hold the same value everywhere, and everything around the values must be the stored text. Studio looks for a value in each place rather than binding the parameters itself, because binding follows the runtime. It knows the placeholders `@year`, `:year`, `$year`, `${year}`, `{year}` and `{{ year }}`. Other template code, such as `{{ var('year') }}` in dbt, is compared as plain text, so a run of such a computation does not pass.

The comparison is between texts. An equivalent query that is written in another way does not pass, and a match is not a proof that the result was reported correctly.

It does **not execute** the executor or the attester. A reader should not run arbitrary code out of a bundle, and the spec puts the executor outside the bundle for the same reason. It does **not check fidelity** (re-reading the authoritative result by job id, which only the runtime can do) and reports that as `Unavailable`, never `Passed`. A run with an unavailable check is not attested. Collapsing those two is how a gate silently stops gating.

A stale definition still attests cleanly. `verified` says the definition matches policy. Attestation says one run produced its values correctly. They answer different questions, so staleness warns and does not fail.

## What Studio can claim

`Attestation::attested` is the spec's full bar, provenance **and** fidelity. It is always false, because fidelity needs the executor's runtime. That is honest and useless to render. A perfect provenance match would look exactly like a forged one, and users stop reading a badge that never turns green. So `AttestationReport::verdict` states what Studio actually established: `provenance-established`, `failed`, or `contract-unreadable`. Every surface renders that verdict instead. The unchecked half stays visible rather than folded into a tick, and Studio prints the limit on a pass as well as a failure.

A contract that cannot be read is a bundle defect and reads as one, not as a failed run. Telling someone their query failed when the contract was never readable sends them to debug the wrong thing.

## Inspecting a receipt

The reader accepts a pasted receipt. Rust reads the declared computation from the granted bundle and compares the receipt with that definition. An unreadable contract is reported separately from a mismatch. Studio does not run the computation.

# Tolerance contract

The parser never fails on missing optional fields, an unknown `type`, unknown frontmatter keys, broken links or missing indexes. It keeps unknown keys as they are. It also reads [older bundles](../reference/okf-spec-summary.md#older-bundles), and invents no credibility signals for sources that carry none. It records issues for [Validation](../features/validation.md) and keeps going.

This whole pipeline runs in the core, off the UI thread, and parses lazily per bundle. See [Performance and Scale](performance.md) for the parsing-cost and incremental-reparse strategy.
