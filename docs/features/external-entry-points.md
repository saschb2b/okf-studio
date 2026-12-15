---
type: Feature
title: Guarded External Entry Points
description: Review an incoming desktop link or command before opening, inspecting or validating a local bundle.
tags: [feature, cli, deep-link, security]
generated: { by: codex/gpt-6.3-astra, at: 2026-12-15T01:36:00Z }
---

# Supported requests

The installed application accepts an absolute local bundle path and an optional concept ID. Examples use a local folder called `/data/notes`.

```text
okf-viewer open /data/notes
okf-viewer inspect /data/notes --concept product/overview
okf-viewer validate /data/notes
okf-studio://inspect?bundle=%2Fdata%2Fnotes&concept=product%2Foverview
```

# Approval

The [native host](../architecture/ipc-and-security.md) bounds and decodes each request before showing a preview. The path alone grants no filesystem access. Unknown deep-link fields are listed as omitted. Unsupported actions, duplicate fields, traversal and unknown command-line options are rejected. Dismissing a request leaves the current bundle unchanged.

Acceptance opens the requested bundle through the folder grant flow. Inspect can select a concept. Validate opens the [validation report](validation.md).
