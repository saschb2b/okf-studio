---
type: Reference
title: OKF Sample Bundles
description: The four sample bundles of the OKF project, which cover GA4 e-commerce, Stack Overflow, Bitcoin and a fictional retailer. Studio uses them as fixtures that it did not write itself.
resource: https://github.com/open-knowledge-format/open-knowledge-format/tree/main/bundles
tags: [reference, okf, samples, fixtures, external]
generated: { by: claude/opus-5.6, at: 2026-12-23T03:25:00Z }
sources:
  - resource: "https://github.com/open-knowledge-format/open-knowledge-format/tree/main/bundles"
    title: OKF sample bundles directory
  - resource: okf-spec-summary.md
    title: OKF Spec Summary
---

# Summary

The OKF project keeps four sample bundles under `bundles/`. All of them declare version 0.3. A reference agent wrote three of them from public datasets, and a recipe under `samples/` reproduces each one. People wrote the fourth by hand.

# The bundles

| Bundle | What it covers | Made by |
|---|---|---|
| `ga4` | The Google Merchandise Store dataset of Google Analytics 4, with its events table and metrics | Reference agent |
| `stackoverflow` | The public Stack Overflow dataset as linked tables | Reference agent |
| `crypto_bitcoin` | The Bitcoin blockchain dataset, with reference concepts from web pages | Reference agent |
| `acme_retail` | Revenue and margin of a fictional retailer, with policies, attested computations and an attester | Hand-written |

# Value to OKF Studio

This `docs/` bundle documents Studio in Studio's own format, so it cannot show how a bundle from someone else reads. The samples add three things:

- Types that this bundle does not use, which exercise node colors and [filters](../features/search-and-filter.md).
- Larger graphs with more links, which exercise layout and rendering.
- Verification dates, replaced concepts and computation contracts from the authors of the format. Acme Retail uses every field that version 0.3 defines for trust, lifecycle and attestation.

# Fixtures

The [test suite](../architecture/testing.md) keeps copies that it reads without a network connection:

- Reduced excerpts of the first three bundles, from commit `d44368c15e38e7c92481c5992e4f9b5b421a801d` of the older repository. They have the form of version 0.1, so they also prove that older bundles stay readable.
- The whole Acme Retail bundle, from commit `dfef2d1572aba0f9a1b7d305f6cf02836b62cce1` of the current repository. Studio reports nothing for it, and neither does the official validator.

A manifest records the expected graph, findings, types and extension keys of each one. [Folder Autodetect](../features/folder-autodetect.md) is also tested against a folder that holds several bundles.
