---
type: Architecture Decision
title: Performance and Scale
description: How the "Fast" principle is achieved end to end, from the bounded directory walk to interactive graph rendering.
tags: [architecture, decision, performance, scale]
generated: { by: codex/gpt-6.3-astra, at: 2026-12-15T10:58:00Z }
---

# Window startup

Studio shows the native window as soon as the first React layout commits. WebKitGTK can suspend animation frames in a hidden window. Waiting for one before showing the window can leave only the ten-second recovery timer to reveal it. A pop-out uses the same launch path.

The shell and window controls work while the [last bundle reopens](../ux/first-run.md). Progress belongs to the current request. A newer open supersedes an earlier scan or read, including the automatic restore.

# Reading in stages

[Discovery](bundle-detection.md) and [parsing](okf-parsing.md) run on blocking workers outside the window thread. The walk skips hidden and build directories and stops at each confident root. When there is one result, the reader supplies its count and types. Several results need summaries for the bundle picker, so discovery reads the type fields without building the graph.

The [IPC channel](ipc-and-security.md) first sends the authored root index with up to 24 entries. This bounds the number of buttons a generated index can add before the reader opens. A page selected here becomes the initial selection if the target exists. Bundles without an index get a synthesized one after parsing.

The [footer](../ux/browsing-layout.md#chrome-the-status-bar) reports files processed, then pages checked for links. Unreadable files count toward the first total only. Each pass sends at most 48 count updates after the initial count. Only the footer subscribes to these counts. The parser validates frontmatter during the same read. Once all targets are known, Studio builds backlinks, the directory tree and diagnostics, then shows the full workspace together.

# Live reload

The watcher [debounces changes](../features/live-reload.md). A refresh reads a fresh bundle in the background without replacing the open page with the startup preview.

# Graph rendering strategy

The [graph](../features/graph-view.md) renders on a **canvas**. Node positions and the force simulation stay out of React's render path, where a requestAnimationFrame loop mutates refs and repaints. Scale comes from:

- **Barnes–Hut quad-tree repulsion**: the quad-tree approximates the many-body force per cell, with accuracy set by a theta threshold. That reduces the O(n²) step toward **O(n log n)**, so thousands of nodes stay interactive. Each body carries a **degree-weighted** mass, and link attraction uses ForceAtlas2's **LinLog** model, a gentle log pull rather than Hooke. Hubs therefore spread their neighbours and clusters separate into a neat distribution, with no separate community-detection pass and no central tangle.
- **Collision**: a short-range pass over the same spatial structure keeps nodes from overlapping without scanning every pair.
- **A cooling schedule**: every force scales by a decaying `alpha`. The loop stops once the layout settles, so an idle graph costs nothing. A hard velocity cap keeps the simulation numerically stable instead of letting it explode.
- **Graph labels** use a screen-space grid to avoid nodes and controls. Canvas caches caption measurements and reuses placements while the layout is stationary. Panning, zooming and layout changes update the available space. GPU tracks at most 32 contextual points alongside the selected and hovered points.

# Filtering and startup measurements

[Search and filter](../features/search-and-filter.md) run in memory over the loaded concepts. The [React Compiler](frontend-architecture.md) handles memoization.

Measure process launch to the first visible window separately from the time until a bundle can be searched. Compare fresh profiles with no recent entry, with this spec bundle, and with a large local collection. Include a selection from the early index and confirm that the reader and graph agree on the result.
