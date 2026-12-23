---
type: Feature
title: Reliability and Lifecycle
description: Qualify knowledge with optional lifecycle, confidence, effective-time, review, contradiction, and replacement signals.
tags: [feature, reliability, lifecycle, profiles]
generated: { by: claude/opus-5.6, at: 2026-12-23T05:06:00Z }
lifecycle: active
confidence: 0.9
review_after: 2027-06-30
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
| `contradicts` | Bundle concept IDs whose claims should be inspected together |

The same profile defines portable `supersedes` and `contradicts` [typed relationships](typed-relationships.md). Every typed edge still requires an ordinary Markdown link.

# OKF lifecycle

OKF [defines](../reference/okf-spec-summary.md#trust-and-lifecycle) `status`, `superseded_by` and `stale_after` itself, so a bundle can use them without the profile. They feed the same derived status:

- A deprecated concept with a replacement counts as superseded.
- A concept past its `stale_after` counts as overdue for review. So does one whose `stale_after` is not a date.
- A `status` that OKF does not define counts as unknown, which is not current.

Version 1.0.0 of the profile had a `superseded_by` with a list of concept IDs. Studio still reads such a list. The profile no longer defines the key, because OKF gives it a single path.

# Derived status

Studio derives a status in order of precedence: retired, superseded, deprecated, unknown, contradicted, not yet effective, outside effective period, review overdue, uncertain. A concept without any of these conditions is current. The assessment reflects authored metadata. It cannot verify a claim.

When a concept uses the profile, the reader shows each of these conditions above the prose, and a current status with its details in the context rail. When it uses only the OKF keys, the reader shows the warning under Trust and provenance in the rail. [Lineage](lineage.md) can filter by the derived status of every concept.

The assessment flags invalid confidence values, malformed dates, reversed date ranges and unknown lifecycle values. It also flags active concepts with a declared replacement and superseded concepts that name none.

# Bounds and failure states

Reliability fields are scalars or bounded concept-ID arrays under the existing concept extension limits. Unknown values remain visible in the [Metadata Inspector](metadata-inspector.md), profile advice stays separate from [Validation](validation.md), and ordinary concepts without the profile remain readable.

Related concepts include [Advisory Profiles](advisory-profiles.md) and [Typed Relationships](typed-relationships.md).
