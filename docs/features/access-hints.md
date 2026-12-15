---
type: Feature
title: Access Hints
description: Show intended audience, sensitivity, and handling guidance without turning metadata into authorization.
tags: [feature, privacy, profiles, audience, sensitivity]
generated: { by: codex/gpt-6.3-astra, at: 2026-12-15T01:36:00Z }
audience: [maintainers, readers]
sensitivity: public
handling_notes: These labels are public examples, not an authorization policy.
---

# User job

A maintainer can describe the intended audience and handling of a concept. These advisory labels travel with the Markdown and help a reader decide what to share.

# Advisory profile

The optional `io.okf.access` profile defines three concept fields:

| Field | Accepted form | Meaning |
| --- | --- | --- |
| `audience` | One string or up to 16 strings | People or groups the author expects to receive the concept |
| `sensitivity` | A string | An authored handling label |
| `handling_notes` | A string up to 512 characters | Short instructions a reviewer should consider |

Studio recognizes `public`, `internal`, `confidential`, and `restricted` as an ordered projection vocabulary. Matching is case-insensitive. The authored spelling stays visible. Any other value also stays visible, receives an advisory diagnostic, and has no automatic rank.

Audience entries are trimmed, deduplicated, limited to 128 characters each, and rendered as text. Empty, non-string, control-bearing, or excess values do not stop the concept from opening. Studio reports the bounded problem beside the remaining valid hints.

# Where hints appear

The [Concept Reader](concept-reader.md) shows the intended audience, authored sensitivity, handling notes and unknown values near the title.

# Authority boundary

These fields are routing and review hints:

- they do not grant file access or authorize a network request
- they do not change operating-system permissions or encryption
- they do not prove that the author classified the concept correctly.

The root [`.okfignore`](ignore-rules.md) can reduce what Studio reads, but it is also not access control. A [Recipient Projection](recipient-projections.md) uses recognized hints only to propose a least-disclosure copy. The user still reviews its exact inclusion and omission plan before any destination write.

# Determinism and compatibility

Rust and TypeScript share the same known vocabulary, limits, unknown-value behavior, and fixtures. Access fields remain ordinary preserved producer metadata. A bundle that does not declare the profile still opens, and a concept without these fields renders no notice.

[Advisory profiles](advisory-profiles.md) define the vocabulary. [Recipient projections](recipient-projections.md) use the hints when preparing a separate copy.
