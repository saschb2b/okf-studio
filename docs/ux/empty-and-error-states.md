---
type: UX Flow
title: Empty and Error States
description: "Every no-content, loading, and failure state: what it shows and how to recover."
tags: [ux, flow, errors, empty-states]
generated: { by: claude/opus-5.6, at: 2026-12-23T05:06:00Z }
---

# Stance

Report, never refuse. Like the [tolerant-consumer principle](../product/principles.md), every state here explains what happened and offers a way forward instead of failing silently or blocking the app.

# No content yet

- **Nothing open.** The [start screen](first-run.md) offers a local folder, a remote bundle, a new bundle or the sample. It scrolls on short screens.
- **Opening a bundle.** The [footer](browsing-layout.md#chrome-the-status-bar) shows progress. On startup the first entries from the root index appear as soon as they are available. Choosing a page here opens it when the bundle is ready. Opening another folder supersedes the pending request. If a reader is already open, its page stays visible during the switch.
- **No bundles found.** An empty state explains what an OKF bundle is: a directory of `.md` concepts (see the [spec summary](../reference/okf-spec-summary.md)). It also explains how to point at a real one. **Open Folder…** tries again, beside [creating a bundle](../features/create-bundle.md) right there.
- **Bundle with zero concepts.** A detected-but-empty bundle opens to an empty graph and reader. A one-line note says the bundle has no concepts yet. This is not an error.
- **No `log.md`.** The [Log view](../features/log-view.md) shows an empty state saying the bundle has no `log.md` rather than an error. The file is optional.

# Malformed or broken content

- **Malformed frontmatter.** A page whose frontmatter is not valid YAML still renders with the keys that Studio can recognize. [Validation](../features/validation.md) reports it. This is the [tolerant-consumer principle](../product/principles.md) in action.
- **A Markdown file without a `type`.** OKF does not count it as a concept, so it has no page, no graph node and no search result. Validation lists it with the reason, and the rest of the bundle opens as usual.
- **Broken cross-link.** Clicking a link whose target doesn't resolve does not error. The [reader](../features/concept-reader.md) styles it as unresolved and says the target is missing. The [parser](../architecture/okf-parsing.md) tolerates broken links by design.

# Failures

- **Permission denied / path gone.** If the app cannot read the chosen folder, or a previously-opened path no longer exists, the app explains why rather than crashing. It offers to pick another folder, or to forget the stale entry in the [Bundle Switcher](../features/bundle-switcher.md). Opening and browsing use the active bundle [scope](../architecture/ipc-and-security.md) without modifying it. Source, export, destination, and reviewed-write operations need separate authorization. A missing read path is therefore a recoverable prompt, not a fatal state.
- **File-watcher error.** If the watcher behind [Live Reload](../features/live-reload.md) drops, the app reports that live reload is paused and offers a manual **Re-scan**. The open bundle stays readable.
