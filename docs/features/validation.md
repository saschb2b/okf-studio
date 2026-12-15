---
type: Feature
title: Validation
description: Surface OKF conformance (errors and warnings) in the UI without ever refusing to render the bundle.
tags: [feature, validation, conformance]
generated: { by: codex/gpt-6.3-astra, at: 2026-12-15T01:36:00Z }
---

# What it does

Runs the [OKF conformance check](../reference/okf-spec-summary.md) over each bundle and presents the results, while always rendering whatever is there. This is the visible expression of the [tolerant-consumer principle](../product/principles.md): report, never reject.

# What it checks

- **Errors (hard rule):** a non-reserved `.md` file with no frontmatter block, or a frontmatter block missing a non-empty `type`. These are the only failures the spec defines.
- **Warnings (soft):** a broken cross-link, or a `log.md` date that is not ISO `YYYY-MM-DD`. The [Log View](log-view.md) shows the dated history. Also an `index.md` carrying frontmatter where it shouldn't, or a reserved filename used as a concept. Reported, never fatal.

# How it surfaces

- The title bar's **Bundle details** Info action carries a small status mark: pass, warning, or error. Its accessible name and tooltip state the result without relying on colour. The dialog expands that mark into **Conformant**, **Conformant with warnings**, or **Not conformant**, gives the exact issue counts, and opens the full validation report. Core status therefore stays with the bundle's identity, format, and size instead of being split across the footer.
- A **validation panel** lists each issue with its file and a one-line explanation. Clicking an issue jumps to the concept. Issues render as **flat problems-list rows**, the VS Code pattern: a severity dot, the message, and the concept id dimmed beneath. An Errors or Warnings heading groups them and carries the severity color once. No per-row severity word repeats it, and no card chrome surrounds what is a list.
- Inline cues: a concept with an error gets a marked node in the [graph](graph-view.md). A [broken link](concept-reader.md) renders, and its styling marks it unresolved.
- The [Compatibility Clinic](compatibility-clinic.md) includes these same findings beside separate portability and extension groups. Its machine-readable export retains the distinction instead of promoting advice into an OKF error.

# Relationship to the CLI

The same logic as the bundled `scripts/okf-validate.mjs` checker, reimplemented in the [Rust core](../architecture/okf-parsing.md). The CLI stays the canonical, scriptable checker, and replacing it is a [non-goal](../product/scope-and-non-goals.md). The app's panel is the interactive view of the same rules.
