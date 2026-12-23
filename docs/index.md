---
okf_version: "0.3"
title: OKF Studio product knowledge
description: The specification of OKF Studio, a desktop reader for Open Knowledge Format bundles. Use it for questions about what the app does, how it is built and why.
profiles:
  io.okf.access:
    version: "1.0.0"
    descriptor: "profiles/io.okf.access.json"
  io.okf.evidence:
    version: "1.0.0"
    descriptor: "profiles/io.okf.evidence.json"
  io.okf.reliability:
    version: "1.1.0"
    descriptor: "profiles/io.okf.reliability.json"
  io.okf.interop:
    version: "0.1.0"
    descriptor: "profiles/io.okf.interop.json"
external_bundles:
  google-okf:
    url: "https://github.com/open-knowledge-format/open-knowledge-format"
---

# OKF Studio product knowledge

**OKF Studio** opens [Open Knowledge Format](reference/okf-spec-summary.md) bundles on the desktop. Follow a link in the reader and the graph moves to the same concept. Local files stay unchanged.

This bundle describes the app. Start with [the overview](product/overview.md), [learn the shortcuts](ux/keyboard-shortcuts.md) or inspect the [architecture](architecture/).

# Product

* [Overview](product/overview.md) - A desktop reader for Markdown bundles, with a searchable index and a graph of the links between concepts.
* [Integrated Git Support](product/git-integration/git-integration-roadmap.md) - Work packages for a Zed-inspired, repository-native Git workflow inside OKF Studio.
* [OKF compatibility and extensions](product/okf-ecosystem-response-roadmap.md) - How Studio separates the portable format from optional profiles and experiments.
* [Zed Git Research](product/git-integration/zed-git-research.md) - The source-level architecture and UX findings used for Studio's Git direction.
* [Site Experience Research](product/site-evolution/site-experience-research.md) - Evidence and recommendations for evolving the one-page launch site into a scalable product site.
* [Site Experience Contract](product/site-evolution/site-experience-contract.md) - How the site presents the reader, graph, validation and repository tools.
* [Upgrading OKF Studio](product/migration-notes.md) - Existing bundles, reader preferences and local data after upgrading.
* [Reading workflows](product/personas.md) - How readers, reviewers and maintainers work with a bundle.
* [How It Compares](product/comparison.md) - Where Studio fits alongside a Markdown editor, a static site and the reference visualizer.
* [Design Principles](product/principles.md) - Local reading, unmodified originals, explicit external activity and keyboard access.
* [Scope and Non-Goals](product/scope-and-non-goals.md) - The boundary between reading a bundle and explicitly creating, exporting or managing files.

# Features

* [Evidence and Provenance](features/evidence-and-provenance.md) - Inspect authored source records, follow claim markers and open public HTTPS references.
* [Folder Autodetect](features/folder-autodetect.md) - Point at a folder and find every OKF bundle inside it.
* [Ignore Rules](features/ignore-rules.md) - Exclude paths from bundle views, file watching and recipient copies.
* [Access Hints](features/access-hints.md) - Show intended audience, sensitivity, and handling guidance without turning metadata into authorization.
* [Recipient Projections](features/recipient-projections.md) - Choose knowledge, review what will travel, and save a separate shareable bundle.
* [Erasure Audit](features/erasure-audit.md) - Block a projection when declared excluded material remains in its generated output.
* [Bundle Connections](features/interoperability-lab.md) - Resolve external knowledge, exchange portable relationships, and inspect optional conventions from the surface where each task is used.
* [Bundle Switcher](features/bundle-switcher.md) - A top-left popover that names the open bundle and switches among sibling bundles in the folder and recently-opened bundles, or opens a new folder.
* [Bundle Home](features/bundle-home.md) - Resume active concepts, review authored change activity, handle deterministic attention items, and return to repository work.
* [Graph View](features/graph-view.md) - A force-directed graph of a bundle's concepts (nodes colored by type, edges from cross-links) that the user pans, zooms, and explores.
* [Visualization Views](features/viz-views.md) - The graph pane renders one of four visualizations (force-directed graph, treemap, sunburst, or circle packing) with a persisted switcher and shared drill-down.
* [Concept Reader](features/concept-reader.md) - A reading-first pane: a centered, comfortable prose column with a quiet right context rail of outline, relationships, and metadata.
* [Reliability and Lifecycle](features/reliability-and-lifecycle.md) - Qualify knowledge with optional lifecycle, confidence, effective-time, review, contradiction, and replacement signals.
* [Design-System Rendering](features/design-system-rendering.md) - Render an ODSF bundle's design artifacts (token swatches/specimens/scales, design status, and live HTML example previews) natively in the reader.
* [Search and Filter](features/search-and-filter.md) - Type filters and tag browsing that persistently narrow the view, plus full-text concept search through the global launcher.
* [Navigation](features/navigation.md) - Move through a bundle by progressive disclosure: the index tree, link following, and back/forward history.
* [Command Palette](features/command-palette.md) - A global launcher (Ctrl/Cmd + K or /) that jumps to any concept, searches body text, and runs quick actions: keyboard-only, grouped results.
* [Validation](features/validation.md) - Surface OKF conformance (errors and warnings) in the UI without ever refusing to render the bundle.
* [Guarded External Entry Points](features/external-entry-points.md) - Review an incoming desktop link or command before opening, inspecting or validating a local bundle.
* [Agent Connection](features/agent-connection.md) - Let an agent on this computer ask Studio about the open bundle, through a local MCP endpoint that is off until the user turns it on.
* [Live Reload](features/live-reload.md) - Watch the opened folder and refresh the graph and reader in place as bundle files are added, changed, or removed.
* [Log View](features/log-view.md) - Render a bundle's log.md as a dated, newest-first change timeline.

# UX

* [First Run](ux/first-run.md) - The flow from launching the app with nothing open to browsing a detected bundle.
* [Empty and Error States](ux/empty-and-error-states.md) - Every no-content, loading, and failure state: what it shows and how to recover.
* [Browsing Layout](ux/browsing-layout.md) - The three-pane workspace (sidebar, graph, reader) and how selection keeps them in sync.
* [Keyboard Shortcuts](ux/keyboard-shortcuts.md) - The default keybindings. Every primary action is reachable without a mouse.
* [Theming](ux/theming.md) - Light/dark, the surface and state token layer, and the type-color palette.
* [Accessibility](ux/accessibility.md) - The app's accessibility commitments: keyboard operability, focus, screen-reader semantics, contrast, and motion.
* [Settings and preferences](ux/settings.md) - Search and adjust discovery, appearance, reading and update preferences, and let agents connect.

# Architecture

* [Tech Stack](architecture/tech-stack.md) - Tauri 2.0 with a Rust core and a React + TypeScript frontend: the chosen stack and the reasoning behind it.
* [Bundle Detection](architecture/bundle-detection.md) - The algorithm that finds OKF bundles in a folder.
* [OKF Parsing](architecture/okf-parsing.md) - How a bundle root is turned into concepts, resolved links, backlinks, and an index tree.
* [Data Model](architecture/data-model.md) - Bundle, Concept, and Graph shapes shared across the IPC boundary.
* [Frontend Architecture](architecture/frontend-architecture.md) - How the React and TypeScript frontend is organized as a thin client over the Rust command and event surface.
* [IPC and Security](architecture/ipc-and-security.md) - Typed desktop commands, native folder grants, the local agent endpoint and explicit file operations.
* [Performance and Scale](architecture/performance.md) - How the app stays fast, from the bounded scan to graph rendering.
* [Testing and Dogfooding](architecture/testing.md) - How the app checks parsing, reader behavior, accessibility and desktop integration.
* [Build and Release](architecture/build-and-release.md) - How the app is versioned, packaged per OS, released on two of its three platforms, and updated with one disclosed launch check and user-initiated installs.

# Reference

* [OKF Spec Summary](reference/okf-spec-summary.md) - The rules of Open Knowledge Format 0.3 that Studio follows when it finds, reads and checks a bundle.
* [OKF Reference HTML Visualizer](reference/okf-reference-visualizer.md) - Google's single-file HTML consumer, the reference this app is the desktop counterpart to.
* [OKF Sample Bundles](reference/okf-sample-bundles.md) - The four sample bundles of the OKF project, used as fixtures that Studio did not write itself.
* [Multilingual Variants Experiment](reference/multilingual-variants-experiment.md) - Source, hypothesis, tested conventions, and adoption gate for language variants.
* [External Bundle References Experiment](reference/external-bundle-references-experiment.md) - Test explicit read-only resolution with namespaced identity.
* [Semantic-Web Exchange Experiment](reference/semantic-web-exchange-experiment.md) - Source subset, round-trip evidence, loss accounting, and adoption gate for JSON-LD relationship exchange.
* [Sidecar Resources Experiment](reference/sidecar-resources-experiment.md) - Inventory and export digest-checked companion files without execution.
* [Tauri 2.0](reference/tauri-2.md) - Key facts about Tauri 2.0 (architecture, plugins, the permissions model, and per-platform prerequisites) for building OKF Studio.
* [Glossary](reference/glossary.md) - Terms used across the OKF Studio bundle.

# Proposals

* [Deep Knowledge Diving](proposals/deep-knowledge-diving.md) - Where the viewer is thin for going deep, and the big-data patterns worth borrowing.
* [Bundle Overview and Health (superseded)](proposals/bundle-overview.md) - The original inventory-dashboard proposal, superseded by a working Home for activity, resumption, attention, and repository changes.
* [Faceted Query Bar](proposals/faceted-search.md) - Structured field queries and facet rails that filter the workspace live.
* [Lineage and Traversal](proposals/lineage-and-traversal.md) - Expand-on-click, upstream/downstream lineage, path-between, and unlinked mentions.
* [Multi-View: Tabs and Windows](proposals/multi-view.md) - Break the one-concept-at-a-time limit: reader tabs with per-tab history, browser-standard modifier clicks, and undocking a tab into its own OS window.

# Subdirectories

* [Product](product/) - Vision, audience, principles, and scope.
* [Features](features/) - One concept per user-facing capability.
* [UX](ux/) - Flows, layout, shortcuts, theming, accessibility, settings.
* [Architecture](architecture/) - Implementation decisions.
* [Reference](reference/) - External specs, the OKF ecosystem, and a glossary.
* [Proposals](proposals/) - Design directions not yet built.
