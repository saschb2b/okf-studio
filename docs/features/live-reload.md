---
type: Feature
title: Live Reload
description: Watch the opened folder and refresh the graph and reader in place as bundle files are added, changed, or removed.
tags: [feature, live, filesystem]
generated: { by: claude/opus-5.6, at: 2026-12-23T05:06:00Z }
---

# What it does

Studio watches the open folder and refreshes the view when a Markdown editor saves a change.

# Behavior

- After files change, Studio reads the active bundle again. The graph, text and [backlinks](concept-reader.md) update together. Adding or removing a concept adds or removes its node.
- The graph updates **in place**. It keeps existing node positions so the layout does not jump, and only affected nodes settle.
- A reload keeps the selection and the scroll position when the selected concept still exists.

# Implementation notes

- Backed by a filesystem watcher in the [Rust core](../architecture/tech-stack.md) (the `notify` crate, exposed through a Tauri event channel, described in [IPC and Security](../architecture/ipc-and-security.md)).
- Debouncing turns a burst of writes, such as a bulk edit or a git checkout, into one coherent update. [Performance and Scale](../architecture/performance.md) describes background reads and the startup preview.
- A change inside a file matters when the file is Markdown. A file of any kind that appears, disappears or gets another name also triggers a refresh, because a link or a path in the frontmatter can lead to it.
- The root [`.okfignore`](ignore-rules.md) matcher suppresses events for excluded paths. A rule-file change always triggers a refresh so a new exclusion or negation takes effect immediately.
- The watcher reads only, and only inside the chosen folder, which matches the [security model](../architecture/ipc-and-security.md).
