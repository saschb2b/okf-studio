---
type: Product
title: OKF Studio overview
description: A desktop reader for Markdown bundles, with a searchable index and a graph of the links between concepts.
tags: [product, vision, desktop]
generated: { by: claude/opus-5.6, at: 2026-12-23T05:06:00Z }
---

# Read a bundle

OKF Studio opens [Open Knowledge Format](../reference/okf-spec-summary.md) bundles on Windows, Linux and macOS. [Folder detection](../features/folder-autodetect.md) finds the bundles in a directory. The first page is the author's index, with links into the collection.

[Search](../features/search-and-filter.md) finds concepts by title, text, type or tag. The [graph](../features/graph-view.md) shows where a concept sits. The [reader](../features/concept-reader.md) shows its text, references and backlinks. Both views follow the same selection.

# Keep the original files

Reading a local bundle works offline and leaves the Markdown unchanged. Saving a change in a separate editor updates the open view through [live reload](../features/live-reload.md). [Validation](../features/validation.md) points out missing types and broken links while the remaining text stays readable.

The [product boundaries](scope-and-non-goals.md) distinguish reading from explicit operations such as creating a new bundle, exporting a copy and committing a Git change.

# Work with an agent

Studio holds no model. An agent on the same computer can [connect to it](../features/agent-connection.md) once the user allows it. The agent then knows which page is open, what validation reports, and which pages depend on the one it is about to change. It can also show the user a page in Studio.
