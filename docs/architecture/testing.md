---
type: Architecture Decision
title: Testing and Dogfooding
description: How the app checks parsing, reader behavior, accessibility and desktop integration.
tags: [architecture, decision, testing, dogfooding]
generated: { by: claude/opus-5.6, at: 2026-12-23T05:06:00Z }
---

# The product bundle as a fixture

The [product spec](../product/overview.md) is a real OKF bundle. The Rust suite discovers it from the repository root, reads its concepts and checks links, indexes and backlinks. Smaller fixtures cover ambiguous links, extensions, malformed metadata, ignored paths and tolerant rendering. `node scripts/okf-validate.mjs docs --strict` runs the parser of the app over the same bundle, and CI fails on any [finding](../features/validation.md).

# Shared test cases

The core and the frontend both decide what a link leads to and how far away a concept is. The cases in `src/test/fixtures/` are read by the Rust tests and by the Vitest tests, so neither side can change a rule alone:

| File | Rule |
| --- | --- |
| `markdown-link-corpus.json` | Which text is a link, and which concept it names |
| `path-references.json` | What a link or a path field resolves to |
| `lineage-levels.json` | Which concepts are how many links away in [lineage](../features/lineage.md) |

# Frontend checks

| Command | Coverage |
| --- | --- |
| `pnpm test` | Pure functions in Node and component behavior in jsdom |
| `pnpm test:integration` | Full application journeys and axe checks under `src/integration/` with two workers |
| `pnpm test:stories` | Storybook stories and interactions in headless Chromium |
| `pnpm lint`, `pnpm typecheck`, `pnpm build` | Static analysis, TypeScript and the production bundle |
| `pnpm check:theme` | Token resolution, contrast and the design-system contract |
| `pnpm check:version` | Matching release metadata |

# Component playground

`pnpm storybook` opens the component catalog on port 6006. Each story lives beside the component. Store-bound stories use `WithStore` over the same sample as `pnpm dev`. Interactive stories carry play functions. The post-story checks in `.storybook/visualConsistency.ts` measure spacing, hit targets, overflow, text measure and row heights. A manual review at narrow and wide sizes also checks alignment, keyboard focus and the loading, empty and error states.

# Native checks

The [Rust core](tech-stack.md) runs without a webview. The desktop suite also exercises folder grants, remote archive handling, external requests, diagnostic and recipient exports, and [Git operations](git-integration.md) on local fixtures. The tests of the [agent connection](../features/agent-connection.md) send HTTP requests to a real local port. Live network tests require explicit opt-in.

```sh
cargo fmt --all -- --check
cargo clippy -p okf-core --all-targets -- -D warnings
cargo test -p okf-core
cargo clippy -p okf-viewer --all-targets -- -D warnings
cargo test -p okf-viewer --no-fail-fast
```

# Site

The site builds independently with `pnpm --dir site build`. The design-system bundle has its own check, `node .claude/skills/odsf/odsf-validate.mjs design-system`.
