---
type: Feature
title: Reliability and Lifecycle
description: Qualify knowledge with optional lifecycle, confidence, effective-time, review, contradiction, and replacement signals.
tags: [feature, reliability, lifecycle, profiles]
generated: { by: codex/gpt-6.3-astra, at: 2026-12-15T01:36:00Z }
lifecycle: active
confidence: 0.9
review_after: 2026-10-01
---

# User job

The reader flags disputed, expired or superseded concepts before the first paragraph. It also shows when a review is due and links to any declared replacement.

# Advisory profile

Studio ships the local `io.okf.reliability` descriptor as an example profile. A bundle opts in through its root `profiles` map and may use these concept fields:

| Field | Meaning |
| --- | --- |
| `lifecycle` | `draft`, `active`, `deprecated`, `superseded`, or `retired` |
| `confidence` | Authored assessment from 0 to 1 |
| `effective_from`, `effective_until` | ISO effective-time bounds |
| `review_after` | ISO date after which review is due |
| `superseded_by` | Bundle concept IDs that replace this concept |
| `contradicts` | Bundle concept IDs whose claims should be inspected together |

The same profile defines portable `supersedes` and `contradicts` [typed relationships](typed-relationships.md). Every typed edge still requires an ordinary Markdown link.

# Derived status

The reader derives a status in order of precedence. Retired, superseded, deprecated, contradicted, not yet effective, outside effective period, review overdue and uncertain conditions appear above the prose. Current status appears with the supporting details in the context rail. The assessment reflects authored metadata. It cannot verify a claim.

The assessment flags invalid confidence values, malformed dates, reversed date ranges and unknown lifecycle values. It also flags active concepts with a declared replacement and superseded concepts that name none.

# Bounds and failure states

Reliability fields are scalars or bounded concept-ID arrays under the existing concept extension limits. Unknown values remain visible in the [Metadata Inspector](metadata-inspector.md), profile advice stays separate from [Validation](validation.md), and ordinary concepts without the profile remain readable.

Related concepts include [Advisory Profiles](advisory-profiles.md) and [Typed Relationships](typed-relationships.md).
