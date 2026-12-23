---
type: Feature
title: Ignore Rules
description: Exclude paths from bundle views, file watching and recipient copies.
tags: [feature, privacy, ignore, filesystem]
generated: { by: claude/opus-5.6, at: 2026-12-23T05:06:00Z }
---

# What it does

A root `.okfignore` file applies to parsing, validation, navigation, live reload and [recipient projections](recipient-projections.md). **Bundle details** shows the rule source, applied-rule count, platform case behavior, diagnostics and up to 128 excluded paths.

Search and the graph consume the same parsed concept set. Excluded files cannot appear in either view.

# Rule contract

The syntax is a bounded Git-ignore-style subset:

- blank lines and lines beginning with `#` are comments
- `*` matches within one path segment, `?` matches one character, and `**` crosses directories
- a leading `/` anchors a rule to the bundle root
- a trailing `/` addresses a directory and its descendants
- a leading `!` negates an earlier rule, and the last matching rule wins
- `\#` and `\!` address a literal leading marker.

Patterns stay relative to the bundle root. The file is limited to 64 KiB, 512 applied rules, and 512 characters per pattern. Studio rejects controls, absolute paths, and parent traversal with visible diagnostics. Matching follows the host filesystem convention: case-sensitive on Linux and macOS, case-insensitive on Windows.

Studio always excludes files and directories whose name starts with a dot, and the common directories `node_modules`, `target`, `dist` and `build`. A `.okf` directory holds a [bundle of its own](../architecture/bundle-detection.md), so its pages are not part of the bundle around it. Studio never follows symbolic links. Authored rules may restore a child of an authored exclusion, so the core does not prune those directories before it has evaluated a later negation.

# Security boundary

Ignore rules limit the files Studio displays, watches and copies. Operating-system file permissions and existing grants are unchanged.

Rust checks the folder grant before returning an ignore report. The watcher follows changes to `.okfignore` itself so Studio can refresh the view when a rule changes.

# Failure and scale behavior

An unreadable, oversized, or partly invalid rule file never stops the bundle from opening. Studio applies the valid bounded prefix, reports what it could not apply, and keeps its built-in noise exclusions. Reports count every excluded entry but return only the first 128 sorted paths.

Tests cover nested globs, last-match negation, platform case behavior, default exclusions and symbolic links.

[Parsing](../architecture/okf-parsing.md) and [live reload](live-reload.md) use the same matcher.
