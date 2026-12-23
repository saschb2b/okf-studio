---
type: Design Principle
title: Design Principles
description: Local reading, unmodified originals, explicit external activity and keyboard access.
tags: [product, design, principles]
generated: { by: claude/opus-5.6, at: 2026-12-23T05:06:00Z }
---

# Local reading

A folder of Markdown and YAML is the source of truth. Reading, navigation, graph layout and validation run locally. No account or indexing service is required. Studio reports no telemetry.

# Preserve the original

Opening a folder never rewrites it. Missing optional fields, unknown types and unresolved links remain inspectable. [Validation](../features/validation.md) distinguishes format errors from warnings. [Advisory profiles](../features/advisory-profiles.md) add context without changing conformance.

# Explicit activity

Rust owns filesystem access. A picker grants a folder. A path in a document or a recent entry cannot grant one. Local reading starts no network requests. Remote downloads, Git remote operations and opening external links require a user action. The optional [release check](../ux/settings.md) runs independently of the open bundle.

Studio accepts no connection unless the user turns on the [agent connection](../features/agent-connection.md). It then answers programs on this computer that know a token. It reads the open bundle for them and writes nothing.

[New bundles](../features/create-bundle.md) and [recipient copies](../features/recipient-projections.md) have separate destinations. [Git](../features/integrated-git.md) changes require explicit commands. The [native boundary](../architecture/ipc-and-security.md) describes the checks.

# One selection

An index row, search result, graph node and Markdown link all lead to the same concept. [Keyboard shortcuts](../ux/keyboard-shortcuts.md) and a reader-only view make the graph optional for navigation.
