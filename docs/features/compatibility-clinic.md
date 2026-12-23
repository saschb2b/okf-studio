---
type: Feature
title: Compatibility Clinic
description: Explain how a bundle will travel across OKF consumers without confusing portability advice with conformance.
tags: [feature, compatibility, validation, portability, diagnostics]
generated: { by: claude/opus-5.6, at: 2026-12-23T05:06:00Z }
---

# What it does

The Compatibility Clinic groups parser, link, index, and extension findings for the open bundle. A sloppy bundle still opens. Each finding names its bundle-relative file and stable rule ID so an author can reproduce the result without searching the Markdown by hand.

The report keeps three meanings separate:

- **OKF conformance** carries the same errors and warnings as [Validation](validation.md).
- **Portability advice** identifies syntax that Studio can read but another consumer may handle differently. A resolved bundle-absolute link, for example, includes its deterministic relative replacement.
- **Preservation information** lists producer-defined root and concept frontmatter keys that Studio retained. Root keys name `index.md`. Concept keys name their concept file. Their presence is not an error and does not imply Studio understands their semantics.

# Machine-readable report

Export writes a bounded JSON report through the native save dialog. It includes bundle name and OKF version, rule IDs, relative files, levels, bases, and safe replacement pairs. It excludes the absolute bundle root, concept bodies, and frontmatter values. Opening the Clinic and building the report make no network request and no bundle write.

# Suggested changes

A portability finding can show a suggested destination alongside the authored link. The report leaves files unchanged. Saving a correction in a Markdown editor triggers [live reload](live-reload.md). An agent can get the same suggestions through the [agent connection](agent-connection.md).

# Bounds

The report orders findings by category, level, file and rule. Studio displays at most 4,096 findings and indicates when the report reaches that bound. The bundle stays readable if the report fails.

Related architecture: [OKF Parsing](../architecture/okf-parsing.md), [IPC and Security](../architecture/ipc-and-security.md), and [Testing](../architecture/testing.md).
