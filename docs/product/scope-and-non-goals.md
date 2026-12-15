---
type: Reference
title: Scope and Non-Goals
description: The boundary between reading a bundle and explicitly creating, exporting or managing files.
tags: [product, scope]
generated: { by: codex/gpt-6.3-astra, at: 2026-12-15T01:36:00Z }
---

# Reading

Studio [discovers bundles](../features/folder-autodetect.md), opens a local or [cached remote bundle](../features/bundle-switcher.md), and follows changes on disk. A [reader](../features/concept-reader.md), [graph](../features/graph-view.md), [search](../features/search-and-filter.md), [lineage view](../features/lineage.md) and [validation report](../features/validation.md) share the parsed bundle. [Design-system bundles](../features/design-system-rendering.md) can include tokens and script-free examples.

# Separate file operations

A [form](../features/create-bundle.md) can create a starter bundle in a new directory. [Sharing](../features/recipient-projections.md) exports a separate copy. [Git commands](../features/integrated-git.md) can change a repository after explicit selection. None of those operations is part of opening a folder.

# Outside the product

Editing existing concepts belongs in a Markdown editor. Studio offers no chat, model hosting, generated answers, automatic repairs or scheduled content jobs. It does not execute calculations embedded in documents. A pasted receipt can be checked against the declared [computation](../reference/attested-computation-example.md).
