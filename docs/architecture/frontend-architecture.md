---
type: Architecture Decision
title: Frontend Architecture
description: How the React and TypeScript frontend is organized as a thin client over the Rust command and event surface.
tags: [architecture, decision, frontend, state, react, typescript]
generated: { by: claude/opus-5.6, at: 2026-12-23T05:06:00Z }
---

# Decision

The web frontend is a **thin client**. It owns rendering and interaction. It holds no filesystem privileges. It draws everything from JSON the [Rust core](tech-stack.md) hands across the [command/event surface](ipc-and-security.md). This keeps the [rendering-vs-filesystem boundary](ipc-and-security.md) sharp: the frontend never reads a file, only the [data model](data-model.md) the core produces.

# Single source of truth for the active concept

The three panes (sidebar, [graph](../features/graph-view.md), and [reader](../features/concept-reader.md)) must always agree on the selection. So one piece of authoritative selection state carries it: the active Concept ID. A selection in any pane writes that one value, and all three read from it. No pane holds its own competing notion of a "current" concept.

This keeps the [browsing layout](../ux/browsing-layout.md) coherent. A click on a graph node scrolls the reader and highlights the sidebar entry. [Navigation](../features/navigation.md) history is a stack of these IDs, so back and forward replay selection state.

# Derived state, computed on the client

The core hands over `concepts` and dictates no presentation. The frontend derives everything visual from that data ([data model](data-model.md)):

- The type-to-color map, a deterministic palette keyed by each concept's `type` (see [Theming](../ux/theming.md)).
- The edge list, flattened from `concepts[].links` into `{source, target}` pairs for the graph.
- The tag index, built by inverting `concepts[].tags` into tag-to-concept lists, which feeds the tag [filters](../features/search-and-filter.md).

These are pure functions of the bundle data, so they recompute only when the bundle changes rather than on every render. The React Compiler handles that memoization, covered under React 19 and TypeScript.

# Component decomposition

Components mirror the three panes: a sidebar (indexes, concept list, search results), a graph (renderer plus interaction layer), and a reader (rendered markdown with backlinks). Each subscribes to the shared active-concept state and to the derived stores. None reaches into another's internals.

The frontend organizes code domain-first. `src/features/<domain>/` is the top-level unit. Each domain holds its own `components/` folder beside the logic (hooks and model derivations) that belongs to it. This keeps a feature's UI and its supporting code colocated rather than scattering them across a global `components/` tree and a parallel utilities tree. The domains are:

- `git/`: repository snapshot and diff stores, the Git panel, its focus contract, and the dedicated read-only diff workspace.
- `viz/`: visualization: the graph engine (`graph/`: backbone, community, force simulation, render model), the chart helpers (hierarchy, labels, Nivo theme), and every graph/chart component.
- `reader/`: the concept reader, reader preferences, contextual language and resource controls, lineage panel, and peek card, plus lineage derivation.
- `bundle/`: the working Bundle Home, bundle details, sharing, and the demand-loaded Connections workspace. It also holds bundle browsing and the open-from-URL flow, with its network-free `remoteSource` URL parser.
- `navigation/`: the sidebar shell and its index tree, tag browser, and type filters.
- `agents/`: the Agents page of [Settings](../ux/settings.md#agents) with the setup text for each agent, and the bridge behind the [agent connection](../features/agent-connection.md). The bridge reports what the window shows and carries out what an agent asks to show.
- `shell/`: the window frame and global overlays (top bar, status bar, activity bar, tabs, command palette, settings, validation/log panels).

Cross-cutting code lives in `src/shared/`. It holds the [IPC surface](ipc-and-security.md) (`ipc`), the client `store`, the shared `types`, and the model derivations every domain uses (`query`, `selectors`, `odsf`, `links`, `trust`). `links` and `trust` follow the same rules as the [core](okf-parsing.md), because the reader has to know what a link leads to while it renders. [Shared test cases](testing.md#shared-test-cases) keep the two sides equal. It also holds the `theme` and type-color palette, and the content `render/` pipeline for markdown, math, mermaid, and highlighting. Alongside those sit the `platform/` host integration, covering native behaviors, window controls, and the updater, and the shared `styles/` (`baseui.css`, `chrome.css`). Each component's own stylesheet and test sit beside it. Only the composition root stays at the `src/` top level: `App`, `main`, `keys`. The cross-cutting full-app journeys sit together in `src/integration/`, which is also what selects them into that test lane.

Imports use the `@/` path alias (`@/*` resolves to `src/*`, configured in `tsconfig.json` and Vite's `resolve.alias`) rather than relative `../../` chains. A module's import paths then do not depend on where its file lives, so moving a file between folders does not touch its imports.

# In-place patching on bundle-changed

When a `bundle-changed` event arrives ([Live Reload](../features/live-reload.md)), the frontend patches state in place rather than rebuilding the bundle from scratch. The frontend replaces the changed concept's record, updates derived stores for just the affected entries, and keeps the existing node positions in the graph. Only affected nodes resettle, so the layout does not jump. The frontend keeps selection and scroll when the active concept still exists.

Git state follows the same invalidation principle without sharing the bundle model. `git-state-changed` identifies the active bundle whose repository may have changed. The external Git store then requests a fresh Rust-owned snapshot, and the panel preserves its tab, draft, and scroll. The diff store replaces the main workspace only for a selected file, all-changes view, or commit. It then returns to the existing workspace without changing concept selection. See [Git Integration Architecture](git-integration.md).

# Built on React 19 and TypeScript

The frontend is React 19 with TypeScript, built with Vite (see [Tech Stack](tech-stack.md)). The pieces above map onto React directly:

- State lives in a small client store (React Context with a reducer, or a minimal store such as Zustand). That store holds the active Concept ID and the loaded [`Bundle`](data-model.md) in one place, dependency-light per the bundle's ethos. Panes subscribe to it, and none owns competing state.
- Derived values are auto-memoized. With the React Compiler enabled, render computes the type-to-color map, edge list, and tag index. The compiler memoizes them. Nothing hand-writes `useMemo`, `useCallback`, or `React.memo`. Manual memoization covers only the cases the compiler cannot see. Those are referential identity handed to non-React consumers such as the canvas renderer, genuinely expensive non-render work, and effect-dependency stability.
- React 19 idioms: `ref` is a normal prop, with no `forwardRef`. Components read the core's command promises with `use()` where it fits rather than with `useEffect` plus state. The app mounts with `createRoot` from `react-dom/client`. With no server, RSC and Server Actions do not apply.
- Base UI supplies accessible components. Headless primitives from `@base-ui/react` (Dialog, Select, Checkbox, Number Field, Slider, Tooltip, Menu, …) provide focus management, keyboard navigation, and ARIA. Our [design tokens](../ux/theming.md) supply their appearance in full. These primitives replace hand-rolled focus traps and native form controls with one consistent, maintained foundation, and the migration runs component by component.
- The stack is typed end to end. The [data model](data-model.md) interfaces are the shared TypeScript types. Those types cover the JSON the [IPC surface](ipc-and-security.md) returns, from the command boundary through to the components.
- In-place patching uses the Concept ID as the React `key`. A `bundle-changed` update then replaces one concept's data without remounting the graph, so node components keep their identity and positions ([Live Reload](../features/live-reload.md)).

The contract remains the data shape and the [IPC surface](ipc-and-security.md). React is how this app realizes it.
