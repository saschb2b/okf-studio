---
type: Feature
title: Create Bundle
description: Create a starter bundle in a new folder and open it immediately.
tags: [feature, create, bundle, first-run]
generated: { by: claude/opus-5.6, at: 2026-12-23T05:06:00Z }
sources:
  - resource: ../reference/okf-spec-summary.md
    title: OKF spec summary
---

# What it does

The form creates a new [OKF 0.3](../reference/okf-spec-summary.md) bundle from a fixed set of templates and opens the result in the [reader](concept-reader.md).

The form collects a bundle title (which derives the folder name until the
user edits it), an optional one-sentence description, the first concept's
title and `type`, and whether to include a starter guide. On confirm, the OS
parent-folder picker appears. Studio writes the bundle inside the chosen
location and opens it.

# Entry points

- **First run**: the empty state's hero offers **Create New Bundle…** beside
  Open Folder ([First-Run Experience](../ux/first-run.md)).
- **No bundles found**: the "no OKF bundles in this folder" state offers
  creating one instead of only re-picking.
- **Existing users**: the [Bundle Switcher](bundle-switcher.md)'s footer gains
  **New bundle…** beside Open folder and Open from URL.

# What gets generated

A minimal, conformant starter the user grows from, never a scaffold to clean
up:

- a root `index.md` with `okf_version: "0.3"`, the title and the description in
  its frontmatter, and a list of every generated concept
- a dated `log.md` with the Creation entry
- the **first concept** (`concepts/<slug>.md`) with `type`, `title`,
  `description` and `generated` in its frontmatter, and a short body inviting
  real content. `generated` names Studio and its version as the author of the
  starter text.
- optionally a **starter guide** concept (`guide/working-in-this-bundle.md`,
  `type: Guide`) explaining how to add concepts, say who wrote them, link them,
  keep the index current, and log changes. It cross-links with the first concept, so the
  starter graph holds together from day one, with no orphans.

# Guarantees

The Rust core owns the write ([IPC and Security](../architecture/ipc-and-security.md)).
It checks the folder name against path tricks and reserved names, and bounds
and control-filters every input. It writes what the user typed as quoted YAML
strings, so no punctuation in a title can change the frontmatter. It writes the
tree atomically, by renaming a temp directory into place: the destination appears
complete or not at all, and an existing folder stays untouched.

Before handing the bundle back, the generator **self-checks it with
`okf-core`**: zero conformance errors or the creation fails and cleans up.
Studio grants the created folder read scope exactly like a picked folder.
