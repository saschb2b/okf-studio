---
type: Architecture Decision
title: Tech Stack
description: "Tauri 2.0 with a Rust core and a React + TypeScript frontend: the chosen stack and the reasoning behind it."
tags: [architecture, decision, tauri, rust, react, typescript]
generated: { by: claude/opus-5.6, at: 2026-12-23T05:06:00Z }
---

# Decision

Build OKF Studio on [Tauri 2.0](../reference/tauri-2.md). A Rust core does the filesystem work. A React + TypeScript frontend (built with Vite) renders in the platform's native webview.

# Responsibilities

- Rust core (`src-tauri/`): owns all filesystem access: [bundle detection](bundle-detection.md), [OKF parsing](okf-parsing.md), graph/backlink computation, [validation](../features/validation.md), and the [file watcher](../features/live-reload.md). It exposes a small set of [commands and events](ipc-and-security.md) and hands the frontend ready-to-render JSON ([data model](data-model.md)).
- Agent endpoint (`src-tauri/src/agent_connection/`): serves the [agent connection](../features/agent-connection.md) while the user has it on. `rmcp`, the Rust SDK of the Model Context Protocol, handles the protocol, and `hyper` serves it on a loopback socket. The endpoint speaks MCP over HTTP without sessions, which covers the revisions from 2024-11-05 to 2026-07-28.
- Frontend (`src/`): owns rendering and interaction: the [graph](../features/graph-view.md), [reader](../features/concept-reader.md), [search/filter](../features/search-and-filter.md), [navigation](../features/navigation.md), and [theming](../ux/theming.md). It holds no filesystem privileges of its own.

# Why Tauri 2.0

- Cross-platform desktop from one codebase, with Windows and Linux/Ubuntu as the primary targets (the product requirement), plus macOS for free.
- Small, fast binaries using the system webview, with no bundled Chromium (unlike Electron). Fits the [self-contained / fast principles](../product/principles.md).
- Security model that matches the [Studio trust boundary](ipc-and-security.md): the webview has no direct filesystem or general network access. Typed Rust commands own each explicit operation.
- Rust gives us fast directory walking, parsing, and file-watching (via mature crates) without a separate runtime. See [Performance and Scale](performance.md) for how this keeps the app fast end to end.

See also: [Testing and Dogfooding](testing.md) for how we verify the core and the frontend.

# Frontend stack

- React 19 + TypeScript, built with Vite. The frontend is a single-page app that the webview loads. There is no server, so React Server Components and Server Actions do not apply. This is a client-only SPA. The build enables the React Compiler, so we write components without manual `useMemo`/`useCallback`/`React.memo` (lint with `eslint-plugin-react-hooks` v6+ at error before enabling it). [Frontend Architecture](frontend-architecture.md) covers the thin-client structure.
- TypeScript 7 checks the frontend in `pnpm typecheck` and `pnpm build`. The scripts invoke the `typescript-7` alias by path because both packages supply a `tsc` binary. The editor and type-aware ESLint rules use TypeScript 6 for its compiler API.
- Components: Base UI (`@base-ui/react`). Headless, accessible primitives supply behavior, keyboard handling, and ARIA. They cover Dialog, Select, Checkbox, Number Field, Slider, Tooltip, Menu, Scroll Area, and more. Base UI ships no styles. Appearance comes entirely from our [design tokens](../ux/theming.md). This replaces hand-rolled focus traps and native controls for UI conformity and maintenance stability. The migration covers Settings (Dialog, Select, Checkbox, Number Field), the command palette (Dialog and Autocomplete), and the top bar (Toolbar and Tooltip). It also covers graph controls (Popover and Slider), the sidebar (Collapsible, Toggle, Scroll Area), and the validation and log panels (non-modal Dialog). Primitive styling lives once in `src/shared/styles/baseui.css` (token-only).
- The [graph](../features/graph-view.md) runs its force simulation and canvas draw loop outside React. Selecting the GPU renderer loads Cosmos and its WebGL dependencies on demand. [Performance and Scale](performance.md) describes the layout and rendering limits.
- Frontmatter: `saphyr-parser`, a YAML 1.2 parser, reads the block in the core. It reports events rather than building values, so [parsing](okf-parsing.md) can keep the text of a value and name the line of a mistake.
- Markdown: the Rust core extracts graph links with `pulldown-cmark`. The frontend renders the same source with `marked`, adding extensions for footnotes, emoji, and definition lists. DOMPurify then sanitizes the result. [Shared test cases](testing.md#shared-test-cases) keep graph targets and reader navigation aligned.
- Syntax highlighting: Shiki, the VS Code grammar engine. Studio uses its fine-grained, WASM-free form: the JS regex engine and a curated grammar set, all lazy dynamic-imported. It therefore stays offline, CSP-safe, and out of the initial bundle. It powers the [reader](../features/concept-reader.md)'s code blocks. See [Design-System Rendering](../features/design-system-rendering.md).

# Packaging

- Windows: `.msi` and/or NSIS `.exe`. Ubuntu: `.deb` and AppImage. Driven by `tauri build` (see [Tauri 2.0](../reference/tauri-2.md)).
- CI builds per-OS runners. We assume no code signing for v1. [Build and Release](build-and-release.md) has the full packaging, versioning, and release details.
