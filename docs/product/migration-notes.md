---
type: Migration Guide
title: Upgrading OKF Studio
description: Existing bundles, reader preferences and local data after upgrading.
tags: [product, migration, compatibility]
generated: { by: codex/gpt-6.3-astra, at: 2026-12-15T02:13:00Z }
---

# What stays available

Studio keeps the application identifier `app.okfviewer.desktop` and local preference file `okf-viewer.json`. Existing Markdown bundles need no conversion. [Reader settings](../ux/settings.md), recent folders and the separate Rust folder grants continue to work. A recent path without a grant must be opened again through the native picker.

# Ubuntu updates

Earlier Debian packages can offer a link to the release page. Installing a Debian release that includes the [in-app updater](../ux/settings.md#updates) enables subsequent upgrades from Settings. Ubuntu asks for permission to install each package.

# Retired features

The agent panel, model connections, background routines, reviewed changes and their shortcuts are retired. Unapplied proposals do not change a bundle. Existing local transcripts, installed runtimes and saved credentials are left in place. Studio no longer opens these records or manages them.

Move, retire and automatic link normalization used the same write mechanism. Edits now happen in an external editor. [Live reload](../features/live-reload.md) picks up saved changes, and [validation](../features/validation.md) reports unresolved links.
