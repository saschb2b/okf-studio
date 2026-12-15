---
type: UX Flow
title: First Run
description: The flow from launching the app with nothing open to browsing a detected bundle.
tags: [ux, flow, onboarding]
generated: { by: codex/gpt-6.3-astra, at: 2026-12-15T10:58:00Z }
---

# Goal

Opening a folder with a single bundle leads directly to its index.

# Flow

1. **Start.** Open folder is the primary action. Open from URL leads to a [remote preview](../features/bundle-switcher.md). Create new bundle opens the [starter form](../features/create-bundle.md). A sample under Explore opens the URL dialog with this spec bundle selected.
2. **Choose a folder.** The [native picker](../architecture/ipc-and-security.md) grants read access to that folder.
3. **Scan.** The [footer](browsing-layout.md#chrome-the-status-bar) shows progress while Studio finds pages, reads files and resolves links.
4. **Result.**
   - **One bundle found.** It opens directly into the [Browsing Layout](browsing-layout.md).
   - **Several found.** Studio opens the first local bundle and lists the others in the [Bundle Switcher](../features/bundle-switcher.md).
   - **None found.** A helpful [empty state](empty-and-error-states.md) explaining why and how to point at a real bundle.
5. **Read.** The [reader](../features/concept-reader.md) opens the root index when present. The [graph](../features/graph-view.md) shares its selection in split view.

# Re-entry

The window opens before Studio restores the last bundle. When the bundle has a root index, Studio shows its first entries [while loading](../architecture/performance.md). Selecting a page opens it as soon as the reader is ready.

- The app remembers recent bundles. On relaunch it offers them in the [Bundle Switcher](../features/bundle-switcher.md) and can reopen the last one automatically. For remote bundles, automatic reopening uses the cached files only.
- [Live Reload](../features/live-reload.md) keeps the open folder current. The [Bundle Switcher](../features/bundle-switcher.md) (top-left) is always available to switch bundle or open another folder.
