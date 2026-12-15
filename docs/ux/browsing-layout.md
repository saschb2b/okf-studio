---
type: UX Flow
title: Browsing Layout
description: The three-pane workspace (sidebar, graph, reader) and how selection keeps them in sync.
tags: [ux, layout]
generated: { by: codex/gpt-6.3-astra, at: 2026-12-15T10:58:00Z }
---

# The three panes

```
┌────┬─────────────┬───────────────────────────┬───────────────────┐
│ ▤  │  SIDEBAR    │        GRAPH               │     READER        │
│ ⚲  │ search box   │  force-directed graph     │ type badge        │
│    │ index tree   │  (nodes by type,          │ title / tags      │
│    │  or filters  │   edges = links)          │ rendered body     │
│ ⌨  │             │  pan · zoom · drag · fit   │ Links to / Cited  │
│ ⚙  │             │                            │                   │
└────┴─────────────┴───────────────────────────┴───────────────────┘
```

- Far left, the Activity Bar. A persistent vertical icon rail (the VS Code / Zed pattern) that stays put whether or not the sidebar is open. Its top opens [Bundle Home](../features/bundle-home.md), then holds the view switchers: *Navigate* (the [index tree](../features/navigation.md)) and *Filter* (type/tag [filters](../features/search-and-filter.md)). Clicking a view opens the sidebar to that lens, and clicking the active view collapses the sidebar. A dot on the Filter icon flags an active filter even while hidden. Its foot pins the app's global actions, Keyboard shortcuts and [Settings](settings.md) (`Ctrl/Cmd + ,`). That is where native desktop apps put "Manage"-style entries, rather than floating a gear in the title bar. When a new release is available, the Settings gear carries a small warning-colored dot that leads to the [Updates category](settings.md). The dot announces itself once with a brief ping, then stays still. Visiting the category clears the dot for that version.
- Sidebar. The active lens's content sits under a pinned search box: either the [index tree](../features/navigation.md) or the type/tag [filters](../features/search-and-filter.md). Navigation and filtering never share one long scroll. The Activity Bar collapses it. Switching *bundles* lives in the top-left [Bundle Switcher](../features/bundle-switcher.md), not here.
- Center, the Graph. The [Graph View](../features/graph-view.md), focused on the selected concept by default.
- Right, the Reader. The [Concept Reader](../features/concept-reader.md) for the selected concept, the larger pane in a fresh split. It is a reading surface: a centered, comfortable prose column with a quiet right context rail (outline, relationships, details). The rail collapses when space is tight, for example in split mode, where the graph already supplies relationship context. A tab strip sits sticky above the document when two or more concepts are open ([multi-view](../proposals/multi-view.md)). Each tab shows its concept's type dot + title, closes by × or middle-click, and drags sideways to reorder (live swap at the neighbor's midpoint). The strip's trailing control undocks the active tab into its own window. Below two tabs the strip does not exist, so a single-document session carries no extra chrome.

# Synced selection

One shared "active concept" exists per window. Selecting it anywhere (a graph node, a sidebar entry, a link in the reader) updates all three panes together. The [graph](../features/graph-view.md) recenters, the sidebar highlights, the reader loads. With [tabs](../features/navigation.md) open, the active tab *is* the selection, and switching tabs is a selection change. A `Ctrl/Cmd+click` opens a concept in a background tab instead of moving the selection.

# Pop-out windows

A tab can undock into its own OS window, the browser tear-off, for a second monitor or a reference kept beside the main workspace. The new window runs the full app on the same bundle. It boots reader-only with the sidebar tucked away (a "document window"), but it has all the chrome and can grow back into a full workspace.

Each window has its own selection. [Live reload](../features/live-reload.md) broadcasts file changes to every open window. See [multi-view navigation](../proposals/multi-view.md).

# Layout modes

Split view gives the reader 1.35 parts for each part of graph width after the sidebar and dividers. The default sidebar is 252 pixels. A divider drag saves a custom width. Reader only and Graph only each give one view the remaining space.

Below 760 pixels the workspace shows one view at a time. Split defaults to reading unless the reader was collapsed. Navigate or Filter opens a temporary sidebar. Selecting a page or pressing Escape closes it. Resizing alone preserves the desktop layout and sidebar preference. At 640 pixels and below, the search and history controls move below the window controls.

# Chrome: the custom title bar

The window runs borderless, with native title-bar decorations off (see [Theming](theming.md)). The top bar *is* the app's title bar, so the chrome is ours end to end (in the spirit of Zed's custom frame). The bar has three zones, the VS Code command-center pattern.

- Left: the [Bundle Switcher](../features/bundle-switcher.md), which names the open bundle and its folder, followed by two compact bundle actions: [Create shareable bundle](../features/recipient-projections.md) and **Bundle details**. The Info action carries a small [conformance](../features/validation.md) mark. It opens one organized place for identity, format, size, status, root [metadata](../features/metadata-inspector.md), a compact [Connections](../features/interoperability-lab.md) summary, [ignore rules](../features/ignore-rules.md), and [advisory profiles](../features/advisory-profiles.md). Operational connection work opens in its own scrollable dialog. Both title-bar actions remain reachable from every topic and layout.
- Center, window-centered: the back/forward history controls sit immediately left of a prominent search field that opens the [global launcher](../features/command-palette.md). Search is a primary feature, so it gets a generous, responsive width and stays centered to the window regardless of the side content. When the window gets too narrow to afford both, the search field shrinks rather than letting the side zones overlap it. The same rule keeps the graph's centered mode toggle clear of its Controls button.
- Right: the layout switch and the window controls (minimize · maximize/restore · close) at the far right. App-level actions (Settings, shortcuts) live in the Activity Bar. The low-frequency **Log** toggle stays in the status bar. The reader's "Aa" reading preferences stay with the content in the [reader](../features/concept-reader.md).
- Empty regions of the bar are a drag handle for moving the window (double-click to maximize/restore). The drag region leaves out interactive controls. Invisible resize handles line the window edges and corners, and the window has slightly rounded corners (squared when maximized).
- Honors [theming](theming.md) and a [native desktop feel](settings.md) (content-scoped zoom, our own frame), and is fully driveable by [keyboard](keyboard-shortcuts.md).

# Chrome: the status bar

During [startup](first-run.md), the bottom bar shows the current step. Reading and link resolution show completed and total counts. Discovery and final preparation have no fixed total, so the indicator has no percentage.

Once the bundle is ready, the bottom bar opens [Git](../features/integrated-git.md), [Lineage](../features/lineage.md) and the [change log](../features/log-view.md). Long branch names truncate with the full name available on hover.
