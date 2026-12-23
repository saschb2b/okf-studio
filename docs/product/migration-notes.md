---
type: Migration Guide
title: Upgrading OKF Studio
description: Existing bundles, reader preferences and local data after upgrading.
tags: [product, migration, compatibility]
generated: { by: claude/opus-5.6, at: 2026-12-23T05:06:00Z }
---

# What stays available

Studio keeps the application identifier `app.okfviewer.desktop` and local preference file `okf-viewer.json`. Existing Markdown bundles need no conversion. [Reader settings](../ux/settings.md), recent folders and the separate Rust folder grants continue to work. A recent path without a grant must be opened again through the native picker.

# OKF 0.3

Studio follows [version 0.3](../reference/okf-spec-summary.md) of the format. A bundle that declares an earlier version still opens and needs no conversion, but parts of it can look different:

- **Only a file with a `type` is a page.** Studio used to show every Markdown file. A file without a `type` no longer opens, and the graph and the search leave it out. [Validation](../features/validation.md) lists these files. A `type` in the frontmatter brings a file back.
- **A change outdates a review.** An entry in `verified` counts when it is at least as new as the last change in `generated`. A page that changed after its review shows as unverified until someone confirms it again.
- **Fewer links count as broken.** A link to an `index.md` opens that folder. A link to another file in the bundle, such as a script, is intact, although Studio does not open the file.
- **Bundle revisions change once.** The same files have a different `okf-health-revision-…` than in earlier versions of Studio. A `digest` in [`external_bundles`](../features/interoperability-lab.md#external-sources) from an earlier version shows as changed until the author replaces it.

# Ubuntu updates

Earlier Debian packages can offer a link to the release page. Installing a Debian release that includes the [in-app updater](../ux/settings.md#updates) enables subsequent upgrades from Settings. Ubuntu asks for permission to install each package.

# Retired features

The agent panel, model connections, background routines, reviewed changes and their shortcuts are retired. Unapplied proposals do not change a bundle. Existing local transcripts, installed runtimes and saved credentials are left in place. Studio no longer opens these records or manages them. An agent that runs outside Studio can use the [agent connection](../features/agent-connection.md), which is off until the user turns it on.

Move, retire and automatic link normalization used the same write mechanism. Edits now happen in an external editor. [Live reload](../features/live-reload.md) picks up saved changes, and [validation](../features/validation.md) reports unresolved links.
