---
type: Reference
title: OKF Spec Summary
description: The rules of Open Knowledge Format 0.3 that Studio follows when it finds, reads and checks a bundle.
resource: https://github.com/open-knowledge-format/open-knowledge-format/blob/main/SPEC.md
tags: [reference, okf, spec, external]
generated: { by: claude/opus-5.6, at: 2026-12-23T03:25:00Z }
sources:
  - id: spec
    resource: https://github.com/open-knowledge-format/open-knowledge-format/blob/main/SPEC.md
    title: Open Knowledge Format, version 0.3
  - id: announcement
    resource: https://cloud.google.com/blog/products/data-analytics/how-the-open-knowledge-format-can-improve-data-sharing/
    title: How the Open Knowledge Format can improve data sharing
---

# Summary

The Open Knowledge Format (OKF) describes a **bundle**: a directory of Markdown files with YAML frontmatter that people and agents read without special tools.[^announcement] Studio reads version 0.3.[^spec] This page condenses the rules for people who work on Studio. Where the two differ, the specification decides.

The specification has moved twice. It started in `GoogleCloudPlatform/knowledge-catalog`, moved to `GoogleCloudPlatform/open-knowledge-format`, and is now maintained in [open-knowledge-format/open-knowledge-format](https://github.com/open-knowledge-format/open-knowledge-format). Both older copies stop at version 0.2.

# What a bundle contains

- A **concept** is a file that ends in `.md`, has a non-empty `type`, and is not called `index.md` or `log.md`. Its ID is its path without `.md`.
- A `.md` file without a `type` is not a concept. The bundle still conforms, so it can hold a `README.md`.
- Every other file is an **asset**, such as an image, a query or a script.
- Names that start with `.` are not part of the bundle.
- `index.md` lists a directory. Only the one in the bundle root can have frontmatter, with `okf_version`, `title`, `description` and `license`.
- `log.md` has no frontmatter. Its headings are dates in the form `YYYY-MM-DD`, newest first.

# Frontmatter

The block sits between two lines that are exactly `---`. It is a YAML 1.2 mapping without duplicate keys. Only `type` is required. Producers can add keys at any level, and a reader keeps the ones it does not know. A null, an empty string and an empty list mean that the key is absent. One item stands for a list with one item, so `tags: a, b` is one tag.

A timestamp is a date and time with an offset, or a date alone, which means the start of that day in UTC.

# Trust and lifecycle

- `sources` lists what the content came from. A footnote whose label is the `id` of a source attributes one claim to it.
- `generated` records who wrote the content and when it last changed. `verified` records who confirmed it.
- A verification is **current** when it is at least as new as `generated.at`. Only current ones give the trust tier: human-reviewed for a `human:` actor, machine-confirmed for any other actor, unverified without one.
- An absent `status` means `stable`. An unknown value is not stable, and a reader shows it as written.
- `superseded_by` names the concept that replaces a deprecated one.
- Content is stale from `stale_after` on. Stale means that someone must check it again, not that it is false. A value that does not parse never counts as fresh.

# Links and paths

Links and path fields resolve in the same way. A value with a scheme is a URL. A value that starts with `/` starts at the bundle root. Any other value starts at the directory of its file. Values are percent-encoded and case-sensitive. A reader does not open anything outside the bundle root.

The path fields are `resource`, `sources[].resource`, `superseded_by`, `computation`, `executor.resource` and `attester.resource`. A link or a path field that leads to a concept is an edge of the graph. A link to something that does not exist is not an error.

# Attested computations

A concept with the type `Attested Computation` holds the approved way to compute a value. `runtime` is required. The computation is the file named in `computation`, else the first code block in the section `Computation`. An agent supplies values for `parameters` and does not write the computation. A reader does not call a value attested when `runtime` or `attester` is missing. The [example](attested-computation-example.md) shows the whole contract, and [OKF Parsing](../architecture/okf-parsing.md) describes what Studio checks.

# Conformance

A bundle conforms when every frontmatter block is a valid YAML mapping and every `index.md` and `log.md` follows its rules. Everything else is advice. A reader never refuses a bundle because of unknown types or keys, missing fields, broken links or missing index files. [Validation](../features/validation.md) shows both kinds of findings, and the [design principles](../product/principles.md) explain why Studio always opens the bundle.

# Older bundles

Bundles that declare an earlier version, or none, stay readable.

| Older form | How Studio reads it |
|---|---|
| A path field without a leading `/`, written from the bundle root | From its own directory first, then from the root, with a warning that names the new form |
| `timestamp` (0.1) | As the date of the last change when `generated.at` is absent |
| A `# Citations` list (0.1) | As the sources when `sources` is absent |
| A verification from before the last change | Kept as history. It no longer raises the trust tier |

# Where Studio goes further

- It skips build directories such as `node_modules` and `target`, and the paths in [`.okfignore`](../features/ignore-rules.md). The specification excludes only names that start with a dot.
- It accepts `status: experimental`, which the [design-system profile](../features/design-system-rendering.md) uses for components that shipped and can still change.
- It opens a bundle that lives in a `.okf` directory. That directory is then the bundle root.
