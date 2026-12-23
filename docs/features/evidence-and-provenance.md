---
type: Feature
title: Evidence and Provenance
description: Inspect authored source records, follow claim markers and open public HTTPS references.
tags: [feature, provenance, evidence, citations, freshness, security]
generated: { by: claude/opus-5.6, at: 2026-12-23T05:06:00Z }
---

# What it does

The optional `io.okf.evidence` profile gives a concept two related maps:

- `provenance` records where selected material came from and how the producer observed it
- `evidence` gives a stable source ID to a claim marker such as `[^report]`, with an optional locator and source-check observation.

The [Concept Reader](concept-reader.md) renders claim markers as sanitized Markdown footnotes. Its Evidence section lists source identity, locator, digest and authored observations. A credential-free public HTTPS link can open in the system browser.

This is an advisory profile. Missing provenance or evidence does not make a concept invalid, and producer-defined fields remain preserved.

# OKF sources

A concept can list its `sources` without the profile, because OKF [defines them](../reference/okf-spec-summary.md#trust-and-lifecycle). The reader shows the list under Trust and provenance, together with what the author recorded about each source: who wrote it, how often it was used in which period, and when it last changed.

A footnote marker whose label is the `id` of a source cites that source. Studio creates the footnote from the title and the address of the source. When the evidence map has an entry with the same ID, the footnote uses that entry, which can also hold a locator.

# Durable provenance

A producer may record an observation time, adapter, media type, origin and fingerprints. The reader derives the source display from frontmatter alone.

```yaml
provenance:
  report:
    title: Public report
    uri: https://example.com/report
    observed_at: 2026-07-23T12:00:00Z
    source_digest: sha256-…
    evidence_digest: sha256-…
    adapter:
      id: html
      version: 1
    discovery: url
    media_type: text/html
    locator: Results page
```

An external source link requires HTTPS and cannot include credentials. Other values remain metadata.

# Claim evidence

The evidence map uses a safe source ID as its key:

```yaml
evidence:
  report:
    provenance_id: report
    locator: Results, paragraph 4
    last_checked_at: 2026-07-23T12:30:00Z
    last_status: available
    last_fingerprint: sha256-…
```

The body can then write:

```markdown
The measured result increased by 12 percent.[^report]
```

Structured markers deliberately omit a Markdown footnote definition. Studio creates the rendered footnote from the evidence map or from the matching OKF source. A normal authored footnote that already has a `[^report]:` definition stays ordinary Markdown, and Studio does not reinterpret it as structured evidence.

Studio accepts at most 128 evidence sources and 1,024 structured claim markers per concept for dedicated interpretation. IDs are ASCII letters, numbers, dots, underscores, or hyphens and are at most 128 characters. Studio bounds displayed values and renders them as text. Unknown or excess producer data remains available in the preserved metadata instead of becoming executable markup.

# Source observations

An observation describes what the producer saw at a point in time. It does not establish that a claim is true or that a link works today. Opening a concept or expanding Evidence does not fetch or update a source.

# Source signals

The implementation responds to the provenance and evidence needs discussed in Google knowledge-catalog issues [#52](https://github.com/GoogleCloudPlatform/knowledge-catalog/issues/52), [#94](https://github.com/GoogleCloudPlatform/knowledge-catalog/issues/94), [#95](https://github.com/GoogleCloudPlatform/knowledge-catalog/issues/95), [#204](https://github.com/GoogleCloudPlatform/knowledge-catalog/issues/204), and [#211](https://github.com/GoogleCloudPlatform/knowledge-catalog/issues/211), retrieved 2026-07-23. These issues are product signals, not new OKF conformance rules.

# Related concepts

- [IPC and Security](../architecture/ipc-and-security.md) covers external links.
- [Reliability and Lifecycle](reliability-and-lifecycle.md) supplies advisory maintenance and contradiction signals.
- [Advisory Profiles](advisory-profiles.md) keeps this contract local, version-pinned, and separate from OKF validation.
