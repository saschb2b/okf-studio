---
type: Feature
title: Validation
description: Surface OKF conformance (errors and warnings) in the UI without ever refusing to render the bundle.
tags: [feature, validation, conformance]
generated: { by: claude/opus-5.6, at: 2026-12-23T05:06:00Z }
---

# What it does

Runs the [OKF conformance check](../reference/okf-spec-summary.md) over each bundle and presents the results, while always rendering whatever is there. This is the visible expression of the [tolerant-consumer principle](../product/principles.md): report, never reject.

# What it checks

An **error** breaks a rule that decides whether the bundle conforms to OKF:

- A frontmatter block that is not a valid YAML mapping, or that has the same key twice.
- An `index.md` below the bundle root, or a `log.md`, that has frontmatter.
- A heading in a `log.md` that is not a date in the form `YYYY-MM-DD`.

A **warning** names something that readers ignore or can misread. The bundle still conforms:

- A `.md` file without a `type`. It is [not a concept](../reference/okf-spec-summary.md#what-a-bundle-contains), so Studio does not show it. A `README.md` in a bundle is a normal case.
- A link or a path field that leads to nothing in the bundle.
- A timestamp, actor, status or footnote that readers cannot use, and an incomplete entry in `sources`, `verified` or `parameters`.
- An unquoted value that YAML tools read as something other than text, and `tags` that are not a list.
- A bundle root without an `okf_version`, and a [log](log-view.md) that is not in order.
- An [attested computation](../reference/attested-computation-example.md) without a runtime, or without exactly one computation.

Each kind of finding has a stable name, such as `broken-link`. The [agent connection](agent-connection.md) passes the names on, so an agent can tell the kinds apart without reading the messages.

# How it surfaces

- The title bar's **Bundle details** Info action carries a small status mark: pass, warning, or error. Its accessible name and tooltip state the result without relying on colour. The dialog expands that mark into **Conformant**, **Conformant with warnings**, or **Not conformant**, gives the exact issue counts, and opens the full validation report. Core status therefore stays with the bundle's identity, format, and size instead of being split across the footer.
- The [Compatibility Clinic](compatibility-clinic.md) panel lists each finding as a flat row, the way a code editor lists problems: a severity dot, the message, the file and the rule. Clicking a finding opens its concept. The panel keeps these findings apart from portability advice and preserved metadata, and so does its machine-readable export.
- The [graph](graph-view.md) marks a concept that has a broken link, and the [reader](concept-reader.md) shows the link itself as unresolved.

# The command line

`node scripts/okf-validate.mjs <bundle>` prints the same findings in a terminal. The script runs the parser and the rules of the [Rust core](../architecture/okf-parsing.md), so the panel and the command cannot disagree. It needs a Rust toolchain. `--strict` also fails on warnings and on concepts without a link, and `--json` prints the findings for other tools. The continuous integration of Studio checks this specification with `--strict`.
